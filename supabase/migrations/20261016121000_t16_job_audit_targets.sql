-- Terminal job audit targets are jobs, unlike request audits whose target remains the consultation.
alter table public.audit_logs drop constraint audit_logs_entity_type_check;
alter table public.audit_logs add constraint audit_logs_entity_type_check check(entity_type in (
 'APP_USER','PATIENT','CONSULTATION','QUESTIONNAIRE_LINK','QUESTIONNAIRE_SUBMISSION','MEDIA_ASSET','AI_JOB','FOOTPRINT_JOB'));
alter table public.audit_logs add constraint audit_logs_internal_target check(
 (action<>'AI_JOB_FINISHED' or entity_type='AI_JOB') and (action<>'FOOTPRINT_JOB_FINISHED' or entity_type='FOOTPRINT_JOB'));
