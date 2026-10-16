begin;
create extension if not exists pgtap with schema extensions;
select no_plan();
select has_table('public','consultation_delete_requests','T16 deletion replay');
select has_function('public','admin_records',array['uuid','uuid','text','jsonb','uuid','text'],'T16 restricted admin boundary');
select ok(not has_any_column_privilege(r,'public.audit_logs','SELECT,UPDATE'),'audit direct read/update blocked '||r)
from unnest(array['anon','authenticated','service_role','outfoot_worker','outfoot_api']) r;
select ok(not has_table_privilege(r,'public.audit_logs','DELETE,TRUNCATE'),'audit deletion blocked '||r)
from unnest(array['anon','authenticated','service_role','outfoot_worker','outfoot_api']) r;
select ok(not has_any_column_privilege(r,'public.consultation_delete_requests','SELECT,INSERT,UPDATE'),'delete replay private '||r)
from unnest(array['anon','authenticated','service_role','outfoot_worker','outfoot_api']) r;
select ok(not has_function_privilege(r,'public.admin_records(uuid,uuid,text,jsonb,uuid,text)','EXECUTE'),'admin function blocked '||r)
from unnest(array['anon','authenticated','service_role','outfoot_worker']) r;
select ok(has_function_privilege('outfoot_api','public.admin_records(uuid,uuid,text,jsonb,uuid,text)','EXECUTE'),'server admin function granted');
select ok(not has_function_privilege(r,f,'EXECUTE'),'helper private '||r||' '||f)
from unnest(array['anon','authenticated','service_role','outfoot_worker','outfoot_api']) r,
unnest(array['public.admin_audit_rows(uuid)','public.admin_history_items(uuid,uuid)','public.admin_record_json(public.consultations)']) f;
select ok((select relrowsecurity from pg_class where oid='public.consultation_delete_requests'::regclass),'replay RLS enabled');
select throws_ok($$select public.admin_records('00000000-0000-4000-8000-000000000011','00000000-0000-4000-8000-000000000001','records','{}')$$,'PT403','FORBIDDEN','current practitioner rejected by database');
select throws_ok($$select public.admin_records('00000000-0000-4000-8000-000000000000','00000000-0000-4000-8000-000000000001','records','{}')$$,'PT403','ACCOUNT_DISABLED','unknown actor rejected by database');
select * from finish();
rollback;
