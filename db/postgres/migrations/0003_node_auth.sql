-- M03B formal schema. Reviewed Better Auth 1.7.10 fields; NOT a PoC/legacy data migration.
revoke all on schema staff_auth,staff_auth_audit from public;
alter default privileges in schema staff_auth,staff_auth_audit revoke execute on functions from public;

create table staff_auth."user" (
 id uuid primary key default gen_random_uuid(),name text not null,email text not null unique,"emailVerified" boolean not null,
 image text,"createdAt" timestamptz not null default now(),"updatedAt" timestamptz not null default now(),
 username text not null unique check(length(username) between 3 and 32 and username ~ '^[a-z0-9]+([._-][a-z0-9]+)*$'),
 "displayUsername" text,banned boolean not null default false
);
create table staff_auth.session (
 id uuid primary key default gen_random_uuid(),"expiresAt" timestamptz not null,token text not null unique,
 "createdAt" timestamptz not null default now(),"updatedAt" timestamptz not null,
 "ipAddress" text check("ipAddress" is null),"userAgent" text check("userAgent" is null),
 "userId" uuid not null references staff_auth."user" on delete cascade,
 "auditEventId" text not null,"auditOccurredAt" timestamptz not null
);
create table staff_auth.account (
 id uuid primary key default gen_random_uuid(),"accountId" text not null,"providerId" text not null check("providerId"='credential'),
 "userId" uuid not null references staff_auth."user" on delete cascade,
 "accessToken" text check("accessToken" is null),"refreshToken" text check("refreshToken" is null),"idToken" text check("idToken" is null),
 "accessTokenExpiresAt" timestamptz,"refreshTokenExpiresAt" timestamptz,scope text,password text,
 "createdAt" timestamptz not null default now(),"updatedAt" timestamptz not null,
 unique("providerId","userId")
);
create table staff_auth.verification (
 id uuid primary key default gen_random_uuid(),identifier text not null,value text not null,"expiresAt" timestamptz not null,
 "createdAt" timestamptz not null default now(),"updatedAt" timestamptz not null default now()
);
create index on staff_auth.session("userId");
create index on staff_auth.account("userId");
create index on staff_auth.verification(identifier);

-- Auth UUID intentionally remains separate from business UUID. Existing app_users
-- has unique auth_user_id, with no legacy auth.users FK to remove. Mapping and
-- username equality are checked at session issuance AND each authenticated request.
create table staff_auth_audit.events (
 source text not null default 'NODE_BETTER_AUTH' check(source='NODE_BETTER_AUTH'),event_id uuid not null,
 occurred_at timestamptz not null,collected_at timestamptz not null default clock_timestamp(),
 kind text not null check(kind in ('LOGIN_SUCCEEDED','PASSWORD_MISMATCH')),auth_id uuid not null,
 target_user_id uuid,organization_id uuid,primary key(source,event_id),
 check((target_user_id is null)=(organization_id is null))
);
create index on staff_auth_audit.events(auth_id,occurred_at) where kind='LOGIN_SUCCEEDED';
create function staff_auth_audit.immutable() returns trigger language plpgsql set search_path=pg_catalog as $$
begin raise exception 'IMMUTABLE' using errcode='42501';end$$;
create trigger immutable before update or delete on staff_auth_audit.events for each row execute function staff_auth_audit.immutable();
create function staff_auth_audit.append_event(eid uuid,happened timestamptz,event_kind text,subject uuid) returns void
language plpgsql security definer set search_path=pg_catalog as $$
declare u public.app_users;old staff_auth_audit.events;
begin
 if eid is null or happened is null or event_kind not in ('LOGIN_SUCCEEDED','PASSWORD_MISMATCH')
  or not exists(select 1 from staff_auth."user" where id=subject) then raise exception 'EVENT_INVALID' using errcode='22023';end if;
 select a.* into u from public.app_users a join staff_auth."user" b on b.id=a.auth_user_id and b.username=a.login_id where b.id=subject;
 insert into staff_auth_audit.events(event_id,occurred_at,kind,auth_id,target_user_id,organization_id)
 values(eid,happened,event_kind,subject,u.id,u.organization_id) on conflict do nothing;
 select * into old from staff_auth_audit.events where source='NODE_BETTER_AUTH' and event_id=eid;
 if old.occurred_at is distinct from happened or old.kind is distinct from event_kind or old.auth_id is distinct from subject then
  raise exception 'EVENT_REUSED' using errcode='23505';
 end if;
end$$;
create function staff_auth_audit.password_mismatch(eid uuid,happened timestamptz,subject uuid) returns void
language sql security definer set search_path=pg_catalog as $$
 select staff_auth_audit.append_event(eid,happened,'PASSWORD_MISMATCH',subject)
