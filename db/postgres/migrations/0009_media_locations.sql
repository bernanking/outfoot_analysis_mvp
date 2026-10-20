-- Logical v1 references stay unchanged. New logical namespaces do not name physical buckets.
alter table public.media_assets drop constraint media_assets_quarantine_bucket_check;
alter table public.media_assets drop constraint media_assets_object_bucket_check;
alter table public.media_assets add constraint media_logical_namespace check (
 (quarantine_bucket='outfoot-quarantine' and object_bucket='outfoot-media') or
 (quarantine_bucket='outfoot-quarantine-v2' and object_bucket='outfoot-media-v2'));

revoke all on schema file_storage from public;
grant usage on schema file_storage to outfoot_api,outfoot_storage_verifier,outfoot_storage_relocator;
create table file_storage.configurations (
 id text primary key check(id ~ '^[a-z][a-z0-9-]{0,39}$'), provider text not null check(provider='S3'),
 final_bucket text not null check(final_bucket ~ '^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$')
);
create table file_storage.locations (
 id uuid primary key default gen_random_uuid(), organization_id uuid not null, consultation_id uuid not null, media_id uuid not null,
 logical_bucket text not null, logical_path text not null, checksum text not null check(checksum ~ '^[a-f0-9]{64}$'),
 size_bytes integer not null check(size_bytes between 1 and 10485760), width integer not null, height integer not null,
 configuration_id text not null references file_storage.configurations(id), provider text not null check(provider='S3'),
 bucket text not null, object_key text not null, verification_state text not null default 'VERIFIED' check(verification_state='VERIFIED'),
 verified_at timestamptz not null default clock_timestamp(), evidence text not null check(evidence in ('UPLOAD','SYNTHETIC_RELOCATION')),
 foreign key(organization_id,consultation_id,media_id) references public.media_assets(organization_id,consultation_id,id),
 unique(configuration_id,bucket,object_key), unique(media_id,id), check(width>0 and height>0 and width::bigint*height<=40000000)
);
create table file_storage.activations (
 media_id uuid not null, revision integer not null check(revision>0), location_id uuid not null,
 activated_at timestamptz not null default clock_timestamp(), previous_revision integer,
 primary key(media_id,revision), foreign key(media_id,location_id) references file_storage.locations(media_id,id),
 foreign key(media_id,previous_revision) references file_storage.activations(media_id,revision),
 check((revision=1 and previous_revision is null) or previous_revision=revision-1)
);
alter table file_storage.configurations enable row level security;
alter table file_storage.locations enable row level security;
alter table file_storage.activations enable row level security;
revoke all on all tables in schema file_storage from public,outfoot_api,outfoot_storage_verifier,outfoot_storage_relocator;
create function file_storage.immutable() returns trigger language plpgsql set search_path='' as $$
begin raise exception 'immutable file location history' using errcode='23514'; end $$;
create trigger immutable before update or delete on file_storage.locations for each row execute function file_storage.immutable();
create trigger immutable before update or delete on file_storage.activations for each row execute function file_storage.immutable();
create trigger immutable before update or delete on file_storage.configurations for each row execute function file_storage.immutable();

-- Only a server verifier with separate credentials can attest to bytes inspected outside a transaction.
create function file_storage.record_verified(p_media uuid,p_checksum text,p_size integer,p_width integer,p_height integer,p_config text,p_bucket text,p_key text,p_evidence text)
returns uuid language plpgsql security definer set search_path='' as $$
declare m public.media_assets; l file_storage.locations; result uuid;
begin
 select * into m from public.media_assets where id=p_media;
 if m.id is null or m.checksum<>p_checksum or m.size_bytes<>p_size or
   p_key !~ ('^'||m.organization_id::text||'/'||m.consultation_id::text||'/'||m.id::text||'/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') or
   not exists(select 1 from file_storage.configurations where id=p_config and provider='S3' and final_bucket=p_bucket) then
   raise exception 'file verification reference mismatch' using errcode='23514'; end if;
 insert into file_storage.locations(organization_id,consultation_id,media_id,logical_bucket,logical_path,checksum,size_bytes,width,height,configuration_id,provider,bucket,object_key,evidence)
 values(m.organization_id,m.consultation_id,m.id,m.object_bucket,m.object_path,p_checksum,p_size,p_width,p_height,p_config,'S3',p_bucket,p_key,p_evidence)
 on conflict(configuration_id,bucket,object_key) do nothing returning id into result;
 if result is not null then return result; end if;
 select * into l from file_storage.locations where configuration_id=p_config and bucket=p_bucket and object_key=p_key;
 if l.media_id<>m.id or l.checksum<>p_checksum or l.size_bytes<>p_size or l.width<>p_width or l.height<>p_height or l.evidence<>p_evidence then
  raise exception 'file verification conflict' using errcode='23514'; end if;
 return l.id;
