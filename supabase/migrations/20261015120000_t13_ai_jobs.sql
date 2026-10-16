-- T13 제안: 업무 API는 생성/읽기, 실행기는 제한된 함수만 호출합니다.
do $$ begin
  if not exists(select 1 from pg_roles where rolname = 'outfoot_worker') then create role outfoot_worker nologin noinherit; end if;
end $$;
grant outfoot_worker to postgres;
grant usage on schema public to outfoot_worker;

-- 운영자가 합성 자료임을 확인한 상담 개정만 등록. API·직원·실행기에 쓰기 권한 없음.
create table public.ai_synthetic_approvals (
  organization_id uuid not null, consultation_id uuid not null, version integer not null check(version > 0),
  scenario text not null check(scenario in ('SUCCESS','INPUT_INCOMPLETE','NOT_CONFIGURED','FAILED','REFUSED','INVALID_STRUCTURE','INVALID_EVIDENCE','OUTCOME_UNKNOWN','INJECTION')),
  created_at timestamptz not null default clock_timestamp(),
  primary key (consultation_id, version),
  foreign key (organization_id, consultation_id) references public.consultations(organization_id, id)
);
create table public.ai_jobs (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null, consultation_id uuid not null,
  requested_by uuid not null, idempotency_key uuid not null, request_payload jsonb not null,
  input_version integer not null check(input_version > 0), input_snapshot jsonb not null,
  input_hash text not null check(input_hash ~ '^[a-f0-9]{64}$'), provenance jsonb not null,
  status text not null default 'QUEUED' check(status in ('QUEUED','RUNNING','SUCCEEDED','FAILED','NOT_CONFIGURED','OUTCOME_UNKNOWN')),
  attempt integer not null default 0 check(attempt between 0 and 3), max_attempts integer not null default 3 check(max_attempts = 3),
  run_after timestamptz not null default clock_timestamp(), locked_until timestamptz, lock_token uuid,
  dispatch_state text not null default 'NOT_SENT' check(dispatch_state in ('NOT_SENT','SENDING','RESPONSE_STORED')), dispatched_at timestamptz,
  retry_of uuid, retry_acknowledged_at timestamptz,
  error_code text check(error_code in ('INPUT_INCOMPLETE','PROVIDER_FAILED','PROVIDER_OUTPUT_INVALID','PROVIDER_NOT_CONFIGURED',
    'OUTCOME_UNKNOWN','ACCESS_REVOKED','MAX_ATTEMPTS','CONFIG_BLOCKED','PRE_DISPATCH_TRANSIENT','SAFETY_REFUSAL')),
  result jsonb, created_at timestamptz not null default clock_timestamp(), finished_at timestamptz,
  unique(organization_id, consultation_id, id), unique(organization_id, consultation_id, idempotency_key),
  foreign key (organization_id, consultation_id) references public.consultations(organization_id, id),
  foreign key (organization_id, requested_by) references public.app_users(organization_id, id),
  foreign key (organization_id, consultation_id, retry_of) references public.ai_jobs(organization_id, consultation_id, id),
  check((retry_of is null) = (retry_acknowledged_at is null)),
  check((status = 'RUNNING') = (lock_token is not null and locked_until is not null)),
  check((status in ('QUEUED','RUNNING')) = (finished_at is null)),
  check(status not in ('SUCCEEDED','NOT_CONFIGURED') or result is not null),
  check(status not in ('QUEUED','RUNNING') or result is null),
  check(status <> 'SUCCEEDED' or error_code is null),
  check(status not in ('FAILED','NOT_CONFIGURED','OUTCOME_UNKNOWN') or error_code is not null),
  check(jsonb_typeof(input_snapshot) = 'object' and jsonb_typeof(provenance) = 'object'),
  check(result is null or (result->>'status' = status and result->>'inputSnapshotHash' = input_hash and result->'provenance' = provenance))
);
create unique index ai_jobs_one_active on public.ai_jobs(consultation_id) where status in ('QUEUED','RUNNING');
create index ai_jobs_due on public.ai_jobs(run_after, created_at) where status in ('QUEUED','RUNNING');
create table public.ai_job_events (
  sequence bigint generated always as identity primary key,
  organization_id uuid not null, consultation_id uuid not null, job_id uuid not null,
  attempt integer not null, event text not null check(event in ('CREATED','CLAIMED','DISPATCHED','RECOVERED','RETRY_SCHEDULED','FINISHED')),
  status text not null, error_code text, occurred_at timestamptz not null default clock_timestamp(),
  foreign key (organization_id, consultation_id, job_id) references public.ai_jobs(organization_id, consultation_id, id)
);

