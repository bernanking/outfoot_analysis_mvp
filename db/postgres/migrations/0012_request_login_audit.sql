-- Request-aware login decisions. Legacy issuance events stay immutable.
-- PENDING is durable before session INSERT; only an acknowledged APPROVED write
-- permits the runtime to return a success cookie. REJECTED always supersedes it.
create table staff_auth_audit.request_login_journal (
 event_id uuid not null,stage text not null check(stage in ('PENDING','APPROVED','REJECTED')),
 auth_id uuid not null,collected_at timestamptz not null default clock_timestamp(),
 primary key(event_id,stage)
);
alter table staff_auth_audit.request_login_journal enable row level security;
revoke all on staff_auth_audit.request_login_journal from public,outfoot_api,outfoot_auth,outfoot_auth_collector,outfoot_archive_importer;
create trigger immutable before update or delete on staff_auth_audit.request_login_journal for each row execute function staff_auth_audit.immutable();

create function staff_auth_audit.begin_request_login(eid uuid,subject uuid) returns void
language plpgsql security definer set search_path=pg_catalog as $$
declare old staff_auth_audit.request_login_journal;
begin
 if eid is null or subject is null or not exists(select 1 from staff_auth."user" where id=subject) then
  raise exception 'EVENT_INVALID' using errcode='22023';end if;
 -- Do not permit this new API to relabel a legacy success after the fact.
 if exists(select 1 from staff_auth_audit.events where event_id=eid) then raise exception 'EVENT_REUSED' using errcode='23505';end if;
 insert into staff_auth_audit.request_login_journal(event_id,stage,auth_id) values(eid,'PENDING',subject) on conflict do nothing;
 select * into old from staff_auth_audit.request_login_journal where event_id=eid and stage='PENDING';
 if old.auth_id is distinct from subject then raise exception 'EVENT_REUSED' using errcode='23505';end if;
end$$;

create function staff_auth_audit.finish_request_login(eid uuid,decision text) returns void
language plpgsql security definer set search_path=pg_catalog as $$
declare pending staff_auth_audit.request_login_journal;
begin
 if eid is null or decision is null or decision not in ('APPROVED','REJECTED') then raise exception 'EVENT_INVALID' using errcode='22023';end if;
 -- Serialize finalizers without mutating the immutable pending row.
 select * into pending from staff_auth_audit.request_login_journal where event_id=eid and stage='PENDING' for update;
 if not found then raise exception 'EVENT_INVALID' using errcode='22023';end if;
 if decision='APPROVED' then
  if exists(select 1 from staff_auth_audit.request_login_journal where event_id=eid and stage='REJECTED') then
   raise exception 'EVENT_REJECTED' using errcode='42501';end if;
  -- A collector cannot approve a made-up success or another subject's session.
  if not exists(select 1 from staff_auth_audit.events e join staff_auth.session s
   on s."auditEventId"=e.event_id::text and s."userId"=e.auth_id
   where e.event_id=eid and e.kind='LOGIN_SUCCEEDED' and e.auth_id=pending.auth_id and s."userId"=pending.auth_id) then
   raise exception 'AUTH_REJECTED' using errcode='42501';end if;
 end if;
 -- REJECTED also works after session deletion or an unknown INSERT/COMMIT.
 insert into staff_auth_audit.request_login_journal(event_id,stage,auth_id) values(eid,decision,pending.auth_id) on conflict do nothing;
end$$;

create function staff_auth_audit.request_login_result(eid uuid) returns text
language sql stable security definer set search_path=pg_catalog as $$
 select case
  when exists(select 1 from staff_auth_audit.request_login_journal where event_id=eid and stage='REJECTED') then 'FAILED'
  when exists(select 1 from staff_auth_audit.request_login_journal where event_id=eid and stage='PENDING')
   and not exists(select 1 from staff_auth_audit.request_login_journal where event_id=eid and stage='APPROVED') then 'UNKNOWN'
  else 'SUCCEEDED' end
$$;
revoke all on function staff_auth_audit.begin_request_login(uuid,uuid),staff_auth_audit.finish_request_login(uuid,text),staff_auth_audit.request_login_result(uuid) from public,outfoot_api,outfoot_auth,outfoot_auth_collector,outfoot_archive_importer;
grant execute on function staff_auth_audit.begin_request_login(uuid,uuid),staff_auth_audit.finish_request_login(uuid,text) to outfoot_auth_collector;

create or replace function staff_auth_audit.last_login(actor uuid) returns timestamptz language plpgsql security definer set search_path=pg_catalog as $$
declare result timestamptz;
begin
 if not exists(select 1 from public.app_users a join public.organizations o on o.id=a.organization_id where a.auth_user_id=actor and a.status='ACTIVE' and o.status='ACTIVE') then
  raise exception 'FORBIDDEN' using errcode='42501';end if;
 select max(occurred_at) into result from staff_auth_audit.events where auth_id=actor and kind='LOGIN_SUCCEEDED' and staff_auth_audit.request_login_result(event_id)='SUCCEEDED';return result;
end$$;

