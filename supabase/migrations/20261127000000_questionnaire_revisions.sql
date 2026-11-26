alter table public.questionnaire_submissions
  add column revision integer not null default 1 check (revision > 0),
  add column edit_link_id uuid,
  add foreign key (consultation_id, edit_link_id) references public.questionnaire_links (consultation_id, id);

create table public.questionnaire_submission_requests (
  link_id uuid not null references public.questionnaire_links (id),
  submission_key uuid not null,
  submission_id uuid not null references public.questionnaire_submissions (id) on delete cascade,
  submitted_at timestamptz not null,
  primary key (link_id, submission_key)
);
insert into public.questionnaire_submission_requests (link_id, submission_key, submission_id, submitted_at)
  select link_id, submission_key, id, submitted_at from public.questionnaire_submissions;

alter table public.questionnaire_submission_requests enable row level security;
revoke all on public.questionnaire_submission_requests from public;
grant select, insert on public.questionnaire_submission_requests to outfoot_api;
create policy questionnaire_submission_requests_select_for_api on public.questionnaire_submission_requests for select to outfoot_api using (true);
create policy questionnaire_submission_requests_insert_for_api on public.questionnaire_submission_requests for insert to outfoot_api with check (true);

grant select (revision, edit_link_id), update (answers, revision, edit_link_id, submitted_at)
  on public.questionnaire_submissions to outfoot_api;
create policy questionnaire_submissions_update_for_api on public.questionnaire_submissions for update to outfoot_api using (true) with check (true);

-- Only the current answers may be updated. The submission and its original attachment identity stay the same.
create or replace function public.questionnaire_submissions_immutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (to_jsonb(new) - array['answers','revision','edit_link_id','submitted_at']) <>
     (to_jsonb(old) - array['answers','revision','edit_link_id','submitted_at'])
     or new.revision <> old.revision + 1 or new.edit_link_id is null
     or new.submitted_at < old.submitted_at then
    raise exception 'questionnaire submissions are immutable outside the revision fields' using errcode = '23514';
  end if;
  if not exists (
    select 1
    from public.questionnaire_links l
    join public.consultations c on c.organization_id = l.organization_id and c.id = l.consultation_id
    join public.organizations o on o.id = l.organization_id
    where l.id = new.edit_link_id and l.consultation_id = new.consultation_id and l.organization_id = new.organization_id
      and l.revoked_at is null and l.expires_at > clock_timestamp()
      and c.status = 'QUESTIONNAIRE' and c.deleted_at is null and o.status = 'ACTIVE'
  ) then
    raise exception 'questionnaire link is not open for revision' using errcode = '23514';
  end if;
  return new;
end;
$$;

create or replace function public.questionnaire_links_check_submission()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.submitted_at is not null and new.submitted_at is distinct from old.submitted_at then
    raise exception 'questionnaire link submission time cannot change' using errcode = '23514';
  end if;
  if old.submitted_at is null and new.submitted_at is not null
    and not exists (select 1 from public.questionnaire_submissions s
      where s.organization_id = new.organization_id and s.consultation_id = new.consultation_id
        and (s.link_id = new.id or s.edit_link_id = new.id)) then
    raise exception 'questionnaire link has no submission' using errcode = '23514';
  end if;
  return new;
end;
$$;
