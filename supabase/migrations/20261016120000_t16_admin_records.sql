-- T16: narrow server-only administrator boundary. No general SELECT on audit/auth tables.
create table public.consultation_delete_requests (
 organization_id uuid not null, idempotency_key uuid not null, consultation_id uuid not null, actor_id uuid not null,
 request_hash text not null check(request_hash ~ '^[a-f0-9]{64}$'), response jsonb not null,
 created_at timestamptz not null default clock_timestamp(), primary key(organization_id,idempotency_key),
 foreign key(organization_id,consultation_id) references public.consultations(organization_id,id),
 foreign key(organization_id,actor_id) references public.app_users(organization_id,id),
 check(octet_length(response::text)<=16384)
);
alter table public.consultation_delete_requests enable row level security;
revoke all on public.consultation_delete_requests from public,anon,authenticated,service_role,outfoot_api,outfoot_worker;
create trigger consultation_delete_requests_immutable before update on public.consultation_delete_requests for each row execute function public.media_records_immutable();

alter table public.audit_logs drop constraint audit_logs_action_check;
alter table public.audit_logs add constraint audit_logs_action_check check(action in (
 'USER_CREATED','USER_DEACTIVATED','USER_REACTIVATED','USER_ROLE_CHANGED','USER_PASSWORD_RESET','USER_PROVISIONING_CANCELLED',
 'PATIENT_CREATED','PATIENT_UPDATED','CONSULTATION_CREATED','CONSULTATION_REASSIGNED','QUESTIONNAIRE_LINK_ISSUED','QUESTIONNAIRE_LINK_REVOKED',
 'QUESTIONNAIRE_SUBMITTED','VISIT_SAVED','MEDIA_RESERVED','MEDIA_COMPLETED','MEDIA_REMOVED','MEDIA_ASSESSED','FOOTPRINT_SLOT_UPDATED',
 'FOOTPRINT_JOB_REQUESTED','FOOTPRINT_JOB_RETRIED','AI_JOB_REQUESTED','AI_JOB_RETRIED','FINAL_REPORT_FINALIZED','FINAL_REPORT_REVISED',
 'CONSULTATION_DELETED','FOOTPRINT_JOB_FINISHED','AI_JOB_FINISHED'));
alter table public.audit_logs drop constraint audit_logs_actor_type_check;
alter table public.audit_logs add constraint audit_logs_actor_type_check check(actor_type in ('STAFF','QUESTIONNAIRE_LINK','INTERNAL'));
alter table public.audit_logs add constraint audit_logs_internal_action check((actor_type='INTERNAL')=(action in ('FOOTPRINT_JOB_FINISHED','AI_JOB_FINISHED')));
alter table public.audit_logs add constraint audit_logs_t16_metadata check(
 case when action='CONSULTATION_DELETED' then actor_type='STAFF' and entity_type='CONSULTATION'
  and metadata ?& array['version','reasonRecorded'] and metadata-array['version','reasonRecorded']='{}'::jsonb
 when action in ('FOOTPRINT_JOB_FINISHED','AI_JOB_FINISHED') then
  metadata ?& array['status','dispatchState','attempt','origin'] and metadata-array['status','dispatchState','attempt','origin','errorCode']='{}'::jsonb
 else true end);
create index audit_logs_org_time_id on public.audit_logs(organization_id,occurred_at desc,id desc);
create index consultations_admin_time_id on public.consultations(organization_id,created_at desc,id desc);

create function public.audit_job_finished() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if old.status in ('QUEUED','RUNNING') and new.status not in ('QUEUED','RUNNING') then
  insert into public.audit_logs(organization_id,actor_type,action,entity_type,entity_id,metadata)
  values(new.organization_id,'INTERNAL',case when tg_table_name='ai_jobs' then 'AI_JOB_FINISHED' else 'FOOTPRINT_JOB_FINISHED' end,
   case when tg_table_name='ai_jobs' then 'AI_JOB' else 'FOOTPRINT_JOB' end,new.id,
   jsonb_strip_nulls(jsonb_build_object('status',new.status,'dispatchState',new.dispatch_state,'attempt',new.attempt::text,'origin',new.provenance->>'kind','errorCode',new.error_code)));
 end if;
 return new;
