-- M03D normalized synthetic history, deliberately separate from native events.
create table staff_auth_audit.archive_approvals(
 batch_id uuid primary key,fixture_id uuid not null,payload_hash bytea not null check(octet_length(payload_hash)=32),
 approved_at timestamptz not null default clock_timestamp()
);
create table staff_auth_audit.archive_batches(
 batch_id uuid primary key references staff_auth_audit.archive_approvals(batch_id),fixture_id uuid not null,
 payload_hash bytea not null check(octet_length(payload_hash)=32),schema_version integer not null check(schema_version=1),
 transform_version text not null check(transform_version='synthetic-v1'),source_system text not null check(source_system='SUPABASE'),
 source_instance uuid not null,stream text not null check(stream in ('AUTH_LOG','PASSWORD_HOOK')),
 imported_at timestamptz not null default clock_timestamp(),state text not null check(state='COMPLETED'),
 checked_count integer not null check(checked_count between 1 and 100),inserted_count integer not null,duplicate_count integer not null,
 check(inserted_count>=0 and duplicate_count>=0 and inserted_count+duplicate_count=checked_count)
);
create table staff_auth_audit.archive_events(
 id uuid primary key default gen_random_uuid(),fixture_id uuid not null,batch_id uuid not null references staff_auth_audit.archive_batches(batch_id) deferrable initially deferred,
 source_system text not null check(source_system='SUPABASE'),source_instance uuid not null,stream text not null check(stream in ('AUTH_LOG','PASSWORD_HOOK')),
 original_event_id uuid not null,event_hash bytea not null check(octet_length(event_hash)=32),occurred_at timestamptz not null,imported_at timestamptz not null default clock_timestamp(),
 kind text not null check(kind in ('LOGIN_SUCCEEDED','PASSWORD_MISMATCH','UNKNOWN')),coverage text not null check(coverage in ('SUCCESS_ONLY','CONFIRMED_PASSWORD_MISMATCH','UNKNOWN')),
 actor_user_id uuid,target_auth_id uuid,target_user_id uuid,organization_id uuid,affiliation_evidence text not null check(affiliation_evidence in ('AT_EVENT','UNKNOWN')),
 data_origin text not null default 'SYNTHETIC' check(data_origin='SYNTHETIC'),
 unique(source_system,source_instance,stream,original_event_id),
 check((affiliation_evidence='UNKNOWN' and organization_id is null and target_user_id is null and actor_user_id is null) or (affiliation_evidence='AT_EVENT' and organization_id is not null and target_user_id is not null)),
 check((kind='PASSWORD_MISMATCH' and stream='PASSWORD_HOOK' and coverage='CONFIRMED_PASSWORD_MISMATCH' and target_auth_id is not null and actor_user_id is null)
 or (kind='LOGIN_SUCCEEDED' and stream='AUTH_LOG' and coverage='SUCCESS_ONLY' and target_auth_id is not null and (actor_user_id is null or actor_user_id=target_user_id))
 or (kind='UNKNOWN' and coverage='UNKNOWN' and actor_user_id is null))
);
create index archive_events_org_time on staff_auth_audit.archive_events(organization_id,occurred_at desc,id desc);
alter table staff_auth_audit.archive_approvals enable row level security;
alter table staff_auth_audit.archive_batches enable row level security;
alter table staff_auth_audit.archive_events enable row level security;
revoke all on staff_auth_audit.archive_approvals,staff_auth_audit.archive_batches,staff_auth_audit.archive_events from public,outfoot_api,outfoot_auth,outfoot_auth_collector,outfoot_archive_importer;
create trigger immutable before update or delete on staff_auth_audit.archive_approvals for each row execute function staff_auth_audit.immutable();
create trigger immutable before update or delete on staff_auth_audit.archive_batches for each row execute function staff_auth_audit.immutable();
create trigger immutable before update or delete on staff_auth_audit.archive_events for each row execute function staff_auth_audit.immutable();

