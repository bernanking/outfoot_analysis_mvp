-- M03A ONLY. Minimal synthetic directory and immutable authentication evidence.
create table poc_app.organizations(id uuid primary key,status text not null check(status in ('ACTIVE','INACTIVE')));
create table poc_app.staff(id uuid primary key,auth_id uuid unique,organization_id uuid not null references poc_app.organizations,
 login_id text not null unique check(length(login_id) between 3 and 32 and login_id ~ '^[a-z0-9]+([._-][a-z0-9]+)*$'),
 role text not null check(role in ('ADMIN','PRACTITIONER')),status text not null check(status in ('ACTIVE','INACTIVE','PENDING')),
 version integer not null default 1 check(version>0));
create table poc_audit.events(source text not null check(source in ('M03A_AUTH','LEGACY_SYNTHETIC')),event_id uuid not null,
 occurred_at timestamptz not null,collected_at timestamptz not null default clock_timestamp(),
 kind text not null check(kind in ('LOGIN_SUCCEEDED','PASSWORD_MISMATCH')),auth_id uuid not null,
 target_user_id uuid,organization_id uuid,primary key(source,event_id),
 check((target_user_id is null)=(organization_id is null)));
create function poc_audit.immutable() returns trigger language plpgsql set search_path=pg_catalog as $$
begin raise exception 'IMMUTABLE' using errcode='42501';end$$;
create trigger immutable before update or delete on poc_audit.events for each row execute function poc_audit.immutable();
create function poc_audit.append_event(src text,eid uuid,happened timestamptz,kind text,subject uuid) returns void
language plpgsql security definer set search_path=pg_catalog as $$
declare u poc_app.staff;old poc_audit.events;
begin
 select * into u from poc_app.staff where auth_id=subject;
 insert into poc_audit.events(source,event_id,occurred_at,kind,auth_id,target_user_id,organization_id)
 values(src,eid,happened,kind,subject,u.id,u.organization_id) on conflict do nothing;
 select * into old from poc_audit.events where source=src and event_id=eid;
 if old.occurred_at is distinct from happened or old.kind is distinct from kind or old.auth_id is distinct from subject then
  raise exception 'EVENT_REUSED' using errcode='23505';
 end if;
end$$;
create function poc_audit.for_admin(actor uuid) returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare u poc_app.staff;result jsonb;
begin
 select s.* into u from poc_app.staff s join poc_app.organizations o on o.id=s.organization_id where s.auth_id=actor and s.status='ACTIVE' and o.status='ACTIVE' and s.role='ADMIN';
 if not found then raise exception 'FORBIDDEN' using errcode='42501';end if;
 select coalesce(jsonb_agg(jsonb_build_object('source',e.source,'eventId',e.event_id,'occurredAt',e.occurred_at,'collectedAt',e.collected_at,
 'kind',e.kind,'actorType',case when e.kind='PASSWORD_MISMATCH' then 'UNVERIFIED' else 'STAFF' end,
 'actorId',case when e.kind='LOGIN_SUCCEEDED' then e.target_user_id else null end,'targetUserId',e.target_user_id) order by e.occurred_at,e.event_id),'[]'::jsonb)
 into result from poc_audit.events e where e.organization_id=u.organization_id;
 return result;
end$$;
create function poc_audit.last_login(actor uuid) returns timestamptz language plpgsql security definer set search_path=pg_catalog as $$
declare result timestamptz;
begin
 if not exists(select 1 from poc_app.staff s join poc_app.organizations o on o.id=s.organization_id where s.auth_id=actor and s.status='ACTIVE' and o.status='ACTIVE') then
 raise exception 'FORBIDDEN' using errcode='42501';end if;
 select max(occurred_at) into result from poc_audit.events where auth_id=actor and kind='LOGIN_SUCCEEDED';return result;
end$$;

-- Explicit runtime privileges; owner is never a runtime login. Auth cannot read the directory or audit.
revoke all on schema poc_auth,poc_app,poc_audit from public;
revoke all on all tables in schema poc_auth,poc_app,poc_audit from public;
revoke execute on all functions in schema poc_auth,poc_app,poc_audit from public;
grant usage on schema poc_auth to poc_auth;
grant select,insert,update,delete on all tables in schema poc_auth to poc_auth;
alter table poc_auth."user" enable row level security;
alter table poc_auth."account" enable row level security;
alter table poc_auth."session" enable row level security;
alter table poc_auth."verification" enable row level security;
create policy runtime on poc_auth."user" for all to poc_auth using(true) with check(true);
create policy runtime on poc_auth."account" for all to poc_auth using(true) with check(true);
create policy runtime on poc_auth."session" for all to poc_auth using(true) with check(true);
create policy runtime on poc_auth."verification" for all to poc_auth using(true) with check(true);
alter table poc_app.organizations enable row level security;
alter table poc_app.staff enable row level security;
create policy directory on poc_app.organizations for select to poc_api using(true);
create policy directory on poc_app.staff for select to poc_api using(true);
grant usage on schema poc_app,poc_audit to poc_api;
grant select on poc_app.organizations,poc_app.staff to poc_api;
alter table poc_audit.events enable row level security;
grant usage on schema poc_audit to poc_collector;
grant execute on function poc_audit.append_event(text,uuid,timestamptz,text,uuid) to poc_collector;
grant execute on function poc_audit.for_admin(uuid),poc_audit.last_login(uuid) to poc_api;
