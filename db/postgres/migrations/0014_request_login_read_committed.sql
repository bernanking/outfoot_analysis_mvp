-- The immutable PENDING row is not updated by finalization. Older RR snapshots
-- cannot see REJECTED reliably; reject unsupported isolation before legacy or
-- request-aware issuance. Preserve 0013 and its existing trigger/OID contract.
create or replace function staff_auth_audit.request_login_gate() returns trigger
language plpgsql security definer set search_path=pg_catalog as $$
declare pending staff_auth_audit.request_login_journal;
begin
 if current_setting('transaction_isolation') <> 'read committed' then
  raise exception 'AUTH_ISOLATION_UNSUPPORTED' using errcode='25000';
 end if;
 select * into pending from staff_auth_audit.request_login_journal
  where event_id=new."auditEventId"::uuid and stage='PENDING' for share;
 if found then
  if pending.auth_id is distinct from new."userId" or exists(
   select 1 from staff_auth_audit.request_login_journal where event_id=pending.event_id and stage in ('APPROVED','REJECTED')) then
   raise exception 'AUTH_REJECTED' using errcode='42501';end if;
 end if;
 return new;
end$$;
revoke all on function staff_auth_audit.request_login_gate() from public,outfoot_api,outfoot_auth,outfoot_auth_collector,outfoot_archive_importer;
