-- M05: close the organization-disable/dispatch race without holding locks across provider calls.
-- Existing token, lease, approval, deletion and dispatch semantics are preserved.
create or replace function public.dispatch_footprint_job(job uuid, token uuid) returns boolean language plpgsql security definer set search_path = '' as $$
declare j public.footprint_jobs; c public.consultations; u public.app_users;
begin
  select * into j from public.footprint_jobs where id = job;
  if not found then return false; end if;
  select * into u from public.app_users where id = j.requested_by and organization_id = j.organization_id for share;
  -- Staff -> organization/patient identity -> consultation -> job; same order as finalization.
  perform public.lock_final_identity(j.organization_id,j.consultation_id);
  select * into c from public.consultations where id = j.consultation_id and organization_id = j.organization_id for update;
  select * into j from public.footprint_jobs where id = job and status = 'RUNNING' and lock_token = token
    and locked_until > clock_timestamp() and dispatch_state = 'NOT_SENT' for update;
  if not found then return false; end if;
  if u.id is null or c.id is null or u.status <> 'ACTIVE' or c.deleted_at is not null or c.status = 'FINALIZED'
    or (u.role <> 'ADMIN' and u.id <> c.practitioner_id)
    or not exists(select 1 from public.organizations where id = j.organization_id and status = 'ACTIVE') then
    update public.footprint_jobs set status = 'FAILED', error_code = 'ACCESS_REVOKED', finished_at = clock_timestamp(), lock_token = null, locked_until = null where id = job;
    return false;
  end if;
  if j.provenance->>'kind' = 'MOCK' and not exists(select 1 from public.footprint_synthetic_approvals where consultation_id = j.consultation_id
    and organization_id = j.organization_id and version = j.input_version and scenario = j.provenance->>'fixtureId') then
    update public.footprint_jobs set status = 'FAILED', error_code = 'CONFIG_BLOCKED', finished_at = clock_timestamp(), lock_token = null, locked_until = null where id = job;
    return false;
  end if;
  if j.provenance->>'kind' = 'MOCK' then
    update public.footprint_jobs set dispatch_state = 'SENDING', dispatched_at = clock_timestamp()
      where id = job and lock_token = token and locked_until > clock_timestamp();
    return found;
  end if;
  return j.locked_until > clock_timestamp();
end $$;

create or replace function public.dispatch_ai_job(job uuid, token uuid) returns boolean language plpgsql security definer set search_path = '' as $$
declare j public.ai_jobs; c public.consultations; u public.app_users;
begin
  select * into j from public.ai_jobs where id = job;
  if not found then return false; end if;
  select * into u from public.app_users where id = j.requested_by and organization_id = j.organization_id for share;
  -- Staff -> organization/patient identity -> consultation -> job; same order as finalization.
  perform public.lock_final_identity(j.organization_id,j.consultation_id);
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