end $$;
create function file_storage.activate_pending(p_media uuid,p_receipt uuid,p_width integer,p_height integer) returns void language plpgsql security definer set search_path='' as $$
declare m public.media_assets; l file_storage.locations; existing uuid;
begin
 select * into m from public.media_assets where id=p_media for update;
 select * into l from file_storage.locations where id=p_receipt and media_id=p_media;
 if m.id is null or l.id is null or m.state<>'PENDING' or m.expires_at<=clock_timestamp() or l.checksum<>m.checksum or l.size_bytes<>m.size_bytes or
 l.logical_bucket<>m.object_bucket or l.logical_path<>m.object_path or l.width<>p_width or l.height<>p_height then
 raise exception 'file activation reference mismatch' using errcode='23514'; end if;
 select location_id into existing from file_storage.activations where media_id=p_media order by revision desc limit 1;
 if existing is not null then
  if existing<>p_receipt then raise exception 'file activation conflict' using errcode='23514'; end if;
  return;
 end if;
 insert into file_storage.activations(media_id,revision,location_id) values(p_media,1,p_receipt);
end $$;
-- Separate migration capability, never granted to API/Auth/Worker or enabled by an HTTP parameter.
create function file_storage.activate_relocation(p_media uuid,p_receipt uuid,p_expected_revision integer) returns void language plpgsql security definer set search_path='' as $$
declare m public.media_assets; l file_storage.locations; current_revision integer;
begin
 select * into m from public.media_assets where id=p_media for update;
 select * into l from file_storage.locations where id=p_receipt and media_id=p_media;
 select coalesce(max(revision),0) into current_revision from file_storage.activations where media_id=p_media;
 if m.id is null or l.id is null or m.state not in ('READY','REMOVED','REPLACED') or current_revision<>p_expected_revision or
 l.logical_bucket<>m.object_bucket or l.logical_path<>m.object_path or l.checksum<>m.checksum or l.size_bytes<>m.size_bytes or l.width<>m.width or l.height<>m.height then
 raise exception 'file relocation conflict' using errcode='23514'; end if;
 insert into file_storage.activations(media_id,revision,location_id,previous_revision) values(p_media,current_revision+1,p_receipt,nullif(current_revision,0));
end $$;
create function file_storage.resolve(p_bucket text,p_path text) returns table(configuration_id text,provider text,bucket text,object_key text,checksum text,size_bytes integer,revision integer)
language sql stable security definer set search_path='' as $$
 select l.configuration_id,l.provider,l.bucket,l.object_key,l.checksum,l.size_bytes,a.revision
 from public.media_assets m join lateral(select * from file_storage.activations x where x.media_id=m.id order by x.revision desc limit 1)a on true
 join file_storage.locations l on l.id=a.location_id and l.media_id=m.id
 where m.object_bucket=p_bucket and m.object_path=p_path and l.checksum=m.checksum and l.size_bytes=m.size_bytes
$$;
create function file_storage.require_verified_ready() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if old.state='PENDING' and new.state='READY' and not exists(
 select 1 from file_storage.activations a join file_storage.locations l on l.id=a.location_id and l.media_id=a.media_id
 where a.media_id=new.id and l.checksum=new.checksum and l.width=new.width and l.height=new.height) then
 raise exception 'verified location required' using errcode='23514'; end if;
 return new;
