begin;
create extension if not exists pgtap with schema extensions;
grant usage on schema extensions to outfoot_api, outfoot_worker;
select no_plan();
select has_table('public', 'footprint_jobs', 'T10A durable jobs');
select has_table('public', 'footprint_job_events', 'T10A append-only history');
select has_function('public', 'claim_footprint_job', array[]::text[], 'T10A atomic claim');
select has_function('public', 'dispatch_footprint_job', array['uuid','uuid'], 'T10A dispatch fencing');

select ok(not pg_has_role(r,'outfoot_worker','MEMBER'), r || ' cannot assume worker')
  from unnest(array['anon','authenticated','service_role','authenticator','outfoot_api']) r;
select ok(not has_any_column_privilege(r,t,'SELECT,INSERT,UPDATE,REFERENCES'), r || ' cannot access ' || t)
  from unnest(array['anon','authenticated','service_role','outfoot_worker']) r,
    unnest(array['public.footprint_jobs','public.footprint_job_events','public.footprint_synthetic_approvals','public.footprint_runner_calls']) t;
select ok(not has_function_privilege(r,'public.claim_footprint_job()','EXECUTE'), r || ' cannot claim')
  from unnest(array['anon','authenticated','service_role','outfoot_api']) r;
select ok(not has_column_privilege('outfoot_api','public.footprint_jobs','lock_token','SELECT'), 'API cannot read lease token');
select ok(not has_any_column_privilege('outfoot_api','public.footprint_synthetic_approvals','INSERT,UPDATE'), 'API cannot self-approve synthetic data');
select ok(not has_any_column_privilege('outfoot_api','public.footprint_jobs','UPDATE'), 'API cannot write results');
select ok(not has_table_privilege(r,'vault.decrypted_secrets','SELECT'), r || ' cannot read runner secret')
  from unnest(array['anon','authenticated','outfoot_api','outfoot_worker']) r;
select ok(not has_schema_privilege(r,'outfoot_private','USAGE'), r || ' cannot call scheduler')
  from unnest(array['anon','authenticated','service_role','outfoot_api','outfoot_worker']) r;

insert into public.organizations(id,name) values('00000000-0000-4000-8000-0000000010a0','T10A pgTAP 합성');
insert into public.app_users(id,organization_id,login_id,display_name,role,status) values
  ('00000000-0000-4000-8000-0000000010a1','00000000-0000-4000-8000-0000000010a0','t10a.probe.owner','T10A 합성','PRACTITIONER','ACTIVE');
insert into public.patients(id,organization_id,name) values('00000000-0000-4000-8000-0000000010a2','00000000-0000-4000-8000-0000000010a0','T10A 합성');
insert into public.consultations(id,organization_id,patient_id,practitioner_id,sequence) values
  ('00000000-0000-4000-8000-0000000010a3','00000000-0000-4000-8000-0000000010a0','00000000-0000-4000-8000-0000000010a2','00000000-0000-4000-8000-0000000010a1',1);
create function pg_temp.t10a_insert() returns uuid language plpgsql as $$
declare job uuid; request uuid := gen_random_uuid();
begin
  insert into public.footprint_jobs(organization_id,consultation_id,requested_by,idempotency_key,request_payload,input_version,input_snapshot,input_hash,provenance)
  values('00000000-0000-4000-8000-0000000010a0','00000000-0000-4000-8000-0000000010a3','00000000-0000-4000-8000-0000000010a1',request,
    jsonb_build_object('idempotencyKey',request,'version',1,'retryOf',null,'acknowledgeDuplicate',false),1,
    '{"schemaVersion":"footprint-input-v1","organizationId":"00000000-0000-4000-8000-0000000010a0","consultationId":"00000000-0000-4000-8000-0000000010a3","consultationVersion":1,"dataOrigin":"UNVERIFIED","submission":null,"visit":null,"feet":{"LEFT":{"state":"NOT_PROVIDED","slotRevision":0,"reason":null,"media":null},"RIGHT":{"state":"NOT_PROVIDED","slotRevision":0,"reason":null,"media":null}}}',
    repeat('a',64),'{"kind":"NONE","provider":"NOT_CONFIGURED","providerVersion":"none-v1"}') returning id into job;
  return job;
