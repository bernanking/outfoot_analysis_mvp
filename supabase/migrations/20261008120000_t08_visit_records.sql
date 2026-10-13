-- T08: 직원 원답 조회·방문 상담 개정. 기존 제출·환자 선택 유형·이전 방문값을 바꾸지 않고 snapshot을 추가합니다.
-- 소유자의 합성 검사 정리를 제외하면 삭제 권한을 열지 않습니다. 원격 변경·기존 seed 변경은 없습니다.

create table public.visit_records (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  consultation_id uuid not null,
  submission_id uuid not null references public.questionnaire_submissions (id),
  definition_version text not null check (definition_version ~ '^[A-Za-z0-9._-]{1,64}$'),
  version integer not null check (version > 0),
  completion_state text not null check (completion_state in ('DRAFT', 'COMPLETE')),
  confirmed_types text[] not null check (confirmed_types in (
    array['NAIL'], array['PAIN_INSOLE'], array['NAIL', 'PAIN_INSOLE'], array['PAIN_INSOLE', 'NAIL']
  )),
  fields jsonb not null check (jsonb_typeof(fields) = 'object'),
  additional_answers jsonb not null check (jsonb_typeof(additional_answers) = 'object'),
  confirmations jsonb not null check (jsonb_typeof(confirmations) = 'object'),
  recorded_by uuid not null,
  created_at timestamptz not null default now(),
  foreign key (organization_id, consultation_id) references public.consultations (organization_id, id),
  foreign key (organization_id, recorded_by) references public.app_users (organization_id, id),
  unique (consultation_id, version)
);
create index visit_records_org_consultation_version_idx on public.visit_records (organization_id, consultation_id, version desc);

-- API가 먼저 검증하고, DB는 기관·제출·기록자·상태·연속 개정을 다시 제한합니다.
-- 상담 행 잠금은 동시 append를 직렬화합니다. 요청자 직원 행은 API가 상담보다 먼저 잠급니다.
-- 여기서 직원을 뒤늦게 잠그면 계정관리의 직원 ID 순 잠금과 교착할 수 있어 직원 조회에는 잠금을 더하지 않습니다.
create function public.visit_records_check_insert()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  consultation record;
  latest_version integer;
begin
  select c.practitioner_id, c.status, c.deleted_at into consultation
  from public.consultations c
  where c.organization_id = new.organization_id and c.id = new.consultation_id
  for update of c;
  if not found or consultation.deleted_at is not null or consultation.status not in ('QUESTIONNAIRE', 'IN_VISIT') then
    raise exception 'consultation is not open for visit records' using errcode = '23514';
  end if;
  if not exists (
    select 1 from public.app_users u join public.organizations o on o.id = u.organization_id
    where u.organization_id = new.organization_id and u.id = new.recorded_by and u.status = 'ACTIVE' and o.status = 'ACTIVE'
      and (u.role = 'ADMIN' or (u.role = 'PRACTITIONER' and u.id = consultation.practitioner_id))
  ) then
    raise exception 'visit recorder is not allowed' using errcode = '23514';
  end if;
  if not exists (
    select 1 from public.questionnaire_submissions s
    where s.id = new.submission_id and s.organization_id = new.organization_id and s.consultation_id = new.consultation_id
      and s.definition_version = new.definition_version
  ) then
    raise exception 'visit has no matching questionnaire submission' using errcode = '23514';
  end if;
  -- 환자 원선택은 확인 유형에 반드시 포함합니다. 기존 concern 행은 건드리지 않습니다.
  if exists (
    select 1 from public.consultation_concern_types t
    where t.organization_id = new.organization_id and t.consultation_id = new.consultation_id and t.source = 'PATIENT_SELECTED'
      and not (t.concern_type = any(new.confirmed_types))
  ) then
    raise exception 'visit cannot remove patient concern types' using errcode = '23514';
  end if;
  select coalesce(max(v.version), 0) into latest_version from public.visit_records v
    where v.organization_id = new.organization_id and v.consultation_id = new.consultation_id;
  if new.version <> latest_version + 1 then
    raise exception 'visit revision must append the next version' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke execute on function public.visit_records_check_insert() from public, anon, authenticated, service_role;
create trigger visit_records_check_insert before insert on public.visit_records
  for each row execute function public.visit_records_check_insert();

create function public.visit_records_immutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'visit records are immutable' using errcode = '23514';
end;
$$;
revoke execute on function public.visit_records_immutable() from public, anon, authenticated, service_role;
create trigger visit_records_no_update before update on public.visit_records
  for each row execute function public.visit_records_immutable();

