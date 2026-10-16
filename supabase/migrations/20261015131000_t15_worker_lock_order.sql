-- T15: every worker mutation acquires consultation before job. No lock spans provider calls.

create or replace function public.claim_footprint_job() returns jsonb language plpgsql security definer set search_path = '' as $$
declare j public.footprint_jobs; n integer;
begin
  for n in 1..10 loop
    select q.* into j from public.footprint_jobs q join public.consultations c on c.id=q.consultation_id
      where (q.status='QUEUED' and q.run_after<=clock_timestamp()) or (q.status='RUNNING' and q.locked_until<=clock_timestamp())
      order by q.run_after,q.created_at,q.id for update of c skip locked limit 1;
    if not found then return null; end if;
    select * into j from public.footprint_jobs where id=j.id and ((status='QUEUED' and run_after<=clock_timestamp())
      or (status='RUNNING' and locked_until<=clock_timestamp())) for update skip locked;
    if not found then return null; end if;
    if j.status = 'RUNNING' then
      if j.dispatch_state = 'SENDING' or j.attempt >= j.max_attempts then
        update public.footprint_jobs set status = case when j.dispatch_state = 'SENDING' then 'OUTCOME_UNKNOWN' else 'FAILED' end,
          error_code = case when j.dispatch_state = 'SENDING' then 'OUTCOME_UNKNOWN' else 'MAX_ATTEMPTS' end,
          finished_at = clock_timestamp(), lock_token = null, locked_until = null where id = j.id;
      else
        update public.footprint_jobs set status = 'QUEUED', error_code = 'PRE_DISPATCH_TRANSIENT', lock_token = null, locked_until = null,
          run_after = clock_timestamp() + case when j.attempt = 1 then interval '60 seconds' else interval '300 seconds' end where id = j.id;
      end if;
    else
      update public.footprint_jobs set status = 'RUNNING', attempt = attempt + 1, error_code = null,
        lock_token = gen_random_uuid(), locked_until = clock_timestamp() + interval '120 seconds'
        where id = j.id returning * into j;
      return to_jsonb(j);
    end if;
  end loop;
  return null;
end $$;

create or replace function public.finish_footprint_job(job uuid, token uuid, output jsonb, failure text) returns boolean language plpgsql security definer set search_path = '' as $$
declare j public.footprint_jobs; final_status text;
begin
  perform 1 from public.consultations where id=(select consultation_id from public.footprint_jobs where id=job) for update;
  select * into j from public.footprint_jobs where id = job and status = 'RUNNING' and lock_token = token and locked_until > clock_timestamp() for update;
  if not found then return false; end if;
  if output is not null then
    if output->>'inputSnapshotHash' is distinct from j.input_hash or output->'provenance' is distinct from j.provenance
      or output->>'schemaVersion' is distinct from 'footprint-result-v1'
      or (j.provenance->>'kind' = 'MOCK' and j.dispatch_state <> 'SENDING')
      or output->>'status' not in ('SUCCEEDED','FAILED','NOT_CONFIGURED','OUTCOME_UNKNOWN')
      or output->'error'->>'code' is distinct from failure then raise exception 'footprint result mismatch' using errcode = '23514'; end if;
    final_status := output->>'status';
  else
    if failure is null then raise exception 'footprint failure missing' using errcode = '23514'; end if;
    final_status := case when failure = 'OUTCOME_UNKNOWN' then 'OUTCOME_UNKNOWN' else 'FAILED' end;
  end if;
  update public.footprint_jobs set status = final_status, result = output, error_code = failure,
    dispatch_state = case when output is null then dispatch_state else 'RESPONSE_STORED' end,
    finished_at = clock_timestamp(), lock_token = null, locked_until = null
    where id = job and lock_token = token and locked_until > clock_timestamp();
  return found;
end $$;

create or replace function public.retry_footprint_before_dispatch(job uuid, token uuid) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.consultations where id=(select consultation_id from public.footprint_jobs where id=job) for update;
  update public.footprint_jobs set
    status = case when attempt >= max_attempts then 'FAILED' else 'QUEUED' end,
    error_code = case when attempt >= max_attempts then 'MAX_ATTEMPTS' else 'PRE_DISPATCH_TRANSIENT' end,
    finished_at = case when attempt >= max_attempts then clock_timestamp() else null end,
    run_after = clock_timestamp() + case when attempt = 1 then interval '60 seconds' else interval '300 seconds' end,
    lock_token = null, locked_until = null
    where id = job and lock_token = token and status = 'RUNNING' and locked_until > clock_timestamp() and dispatch_state = 'NOT_SENT';
  return found;
end $$;

create or replace function public.claim_ai_job() returns jsonb language plpgsql security definer set search_path = '' as $$
declare j public.ai_jobs; n integer;
begin
  for n in 1..10 loop
    select q.* into j from public.ai_jobs q join public.consultations c on c.id=q.consultation_id
      where (q.status='QUEUED' and q.run_after<=clock_timestamp()) or (q.status='RUNNING' and q.locked_until<=clock_timestamp())
      order by q.run_after,q.created_at,q.id for update of c skip locked limit 1;
    if not found then return null; end if;
    select * into j from public.ai_jobs where id=j.id and ((status='QUEUED' and run_after<=clock_timestamp())
      or (status='RUNNING' and locked_until<=clock_timestamp())) for update skip locked;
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

create or replace function public.finish_ai_job(job uuid, token uuid, output jsonb, failure text, raw_response text, parsed_response jsonb) returns boolean language plpgsql security definer set search_path = '' as $$
declare j public.ai_jobs; final_status text;
begin
  perform 1 from public.consultations where id=(select consultation_id from public.ai_jobs where id=job) for update;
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
  update public.ai_jobs set status = final_status, result = output, error_code = failure,
    dispatch_state = case when output is null then dispatch_state else 'RESPONSE_STORED' end,
    finished_at = clock_timestamp(), lock_token = null, locked_until = null
    where id = job and lock_token = token and locked_until > clock_timestamp();
  if not found then return false; end if;
  if raw_response is not null then
    if output is null or j.dispatch_state <> 'SENDING' or octet_length(raw_response) > 65536 then raise exception 'ai raw response invalid' using errcode = '23514'; end if;
    insert into public.ai_job_responses(job_id,organization_id,consultation_id,raw_response,parsed_response,validation)
      values(j.id,j.organization_id,j.consultation_id,raw_response,parsed_response,output->'validation');
  elsif parsed_response is not null then raise exception 'ai parsed without raw' using errcode = '23514'; end if;
  return true;
end $$;

create or replace function public.retry_ai_before_dispatch(job uuid, token uuid) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.consultations where id=(select consultation_id from public.ai_jobs where id=job) for update;
  update public.ai_jobs set
    status = case when attempt >= max_attempts then 'FAILED' else 'QUEUED' end,
    error_code = case when attempt >= max_attempts then 'MAX_ATTEMPTS' else 'PRE_DISPATCH_TRANSIENT' end,
    finished_at = case when attempt >= max_attempts then clock_timestamp() else null end,
    run_after = clock_timestamp() + case when attempt = 1 then interval '60 seconds' else interval '300 seconds' end,
    lock_token = null, locked_until = null
    where id = job and lock_token = token and status = 'RUNNING' and locked_until > clock_timestamp() and dispatch_state = 'NOT_SENT';
  return found;
end $$;