end $$;
set local role outfoot_api;
select lives_ok('select pg_temp.t10a_insert()', 'API inserts authorized queued job');
select throws_ok('select pg_temp.t10a_insert()', '23505', null, 'only one active job per consultation');
select throws_ok('select public.claim_footprint_job()', '42501', null, 'API cannot execute worker operation');
select throws_ok('update public.footprint_jobs set status=''SUCCEEDED''', '42501', null, 'API cannot fake completed job');
reset role;
select throws_ok($$update public.footprint_jobs set input_hash = repeat('b',64) where consultation_id='00000000-0000-4000-8000-0000000010a3'$$,
  '23514', null, 'even owner cannot replace original input');
create temp table t10a_lease(job jsonb);
grant select,insert on t10a_lease to outfoot_worker;
set local role outfoot_worker;
insert into t10a_lease select public.claim_footprint_job();
select is((select job->>'status' from t10a_lease),'RUNNING','worker atomically claims');
select is((select job->>'attempt' from t10a_lease),'1','first claim counts as attempt one');
select is(public.claim_footprint_job(),null::jsonb,'live lease cannot be claimed twice');
select ok(not public.dispatch_footprint_job((select (job->>'id')::uuid from t10a_lease),gen_random_uuid()),'wrong token cannot dispatch');
select ok(public.dispatch_footprint_job((select (job->>'id')::uuid from t10a_lease),(select (job->>'lock_token')::uuid from t10a_lease)),'valid lease passes access check');
select ok(public.retry_footprint_before_dispatch((select (job->>'id')::uuid from t10a_lease),(select (job->>'lock_token')::uuid from t10a_lease)),'NONE/NOT_SENT permits safe retry');
select ok(not public.finish_footprint_job((select (job->>'id')::uuid from t10a_lease),(select (job->>'lock_token')::uuid from t10a_lease),null,'PROVIDER_FAILED'),'returned lease cannot finish');
reset role;
select is((select attempt from public.footprint_jobs where consultation_id='00000000-0000-4000-8000-0000000010a3'),1,'safe retry does not double count attempt');
select ok((select run_after > clock_timestamp()+interval '50 seconds' from public.footprint_jobs where consultation_id='00000000-0000-4000-8000-0000000010a3'),'retry has delay');
update public.footprint_jobs set run_after=clock_timestamp()-interval '1 second' where consultation_id='00000000-0000-4000-8000-0000000010a3';
truncate t10a_lease;
set local role outfoot_worker;
insert into t10a_lease select public.claim_footprint_job();
select is((select job->>'attempt' from t10a_lease),'2','next claim increments attempts');
select ok(public.finish_footprint_job((select (job->>'id')::uuid from t10a_lease),(select (job->>'lock_token')::uuid from t10a_lease),null,'PROVIDER_OUTPUT_INVALID'),'known invalid output records failure');
select ok(not public.finish_footprint_job((select (job->>'id')::uuid from t10a_lease),(select (job->>'lock_token')::uuid from t10a_lease),null,'PROVIDER_FAILED'),'terminal result rejects late overwrite');
reset role;
select throws_ok($$update public.footprint_jobs set error_code='PROVIDER_FAILED' where consultation_id='00000000-0000-4000-8000-0000000010a3'$$,'23514',null,'terminal original is immutable');
select throws_ok($$update public.footprint_job_events set attempt=99$$,'23514',null,'attempt history is immutable');
select is((select string_agg(event,',' order by sequence) from public.footprint_job_events where consultation_id='00000000-0000-4000-8000-0000000010a3'),
  'CREATED,CLAIMED,RETRY_SCHEDULED,RETRY_SCHEDULED,CLAIMED,FINISHED','durable event order including fixture run_after adjustment');
set local role outfoot_worker;
select ok(not public.consume_footprint_invocation(gen_random_uuid(),floor(extract(epoch from clock_timestamp()))::bigint-91),'expired invocation denied');
select ok(not public.consume_footprint_invocation(gen_random_uuid(),floor(extract(epoch from clock_timestamp()))::bigint+10),'future invocation denied');
select ok(public.consume_footprint_invocation('00000000-0000-4000-8000-0000000010af',floor(extract(epoch from clock_timestamp()))::bigint),'fresh invocation accepted');
select ok(not public.consume_footprint_invocation('00000000-0000-4000-8000-0000000010af',floor(extract(epoch from clock_timestamp()))::bigint),'replayed invocation denied');
reset role;
select * from finish();
rollback;
