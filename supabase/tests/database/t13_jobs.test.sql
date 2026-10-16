begin;
create extension if not exists pgtap with schema extensions;
grant usage on schema extensions to outfoot_api, outfoot_worker;
select no_plan();
select has_table('public', 'ai_jobs', 'T13 durable jobs');
select has_table('public', 'ai_job_events', 'T13 append-only history');
select has_function('public', 'claim_ai_job', array[]::text[], 'T13 atomic claim');
select has_function('public', 'dispatch_ai_job', array['uuid','uuid'], 'T13 dispatch fencing');

select ok(not pg_has_role(r,'outfoot_worker','MEMBER'), r || ' cannot assume worker')
  from unnest(array['anon','authenticated','service_role','authenticator','outfoot_api']) r;
select ok(not has_any_column_privilege(r,t,'SELECT,INSERT,UPDATE,REFERENCES'), r || ' cannot access ' || t)
  from unnest(array['anon','authenticated','service_role','outfoot_worker']) r,
    unnest(array['public.ai_jobs','public.ai_job_events','public.ai_synthetic_approvals','public.ai_runner_calls','public.ai_job_responses']) t;
select ok(not has_function_privilege(r,'public.claim_ai_job()','EXECUTE'), r || ' cannot claim')
  from unnest(array['anon','authenticated','service_role','outfoot_api']) r;
select ok(not has_column_privilege('outfoot_api','public.ai_jobs','lock_token','SELECT'), 'API cannot read lease token');
select ok(not has_any_column_privilege('outfoot_api','public.ai_synthetic_approvals','INSERT,UPDATE'), 'API cannot self-approve synthetic data');
select ok(not has_any_column_privilege('outfoot_api','public.ai_jobs','UPDATE'), 'API cannot write results');
select ok(not has_table_privilege(r,'vault.decrypted_secrets','SELECT'), r || ' cannot read runner secret')
  from unnest(array['anon','authenticated','outfoot_api','outfoot_worker']) r;
select ok(not has_schema_privilege(r,'outfoot_private','USAGE'), r || ' cannot call scheduler')
  from unnest(array['anon','authenticated','service_role','outfoot_api','outfoot_worker']) r;

insert into public.organizations(id,name) values('00000000-0000-4000-8000-0000000013a0','T13 pgTAP 합성');
insert into public.app_users(id,organization_id,login_id,display_name,role,status) values
  ('00000000-0000-4000-8000-0000000013a1','00000000-0000-4000-8000-0000000013a0','t13.probe.owner','T13 합성','PRACTITIONER','ACTIVE');
insert into public.patients(id,organization_id,name) values('00000000-0000-4000-8000-0000000013a2','00000000-0000-4000-8000-0000000013a0','T13 합성');
insert into public.consultations(id,organization_id,patient_id,practitioner_id,sequence) values
  ('00000000-0000-4000-8000-0000000013a3','00000000-0000-4000-8000-0000000013a0','00000000-0000-4000-8000-0000000013a2','00000000-0000-4000-8000-0000000013a1',1);
create function pg_temp.t13_insert() returns uuid language plpgsql as $$
declare job uuid; request uuid := gen_random_uuid();
begin
  insert into public.ai_jobs(organization_id,consultation_id,requested_by,idempotency_key,request_payload,input_version,input_snapshot,input_hash,provenance)
  values('00000000-0000-4000-8000-0000000013a0','00000000-0000-4000-8000-0000000013a3','00000000-0000-4000-8000-0000000013a1',request,
    jsonb_build_object('idempotencyKey',request,'version',1,'retryOf',null,'acknowledgeDuplicate',false,'mode','SUMMARY_ONLY'),1,
    '{"schemaVersion":"ai-input-v1","mode":"SUMMARY_ONLY","organizationId":"00000000-0000-4000-8000-0000000013a0","consultationId":"00000000-0000-4000-8000-0000000013a3","consultationVersion":1,"dataOrigin":"UNVERIFIED","submission":null,"visit":null,"feet":{"LEFT":{"state":"NOT_PROVIDED","slotRevision":0,"reason":null,"media":null},"RIGHT":{"state":"NOT_PROVIDED","slotRevision":0,"reason":null,"media":null}}}',
    repeat('a',64),'{"kind":"NONE","provider":"NOT_CONFIGURED","providerVersion":"none-v1"}') returning id into job;
  return job;
