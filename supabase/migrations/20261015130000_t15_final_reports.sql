-- T15 proposals: immutable final revisions, separate editable draft and exact request replay.
alter table public.consultations add column analysis_input_version integer not null default 1 check(analysis_input_version>0);
update public.consultations set analysis_input_version=version;
grant select(analysis_input_version) on public.consultations to outfoot_api;

create table public.final_report_drafts (
 organization_id uuid not null, consultation_id uuid primary key, version integer not null check(version>0),
 base_revision_id uuid, content jsonb not null, basis jsonb not null, input_snapshot jsonb not null,
 saved_by uuid not null, saved_at timestamptz not null default clock_timestamp(), consumed_by uuid,
 foreign key(organization_id,consultation_id) references public.consultations(organization_id,id),
 foreign key(organization_id,saved_by) references public.app_users(organization_id,id),
 check(jsonb_typeof(content)='object' and jsonb_typeof(basis)='object' and octet_length(input_snapshot::text)<=524288),
 check(octet_length(content::text)<=65536)
);
create table public.final_report_revisions (
 id uuid primary key default gen_random_uuid(), organization_id uuid not null, consultation_id uuid not null,
 revision integer not null check(revision>0), previous_revision_id uuid, draft_version integer not null,
 consultation_version_after integer not null, report jsonb not null, input_snapshot jsonb not null,
 unique(organization_id,consultation_id,id), unique(consultation_id,revision), unique(consultation_id,draft_version),
 foreign key(organization_id,consultation_id) references public.consultations(organization_id,id),
 foreign key(organization_id,consultation_id,previous_revision_id) references public.final_report_revisions(organization_id,consultation_id,id),
 check(jsonb_typeof(report)='object' and octet_length(report::text)<=131072 and octet_length(input_snapshot::text)<=524288)
);
alter table public.final_report_drafts add foreign key(organization_id,consultation_id,base_revision_id) references public.final_report_revisions(organization_id,consultation_id,id);
alter table public.final_report_drafts add foreign key(organization_id,consultation_id,consumed_by) references public.final_report_revisions(organization_id,consultation_id,id);
create table public.final_report_requests (
 organization_id uuid not null, consultation_id uuid not null, idempotency_key uuid not null,
 actor_id uuid not null, request_hash text not null check(request_hash ~ '^[a-f0-9]{64}$'), response jsonb not null,
 created_at timestamptz not null default clock_timestamp(), primary key(consultation_id,idempotency_key),
 foreign key(organization_id,consultation_id) references public.consultations(organization_id,id),
 foreign key(organization_id,actor_id) references public.app_users(organization_id,id),
 check(octet_length(response::text)<=131072)
);
alter table public.final_report_drafts enable row level security;
alter table public.final_report_revisions enable row level security;
alter table public.final_report_requests enable row level security;
revoke all on public.final_report_drafts,public.final_report_revisions,public.final_report_requests from public,anon,authenticated,service_role,outfoot_worker;
grant select(organization_id,consultation_id,version,base_revision_id,content,basis,input_snapshot,saved_by,saved_at,consumed_by),
 insert(organization_id,consultation_id,version,base_revision_id,content,basis,input_snapshot,saved_by),
 update(version,base_revision_id,content,basis,input_snapshot,saved_by,saved_at,consumed_by) on public.final_report_drafts to outfoot_api;
grant select(id,organization_id,consultation_id,revision,previous_revision_id,draft_version,consultation_version_after,report),
 insert(id,organization_id,consultation_id,revision,previous_revision_id,draft_version,consultation_version_after,report,input_snapshot) on public.final_report_revisions to outfoot_api;
grant select(organization_id,consultation_id,idempotency_key,actor_id,request_hash,response),
 insert(organization_id,consultation_id,idempotency_key,actor_id,request_hash,response) on public.final_report_requests to outfoot_api;
create policy final_draft_read on public.final_report_drafts for select to outfoot_api using(true);
create policy final_draft_insert on public.final_report_drafts for insert to outfoot_api with check(true);
create policy final_draft_update on public.final_report_drafts for update to outfoot_api using(true) with check(true);
create policy final_revision_read on public.final_report_revisions for select to outfoot_api using(true);
create policy final_revision_insert on public.final_report_revisions for insert to outfoot_api with check(true);
create policy final_request_read on public.final_report_requests for select to outfoot_api using(true);
create policy final_request_insert on public.final_report_requests for insert to outfoot_api with check(true);
create trigger final_revisions_immutable before update on public.final_report_revisions for each row execute function public.media_records_immutable();
create trigger final_requests_immutable before update on public.final_report_requests for each row execute function public.media_records_immutable();