-- 첫 snapshot을 같은 트랜잭션에서 저장한 뒤에만 방문 단계로 전이합니다.
-- 분석검토·최종확정 및 final_decision은 T10~T15의 절차 전까지 계속 차단합니다.
create or replace function public.consultations_check_transition()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status is distinct from old.status then
    if old.status = 'INTAKE' and new.status = 'QUESTIONNAIRE' then
      null;
    elsif old.status = 'QUESTIONNAIRE' and new.status = 'IN_VISIT'
      and old.deleted_at is null and new.deleted_at is null
      and exists (select 1 from public.questionnaire_submissions s where s.organization_id = old.organization_id and s.consultation_id = old.id)
      and exists (select 1 from public.visit_records v where v.organization_id = old.organization_id and v.consultation_id = old.id)
    then
      null;
    else
      raise exception 'consultation status transition is not allowed' using errcode = '23514';
    end if;
  end if;
  if new.final_decision is distinct from old.final_decision then
    raise exception 'consultation final decision is set only by finalization' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke execute on function public.consultations_check_transition() from public, anon, authenticated, service_role;

-- RLS는 서버 역할 조회·추가만 허용합니다. API가 요청자 기관을 검사하고 각 SQL에도 기관 조건을 넣습니다.
alter table public.visit_records enable row level security;
revoke all on table public.visit_records from public, anon, authenticated, service_role;
grant select (id, organization_id, consultation_id, submission_id, definition_version, version, completion_state,
  confirmed_types, fields, additional_answers, confirmations, recorded_by, created_at) on table public.visit_records to outfoot_api;
grant insert (organization_id, consultation_id, submission_id, definition_version, version, completion_state,
  confirmed_types, fields, additional_answers, confirmations, recorded_by) on table public.visit_records to outfoot_api;
create policy visit_records_select_for_api on public.visit_records for select to outfoot_api using (true);
create policy visit_records_insert_for_api on public.visit_records for insert to outfoot_api with check (true);
-- 직원용 adapter만 원답을 읽습니다. 공개 questionnaire 응답 DTO·SELECT에는 원답을 추가하지 않습니다.
grant select (answers) on table public.questionnaire_submissions to outfoot_api;

-- 감사는 snapshot 개정·완료 상태·변경 필드 ID만 기록합니다. 원답·확인값·관찰 내용은 metadata에 넣지 않습니다.
alter table public.audit_logs drop constraint audit_logs_action_check;
alter table public.audit_logs add constraint audit_logs_action_check check (action in (
  'USER_CREATED', 'USER_DEACTIVATED', 'USER_REACTIVATED', 'USER_ROLE_CHANGED', 'USER_PASSWORD_RESET', 'USER_PROVISIONING_CANCELLED',
  'PATIENT_CREATED', 'PATIENT_UPDATED',
  'CONSULTATION_CREATED', 'CONSULTATION_REASSIGNED', 'QUESTIONNAIRE_LINK_ISSUED', 'QUESTIONNAIRE_LINK_REVOKED',
  'QUESTIONNAIRE_SUBMITTED', 'VISIT_SAVED'
));
alter table public.audit_logs drop constraint audit_logs_metadata_check;
alter table public.audit_logs add constraint audit_logs_metadata_check check (
  jsonb_typeof(metadata) = 'object'
  and not (metadata ?| array[
    'password', 'temporaryPassword', 'token', 'accessToken', 'refreshToken', 'secret', 'apiKey',
    'name', 'patientName', 'phone', 'phoneNumber',
    'tokenHash', 'questionnaireToken', 'link', 'linkUrl', 'url',
    'answers', 'answer'
  ])
  -- T05 PATIENT_UPDATED의 fields(변경 항목 이름)는 기존대로 허용합니다.
  -- 방문 작업에만 명시적 키 목록을 적용해 새 payload·확인 내용이 감사로 유입되지 않게 합니다.
  and (action <> 'VISIT_SAVED' or (
    metadata ?& array['revision', 'completionState', 'fieldIds']
    and (metadata - array['revision', 'completionState', 'fieldIds']) = '{}'::jsonb
    and jsonb_typeof(metadata -> 'revision') = 'string'
    and (metadata ->> 'revision') ~ '^[1-9][0-9]*$'
    and jsonb_typeof(metadata -> 'completionState') = 'string'
    and (metadata ->> 'completionState') in ('DRAFT', 'COMPLETE')
    and jsonb_typeof(metadata -> 'fieldIds') = 'string'
    and (metadata ->> 'fieldIds') ~ '^([A-Z][A-Z0-9_]*(,[A-Z][A-Z0-9_]*)*)?$'
  ))
);
