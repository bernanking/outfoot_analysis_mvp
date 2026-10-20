-- M03C. No passwords in request history; no public/library admin endpoint.
create table staff_auth.account_requests (
 organization_id uuid not null,request_key uuid not null,actor_id uuid not null,
 operation text not null check(operation in ('CREATE','RESUME','CANCEL','RESET','UPDATE')),
 fingerprint text not null check(fingerprint ~ '^[a-f0-9]{64}$'),requested_target uuid,target_id uuid,
 result jsonb,created_at timestamptz not null default clock_timestamp(),completed_at timestamptz,
 primary key(organization_id,request_key),
 check(result is null or (not(result ? 'temporaryPassword') or result->'temporaryPassword'='null'::jsonb))
);
create table staff_auth.account_ownership (
 auth_id uuid primary key references staff_auth."user" on delete cascade,
 app_user_id uuid not null unique,organization_id uuid not null,created_at timestamptz not null default clock_timestamp()
);
alter table staff_auth.account_requests enable row level security;
alter table staff_auth.account_ownership enable row level security;
revoke all on staff_auth.account_requests,staff_auth.account_ownership from public,outfoot_api,outfoot_auth;

create function staff_auth.require_admin(actor uuid,org uuid,target uuid default null) returns void
language plpgsql security definer set search_path=pg_catalog as $$
declare a public.app_users;
begin
 -- Same order as business services: sorted staff, organization, Auth/request rows.
 perform id from public.app_users where organization_id=org and id=any(array[actor,target]) order by id for update;
 select * into a from public.app_users where id=actor and organization_id=org;
 if not found or a.status<>'ACTIVE' then raise exception 'ACCOUNT_DISABLED' using errcode='PT403';end if;
 if a.role<>'ADMIN' then raise exception 'FORBIDDEN' using errcode='PT403';end if;
 perform id from public.organizations where id=org and status='ACTIVE' for share;
 if not found then raise exception 'ACCOUNT_DISABLED' using errcode='PT403';end if;
end$$;

create function staff_auth.claim_account_request(actor uuid,org uuid,k uuid,op text,fp text,target uuid) returns jsonb
language plpgsql security definer set search_path=pg_catalog as $$
declare r staff_auth.account_requests;
begin
 perform staff_auth.require_admin(actor,org,target);
 if k is null or fp is null or op not in ('CREATE','RESUME','CANCEL','RESET','UPDATE') then raise exception 'VALIDATION_ERROR' using errcode='PT400';end if;
 insert into staff_auth.account_requests(organization_id,request_key,actor_id,operation,fingerprint,requested_target,target_id)
 values(org,k,actor,op,fp,target,target) on conflict do nothing;
 select * into r from staff_auth.account_requests where organization_id=org and request_key=k for update;
 if r.actor_id<>actor or r.operation<>op or r.fingerprint<>fp or r.requested_target is distinct from target then raise exception 'REQUEST_KEY_REUSED' using errcode='PT409';end if;
 return jsonb_build_object('targetId',r.target_id,'result',r.result);
end$$;
create function staff_auth.reserve_account_request(actor uuid,org uuid,k uuid,target uuid) returns void
language plpgsql security definer set search_path=pg_catalog as $$
begin
 perform staff_auth.require_admin(actor,org,target);
 if not exists(select 1 from public.app_users where id=target and organization_id=org and status='PENDING') then raise exception 'INVALID_STATE' using errcode='PT409';end if;
 update staff_auth.account_requests set target_id=target where organization_id=org and request_key=k and actor_id=actor and operation='CREATE' and target_id is null and result is null;
 if not found then raise exception 'REQUEST_KEY_REUSED' using errcode='PT409';end if;
end$$;
create function staff_auth.finish_account_request(actor uuid,org uuid,k uuid,value jsonb) returns void
language plpgsql security definer set search_path=pg_catalog as $$
declare r staff_auth.account_requests;
begin
 -- Caller already holds sorted staff locks. No new target locks after ledger lock.
 perform staff_auth.require_admin(actor,org);
 select * into r from staff_auth.account_requests where organization_id=org and request_key=k and actor_id=actor for update;
 if not found or r.result is not null then raise exception 'REQUEST_KEY_REUSED' using errcode='PT409';end if;
 if value is null or jsonb_typeof(value)<>'object' or octet_length(value::text)>8192 then raise exception 'VALIDATION_ERROR' using errcode='PT400';end if;
 update staff_auth.account_requests set result=value,completed_at=clock_timestamp() where organization_id=org and request_key=k;
 -- A resume/cancel settles the original create, without replaying a credential.
 if r.operation in ('RESUME','CANCEL') then
  update staff_auth.account_requests set result=value,completed_at=clock_timestamp()
  where organization_id=org and operation='CREATE' and target_id=r.target_id and result is null;
 end if;
