-- A timed-out INSERT can still commit. Hold the same pending row used by the
-- finalizer until issuance commits, so rejection cannot race ahead of cleanup.
create function staff_auth_audit.request_login_gate() returns trigger
language plpgsql security definer set search_path=pg_catalog as $$
declare pending staff_auth_audit.request_login_journal;
begin
 select * into pending from staff_auth_audit.request_login_journal
  where event_id=new."auditEventId"::uuid and stage='PENDING' for share;
 if found then
  if pending.auth_id is distinct from new."userId" or exists(
   select 1 from staff_auth_audit.request_login_journal where event_id=pending.event_id and stage in ('APPROVED','REJECTED')) then
   raise exception 'AUTH_REJECTED' using errcode='42501';end if;
 end if;
 -- Legacy issuance has no journal row and retains its original behavior.
 -- Existing session_issued checks still enforce account/org/authVersion.
 return new;
end$$;
revoke all on function staff_auth_audit.request_login_gate() from public,outfoot_api,outfoot_auth,outfoot_auth_collector,outfoot_archive_importer;
create trigger request_login_gate before insert on staff_auth.session for each row execute function staff_auth_audit.request_login_gate();
