-- D31/P66: only Auth-resolved password mismatches. Actor remains unverified.
-- The official PostgreSQL hook executes in an independent Auth transaction before
-- invalid_credentials is returned. No password, login identifier, IP or raw payload is retained.
create role outfoot_auth_audit_owner nologin noinherit;
create table public.auth_password_failures (
 id uuid primary key,
 occurred_at timestamptz not null,
 collected_at timestamptz not null default clock_timestamp(),
 auth_user_id uuid not null,
 organization_id uuid references public.organizations(id),
 target_user_id uuid references public.app_users(id),
 constraint auth_failure_target_pair check ((organization_id is null) = (target_user_id is null))
);
create index auth_password_failures_org_time_id on public.auth_password_failures(organization_id,occurred_at desc,id desc);
alter table public.auth_password_failures enable row level security;
revoke all on public.auth_password_failures from public,anon,authenticated,service_role,outfoot_api,outfoot_worker,supabase_auth_admin;
grant usage on schema public to outfoot_auth_audit_owner,supabase_auth_admin;
grant select(id,organization_id,auth_user_id) on public.app_users to outfoot_auth_audit_owner;
create policy app_users_auth_audit_lookup on public.app_users for select to outfoot_auth_audit_owner using (true);
grant select,insert on public.auth_password_failures to outfoot_auth_audit_owner;
create policy auth_failures_hook_read on public.auth_password_failures for select to outfoot_auth_audit_owner using (true);
create policy auth_failures_hook_insert on public.auth_password_failures for insert to outfoot_auth_audit_owner with check (true);
create trigger auth_password_failures_immutable before update on public.auth_password_failures for each row execute function public.media_records_immutable();

create function public.hook_password_verification_attempt(event jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare event_id uuid; auth_id uuid; event_at timestamptz; target_id uuid; org_id uuid;
 existing public.auth_password_failures;
begin
 if event is null or jsonb_typeof(event)<>'object' or octet_length(event::text)>8192
  or jsonb_typeof(event->'valid') is distinct from 'boolean'
  or jsonb_typeof(event->'user_id') is distinct from 'string'
  or jsonb_typeof(event->'metadata') is distinct from 'object'
  or event->'metadata'->>'name' is distinct from 'password-verification'
  or jsonb_typeof(event->'metadata'->'uuid') is distinct from 'string'
  or jsonb_typeof(event->'metadata'->'time') is distinct from 'string' then
  raise exception 'AUTH_AUDIT_EVENT_INVALID' using errcode='22023';
 end if;
 begin
  event_id:=(event->'metadata'->>'uuid')::uuid;
  auth_id:=(event->>'user_id')::uuid;
  event_at:=(event->'metadata'->>'time')::timestamptz;
 exception when invalid_text_representation or invalid_datetime_format or datetime_field_overflow then
  raise exception 'AUTH_AUDIT_EVENT_INVALID' using errcode='22023';
 end;
 if not isfinite(event_at) then raise exception 'AUTH_AUDIT_EVENT_INVALID' using errcode='22023'; end if;
 -- Password validity is not completed authentication; success comes from Auth's login audit.
 if (event->>'valid')::boolean then return '{"decision":"continue"}'::jsonb; end if;
 select id,organization_id into target_id,org_id from public.app_users where auth_user_id=auth_id;
 insert into public.auth_password_failures(id,occurred_at,auth_user_id,organization_id,target_user_id)
 values(event_id,event_at,auth_id,org_id,target_id) on conflict(id) do nothing;
 select * into existing from public.auth_password_failures where id=event_id;
 if existing.auth_user_id is distinct from auth_id or existing.occurred_at is distinct from event_at then
  raise exception 'AUTH_AUDIT_EVENT_CONFLICT' using errcode='23505';
 end if;
 return '{"decision":"continue"}'::jsonb;
end $$;
-- Dedicated, non-login owner has only mapping read and failure INSERT/SELECT,
-- never postgres-level authority or direct Auth table access.
grant outfoot_auth_audit_owner to postgres;
grant create on schema public to outfoot_auth_audit_owner;
revoke all on function public.hook_password_verification_attempt(jsonb) from public,anon,authenticated,service_role,outfoot_api,outfoot_worker;
grant execute on function public.hook_password_verification_attempt(jsonb) to supabase_auth_admin;
alter function public.hook_password_verification_attempt(jsonb) owner to outfoot_auth_audit_owner;
revoke create on schema public from outfoot_auth_audit_owner;
revoke outfoot_auth_audit_owner from postgres;

-- Preserve existing business/history projection and add a narrowly scoped source.
do $migration$
declare definition text; old_fragment text; new_fragment text;
begin
 definition:=pg_get_functiondef('public.admin_audit_rows(uuid)'::regprocedure);
 old_fragment:='where u.organization_id=org and a.payload->>''action''=''login''';
 new_fragment:=old_fragment||$source$
 union all select a.id,a.occurred_at,jsonb_build_object('id',a.id,'occurredAt',a.occurred_at,
 'actorType','UNVERIFIED','actorId',null,'actorName',null,'action','LOGIN_FAILED','entityType','APP_USER',
 'entityId',a.target_user_id,'requestId',null,'source','AUTH_HOOK','result','FAILED','consultationId',null,
 'metadata',jsonb_build_object('reason','PASSWORD_MISMATCH','collectedAt',a.collected_at))
 from public.auth_password_failures a where a.organization_id=org and a.target_user_id is not null
 $source$;
 if strpos(definition,old_fragment)=0 then raise exception 'T16 auth audit projection migration mismatch'; end if;
 execute replace(definition,old_fragment,new_fragment);
 definition:=pg_get_functiondef('public.admin_records(uuid,uuid,text,jsonb,uuid,text)'::regprocedure);
 old_fragment:='''authenticationCoverage'',''SUCCESS_ONLY''';
 new_fragment:=$response$'authenticationCoverage','PASSWORD_FAILURES','passwordFailureCollection',jsonb_build_object(
 'runtimeStatus','UNVERIFIED','lastCollectedAt',(select max(collected_at) from public.auth_password_failures where organization_id=org))$response$;
 if strpos(definition,old_fragment)=0 then raise exception 'T16 auth audit response migration mismatch'; end if;
 execute replace(definition,old_fragment,new_fragment);
end $migration$;