alter table public.ai_jobs enable row level security;
alter table public.ai_job_events enable row level security;
alter table public.ai_synthetic_approvals enable row level security;
revoke all on public.ai_jobs, public.ai_job_events, public.ai_synthetic_approvals from public, anon, authenticated, service_role;
grant select on public.ai_job_events, public.ai_synthetic_approvals to outfoot_api;
grant select(id,organization_id,consultation_id,requested_by,idempotency_key,request_payload,input_version,input_snapshot,input_hash,provenance,status,attempt,max_attempts,run_after,dispatch_state,retry_of,retry_acknowledged_at,error_code,result,created_at,finished_at) on public.ai_jobs to outfoot_api;
grant insert(organization_id, consultation_id, requested_by, idempotency_key, request_payload, input_version, input_snapshot, input_hash, provenance, retry_of, retry_acknowledged_at)
  on public.ai_jobs to outfoot_api;
create policy ai_jobs_api_read on public.ai_jobs for select to outfoot_api using(true);
create policy ai_jobs_api_insert on public.ai_jobs for insert to outfoot_api with check(true);
create policy ai_events_api_read on public.ai_job_events for select to outfoot_api using(true);
create policy ai_approvals_api_read on public.ai_synthetic_approvals for select to outfoot_api using(true);

create function public.ai_job_guard() returns trigger language plpgsql security definer set search_path = '' as $$
declare c public.consultations; u public.app_users;
begin
  if tg_op = 'INSERT' then
    select * into c from public.consultations where id = new.consultation_id and organization_id = new.organization_id;
    select * into u from public.app_users where id = new.requested_by and organization_id = new.organization_id;
    if c.id is null or u.id is null or c.deleted_at is not null or c.status = 'FINALIZED' or c.version <> new.input_version
      or u.status <> 'ACTIVE' or (u.role <> 'ADMIN' and u.id <> c.practitioner_id)
      or not exists(select 1 from public.organizations where id = new.organization_id and status = 'ACTIVE') then
      raise exception 'ai job access' using errcode = '23514';
    end if;
    if new.input_snapshot->>'organizationId' is distinct from new.organization_id::text
      or new.input_snapshot->>'consultationId' is distinct from new.consultation_id::text
      or new.input_snapshot->>'consultationVersion' is distinct from new.input_version::text
      or new.input_snapshot->>'schemaVersion' is distinct from 'ai-input-v1'
      or new.input_snapshot->>'mode' is distinct from 'SUMMARY_ONLY'
      or new.request_payload->>'mode' is distinct from 'SUMMARY_ONLY'
      or octet_length(new.input_snapshot::text) > 524288
      or new.request_payload->>'version' is distinct from new.input_version::text
      or new.request_payload->>'idempotencyKey' is distinct from new.idempotency_key::text then
      raise exception 'ai input reference' using errcode = '23514';
    end if;
    if new.provenance->>'kind' = 'MOCK' then
      if new.input_snapshot->>'dataOrigin' is distinct from 'SYNTHETIC' or not exists(
        select 1 from public.ai_synthetic_approvals a where a.consultation_id = c.id and a.organization_id = c.organization_id
          and a.version = c.version and a.scenario = new.provenance->>'fixtureId'
      ) then raise exception 'ai mock approval' using errcode = '23514'; end if;
    elsif new.provenance->>'kind' is distinct from 'NONE' then raise exception 'ai provider unavailable' using errcode = '23514'; end if;
    if new.retry_of is not null and not exists(select 1 from public.ai_jobs p where p.id = new.retry_of
      and p.organization_id = new.organization_id and p.consultation_id = new.consultation_id and p.status in ('FAILED','OUTCOME_UNKNOWN')) then
      raise exception 'ai retry parent' using errcode = '23514';
    end if;
    if new.status <> 'QUEUED' or new.attempt <> 0 or new.result is not null or new.dispatch_state <> 'NOT_SENT' then
      raise exception 'ai initial state' using errcode = '23514';
    end if;
  else
    if row(new.id,new.organization_id,new.consultation_id,new.requested_by,new.idempotency_key,new.request_payload,new.input_version,new.input_snapshot,new.input_hash,new.provenance,new.retry_of,new.retry_acknowledged_at,new.created_at,new.max_attempts)
      is distinct from row(old.id,old.organization_id,old.consultation_id,old.requested_by,old.idempotency_key,old.request_payload,old.input_version,old.input_snapshot,old.input_hash,old.provenance,old.retry_of,old.retry_acknowledged_at,old.created_at,old.max_attempts)
      or old.status not in ('QUEUED','RUNNING') then raise exception 'ai immutable original' using errcode = '23514'; end if;
  end if;
  return new;