end $$;
revoke all on function public.audit_job_finished() from public,anon,authenticated,service_role,outfoot_api,outfoot_worker;
create trigger ai_job_audit_finished after update on public.ai_jobs for each row execute function public.audit_job_finished();
create trigger footprint_job_audit_finished after update on public.footprint_jobs for each row execute function public.audit_job_finished();

-- Existing deleted rows and their metadata remain immutable; no restore path.
create function public.consultation_deletion_guard() returns trigger language plpgsql set search_path='' as $$
begin
 if old.deleted_at is not null and row(new.deleted_at,new.deleted_by,new.deletion_reason) is distinct from row(old.deleted_at,old.deleted_by,old.deletion_reason) then
  raise exception 'deleted consultation is immutable' using errcode='23514';
 end if;
 return new;
end $$;
revoke all on function public.consultation_deletion_guard() from public,anon,authenticated,service_role,outfoot_api,outfoot_worker;
create trigger consultation_deletion_guard before update on public.consultations for each row execute function public.consultation_deletion_guard();

create function public.admin_record_json(c public.consultations) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',c.id,'patientId',c.patient_id,'patientName',p.name,'sequence',c.sequence,
 'practitionerId',c.practitioner_id,'practitionerName',u.display_name,'status',c.status,'finalDecision',c.final_decision,
 'concernTypes',coalesce((select jsonb_agg(distinct x.concern_type order by x.concern_type) from public.consultation_concern_types x where x.consultation_id=c.id),'[]'::jsonb),
 'version',c.version,'createdAt',c.created_at,'updatedAt',c.updated_at,'deletedAt',c.deleted_at,'deletedBy',c.deleted_by,'deletedByName',d.display_name,'deletionReason',c.deletion_reason)
 from public.patients p join public.app_users u on u.id=c.practitioner_id left join public.app_users d on d.id=c.deleted_by where p.id=c.patient_id
$$;
revoke all on function public.admin_record_json(public.consultations) from public,anon,authenticated,service_role,outfoot_api,outfoot_worker;

create function public.admin_history_items(org uuid, consultation uuid) returns table(id uuid,at timestamptz,item jsonb)
language sql stable security definer set search_path='' as $$
 select v.id,v.created_at,jsonb_build_object('id',v.id,'at',v.created_at,'kind','VISIT','record',jsonb_build_object(
 'version',v.version,'completionState',v.completion_state,'confirmedTypes',v.confirmed_types,'fields',v.fields,'additionalAnswers',v.additional_answers,
 'confirmations',v.confirmations,'recordedBy',jsonb_build_object('id',v.recorded_by,'displayName',u.display_name),'recordedAt',v.created_at))
 from public.visit_records v join public.app_users u on u.id=v.recorded_by where v.organization_id=org and v.consultation_id=consultation
 union all select s.id,s.submitted_at,jsonb_build_object('id',s.id,'at',s.submitted_at,'kind','SUBMISSION','record',jsonb_build_object(
 'id',s.id,'definitionVersion',s.definition_version,'answers',s.answers,'submittedAt',s.submitted_at)) from public.questionnaire_submissions s where s.organization_id=org and s.consultation_id=consultation
 union all select r.id,(r.report->>'finalizedAt')::timestamptz,jsonb_build_object('id',r.id,'at',r.report->>'finalizedAt','kind','FINAL_REPORT','record',r.report)
 from public.final_report_revisions r where r.organization_id=org and r.consultation_id=consultation
 union all select m.id,m.created_at,jsonb_build_object('id',m.id,'at',m.created_at,'kind','MEDIA','mediaType',m.media_type,'laterality',m.laterality,'toeNumber',m.toe_number,
 'state',m.state,'version',m.version,'replaceAssetId',m.replace_asset_id) from public.media_assets m where m.organization_id=org and m.consultation_id=consultation
 union all select a.id,a.created_at,jsonb_build_object('id',a.id,'at',a.created_at,'kind','ASSESSMENT','mediaId',a.media_id,'laterality',m.laterality,
 'quality',a.quality,'reason',a.reason,'version',a.version,'recordedBy',a.recorded_by) from public.media_assessments a join public.media_assets m on m.id=a.media_id where a.organization_id=org and a.consultation_id=consultation
 union all select s.id,s.created_at,jsonb_build_object('id',s.id,'at',s.created_at,'kind','SLOT','laterality',s.laterality,'state',s.state,'reason',s.reason,'version',s.version,'recordedBy',s.recorded_by)
 from public.footprint_slot_records s where s.organization_id=org and s.consultation_id=consultation
 union all select j.id,j.created_at,jsonb_build_object('id',j.id,'at',j.created_at,'kind','FOOTPRINT_JOB','status',j.status,'dispatchState',j.dispatch_state,
 'origin',j.provenance->>'kind','inputHash',j.input_hash,'retryOf',j.retry_of,'attempt',j.attempt,'errorCode',j.error_code)
 from public.footprint_jobs j where j.organization_id=org and j.consultation_id=consultation
 union all select j.id,j.created_at,jsonb_build_object('id',j.id,'at',j.created_at,'kind','AI_JOB','status',j.status,'dispatchState',j.dispatch_state,
 'origin',j.provenance->>'kind','inputHash',j.input_hash,'retryOf',j.retry_of,'attempt',j.attempt,'errorCode',j.error_code)
 from public.ai_jobs j where j.organization_id=org and j.consultation_id=consultation