end $$;
create trigger media_verified_ready before update on public.media_assets for each row execute function file_storage.require_verified_ready();
revoke execute on all functions in schema file_storage from public;
grant execute on function file_storage.record_verified(uuid,text,integer,integer,integer,text,text,text,text) to outfoot_storage_verifier;
grant execute on function file_storage.activate_pending(uuid,uuid,integer,integer),file_storage.resolve(text,text) to outfoot_api;
grant execute on function file_storage.activate_relocation(uuid,uuid,integer) to outfoot_storage_relocator;
alter default privileges in schema file_storage revoke execute on functions from public;

-- Same guard and immutability, with an explicit new input schema version.
create or replace function public.footprint_job_guard() returns trigger language plpgsql security definer set search_path = '' as $$
declare c public.consultations; u public.app_users;
begin
  if tg_op = 'INSERT' then
    select * into c from public.consultations where id = new.consultation_id and organization_id = new.organization_id;
    select * into u from public.app_users where id = new.requested_by and organization_id = new.organization_id;
    if c.id is null or u.id is null or c.deleted_at is not null or c.status = 'FINALIZED' or c.version <> new.input_version
      or u.status <> 'ACTIVE' or (u.role <> 'ADMIN' and u.id <> c.practitioner_id)
      or not exists(select 1 from public.organizations where id = new.organization_id and status = 'ACTIVE') then
      raise exception 'footprint job access' using errcode = '23514';
    end if;
    if new.input_snapshot->>'organizationId' is distinct from new.organization_id::text
      or new.input_snapshot->>'consultationId' is distinct from new.consultation_id::text
      or new.input_snapshot->>'consultationVersion' is distinct from new.input_version::text
      or coalesce(new.input_snapshot->>'schemaVersion','') not in ('footprint-input-v1','footprint-input-v2')
      or new.request_payload->>'version' is distinct from new.input_version::text
      or new.request_payload->>'idempotencyKey' is distinct from new.idempotency_key::text then
      raise exception 'footprint input reference' using errcode = '23514';
    end if;
    if new.provenance->>'kind' = 'MOCK' then
      if new.input_snapshot->>'dataOrigin' is distinct from 'SYNTHETIC' or not exists(
        select 1 from public.footprint_synthetic_approvals a where a.consultation_id = c.id and a.organization_id = c.organization_id
          and a.version = c.version and a.scenario = new.provenance->>'fixtureId'
      ) then raise exception 'footprint mock approval' using errcode = '23514'; end if;
    elsif new.provenance->>'kind' is distinct from 'NONE' then raise exception 'footprint provider unavailable' using errcode = '23514'; end if;
    if new.retry_of is not null and not exists(select 1 from public.footprint_jobs p where p.id = new.retry_of
      and p.organization_id = new.organization_id and p.consultation_id = new.consultation_id and p.status in ('FAILED','OUTCOME_UNKNOWN')) then
      raise exception 'footprint retry parent' using errcode = '23514';
    end if;
    if new.status <> 'QUEUED' or new.attempt <> 0 or new.result is not null or new.dispatch_state <> 'NOT_SENT' then
      raise exception 'footprint initial state' using errcode = '23514';
    end if;
  else
    if row(new.id,new.organization_id,new.consultation_id,new.requested_by,new.idempotency_key,new.request_payload,new.input_version,new.input_snapshot,new.input_hash,new.provenance,new.retry_of,new.retry_acknowledged_at,new.created_at,new.max_attempts)
      is distinct from row(old.id,old.organization_id,old.consultation_id,old.requested_by,old.idempotency_key,old.request_payload,old.input_version,old.input_snapshot,old.input_hash,old.provenance,old.retry_of,old.retry_acknowledged_at,old.created_at,old.max_attempts)
      or old.status not in ('QUEUED','RUNNING') then raise exception 'footprint immutable original' using errcode = '23514'; end if;
  end if;
  return new;
end $$;