end $$;
create trigger ai_jobs_guard before insert or update on public.ai_jobs for each row execute function public.ai_job_guard();

create function public.ai_job_event() returns trigger language plpgsql security definer set search_path = '' as $$
declare kind text;
begin
  kind := case when tg_op = 'INSERT' then 'CREATED'
    when new.status not in ('QUEUED','RUNNING') then 'FINISHED'
    when new.attempt > old.attempt then 'CLAIMED'
    when new.dispatch_state = 'SENDING' and old.dispatch_state = 'NOT_SENT' then 'DISPATCHED'
    when new.status = 'QUEUED' and old.locked_until <= clock_timestamp() then 'RECOVERED'
    when new.status = 'QUEUED' then 'RETRY_SCHEDULED' else null end;
  if kind is not null then
    insert into public.ai_job_events(organization_id,consultation_id,job_id,attempt,event,status,error_code)
      values(new.organization_id,new.consultation_id,new.id,new.attempt,kind,new.status,new.error_code);
  end if;
  return new;
end $$;
create trigger ai_jobs_event after insert or update on public.ai_jobs for each row execute function public.ai_job_event();
create trigger ai_events_immutable before update on public.ai_job_events for each row execute function public.media_records_immutable();


-- Raw provider responses are never selected by the staff API or worker role.
create table public.ai_job_responses (
  job_id uuid primary key, organization_id uuid not null, consultation_id uuid not null,
  raw_response text not null check(octet_length(raw_response) <= 65536), parsed_response jsonb,
  validation jsonb not null, created_at timestamptz not null default clock_timestamp(),
  foreign key(organization_id,consultation_id,job_id) references public.ai_jobs(organization_id,consultation_id,id)
);
alter table public.ai_job_responses enable row level security;
revoke all on public.ai_job_responses from public,anon,authenticated,service_role,outfoot_api,outfoot_worker;
create trigger ai_responses_immutable before update on public.ai_job_responses for each row execute function public.media_records_immutable();

create function public.claim_ai_job() returns jsonb language plpgsql security definer set search_path = '' as $$
declare j public.ai_jobs; n integer;
begin
  for n in 1..10 loop
    select * into j from public.ai_jobs where (status = 'QUEUED' and run_after <= clock_timestamp())
      or (status = 'RUNNING' and locked_until <= clock_timestamp()) order by run_after, created_at, id for update skip locked limit 1;
    if not found then return null; end if;
    if j.status = 'RUNNING' then
      if j.dispatch_state = 'SENDING' or j.attempt >= j.max_attempts then
        update public.ai_jobs set status = case when j.dispatch_state = 'SENDING' then 'OUTCOME_UNKNOWN' else 'FAILED' end,
          error_code = case when j.dispatch_state = 'SENDING' then 'OUTCOME_UNKNOWN' else 'MAX_ATTEMPTS' end,
          finished_at = clock_timestamp(), lock_token = null, locked_until = null where id = j.id;
      else
        update public.ai_jobs set status = 'QUEUED', error_code = 'PRE_DISPATCH_TRANSIENT', lock_token = null, locked_until = null,
          run_after = clock_timestamp() + case when j.attempt = 1 then interval '60 seconds' else interval '300 seconds' end where id = j.id;
      end if;
    else
      update public.ai_jobs set status = 'RUNNING', attempt = attempt + 1, error_code = null,
        lock_token = gen_random_uuid(), locked_until = clock_timestamp() + interval '120 seconds'
        where id = j.id returning * into j;
      return to_jsonb(j);
    end if;
  end loop;
  return null;
