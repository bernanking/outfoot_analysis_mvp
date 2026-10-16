begin;
select no_plan();
select has_table('public','auth_password_failures','failed authentication has a separate immutable store');
select has_function('public','hook_password_verification_attempt',array['jsonb'],'official password hook exists');
select ok(not has_any_column_privilege(r,'public.auth_password_failures','SELECT,INSERT,UPDATE'),'failure records private '||r)
from unnest(array['anon','authenticated','service_role','outfoot_api','outfoot_worker','supabase_auth_admin']) r;
select ok(not has_table_privilege(r,'public.auth_password_failures','DELETE,TRUNCATE'),'failure history cannot be deleted '||r)
from unnest(array['anon','authenticated','service_role','outfoot_api','outfoot_worker','supabase_auth_admin','outfoot_auth_audit_owner']) r;
select ok(not has_function_privilege(r,'public.hook_password_verification_attempt(jsonb)','EXECUTE'),'cannot forge Auth event '||r)
from unnest(array['anon','authenticated','service_role','outfoot_api','outfoot_worker']) r;
select ok(has_function_privilege('supabase_auth_admin','public.hook_password_verification_attempt(jsonb)','EXECUTE'),'Auth can invoke official hook');
select ok((select relrowsecurity from pg_class where oid='public.auth_password_failures'::regclass),'failure RLS enabled');
select ok(not (select rolcanlogin or rolbypassrls or rolsuper from pg_roles where rolname='outfoot_auth_audit_owner'),'hook owner cannot login or bypass RLS');
select ok(not has_column_privilege('outfoot_auth_audit_owner','public.app_users','display_name','SELECT'),'hook cannot read target names');
select ok(not has_column_privilege('outfoot_auth_audit_owner','auth.users','encrypted_password','SELECT'),'hook cannot read Auth passwords');
select is((select array_agg(tablename||':'||cmd order by tablename,cmd) from pg_policies where schemaname='public' and roles=array['outfoot_auth_audit_owner']::name[]),array['app_users:SELECT','auth_password_failures:INSERT','auth_password_failures:SELECT'],'Auth audit owner policies limited to mapping read and append/read');
select ok(not pg_has_role(r,'outfoot_auth_audit_owner','MEMBER'),'owner role cannot be assumed '||r)
from unnest(array['anon','authenticated','service_role','outfoot_api','outfoot_worker','authenticator','supabase_auth_admin']) r;
insert into public.organizations(id,name) values('10000000-0000-4000-8000-000000000016','T16 Auth pgTAP synthetic');
insert into public.app_users(id,organization_id,auth_user_id,login_id,display_name,role,status)
values('20000000-0000-4000-8000-000000000016','10000000-0000-4000-8000-000000000016','30000000-0000-4000-8000-000000000016','t16.auth.tap','T16 synthetic','ADMIN','ACTIVE');
create temporary table event_fixture(payload jsonb);
insert into event_fixture values('{"user_id":"30000000-0000-4000-8000-000000000016","valid":false,"metadata":{"uuid":"40000000-0000-4000-8000-000000000016","time":"2026-10-16T00:00:00Z","name":"password-verification","ip_address":"192.0.2.1"},"ignored":"private"}');
-- pgTAP runner is not superuser. Transaction-only execution grant, rolled back.
-- The real Auth role and HTTP requests are exercised by auth:check-audit-local.
grant outfoot_auth_audit_owner to postgres;
set local role outfoot_auth_audit_owner;
grant execute on function public.hook_password_verification_attempt(jsonb) to postgres;
reset role;
revoke outfoot_auth_audit_owner from postgres;
select is(public.hook_password_verification_attempt(payload),' {"decision":"continue"}'::jsonb,'hook leaves Auth decision unchanged') from event_fixture;
select is((select count(*)::int from public.auth_password_failures where target_user_id='20000000-0000-4000-8000-000000000016'),1,'target mapped from server Auth ID');
select is(public.hook_password_verification_attempt(payload),'{"decision":"continue"}'::jsonb,'same event redelivery accepted') from event_fixture;
select is((select count(*)::int from public.auth_password_failures where target_user_id='20000000-0000-4000-8000-000000000016'),1,'redelivery does not duplicate');
select is(public.hook_password_verification_attempt(jsonb_set(payload,'{metadata,uuid}','"40000000-0000-4000-8000-000000000017"')),'{"decision":"continue"}'::jsonb,'separate attempt accepted') from event_fixture;
select is((select count(*)::int from public.auth_password_failures where target_user_id='20000000-0000-4000-8000-000000000016'),2,'separate attempts preserved');
select throws_ok($$select public.hook_password_verification_attempt(jsonb_set(payload,'{user_id}','"30000000-0000-4000-8000-000000000017"')) from event_fixture$$,'23505','AUTH_AUDIT_EVENT_CONFLICT','same ID different event rejected');
select is(public.hook_password_verification_attempt(jsonb_set(payload,'{valid}','true')),'{"decision":"continue"}'::jsonb,'valid password is not login completion') from event_fixture;
select is((select count(*)::int from public.auth_password_failures where target_user_id='20000000-0000-4000-8000-000000000016'),2,'password success adds no failure');
select throws_ok($$select public.hook_password_verification_attempt('{}')$$,'22023','AUTH_AUDIT_EVENT_INVALID','invalid event rejected');
select throws_ok($$select public.hook_password_verification_attempt(jsonb_set(payload,'{valid}','"false"')) from event_fixture$$,'22023','AUTH_AUDIT_EVENT_INVALID','string false rejected');
select throws_ok($$select public.hook_password_verification_attempt(jsonb_set(payload,'{metadata,time}','"infinity"')) from event_fixture$$,'22023','AUTH_AUDIT_EVENT_INVALID','nonfinite time rejected');
select throws_ok($$update public.auth_password_failures set occurred_at=now() where id='40000000-0000-4000-8000-000000000016'$$,'23514',null,'stored event immutable');
select is((select item->>'actorType' from public.admin_audit_rows('10000000-0000-4000-8000-000000000016') where id='40000000-0000-4000-8000-000000000016'),'UNVERIFIED','target never becomes actor');
select is((select count(*)::int from public.admin_audit_rows('00000000-0000-4000-8000-000000000001') where id='40000000-0000-4000-8000-000000000016'),0,'other organization excluded');
select ok(not exists(select 1 from public.auth_password_failures a where a.id='40000000-0000-4000-8000-000000000016' and row_to_json(a)::text ~ '192.0.2.1|private|ip_address|metadata'),'raw payload not retained');
select * from finish();
rollback;
