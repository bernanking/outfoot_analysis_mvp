-- M03A alternative ONLY. Reviewed Better Auth additionalFields-compatible columns.
-- Original generated-auth.sql and experiment.sql remain unchanged in the ledger.
alter table poc_auth.session add column "pocEventId" text;
alter table poc_auth.session add column "pocOccurredAt" timestamptz;
alter table poc_auth.session add constraint poc_session_event_pair check(("pocEventId" is null)=("pocOccurredAt" is null));
create function poc_audit.session_issued() returns trigger language plpgsql security definer set search_path=pg_catalog as $$
begin
 if new."pocEventId" is not null then
  perform poc_audit.append_event('M03A_AUTH',new."pocEventId"::uuid,new."pocOccurredAt",'LOGIN_SUCCEEDED',new."userId");
 end if;
 return new;
end$$;
revoke all on function poc_audit.session_issued() from public;
create trigger poc_session_issued after insert on poc_auth.session for each row execute function poc_audit.session_issued();