$$;
create function staff_auth_audit.session_issued() returns trigger language plpgsql security definer set search_path=pg_catalog as $$
declare u public.app_users;o public.organizations;
begin
 select * into u from public.app_users where auth_user_id=new."userId" for share;
 if not found or u.status<>'ACTIVE' then raise exception 'AUTH_REJECTED' using errcode='42501';end if;
 select * into o from public.organizations where id=u.organization_id for share;
 if not found or o.status<>'ACTIVE' or not exists(select 1 from staff_auth."user" where id=new."userId" and username=u.login_id and not banned) then
  raise exception 'AUTH_REJECTED' using errcode='42501';end if;
 perform staff_auth_audit.append_event(new."auditEventId"::uuid,new."auditOccurredAt",'LOGIN_SUCCEEDED',new."userId");
 return new;
end$$;
create trigger session_issued after insert on staff_auth.session for each row execute function staff_auth_audit.session_issued();
create function staff_auth.revoke_on_change() returns trigger language plpgsql security definer set search_path=pg_catalog as $$
begin
 if tg_table_schema='public' then
  if new.status is distinct from old.status or new.auth_user_id is distinct from old.auth_user_id or new.login_id is distinct from old.login_id then
   delete from staff_auth.session where "userId"=old.auth_user_id or "userId"=new.auth_user_id;
  end if;
 elsif tg_table_name='account' then
  if new.password is distinct from old.password then delete from staff_auth.session where "userId"=new."userId";end if;
 else
  if new.banned is distinct from old.banned or new.username is distinct from old.username then delete from staff_auth.session where "userId"=new.id;end if;
 end if;
 return new;
end$$;
create trigger revoke_sessions after update on public.app_users for each row execute function staff_auth.revoke_on_change();
create trigger revoke_sessions after update on staff_auth."user" for each row execute function staff_auth.revoke_on_change();
create trigger revoke_sessions after update on staff_auth.account for each row execute function staff_auth.revoke_on_change();
create function staff_auth_audit.last_login(actor uuid) returns timestamptz language plpgsql security definer set search_path=pg_catalog as $$
declare result timestamptz;
begin
 if not exists(select 1 from public.app_users a join public.organizations o on o.id=a.organization_id where a.auth_user_id=actor and a.status='ACTIVE' and o.status='ACTIVE') then
  raise exception 'FORBIDDEN' using errcode='42501';end if;
 select max(occurred_at) into result from staff_auth_audit.events where auth_id=actor and kind='LOGIN_SUCCEEDED';return result;
end$$;

-- A bounded global admission counter shared across processes, without IP/UA or
-- submitted identity storage. Local safety ceiling only; per-account/edge policy
-- remains a deployment gate. One row, expires logically, no cleanup worker.
create table staff_auth.login_admission(id boolean primary key default true check(id),started_at timestamptz not null,attempts integer not null);
create function staff_auth.admit_login(window_seconds integer,max_attempts integer) returns boolean
language plpgsql security definer set search_path=pg_catalog as $$
declare n integer;
begin
 if window_seconds not between 1 and 3600 or max_attempts not between 1 and 10000 then raise exception 'INVALID_LIMIT';end if;
 insert into staff_auth.login_admission values(true,clock_timestamp(),1)
 on conflict(id) do update set
 attempts=case when staff_auth.login_admission.started_at+make_interval(secs=>window_seconds)<=clock_timestamp() then 1 else least(staff_auth.login_admission.attempts+1,10001) end,
 started_at=case when staff_auth.login_admission.started_at+make_interval(secs=>window_seconds)<=clock_timestamp() then clock_timestamp() else staff_auth.login_admission.started_at end
 returning attempts into n;
 return n<=max_attempts;
end$$;

revoke all on all tables in schema staff_auth,staff_auth_audit from public;
revoke execute on all functions in schema staff_auth,staff_auth_audit from public;
grant usage on schema staff_auth to outfoot_auth;
grant select,insert,update,delete on staff_auth."user",staff_auth.session,staff_auth.account,staff_auth.verification to outfoot_auth;
grant execute on function staff_auth.admit_login(integer,integer) to outfoot_auth;
grant usage on schema staff_auth_audit to outfoot_api,outfoot_auth_collector;
grant execute on function staff_auth_audit.password_mismatch(uuid,timestamptz,uuid) to outfoot_auth_collector;
grant execute on function staff_auth_audit.last_login(uuid) to outfoot_api;
alter table staff_auth."user" enable row level security;
alter table staff_auth.session enable row level security;
alter table staff_auth.account enable row level security;
alter table staff_auth.verification enable row level security;
alter table staff_auth.login_admission enable row level security;
alter table staff_auth_audit.events enable row level security;
create policy runtime on staff_auth."user" for all to outfoot_auth using(true) with check(true);
create policy runtime on staff_auth.session for all to outfoot_auth using(true) with check(true);
create policy runtime on staff_auth.account for all to outfoot_auth using(true) with check(true);
create policy runtime on staff_auth.verification for all to outfoot_auth using(true) with check(true);