create or replace function staff_auth_audit.admin_records(actor uuid,org uuid,operation text,f jsonb) returns jsonb
language plpgsql security definer set search_path=pg_catalog as $$
declare a public.app_users;n integer;rows_json jsonb;next_cursor jsonb;
begin
 select * into a from public.app_users where id=actor and organization_id=org for share;
 if not found or a.status<>'ACTIVE' then raise exception 'ACCOUNT_DISABLED' using errcode='PT403';end if;
 if a.role<>'ADMIN' then raise exception 'FORBIDDEN' using errcode='PT403';end if;
 perform id from public.organizations where id=org and status='ACTIVE' for share;
 if not found then raise exception 'ACCOUNT_DISABLED' using errcode='PT403';end if;
 if operation='logins' then
  select coalesce(jsonb_agg(jsonb_build_object('id',u.id,'lastLoginAt',
   (select max(e.occurred_at) from staff_auth_audit.events e where e.organization_id=org and e.target_user_id=u.id and e.kind='LOGIN_SUCCEEDED' and staff_auth_audit.request_login_result(e.event_id)='SUCCEEDED')) order by u.id),'[]'::jsonb)
  into rows_json from public.app_users u where u.organization_id=org;
  return jsonb_build_object('users',rows_json,'source','NODE_LOGIN_AUDIT');
 end if;
 n:=coalesce((f->>'limit')::integer,20);
 if operation<>'audit' or n<1 or n>50 or jsonb_typeof(f)<>'object' then raise exception 'VALIDATION_ERROR' using errcode='PT400';end if;
 select coalesce(jsonb_agg(q.item order by q.at desc,q.id desc,q.item->>'source' desc),'[]'::jsonb) into rows_json from (
  select r.* from staff_auth_audit.admin_rows(org) r where
   (f->>'actorId' is null or r.item->>'actorId'=f->>'actorId') and (f->>'actorType' is null or r.item->>'actorType'=f->>'actorType')
   and (f->>'action' is null or r.item->>'action'=f->>'action') and (f->>'entityType' is null or r.item->>'entityType'=f->>'entityType')
   and (f->>'entityId' is null or r.item->>'entityId'=f->>'entityId') and (f->>'consultationId' is null or r.item->>'consultationId'=f->>'consultationId')
   and (f->>'result' is null or r.item->>'result'=f->>'result')
   and (f->>'from' is null or r.at>=((f->>'from')::date::timestamp at time zone 'Asia/Seoul'))
   and (f->>'to' is null or r.at<(((f->>'to')::date+1)::timestamp at time zone 'Asia/Seoul'))
   and (f->'cursor'->>'id' is null or (r.at,r.id,r.item->>'source')<((f->'cursor'->>'at')::timestamptz,(f->'cursor'->>'id')::uuid,coalesce(f->'cursor'->>'source','')))
  order by r.at desc,r.id desc,r.item->>'source' desc limit n+1) q;
 if jsonb_array_length(rows_json)>n then rows_json:=rows_json-n;next_cursor:=jsonb_build_object('at',rows_json->-1->>'occurredAt','id',rows_json->-1->>'id','source',rows_json->-1->>'source');end if;
 return jsonb_build_object('records',rows_json,'nextCursor',next_cursor,'authenticationCoverage','PASSWORD_FAILURES',
  'passwordFailureCollection',jsonb_build_object('runtimeStatus','UNVERIFIED','lastCollectedAt',
   (select max(collected_at) from staff_auth_audit.events where organization_id=org and kind='PASSWORD_MISMATCH')));
end$$;

create or replace function staff_auth_audit.admin_rows(org uuid) returns table(id uuid,at timestamptz,item jsonb)
language sql stable security definer set search_path=pg_catalog as $$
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
 union all select e.event_id,e.occurred_at,jsonb_build_object('id',e.event_id,'occurredAt',e.occurred_at,
 'actorType',case when outcome.result='SUCCEEDED' then 'AUTH' else 'UNVERIFIED' end,
 'actorId',case when outcome.result='SUCCEEDED' then e.target_user_id else null end,
 'actorName',case when outcome.result='SUCCEEDED' then u.display_name else null end,
 'action',case when outcome.result='FAILED' then 'LOGIN_FAILED' when outcome.result='UNKNOWN' then 'UNKNOWN' else 'LOGIN_SUCCEEDED' end,
 'entityType','APP_USER','entityId',e.target_user_id,'requestId',null,'source','NODE_BETTER_AUTH',
 'metadata',case when e.kind='PASSWORD_MISMATCH' then jsonb_build_object('reason','PASSWORD_MISMATCH','collectedAt',e.collected_at)
  when outcome.result='FAILED' then jsonb_build_object('reason','LOGIN_NOT_COMPLETED') else '{}'::jsonb end,
 'result',outcome.result,'consultationId',null)
 from staff_auth_audit.events e left join public.app_users u on u.id=e.target_user_id and u.organization_id=org
 cross join lateral (select case when e.kind='PASSWORD_MISMATCH' then 'FAILED' else staff_auth_audit.request_login_result(e.event_id) end as result) outcome
 where e.organization_id=org and e.target_user_id is not null
 union all select e.id,e.occurred_at,jsonb_build_object('id',e.id,'occurredAt',e.occurred_at,
 'actorType',case when e.actor_user_id is null then 'UNVERIFIED' else 'AUTH' end,'actorId',e.actor_user_id,'actorName',null,
 'action',case e.kind when 'PASSWORD_MISMATCH' then 'LOGIN_FAILED' when 'LOGIN_SUCCEEDED' then 'LOGIN_SUCCEEDED' else 'UNKNOWN' end,
 'entityType','APP_USER','entityId',e.target_user_id,'requestId',null,'source','AUTH_ARCHIVE','metadata','{}'::jsonb,
 'result',case e.kind when 'PASSWORD_MISMATCH' then 'FAILED' when 'LOGIN_SUCCEEDED' then 'SUCCEEDED' else 'UNKNOWN' end,'consultationId',null,
 'archive',jsonb_build_object('sourceSystem',e.source_system,'sourceInstance',e.source_instance,'stream',e.stream,'originalEventId',e.original_event_id,
 'importedAt',e.imported_at,'coverage',e.coverage,'dataOrigin',e.data_origin,'affiliationEvidence',e.affiliation_evidence))
 from staff_auth_audit.archive_events e where e.organization_id=org and e.affiliation_evidence='AT_EVENT'
$$;