$$;
revoke all on function public.admin_history_items(uuid,uuid) from public,anon,authenticated,service_role,outfoot_api,outfoot_worker;

-- Raw metadata is projected again through the event allow-list in api-core before any HTTP response.
create function public.admin_audit_rows(org uuid) returns table(id uuid,at timestamptz,item jsonb) language sql stable security definer set search_path='' as $$
 select a.id,a.occurred_at,jsonb_build_object('id',a.id,'occurredAt',a.occurred_at,'actorType',a.actor_type,'actorId',a.actor_user_id,'actorName',u.display_name,
 'action',a.action,'entityType',a.entity_type,'entityId',a.entity_id,'requestId',a.request_id,'source','BUSINESS','metadata',a.metadata,
 'result',case when a.action like '%REQUESTED' or a.action like '%RETRIED' then 'REQUESTED' when a.action like '%FINISHED' then
  case when a.metadata->>'status'='SUCCEEDED' then 'SUCCEEDED' when a.metadata->>'status'='OUTCOME_UNKNOWN' then 'OUTCOME_UNKNOWN' else 'FAILED' end else 'SUCCEEDED' end,
 'consultationId',case when a.entity_type='CONSULTATION' then a.entity_id
  when a.entity_type='MEDIA_ASSET' then (select m.consultation_id from public.media_assets m where m.id=a.entity_id and m.organization_id=org)
  when a.entity_type='QUESTIONNAIRE_LINK' then (select l.consultation_id from public.questionnaire_links l where l.id=a.entity_id and l.organization_id=org)
  when a.entity_type='QUESTIONNAIRE_SUBMISSION' then (select s.consultation_id from public.questionnaire_submissions s where s.id=a.entity_id and s.organization_id=org)
  when a.entity_type='FOOTPRINT_JOB' then (select j.consultation_id from public.footprint_jobs j where j.id=a.entity_id and j.organization_id=org)
  when a.entity_type='AI_JOB' then (select j.consultation_id from public.ai_jobs j where j.id=a.entity_id and j.organization_id=org) else null end)
 from public.audit_logs a left join public.app_users u on u.id=a.actor_user_id and u.organization_id=org where a.organization_id=org
 union all select a.id,a.created_at,jsonb_build_object('id',a.id,'occurredAt',a.created_at,'actorType','AUTH','actorId',u.id,'actorName',u.display_name,
 'action','LOGIN_SUCCEEDED','entityType','APP_USER','entityId',u.id,'requestId',null,'source','AUTH_AUDIT','metadata','{}'::jsonb,'result','SUCCEEDED','consultationId',null)
 from auth.audit_log_entries a join public.app_users u on a.payload->>'actor_id'=u.auth_user_id::text where u.organization_id=org and a.payload->>'action'='login'
$$;
revoke all on function public.admin_audit_rows(uuid) from public,anon,authenticated,service_role,outfoot_api,outfoot_worker;