end $$;

-- 권한 행을 먼저 잠근 후 상담→작업. 선점 함수는 작업만 잠그며 직원 잠금을 기다리지 않습니다.
create function public.dispatch_ai_job(job uuid, token uuid) returns boolean language plpgsql security definer set search_path = '' as $$
declare j public.ai_jobs; c public.consultations; u public.app_users;
begin
  select * into j from public.ai_jobs where id = job;
  if not found then return false; end if;
  select * into u from public.app_users where id = j.requested_by and organization_id = j.organization_id for share;
  select * into c from public.consultations where id = j.consultation_id and organization_id = j.organization_id for update;
  select * into j from public.ai_jobs where id = job and status = 'RUNNING' and lock_token = token
    and locked_until > clock_timestamp() and dispatch_state = 'NOT_SENT' for update;
  if not found then return false; end if;
  if u.id is null or c.id is null or u.status <> 'ACTIVE' or c.deleted_at is not null or c.status = 'FINALIZED'
    or (u.role <> 'ADMIN' and u.id <> c.practitioner_id)
    or not exists(select 1 from public.organizations where id = j.organization_id and status = 'ACTIVE') then
    update public.ai_jobs set status = 'FAILED', error_code = 'ACCESS_REVOKED', finished_at = clock_timestamp(), lock_token = null, locked_until = null where id = job;
    return false;
  end if;
  if j.provenance->>'kind' = 'MOCK' and not exists(select 1 from public.ai_synthetic_approvals where consultation_id = j.consultation_id
    and organization_id = j.organization_id and version = j.input_version and scenario = j.provenance->>'fixtureId') then
    update public.ai_jobs set status = 'FAILED', error_code = 'CONFIG_BLOCKED', finished_at = clock_timestamp(), lock_token = null, locked_until = null where id = job;
    return false;
  end if;
  if j.provenance->>'kind' = 'MOCK' then
    update public.ai_jobs set dispatch_state = 'SENDING', dispatched_at = clock_timestamp()
      where id = job and lock_token = token and locked_until > clock_timestamp();
    return found;
  end if;
  return j.locked_until > clock_timestamp();
end $$;

create function public.finish_ai_job(job uuid, token uuid, output jsonb, failure text, raw_response text, parsed_response jsonb) returns boolean language plpgsql security definer set search_path = '' as $$
declare j public.ai_jobs; final_status text;
begin
  select * into j from public.ai_jobs where id = job and status = 'RUNNING' and lock_token = token and locked_until > clock_timestamp() for update;
  if not found then return false; end if;
  if output is not null then
    if output->>'inputSnapshotHash' is distinct from j.input_hash or output->'provenance' is distinct from j.provenance
      or output->>'schemaVersion' is distinct from 'ai-result-v1'
      or output->>'mode' is distinct from 'SUMMARY_ONLY'
      or output->'configuration' is distinct from j.input_snapshot->'configuration'
      or output->>'reviewState' is distinct from 'UNREVIEWED_DRAFT'
      or output->'usage' is distinct from 'null'::jsonb
      or (output->>'status' = 'SUCCEEDED' and (output->'validation'->>'status' is distinct from 'REVIEW_REQUIRED' or jsonb_typeof(output->'draft') is distinct from 'object'))
      or (j.provenance->>'kind' = 'MOCK' and j.dispatch_state <> 'SENDING')
      or output->>'status' not in ('SUCCEEDED','FAILED','NOT_CONFIGURED','OUTCOME_UNKNOWN')
      or output->'error'->>'code' is distinct from failure then raise exception 'ai result mismatch' using errcode = '23514'; end if;
    final_status := output->>'status';
  else
    if failure is null then raise exception 'ai failure missing' using errcode = '23514'; end if;
    final_status := case when failure = 'OUTCOME_UNKNOWN' then 'OUTCOME_UNKNOWN' else 'FAILED' end;
  end if;
  if raw_response is not null then
    if output is null or j.dispatch_state <> 'SENDING' or octet_length(raw_response) > 65536 then raise exception 'ai raw response invalid' using errcode = '23514'; end if;
    insert into public.ai_job_responses(job_id,organization_id,consultation_id,raw_response,parsed_response,validation)
      values(j.id,j.organization_id,j.consultation_id,raw_response,parsed_response,output->'validation');
  elsif parsed_response is not null then raise exception 'ai parsed without raw' using errcode = '23514'; end if;
  update public.ai_jobs set status = final_status, result = output, error_code = failure,
    dispatch_state = case when output is null then dispatch_state else 'RESPONSE_STORED' end,
    finished_at = clock_timestamp(), lock_token = null, locked_until = null
    where id = job and lock_token = token and locked_until > clock_timestamp();
  return found;
