-- One row per explicit generation. No writes to historical AI jobs or final reports.
create table public.care_analysis_runs (
  id uuid primary key,
  organization_id uuid not null,
  consultation_id uuid not null,
  request_key uuid not null,
  previous_run_id uuid,
  actor_id uuid not null,
  input_hash text not null check (input_hash ~ '^[a-f0-9]{64}$'),
  model text not null check (length(btrim(model)) between 1 and 256),
  run_order bigint generated always as identity,
  created_at timestamptz not null default clock_timestamp(),
  status text not null default 'RUNNING' check (status in ('RUNNING','SUCCEEDED','FAILED','OUTCOME_UNKNOWN')),
  result jsonb,
  opinion text not null default '' check (length(opinion) <= 4000),
  save_version integer not null default 0 check (save_version >= 0),
  saved_by uuid,
  saved_at timestamptz,
  unique (organization_id, consultation_id, id),
  unique (organization_id, consultation_id, request_key),
  foreign key (organization_id, consultation_id) references public.consultations(organization_id,id),
  foreign key (organization_id, actor_id) references public.app_users(organization_id,id),
  foreign key (organization_id, saved_by) references public.app_users(organization_id,id),
  foreign key (organization_id, consultation_id, previous_run_id) references public.care_analysis_runs(organization_id,consultation_id,id),
  check (previous_run_id is distinct from id),
  check ((status = 'SUCCEEDED') = (result is not null)),
  check (result is null or (jsonb_typeof(result) = 'object' and octet_length(result::text) <= 1048576)),
  check ((save_version = 0 and saved_by is null and saved_at is null)
      or (save_version > 0 and saved_by is not null and saved_at is not null and status = 'SUCCEEDED'))
);
create index care_analysis_runs_latest on public.care_analysis_runs (organization_id,consultation_id,run_order desc);
create unique index care_analysis_runs_running on public.care_analysis_runs (organization_id,consultation_id) where status = 'RUNNING';

alter table public.care_analysis_runs enable row level security;
revoke all on public.care_analysis_runs from public, outfoot_worker;
grant select (id,organization_id,consultation_id,request_key,previous_run_id,actor_id,input_hash,model,run_order,created_at,status,result,opinion,save_version,saved_at),
      insert (id,organization_id,consultation_id,request_key,previous_run_id,actor_id,input_hash,model,opinion),
      update (status,result,opinion,save_version,saved_by,saved_at)
on public.care_analysis_runs to outfoot_api;
create policy care_analysis_read on public.care_analysis_runs for select to outfoot_api using (true);
create policy care_analysis_insert on public.care_analysis_runs for insert to outfoot_api with check (true);
create policy care_analysis_update on public.care_analysis_runs for update to outfoot_api using (true) with check (true);

-- A finished provider result stays immutable even when staff save their opinion later.
create function public.care_analysis_guard_update() returns trigger language plpgsql set search_path = '' as $$
begin
  if old.status = 'RUNNING' and new.status in ('SUCCEEDED','FAILED','OUTCOME_UNKNOWN') and
    row(new.opinion,new.save_version,new.saved_by,new.saved_at) is not distinct from
    row(old.opinion,old.save_version,old.saved_by,old.saved_at) then
    return new;
  end if;
  if old.status = 'SUCCEEDED' and new.status = old.status and new.result is not distinct from old.result and
    new.save_version = old.save_version + 1 and new.saved_at is not null and new.saved_by is not null then
    return new;
  end if;
  raise exception 'invalid care analysis transition' using errcode = '23514';
end;
$$;
revoke all on function public.care_analysis_guard_update() from public, outfoot_worker;
create trigger care_analysis_guard_update before update on public.care_analysis_runs
  for each row execute function public.care_analysis_guard_update();