create function public.admin_records(actor uuid,org uuid,operation text,f jsonb,target uuid default null,request_id text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u public.app_users; c public.consultations; prior public.consultation_delete_requests; result jsonb; rows_json jsonb; next_cursor jsonb;
 count_limit integer; request_hash text; key uuid;
begin
 -- Staff lock coordinates role/deactivation; shared identity locks follow T15 order.
 select * into u from public.app_users where id=actor and organization_id=org for share;
 if not found or u.status<>'ACTIVE' then raise exception 'ACCOUNT_DISABLED' using errcode='PT403'; end if;
 if u.role<>'ADMIN' then raise exception 'FORBIDDEN' using errcode='PT403'; end if;
 perform 1 from public.organizations where id=org and status='ACTIVE' for share;
 if not found then raise exception 'ACCOUNT_DISABLED' using errcode='PT403'; end if;
 count_limit:=coalesce((f->>'limit')::integer,20);
 if count_limit<1 or count_limit>50 or jsonb_typeof(f)<>'object' then raise exception 'VALIDATION_ERROR' using errcode='PT400'; end if;
 if operation='records' then
  with candidates as (
   select x.id,x.created_at as at,public.admin_record_json(x) as item from public.consultations x join public.patients p on p.id=x.patient_id
   where x.organization_id=org and (coalesce(f->>'query','')='' or strpos(lower(p.name),lower(f->>'query'))>0)
    and (f->>'practitionerId' is null or x.practitioner_id=(f->>'practitionerId')::uuid)
    and (f->>'status' is null or x.status=f->>'status')
    and (coalesce(f->>'deletion','ALL')='ALL' or (f->>'deletion'='DELETED')=(x.deleted_at is not null))
    and not exists(select 1 from jsonb_array_elements_text(coalesce(f->'concernTypes','[]'::jsonb)) t where not exists(select 1 from public.consultation_concern_types ct where ct.consultation_id=x.id and ct.concern_type=t.value))
    and (f->>'from' is null or x.created_at>=((f->>'from')::date::timestamp at time zone 'Asia/Seoul'))
    and (f->>'to' is null or x.created_at<(((f->>'to')::date+1)::timestamp at time zone 'Asia/Seoul'))
    and (f->'cursor'->>'id' is null or (x.created_at,x.id)<((f->'cursor'->>'at')::timestamptz,(f->'cursor'->>'id')::uuid))
   order by x.created_at desc,x.id desc limit count_limit+1
  ) select coalesce(jsonb_agg(item order by at desc,id desc),'[]'::jsonb) into rows_json from candidates;
  if jsonb_array_length(rows_json)>count_limit then rows_json:=rows_json-count_limit; next_cursor:=jsonb_build_object('at',rows_json->-1->>'createdAt','id',rows_json->-1->>'id'); end if;
  return jsonb_build_object('records',rows_json,'nextCursor',next_cursor);
 elsif operation='audit' then
  select coalesce(jsonb_agg(q.item order by q.at desc,q.id desc),'[]'::jsonb) into rows_json from (
   select a.* from public.admin_audit_rows(org) a where
    (f->>'actorId' is null or a.item->>'actorId'=f->>'actorId') and (f->>'actorType' is null or a.item->>'actorType'=f->>'actorType')
    and (f->>'action' is null or a.item->>'action'=f->>'action') and (f->>'entityType' is null or a.item->>'entityType'=f->>'entityType')
    and (f->>'entityId' is null or a.item->>'entityId'=f->>'entityId') and (f->>'consultationId' is null or a.item->>'consultationId'=f->>'consultationId')
    and (f->>'result' is null or a.item->>'result'=f->>'result')
    and (f->>'from' is null or a.at>=((f->>'from')::date::timestamp at time zone 'Asia/Seoul'))
    and (f->>'to' is null or a.at<(((f->>'to')::date+1)::timestamp at time zone 'Asia/Seoul'))
    and (f->'cursor'->>'id' is null or (a.at,a.id)<((f->'cursor'->>'at')::timestamptz,(f->'cursor'->>'id')::uuid))
   order by a.at desc,a.id desc limit count_limit+1) q;
  if jsonb_array_length(rows_json)>count_limit then rows_json:=rows_json-count_limit; next_cursor:=jsonb_build_object('at',rows_json->-1->>'occurredAt','id',rows_json->-1->>'id'); end if;
  return jsonb_build_object('records',rows_json,'nextCursor',next_cursor,'authenticationCoverage','SUCCESS_ONLY');
 elsif operation='logins' then
  select coalesce(jsonb_agg(jsonb_build_object('id',x.id,'lastLoginAt',(select max(a.created_at) from auth.audit_log_entries a where a.payload->>'actor_id'=x.auth_user_id::text and a.payload->>'action'='login')) order by x.id),'[]'::jsonb)
  into rows_json from public.app_users x where x.organization_id=org;
  return jsonb_build_object('users',rows_json,'source','AUTH_LOGIN_AUDIT');
 elsif operation not in ('history','delete') then raise exception 'VALIDATION_ERROR' using errcode='PT400'; end if;
 if operation='delete' then
  if f->>'reason' is null or length(f->>'reason') not between 1 and 500 or not (f->>'reason' ~ '[^[:space:]  -​    　﻿]') or coalesce((f->>'version')::integer,0)<1 then
   raise exception 'VALIDATION_ERROR' using errcode='PT400'; end if;
  key:=(f->>'idempotencyKey')::uuid;
  if key is null then raise exception 'VALIDATION_ERROR' using errcode='PT400'; end if;
  -- Same organization/key cannot race across different consultations.
  perform pg_advisory_xact_lock(hashtextextended(org::text||key::text,16));
  request_hash:=encode(sha256(convert_to(jsonb_build_object('target',target,'body',f)::text,'UTF8')),'hex');
  select * into prior from public.consultation_delete_requests r where r.organization_id=org and r.idempotency_key=key;
  if found then
   if prior.actor_id<>actor or prior.consultation_id<>target or prior.request_hash<>request_hash then raise exception 'REQUEST_KEY_REUSED' using errcode='PT409'; end if;
   return prior.response||jsonb_build_object('replayed',true);
  end if;
 end if;
 perform 1 from public.patients p join public.consultations x on x.patient_id=p.id where x.id=target and x.organization_id=org for share of p;
 select * into c from public.consultations where id=target and organization_id=org for update;
 if not found then raise exception 'NOT_FOUND' using errcode='PT404'; end if;
 if operation='history' then
  select coalesce(jsonb_agg(q.item order by q.at desc,q.id desc),'[]'::jsonb) into rows_json from (
   select * from public.admin_history_items(org,target) h where f->'cursor'->>'id' is null or (h.at,h.id)<((f->'cursor'->>'at')::timestamptz,(f->'cursor'->>'id')::uuid)
   order by h.at desc,h.id desc limit count_limit+1) q;
  if jsonb_array_length(rows_json)>count_limit then rows_json:=rows_json-count_limit; next_cursor:=jsonb_build_object('at',rows_json->-1->>'at','id',rows_json->-1->>'id'); end if;
  return jsonb_build_object('record',public.admin_record_json(c),'items',rows_json,'nextCursor',next_cursor);
 end if;
 if c.deleted_at is not null then raise exception 'INVALID_STATE' using errcode='PT409'; end if;
 if c.version<>(f->>'version')::integer then raise exception 'VERSION_CONFLICT' using errcode='PT409'; end if;
 update public.consultations set deleted_at=clock_timestamp(),deleted_by=actor,deletion_reason=f->>'reason',version=version+1 where id=c.id returning * into c;
 -- NOT_SENT is known not to have called a provider. SENDING retains its lease and original execution facts.
 update public.footprint_jobs set status='FAILED',error_code='ACCESS_REVOKED',finished_at=clock_timestamp(),lock_token=null,locked_until=null
  where consultation_id=c.id and status in ('QUEUED','RUNNING') and dispatch_state='NOT_SENT';
 update public.ai_jobs set status='FAILED',error_code='ACCESS_REVOKED',finished_at=clock_timestamp(),lock_token=null,locked_until=null
  where consultation_id=c.id and status in ('QUEUED','RUNNING') and dispatch_state='NOT_SENT';
 insert into public.audit_logs(organization_id,actor_user_id,action,entity_type,entity_id,metadata,request_id)
 values(org,actor,'CONSULTATION_DELETED','CONSULTATION',c.id,jsonb_build_object('version',c.version::text,'reasonRecorded',true),left(request_id,100));
 result:=jsonb_build_object('record',public.admin_record_json(c),'replayed',false);
 insert into public.consultation_delete_requests(organization_id,idempotency_key,consultation_id,actor_id,request_hash,response) values(org,key,c.id,actor,request_hash,result);
 return result;
end $$;
revoke all on function public.admin_records(uuid,uuid,text,jsonb,uuid,text) from public,anon,authenticated,service_role,outfoot_worker;
grant execute on function public.admin_records(uuid,uuid,text,jsonb,uuid,text) to outfoot_api;