-- Approval must be registered by the owned-fixture tool through bootstrap, never by the importer/API/Auth.
create function staff_auth_audit.import_archive(p jsonb,apply boolean default false) returns jsonb
language plpgsql security definer set search_path=pg_catalog as $$
declare h bytea;b uuid;f uuid;e jsonb;old bytea;added integer:=0;duplicates integer:=0;saved staff_auth_audit.archive_batches;
begin
 if octet_length(p::text)>131072 or p->>'schemaVersion'<>'1' or p->>'transformVersion'<>'synthetic-v1' or p->>'dataOrigin'<>'SYNTHETIC'
 or p->>'sourceSystem'<>'SUPABASE' or p->>'stream' not in ('AUTH_LOG','PASSWORD_HOOK') or jsonb_typeof(p->'events')<>'array'
 or jsonb_array_length(p->'events') not between 1 and 100 then raise exception 'ARCHIVE_INVALID' using errcode='PT400';end if;
 b:=(p->>'batchId')::uuid;f:=(p->>'fixtureId')::uuid;h:=sha256(convert_to(p::text,'UTF8'));
 if not exists(select 1 from staff_auth_audit.archive_approvals where batch_id=b and fixture_id=f and payload_hash=h) then raise exception 'ARCHIVE_NOT_APPROVED' using errcode='PT403';end if;
 perform pg_advisory_xact_lock(17003,44);
 select * into saved from staff_auth_audit.archive_batches where batch_id=b;
 if found then
  if saved.payload_hash<>h then raise exception 'ARCHIVE_CONFLICT' using errcode='PT409';end if;
  return jsonb_build_object('state','COMPLETED','replayed',true,'inserted',saved.inserted_count,'duplicates',saved.duplicate_count);
 end if;
 for e in select value from jsonb_array_elements(p->'events') loop
  select event_hash into old from staff_auth_audit.archive_events where source_system=p->>'sourceSystem' and source_instance=(p->>'sourceInstance')::uuid and stream=p->>'stream' and original_event_id=(e->>'eventId')::uuid;
  if found then
   if old<>sha256(convert_to(e::text,'UTF8')) then raise exception 'ARCHIVE_CONFLICT' using errcode='PT409';end if;
   duplicates:=duplicates+1;
  else
   added:=added+1;
   if apply then insert into staff_auth_audit.archive_events(fixture_id,batch_id,source_system,source_instance,stream,original_event_id,event_hash,occurred_at,kind,coverage,actor_user_id,target_auth_id,target_user_id,organization_id,affiliation_evidence)
    values(f,b,p->>'sourceSystem',(p->>'sourceInstance')::uuid,p->>'stream',(e->>'eventId')::uuid,sha256(convert_to(e::text,'UTF8')),(e->>'occurredAt')::timestamptz,e->>'kind',e->>'coverage',(e->>'actorUserId')::uuid,(e->>'targetAuthId')::uuid,(e->>'targetUserId')::uuid,(e->>'organizationId')::uuid,e->>'affiliationEvidence');end if;
  end if;
 end loop;
 if apply then insert into staff_auth_audit.archive_batches(batch_id,fixture_id,payload_hash,schema_version,transform_version,source_system,source_instance,stream,state,checked_count,inserted_count,duplicate_count)
 values(b,f,h,1,'synthetic-v1',p->>'sourceSystem',(p->>'sourceInstance')::uuid,p->>'stream','COMPLETED',jsonb_array_length(p->'events'),added,duplicates);end if;
 return jsonb_build_object('state',case when apply then 'COMPLETED' else 'VALIDATED' end,'replayed',false,'inserted',added,'duplicates',duplicates);
end$$;
create function staff_auth_audit.archive_status(b uuid) returns jsonb language sql stable security definer set search_path=pg_catalog as $$
 select coalesce((select jsonb_build_object('state',state,'inserted',inserted_count,'duplicates',duplicate_count,'importedAt',imported_at,'schemaVersion',schema_version,'transformVersion',transform_version,'contentHash',encode(payload_hash,'hex')) from staff_auth_audit.archive_batches where batch_id=b),jsonb_build_object('state','ABSENT'))
$$;
revoke all on function staff_auth_audit.import_archive(jsonb,boolean),staff_auth_audit.archive_status(uuid) from public;
grant usage on schema staff_auth_audit to outfoot_archive_importer;
grant execute on function staff_auth_audit.import_archive(jsonb,boolean),staff_auth_audit.archive_status(uuid) to outfoot_archive_importer;

-- Original business/native projections remain identical; archive never joins current account attribution.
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
 'actorType',case when e.kind='PASSWORD_MISMATCH' then 'UNVERIFIED' else 'AUTH' end,
 'actorId',case when e.kind='PASSWORD_MISMATCH' then null else e.target_user_id end,
 'actorName',case when e.kind='PASSWORD_MISMATCH' then null else u.display_name end,
 'action',case when e.kind='PASSWORD_MISMATCH' then 'LOGIN_FAILED' else 'LOGIN_SUCCEEDED' end,
 'entityType','APP_USER','entityId',e.target_user_id,'requestId',null,'source','NODE_BETTER_AUTH',
 'metadata',case when e.kind='PASSWORD_MISMATCH' then jsonb_build_object('reason','PASSWORD_MISMATCH','collectedAt',e.collected_at) else '{}'::jsonb end,
 'result',case when e.kind='PASSWORD_MISMATCH' then 'FAILED' else 'SUCCEEDED' end,'consultationId',null)
 from staff_auth_audit.events e left join public.app_users u on u.id=e.target_user_id and u.organization_id=org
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
