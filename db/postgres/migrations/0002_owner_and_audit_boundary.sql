-- M02A/P72: owner is a dedicated NOLOGIN role, never a runtime login.
-- Bootstrap default privileges deny PUBLIC before the baseline creates functions.
-- Keep immutable audit contents even if a later migration accidentally grants UPDATE.
create trigger audit_logs_no_update before update on public.audit_logs
  for each row execute function public.media_records_immutable();

revoke all on schema public from public;
revoke all on all tables in schema public from public;
revoke all on all sequences in schema public from public;
revoke execute on all functions in schema public from public;
alter default privileges revoke execute on functions from public;
alter default privileges revoke all on tables from public;
alter default privileges revoke all on sequences from public;

-- No Auth schema, collector, fake success response or runtime Auth grants.
-- outfoot_api/outfoot_worker are NOLOGIN SQL capability roles only.
-- Their HTTP/session boundary and Worker executable are M03/M05 responsibilities.
