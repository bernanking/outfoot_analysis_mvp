-- M03C: business projection preserved from T16; Auth is the new event source only.
create function staff_auth_audit.admin_rows(org uuid) returns table(id uuid,at timestamptz,item jsonb)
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
 'actorType',case when e.kind='PASSWORD_MISMATCH' then 'UNVERIFIED' else 'AUTH' end,
 'actorId',case when e.kind='PASSWORD_MISMATCH' then null else e.target_user_id end,
 'actorName',case when e.kind='PASSWORD_MISMATCH' then null else u.display_name end,
 'action',case when e.kind='PASSWORD_MISMATCH' then 'LOGIN_FAILED' else 'LOGIN_SUCCEEDED' end,
 'entityType','APP_USER','entityId',e.target_user_id,'requestId',null,'source','NODE_BETTER_AUTH',
 'metadata',case when e.kind='PASSWORD_MISMATCH' then jsonb_build_object('reason','PASSWORD_MISMATCH','collectedAt',e.collected_at) else '{}'::jsonb end,
 'result',case when e.kind='PASSWORD_MISMATCH' then 'FAILED' else 'SUCCEEDED' end,'consultationId',null)
 from staff_auth_audit.events e left join public.app_users u on u.id=e.target_user_id and u.organization_id=org
 where e.organization_id=org and e.target_user_id is not null
$$;
create function staff_auth_audit.admin_records(actor uuid,org uuid,operation text,f jsonb) returns jsonb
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
   (select max(e.occurred_at) from staff_auth_audit.events e where e.organization_id=org and e.target_user_id=u.id and e.kind='LOGIN_SUCCEEDED')) order by u.id),'[]'::jsonb)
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
revoke all on function staff_auth_audit.admin_rows(uuid),staff_auth_audit.admin_records(uuid,uuid,text,jsonb) from public;
grant execute on function staff_auth_audit.admin_records(uuid,uuid,text,jsonb) to outfoot_api;
