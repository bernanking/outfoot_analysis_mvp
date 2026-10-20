-- M03B: an in-flight password check must not issue a session after reset/ban.
alter table staff_auth."user" add column "authVersion" integer not null default 1 check("authVersion">0);
alter table staff_auth.session add column "authVersion" integer not null default 1;
create function staff_auth.bump_auth_version() returns trigger language plpgsql security definer set search_path=pg_catalog as $$
begin
 if tg_table_name='user' then
  if new.banned is distinct from old.banned or new.username is distinct from old.username then new."authVersion":=old."authVersion"+1;end if;
  return new;
 end if;
 if new.password is distinct from old.password then update staff_auth."user" set "authVersion"="authVersion"+1 where id=new."userId";end if;
 return new;
end$$;
revoke all on function staff_auth.bump_auth_version() from public;
create trigger auth_version before update on staff_auth."user" for each row execute function staff_auth.bump_auth_version();
create trigger auth_version after update on staff_auth.account for each row execute function staff_auth.bump_auth_version();
create or replace function staff_auth_audit.session_issued() returns trigger language plpgsql security definer set search_path=pg_catalog as $$
declare u public.app_users;o public.organizations;v integer;is_banned boolean;login text;
begin
 select * into u from public.app_users where auth_user_id=new."userId" for share;
 if not found or u.status<>'ACTIVE' then raise exception 'AUTH_REJECTED' using errcode='42501';end if;
 select * into o from public.organizations where id=u.organization_id for share;
 if not found or o.status<>'ACTIVE' then raise exception 'AUTH_REJECTED' using errcode='42501';end if;
 select "authVersion",banned,username into v,is_banned,login from staff_auth."user" where id=new."userId" for share;
 if not found or is_banned or login<>u.login_id or v<>new."authVersion" then
  raise exception 'AUTH_REJECTED' using errcode='42501';end if;
 perform staff_auth_audit.append_event(new."auditEventId"::uuid,new."auditOccurredAt",'LOGIN_SUCCEEDED',new."userId");
 return new;
end$$;
