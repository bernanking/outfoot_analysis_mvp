-- A logical deletion preserves final report/status/input content; optimistic version still advances.
create or replace function public.consultations_check_transition() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if old.deleted_at is null and new.deleted_at is not null and new.deleted_by is not null and new.deletion_reason is not null
  and new.version=old.version+1
  and (to_jsonb(new)-array['deleted_at','deleted_by','deletion_reason','version','updated_at','analysis_input_version'])=(to_jsonb(old)-array['deleted_at','deleted_by','deletion_reason','version','updated_at','analysis_input_version']) then
  return new; -- Deletion changes workflow metadata only; it never authors a new report.
 end if;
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
create or replace function public.consultation_analysis_version() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if old.deleted_at is null and new.deleted_at is not null then
  new.analysis_input_version:=old.analysis_input_version;
 elsif new.version is distinct from old.version then
  if new.status='FINALIZED' and exists(select 1 from public.final_report_revisions r where r.consultation_id=new.id and r.consultation_version_after=new.version) then
   new.analysis_input_version:=old.analysis_input_version;
  else new.analysis_input_version:=new.version; end if;
 else new.analysis_input_version:=old.analysis_input_version; end if;
 return new;
end $$;
