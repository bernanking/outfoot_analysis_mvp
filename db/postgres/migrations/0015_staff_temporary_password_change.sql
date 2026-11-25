alter table public.audit_logs drop constraint audit_logs_action_check;
alter table public.audit_logs add constraint audit_logs_action_check check(action in (
 'USER_CREATED','USER_DEACTIVATED','USER_REACTIVATED','USER_ROLE_CHANGED','USER_PASSWORD_RESET','USER_PROVISIONING_CANCELLED','USER_PASSWORD_CHANGED',
 'PATIENT_CREATED','PATIENT_UPDATED','CONSULTATION_CREATED','CONSULTATION_REASSIGNED','QUESTIONNAIRE_LINK_ISSUED','QUESTIONNAIRE_LINK_REVOKED',
 'QUESTIONNAIRE_SUBMITTED','VISIT_SAVED','MEDIA_RESERVED','MEDIA_COMPLETED','MEDIA_REMOVED','MEDIA_ASSESSED','FOOTPRINT_SLOT_UPDATED',
 'FOOTPRINT_JOB_REQUESTED','FOOTPRINT_JOB_RETRIED','AI_JOB_REQUESTED','AI_JOB_RETRIED','FINAL_REPORT_FINALIZED','FINAL_REPORT_REVISED',
 'CONSULTATION_DELETED','FOOTPRINT_JOB_FINISHED','AI_JOB_FINISHED'));

-- The Node auth adapter verifies the signed cookie and current password first.
-- Recheck their binding under the same staff -> organization -> auth lock order
-- as account management, then change the credential, flag and audit together.
create function staff_auth.change_temporary_password(
 actor uuid, org uuid, auth_id uuid, session_id uuid, expected_role text,
 expected_auth_version integer, encoded text, request_id uuid
) returns boolean
language plpgsql security definer set search_path=pg_catalog as $$
declare staff public.app_users;
begin
 if encoded is null or encoded !~ '^[a-f0-9]{32}:[a-f0-9]{128}$' or request_id is null then
  raise exception 'VALIDATION_ERROR' using errcode='PT400';
 end if;

 select * into staff from public.app_users
 where id=actor and organization_id=org for update;
 if not found or staff.status<>'ACTIVE' or staff.auth_user_id is distinct from auth_id
    or staff.role::text is distinct from expected_role or not staff.password_change_required then
  return false;
 end if;

 perform id from public.organizations where id=org and status='ACTIVE' for share;
 if not found then return false; end if;

 perform id from staff_auth."user"
 where id=auth_id and username=staff.login_id and not banned and "authVersion"=expected_auth_version
 for update;
 if not found then return false; end if;

 perform id from staff_auth.session
 where id=session_id and "userId"=auth_id and "authVersion"=expected_auth_version
   and "expiresAt">clock_timestamp()
 for update;
 if not found then return false; end if;

 -- The existing credential triggers revoke every old session and fence
 -- in-flight logins against the previous credential generation.
 update staff_auth.account set password=encoded, "updatedAt"=clock_timestamp()
 where "userId"=auth_id and "providerId"='credential' and password is distinct from encoded;
 if not found then return false; end if;

 update public.app_users set password_change_required=false, version=version+1,
   updated_at=clock_timestamp() where id=actor;
 insert into public.audit_logs
  (organization_id, actor_user_id, actor_type, action, entity_type, entity_id, request_id)
 values(org, actor, 'STAFF', 'USER_PASSWORD_CHANGED', 'APP_USER', actor, request_id::text);
 return true;
end$$;

revoke all on function staff_auth.change_temporary_password(uuid,uuid,uuid,uuid,text,integer,text,uuid) from public;
grant execute on function staff_auth.change_temporary_password(uuid,uuid,uuid,uuid,text,integer,text,uuid) to outfoot_auth;
