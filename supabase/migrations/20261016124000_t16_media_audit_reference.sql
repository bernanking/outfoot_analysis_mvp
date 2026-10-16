-- Resolve media quality/slot audits to their preserved side and version, never the latest revision.
create or replace function public.admin_records(actor uuid,org uuid,operation text,f jsonb,target uuid default null,request_id text default null)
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
   select * from public.admin_history_items(org,target) h where (f->>'itemId' is null or h.id=(f->>'itemId')::uuid)
    and (f->>'visitVersion' is null or (h.item->>'kind'='VISIT' and h.item->'record'->>'version'=f->>'visitVersion'))
    and (f->>'assessmentMediaId' is null or (h.item->>'kind'='ASSESSMENT' and h.item->>'mediaId'=f->>'assessmentMediaId' and h.item->>'version'=f->>'assessmentVersion'))
    and (f->>'slotLaterality' is null or (h.item->>'kind'='SLOT' and h.item->>'laterality'=f->>'slotLaterality' and h.item->>'version'=f->>'slotVersion'))
    and (f->'cursor'->>'id' is null or (h.at,h.id)<((f->'cursor'->>'at')::timestamptz,(f->'cursor'->>'id')::uuid))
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
