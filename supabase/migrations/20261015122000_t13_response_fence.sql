-- T13 review: keep column grants and reject late raw storage with the same result CAS.
revoke select on public.ai_job_events, public.ai_synthetic_approvals from outfoot_api;
grant select(sequence,organization_id,consultation_id,job_id,attempt,event,status,error_code,occurred_at) on public.ai_job_events to outfoot_api;
grant select(organization_id,consultation_id,version,scenario) on public.ai_synthetic_approvals to outfoot_api;
create or replace function public.finish_ai_job(job uuid, token uuid, output jsonb, failure text, raw_response text, parsed_response jsonb) returns boolean language plpgsql security definer set search_path = '' as $$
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