end$$;

create function staff_auth.manage_account(actor uuid,org uuid,target uuid,op text,encoded text default null) returns void
language plpgsql security definer set search_path=pg_catalog as $$
declare u public.app_users;auth staff_auth."user";owned boolean;
begin
 perform staff_auth.require_admin(actor,org,target);
 if actor=target then raise exception 'SELF_CHANGE_NOT_ALLOWED' using errcode='PT409';end if;
 select * into u from public.app_users where id=target and organization_id=org;
 if not found then raise exception 'NOT_FOUND' using errcode='PT404';end if;
 if u.auth_user_id is null then raise exception 'INVALID_STATE' using errcode='PT409';end if;
 select * into auth from staff_auth."user" where id=u.auth_user_id for update;
 owned:=exists(select 1 from staff_auth.account_ownership where auth_id=u.auth_user_id and app_user_id=target and organization_id=org);
 if op in ('PROVISION','CANCEL') then
  if u.status<>'PENDING' then raise exception 'INVALID_STATE' using errcode='PT409';end if;
  if auth.id is not null and (not owned or auth.username<>u.login_id) then raise exception 'AUTH_ACCOUNT_CONFLICT' using errcode='PT409';end if;
 else
  if u.status='PENDING' or auth.id is null or auth.username<>u.login_id then raise exception 'AUTH_ACCOUNT_CONFLICT' using errcode='PT409';end if;
 end if;
 if op in ('PROVISION','RESET') then
  -- Better Auth1.7.10 default scrypt encoding; never accept a plaintext password.
  if encoded is null or encoded !~ '^[a-f0-9]{32}:[a-f0-9]{128}$' then raise exception 'VALIDATION_ERROR' using errcode='PT400';end if;
  if op='PROVISION' and auth.id is null then
   if exists(select 1 from staff_auth."user" where username=u.login_id or email=u.login_id||'@staff.outfoot.test') then raise exception 'AUTH_ACCOUNT_CONFLICT' using errcode='PT409';end if;
   insert into staff_auth."user"(id,name,email,"emailVerified",username) values(u.auth_user_id,u.display_name,u.login_id||'@staff.outfoot.test',true,u.login_id);
   insert into staff_auth.account_ownership(auth_id,app_user_id,organization_id) values(u.auth_user_id,target,org);
   insert into staff_auth.account("accountId","providerId","userId",password,"updatedAt") values(u.auth_user_id::text,'credential',u.auth_user_id,encoded,clock_timestamp());
  else
   update staff_auth.account set password=encoded,"updatedAt"=clock_timestamp() where "userId"=u.auth_user_id and "providerId"='credential';
   if not found then raise exception 'AUTH_ACCOUNT_CONFLICT' using errcode='PT409';end if;
  end if;
 elsif op in ('DISABLE','ENABLE') then
  update staff_auth."user" set banned=(op='DISABLE'),"updatedAt"=clock_timestamp() where id=u.auth_user_id;
 elsif op='CANCEL' then
  if auth.id is not null then delete from staff_auth."user" where id=u.auth_user_id;end if;
 else raise exception 'VALIDATION_ERROR' using errcode='PT400';end if;
end$$;

-- An already settled request is immutable. A pending result can only settle once.
create function staff_auth.account_request_immutable() returns trigger language plpgsql set search_path=pg_catalog as $$
begin
 if tg_op='DELETE' or old.result is not null or
  (new.organization_id,new.request_key,new.actor_id,new.operation,new.fingerprint,new.requested_target,new.created_at)
  is distinct from (old.organization_id,old.request_key,old.actor_id,old.operation,old.fingerprint,old.requested_target,old.created_at) then
  raise exception 'IMMUTABLE' using errcode='42501';end if;
 return new;
end$$;
create trigger account_request_immutable before update or delete on staff_auth.account_requests for each row execute function staff_auth.account_request_immutable();
revoke execute on function staff_auth.require_admin(uuid,uuid,uuid),staff_auth.claim_account_request(uuid,uuid,uuid,text,text,uuid),staff_auth.reserve_account_request(uuid,uuid,uuid,uuid),staff_auth.finish_account_request(uuid,uuid,uuid,jsonb),staff_auth.manage_account(uuid,uuid,uuid,text,text),staff_auth.account_request_immutable() from public;
grant usage on schema staff_auth to outfoot_api;
grant execute on function staff_auth.require_admin(uuid,uuid,uuid),staff_auth.claim_account_request(uuid,uuid,uuid,text,text,uuid),staff_auth.reserve_account_request(uuid,uuid,uuid,uuid),staff_auth.finish_account_request(uuid,uuid,uuid,jsonb),staff_auth.manage_account(uuid,uuid,uuid,text,text) to outfoot_api;