-- Staff locks are already held. Narrow locks avoid granting UPDATE on organization identity.
create function public.lock_final_identity(org uuid, consult uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare c public.consultations; o public.organizations; p public.patients;
begin
 select * into c from public.consultations where organization_id=org and id=consult and deleted_at is null;
 if not found then return null; end if;
 select * into o from public.organizations where id=org for share;
 select * into p from public.patients where organization_id=org and id=c.patient_id and deleted_at is null for share;
 if not found then return null; end if;
 return jsonb_build_object('organizationName',o.name,'organizationStatus',o.status,'patientName',p.name);
end $$;
revoke all on function public.lock_final_identity(uuid,uuid) from public,anon,authenticated,service_role,outfoot_worker;
grant execute on function public.lock_final_identity(uuid,uuid) to outfoot_api;

create function public.final_report_check_insert() returns trigger language plpgsql security definer set search_path='' as $$
declare c public.consultations; d public.final_report_drafts; u public.app_users; prev uuid; next_revision integer;
begin
 select * into c from public.consultations where organization_id=new.organization_id and id=new.consultation_id for update;
 select * into d from public.final_report_drafts where organization_id=new.organization_id and consultation_id=c.id;
 select * into u from public.app_users where organization_id=new.organization_id and id=(new.report->>'finalizedBy')::uuid;
 select id into prev from public.final_report_revisions where consultation_id=c.id order by revision desc limit 1;
 select coalesce(max(revision),0)+1 into next_revision from public.final_report_revisions where consultation_id=c.id;
 if c.deleted_at is not null or c.status not in ('IN_VISIT','ANALYSIS_REVIEW','FINALIZED') or u.id is null or u.id<>c.practitioner_id
  or u.role<>'PRACTITIONER' or u.status<>'ACTIVE' or not exists(select 1 from public.organizations where id=new.organization_id and status='ACTIVE')
  or d.consultation_id is null or d.consumed_by is not null or d.version<>new.draft_version
  or new.consultation_version_after<>c.version+1 or new.revision<>next_revision or new.previous_revision_id is distinct from prev
  or d.base_revision_id is distinct from prev or new.report->'content' is distinct from d.content or new.report->'basis' is distinct from d.basis
  or new.input_snapshot is distinct from d.input_snapshot or new.report->>'id' is distinct from new.id::text
  or new.report->>'consultationId' is distinct from c.id::text or new.report->>'revision' is distinct from new.revision::text
  or (d.basis->>'consultationVersion')::integer<>c.version then
  raise exception 'final report boundary' using errcode='23514';
 end if;
 if d.content->>'sourceRunId' is not null and not exists(select 1 from public.ai_jobs j where j.id=(d.content->>'sourceRunId')::uuid
  and j.organization_id=c.organization_id and j.consultation_id=c.id and j.status='SUCCEEDED' and j.input_hash=d.basis->>'inputHash') then
  raise exception 'final report source' using errcode='23514'; end if;
 return new;
end $$;
create trigger final_revision_check before insert on public.final_report_revisions for each row execute function public.final_report_check_insert();
revoke all on function public.final_report_check_insert() from public,anon,authenticated,service_role,outfoot_api,outfoot_worker;

-- Workflow-only finalization increments optimistic version, not analysis input version.
create function public.consultation_analysis_version() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.version is distinct from old.version then
  if new.status='FINALIZED' and exists(select 1 from public.final_report_revisions r where r.consultation_id=new.id and r.consultation_version_after=new.version) then
   new.analysis_input_version:=old.analysis_input_version;
  else new.analysis_input_version:=new.version; end if;
 else new.analysis_input_version:=old.analysis_input_version; end if;
 return new;
end $$;
create trigger consultation_analysis_version before update on public.consultations for each row execute function public.consultation_analysis_version();
revoke all on function public.consultation_analysis_version() from public,anon,authenticated,service_role,outfoot_api,outfoot_worker;
create or replace function public.consultations_check_transition() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.status='FINALIZED' and (new.status is distinct from old.status or new.final_decision is distinct from old.final_decision or new.version is distinct from old.version) then
  if old.status not in ('IN_VISIT','ANALYSIS_REVIEW','FINALIZED') or not exists(select 1 from public.final_report_revisions r
   where r.consultation_id=new.id and r.consultation_version_after=new.version and r.report->'content'->>'decision'=new.final_decision) then
   raise exception 'consultation finalization requires revision' using errcode='23514'; end if;
 elsif new.status is distinct from old.status then
  if old.status='INTAKE' and new.status='QUESTIONNAIRE' then null;
  elsif old.status='QUESTIONNAIRE' and new.status='IN_VISIT' and old.deleted_at is null and new.deleted_at is null
   and exists(select 1 from public.questionnaire_submissions s where s.consultation_id=old.id)
   and exists(select 1 from public.visit_records v where v.consultation_id=old.id) then null;
  else raise exception 'consultation status transition is not allowed' using errcode='23514'; end if;
 elsif new.final_decision is distinct from old.final_decision then
  raise exception 'consultation final decision is set only by finalization' using errcode='23514';
 end if;
 return new;
end $$;
drop trigger consultations_status_transition on public.consultations;
create trigger consultations_status_transition before update of status,final_decision,version on public.consultations for each row execute function public.consultations_check_transition();
grant update(final_decision) on public.consultations to outfoot_api;

alter table public.audit_logs drop constraint audit_logs_action_check;
alter table public.audit_logs add constraint audit_logs_action_check check(action in (
 'USER_CREATED','USER_DEACTIVATED','USER_REACTIVATED','USER_ROLE_CHANGED','USER_PASSWORD_RESET','USER_PROVISIONING_CANCELLED',
 'PATIENT_CREATED','PATIENT_UPDATED','CONSULTATION_CREATED','CONSULTATION_REASSIGNED','QUESTIONNAIRE_LINK_ISSUED','QUESTIONNAIRE_LINK_REVOKED',
 'QUESTIONNAIRE_SUBMITTED','VISIT_SAVED','MEDIA_RESERVED','MEDIA_COMPLETED','MEDIA_REMOVED','MEDIA_ASSESSED','FOOTPRINT_SLOT_UPDATED',
 'FOOTPRINT_JOB_REQUESTED','FOOTPRINT_JOB_RETRIED','AI_JOB_REQUESTED','AI_JOB_RETRIED','FINAL_REPORT_FINALIZED','FINAL_REPORT_REVISED'));
alter table public.audit_logs add constraint final_report_audit_metadata check(action not in ('FINAL_REPORT_FINALIZED','FINAL_REPORT_REVISED')
 or (actor_type='STAFF' and entity_type='CONSULTATION' and metadata ?& array['reportId','revision','inputHash']
 and metadata-array['reportId','revision','inputHash','previousRevisionId']='{}'::jsonb));
