begin;
create extension if not exists pgtap with schema extensions;
select no_plan();
select has_table('public','final_report_drafts','T15 saved drafts');
select has_table('public','final_report_revisions','T15 immutable revisions');
select has_table('public','final_report_requests','T15 response loss replay');
select ok(not has_any_column_privilege(r,t,'SELECT,INSERT,UPDATE,REFERENCES'),r||' blocked '||t)
from unnest(array['anon','authenticated','service_role','outfoot_worker']) r,
unnest(array['public.final_report_drafts','public.final_report_revisions','public.final_report_requests']) t;
select ok(not has_any_column_privilege('outfoot_api',t,'UPDATE'), 'immutable '||t)
from unnest(array['public.final_report_revisions','public.final_report_requests']) t;
select ok(not has_table_privilege('outfoot_api',t,'DELETE,TRUNCATE'), 'no API delete '||t)
from unnest(array['public.final_report_drafts','public.final_report_revisions','public.final_report_requests']) t;
select ok(not has_column_privilege('outfoot_api','public.consultations','analysis_input_version','UPDATE'),'API cannot forge input basis');
select ok(not has_function_privilege(r,'public.lock_final_identity(uuid,uuid)','EXECUTE'),'identity lock blocked '||r)
from unnest(array['anon','authenticated','service_role','outfoot_worker']) r;
select ok(not exists(select 1 from public.consultations where analysis_input_version>version),'input basis cannot exceed workflow version; finalization may retain an earlier basis');
select * from finish();
rollback;