end $$;
set local role outfoot_api;
select lives_ok('select pg_temp.t13_insert()', 'API inserts authorized queued job');
select throws_ok('select pg_temp.t13_insert()', '23505', null, 'only one active job per consultation');
select throws_ok('select public.claim_ai_job()', '42501', null, 'API cannot execute worker operation');
select throws_ok('update public.ai_jobs set status=''SUCCEEDED''', '42501', null, 'API cannot fake completed job');
reset role;
select throws_ok($$update public.ai_jobs set input_hash = repeat('b',64) where consultation_id='00000000-0000-4000-8000-0000000013a3'$$,
  '23514', null, 'even owner cannot replace original input');
create temp table t13_lease(job jsonb);
grant select,insert on t13_lease to outfoot_worker;
set local role outfoot_worker;
insert into t13_lease select public.claim_ai_job();
select is((select job->>'status' from t13_lease),'RUNNING','worker atomically claims');
select is((select job->>'attempt' from t13_lease),'1','first claim counts as attempt one');
select is(public.claim_ai_job(),null::jsonb,'live lease cannot be claimed twice');
select ok(not public.dispatch_ai_job((select (job->>'id')::uuid from t13_lease),gen_random_uuid()),'wrong token cannot dispatch');
select ok(public.dispatch_ai_job((select (job->>'id')::uuid from t13_lease),(select (job->>'lock_token')::uuid from t13_lease)),'valid lease passes access check');
select ok(public.retry_ai_before_dispatch((select (job->>'id')::uuid from t13_lease),(select (job->>'lock_token')::uuid from t13_lease)),'NONE/NOT_SENT permits safe retry');
select ok(not public.finish_ai_job((select (job->>'id')::uuid from t13_lease),(select (job->>'lock_token')::uuid from t13_lease),null,'PROVIDER_FAILED',null,null),'returned lease cannot finish');
reset role;
select is((select attempt from public.ai_jobs where consultation_id='00000000-0000-4000-8000-0000000013a3'),1,'safe retry does not double count attempt');
select ok((select run_after > clock_timestamp()+interval '50 seconds' from public.ai_jobs where consultation_id='00000000-0000-4000-8000-0000000013a3'),'retry has delay');
update public.ai_jobs set run_after=clock_timestamp()-interval '1 second' where consultation_id='00000000-0000-4000-8000-0000000013a3';
truncate t13_lease;
set local role outfoot_worker;
insert into t13_lease select public.claim_ai_job();
select is((select job->>'attempt' from t13_lease),'2','next claim increments attempts');
select ok(public.finish_ai_job((select (job->>'id')::uuid from t13_lease),(select (job->>'lock_token')::uuid from t13_lease),null,'PROVIDER_OUTPUT_INVALID',null,null),'known invalid output records failure');
select ok(not public.finish_ai_job((select (job->>'id')::uuid from t13_lease),(select (job->>'lock_token')::uuid from t13_lease),null,'PROVIDER_FAILED',null,null),'terminal result rejects late overwrite');
reset role;
select throws_ok($$update public.ai_jobs set error_code='PROVIDER_FAILED' where consultation_id='00000000-0000-4000-8000-0000000013a3'$$,'23514',null,'terminal original is immutable');
select throws_ok($$update public.ai_job_events set attempt=99$$,'23514',null,'attempt history is immutable');
select is((select string_agg(event,',' order by sequence) from public.ai_job_events where consultation_id='00000000-0000-4000-8000-0000000013a3'),
  'CREATED,CLAIMED,RETRY_SCHEDULED,RETRY_SCHEDULED,CLAIMED,FINISHED','durable event order including fixture run_after adjustment');
set local role outfoot_worker;
select ok(not public.consume_ai_invocation(gen_random_uuid(),floor(extract(epoch from clock_timestamp()))::bigint-91),'expired invocation denied');
select ok(not public.consume_ai_invocation(gen_random_uuid(),floor(extract(epoch from clock_timestamp()))::bigint+10),'future invocation denied');
select ok(public.consume_ai_invocation('00000000-0000-4000-8000-0000000013af',floor(extract(epoch from clock_timestamp()))::bigint),'fresh invocation accepted');
select ok(not public.consume_ai_invocation('00000000-0000-4000-8000-0000000013af',floor(extract(epoch from clock_timestamp()))::bigint),'replayed invocation denied');
reset role;
select ok(not has_any_column_privilege('outfoot_api','public.ai_job_responses','SELECT,INSERT,UPDATE'),'staff API cannot read raw response');
select * from finish();
rollback;