end $$;
create function public.retry_ai_before_dispatch(job uuid, token uuid) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update public.ai_jobs set
    status = case when attempt >= max_attempts then 'FAILED' else 'QUEUED' end,
    error_code = case when attempt >= max_attempts then 'MAX_ATTEMPTS' else 'PRE_DISPATCH_TRANSIENT' end,
    finished_at = case when attempt >= max_attempts then clock_timestamp() else null end,
    run_after = clock_timestamp() + case when attempt = 1 then interval '60 seconds' else interval '300 seconds' end,
    lock_token = null, locked_until = null
    where id = job and lock_token = token and status = 'RUNNING' and locked_until > clock_timestamp() and dispatch_state = 'NOT_SENT';
  return found;
end $$;
revoke all on function public.ai_job_guard(), public.ai_job_event(), public.claim_ai_job(), public.dispatch_ai_job(uuid,uuid),
  public.finish_ai_job(uuid,uuid,jsonb,text,text,jsonb), public.retry_ai_before_dispatch(uuid,uuid) from public, anon, authenticated, service_role, outfoot_api;
grant execute on function public.claim_ai_job(), public.dispatch_ai_job(uuid,uuid), public.finish_ai_job(uuid,uuid,jsonb,text,text,jsonb),
  public.retry_ai_before_dispatch(uuid,uuid) to outfoot_worker;

alter table public.audit_logs drop constraint audit_logs_action_check;
alter table public.audit_logs add constraint audit_logs_action_check check(action in (
  'USER_CREATED','USER_DEACTIVATED','USER_REACTIVATED','USER_ROLE_CHANGED','USER_PASSWORD_RESET','USER_PROVISIONING_CANCELLED',
  'PATIENT_CREATED','PATIENT_UPDATED','CONSULTATION_CREATED','CONSULTATION_REASSIGNED','QUESTIONNAIRE_LINK_ISSUED','QUESTIONNAIRE_LINK_REVOKED',
  'QUESTIONNAIRE_SUBMITTED','VISIT_SAVED','MEDIA_RESERVED','MEDIA_COMPLETED','MEDIA_REMOVED','MEDIA_ASSESSED','FOOTPRINT_SLOT_UPDATED',
  'FOOTPRINT_JOB_REQUESTED','FOOTPRINT_JOB_RETRIED','AI_JOB_REQUESTED','AI_JOB_RETRIED'
));
alter table public.audit_logs add constraint ai_job_audit_metadata check(action not in ('AI_JOB_REQUESTED','AI_JOB_RETRIED')
  or (actor_type = 'STAFF' and entity_type = 'CONSULTATION' and metadata ?& array['jobId','inputVersion'] and metadata - array['jobId','inputVersion','retryOf'] = '{}'::jsonb));

revoke all on sequence public.ai_job_events_sequence_seq from public,anon,authenticated,service_role,outfoot_api,outfoot_worker;
