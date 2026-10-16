create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;
create extension if not exists supabase_vault with schema vault;

-- pg_net 큐에는 비밀 키 대신 서명만 기록합니다. nonce는 최초 한 호출만 소비할 수 있습니다.
create table public.footprint_runner_calls (
  nonce uuid primary key, issued_at bigint not null, accepted_at timestamptz not null default clock_timestamp()
);
alter table public.footprint_runner_calls enable row level security;
revoke all on public.footprint_runner_calls from public, anon, authenticated, service_role, outfoot_api, outfoot_worker;
create function public.consume_footprint_invocation(nonce_value uuid, issued bigint) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if issued < extract(epoch from clock_timestamp()) - 90 or issued > extract(epoch from clock_timestamp()) + 5 then return false; end if;
  delete from public.footprint_runner_calls where accepted_at < clock_timestamp() - interval '1 day';
  insert into public.footprint_runner_calls(nonce,issued_at) values(nonce_value,issued) on conflict do nothing;
  return found;
end $$;
revoke all on function public.consume_footprint_invocation(uuid,bigint) from public,anon,authenticated,service_role,outfoot_api;
grant execute on function public.consume_footprint_invocation(uuid,bigint) to outfoot_worker;

create schema if not exists outfoot_private;
revoke all on schema outfoot_private from public,anon,authenticated,service_role,outfoot_api,outfoot_worker;
create function outfoot_private.dispatch_footprint_jobs() returns bigint
language plpgsql security definer set search_path = '' as $$
declare endpoint text; secret_value text; issued text; nonce text; signature text;
begin
  select decrypted_secret into endpoint from vault.decrypted_secrets where name = 'outfoot_footprint_endpoint';
  select decrypted_secret into secret_value from vault.decrypted_secrets where name = 'outfoot_footprint_runner_key';
  if endpoint is null or secret_value is null then return null; end if;
  if secret_value !~ '^[a-f0-9]{64}$' or endpoint !~ '^https?://[^?#]+/functions/v1/api/v1/internal/footprint-jobs/run$' then
    raise exception 'footprint scheduler configuration invalid';
  end if;
  issued := floor(extract(epoch from clock_timestamp()))::bigint::text;
  nonce := gen_random_uuid()::text;
  signature := encode(extensions.hmac(convert_to('footprint-run-v1' || E'\n' || issued || E'\n' || nonce,'UTF8'),decode(secret_value,'hex'),'sha256'),'hex');
  return net.http_post(url := endpoint, headers := jsonb_build_object('Content-Type','application/json',
    'x-outfoot-job-time',issued,'x-outfoot-job-nonce',nonce,'x-outfoot-job-signature',signature), body := '{}'::jsonb, timeout_milliseconds := 10000);
end $$;
revoke all on function outfoot_private.dispatch_footprint_jobs() from public,anon,authenticated,service_role,outfoot_api,outfoot_worker;
-- 설정/로그 검증 전에는 실행하지 않습니다. 로컬 준비 도구와 원격 배포 작업(T18A)이 각각 명시적으로 활성화합니다.
select cron.schedule('outfoot-footprint-worker','* * * * *','select outfoot_private.dispatch_footprint_jobs();');
select cron.alter_job(job_id := jobid, active := false) from cron.job where jobname = 'outfoot-footprint-worker';

revoke all on sequence public.footprint_job_events_sequence_seq from public,anon,authenticated,service_role,outfoot_api,outfoot_worker;
