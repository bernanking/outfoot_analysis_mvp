-- T09: 비공개 원본 파일의 stable ref·검증 결과·품질/미제공 개정. URL·토큰·파일명·파일 본문은 업무 DB에 저장하지 않습니다.
-- 기존 bucket 설정이 다르면 내용을 추정하여 변경하지 않고 실패합니다. 기존 객체/로그를 삭제하지 않습니다.
do $$
begin
  if exists (select 1 from storage.buckets b where b.id in ('outfoot-quarantine', 'outfoot-media') and (
    b.name is distinct from b.id or b.public is distinct from false or b.file_size_limit is distinct from 10485760::bigint
    or b.allowed_mime_types is null or cardinality(b.allowed_mime_types) <> 3
    or not (b.allowed_mime_types @> array['image/jpeg', 'image/png', 'image/webp']::text[])
  )) then
    raise exception 'existing media bucket configuration does not match' using errcode = '23514';
  end if;
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('outfoot-quarantine', 'outfoot-quarantine', false, 10485760, array['image/jpeg', 'image/png', 'image/webp']),
    ('outfoot-media', 'outfoot-media', false, 10485760, array['image/jpeg', 'image/png', 'image/webp'])
  on conflict (id) do nothing;
end;
$$;

create table public.media_assets (
  id uuid primary key,
  organization_id uuid not null references public.organizations (id),
  consultation_id uuid not null,
  source text not null check (source in ('STAFF', 'QUESTIONNAIRE')),
  uploaded_by uuid,
  questionnaire_link_id uuid,
  submission_id uuid references public.questionnaire_submissions (id),
  request_key uuid not null,
  media_type text not null check (media_type in ('FOOT_PHOTO', 'NAIL_PHOTO', 'FOOTPRINT')),
  laterality text not null check (laterality in ('LEFT', 'RIGHT', 'UNSPECIFIED')),
  toe_number smallint check (toe_number between 1 and 5),
  mime_type text not null check (mime_type in ('image/jpeg', 'image/png', 'image/webp')),
  size_bytes integer not null check (size_bytes between 1 and 10485760),
  checksum text not null check (checksum ~ '^[0-9a-f]{64}$'),
  replace_asset_id uuid,
  quarantine_bucket text not null check (quarantine_bucket = 'outfoot-quarantine'),
  quarantine_path text not null,
  object_bucket text not null check (object_bucket = 'outfoot-media'),
  object_path text not null,
  state text not null default 'PENDING' check (state in ('PENDING', 'READY', 'REMOVED', 'REPLACED', 'REJECTED')),
  version integer not null default 1 check (version > 0),
  width integer,
  height integer,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '30 minutes'),
  completed_at timestamptz,
  source_owner_id uuid generated always as (case when source = 'STAFF' then uploaded_by else questionnaire_link_id end) stored,
  ready_footprint_side text generated always as (case when state = 'READY' and media_type = 'FOOTPRINT' then laterality end) stored,
  foreign key (organization_id, consultation_id) references public.consultations (organization_id, id),
  foreign key (organization_id, uploaded_by) references public.app_users (organization_id, id),
  foreign key (consultation_id, questionnaire_link_id) references public.questionnaire_links (consultation_id, id),
  unique (organization_id, consultation_id, id),
  foreign key (organization_id, consultation_id, replace_asset_id) references public.media_assets (organization_id, consultation_id, id),
  unique (organization_id, consultation_id, source, source_owner_id, request_key),
  unique (quarantine_bucket, quarantine_path),
  unique (object_bucket, object_path),
  -- 완료 후 기존 파일을 REPLACED로 기록하는 같은 트랜잭션의 순서를 허용하되 커밋 시 한쪽에 READY 하나만 남습니다.
  constraint media_assets_ready_footprint_key unique (consultation_id, ready_footprint_side) deferrable initially deferred,
  constraint media_assets_source_identity check (
    (source = 'STAFF' and uploaded_by is not null and questionnaire_link_id is null and submission_id is null)
    or (source = 'QUESTIONNAIRE' and uploaded_by is null and questionnaire_link_id is not null and media_type <> 'FOOTPRINT')
  ),
  constraint media_assets_position check (
    (media_type <> 'FOOTPRINT' or (laterality in ('LEFT', 'RIGHT') and toe_number is null))
    and (toe_number is null or (media_type = 'NAIL_PHOTO' and laterality <> 'UNSPECIFIED'))
  ),
  constraint media_assets_paths check (
    quarantine_path = organization_id::text || '/' || consultation_id::text || '/' || id::text
    and object_path ~ ('^' || organization_id::text || '/' || consultation_id::text || '/' || id::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
  ),
  constraint media_assets_dimensions check (
    (width is null and height is null and completed_at is null and state <> 'READY')
    or (width is not null and height is not null and width > 0 and height > 0 and width::bigint * height::bigint <= 40000000
      and completed_at is not null and state <> 'PENDING')
  ),
  constraint media_assets_expiry check (expires_at = created_at + interval '30 minutes'),
  constraint media_assets_submission_ready check (submission_id is null or (source = 'QUESTIONNAIRE' and state = 'READY')),
  check (replace_asset_id is null or replace_asset_id <> id)
);
create index media_assets_org_consultation_idx on public.media_assets (organization_id, consultation_id, created_at, id);
create index media_assets_submission_idx on public.media_assets (submission_id) where submission_id is not null;

create table public.media_assessments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  consultation_id uuid not null,
  media_id uuid not null,
  quality text not null check (quality in ('NEEDS_REVIEW', 'USABLE', 'UNUSABLE')),
  reason text check (reason is null or (length(reason) between 1 and 500 and reason = btrim(reason))),
  version integer not null check (version > 0),
  recorded_by uuid not null,
  created_at timestamptz not null default now(),
  foreign key (organization_id, consultation_id, media_id) references public.media_assets (organization_id, consultation_id, id),
  foreign key (organization_id, recorded_by) references public.app_users (organization_id, id),
  unique (media_id, version),
  check (quality <> 'UNUSABLE' or reason is not null)
);
create table public.footprint_slot_records (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  consultation_id uuid not null,
  laterality text not null check (laterality in ('LEFT', 'RIGHT')),
  state text not null check (state in ('NOT_PROVIDED', 'CAPTURE_UNAVAILABLE')),
  reason text check (reason is null or (length(reason) between 1 and 500 and reason = btrim(reason))),
  version integer not null check (version > 0),
  recorded_by uuid not null,
  created_at timestamptz not null default now(),
  foreign key (organization_id, consultation_id) references public.consultations (organization_id, id),
  foreign key (organization_id, recorded_by) references public.app_users (organization_id, id),
  unique (consultation_id, laterality, version),
  check (state <> 'CAPTURE_UNAVAILABLE' or reason is not null)
);
create index media_assessments_org_media_version_idx on public.media_assessments (organization_id, media_id, version desc);
create index footprint_slot_records_org_consultation_idx on public.footprint_slot_records (organization_id, consultation_id, laterality, version desc);

-- 같은 상담의 업로드·제출·평가는 상담부터 잠급니다. 직원 행은 API가 먼저 잠그며 여기서는 추가 잠그지 않습니다.
create function public.media_assets_check_write()
returns trigger language plpgsql set search_path = '' as $$
declare
  consultation record;
begin
  select c.practitioner_id, c.status, c.deleted_at into consultation from public.consultations c
    where c.organization_id = new.organization_id and c.id = new.consultation_id for update of c;
  if not found or consultation.deleted_at is not null or consultation.status = 'FINALIZED'
    or not exists (select 1 from public.organizations o where o.id = new.organization_id and o.status = 'ACTIVE') then
    raise exception 'consultation is not open for media' using errcode = '23514';
  end if;
  if tg_op = 'INSERT' then
    if new.state <> 'PENDING' or new.version <> 1 or new.submission_id is not null or new.width is not null or new.height is not null
      or new.completed_at is not null or new.created_at <> now() or new.expires_at <> now() + interval '30 minutes' then
      raise exception 'media must begin as a pending reservation' using errcode = '23514';
    end if;
    if new.source = 'STAFF' and not exists (select 1 from public.app_users u
      where u.organization_id = new.organization_id and u.id = new.uploaded_by and u.status = 'ACTIVE'
        and (u.role = 'ADMIN' or (u.role = 'PRACTITIONER' and u.id = consultation.practitioner_id))) then
      raise exception 'media uploader is not allowed' using errcode = '23514';
    end if;
  else
    if row(new.id, new.organization_id, new.consultation_id, new.source, new.uploaded_by, new.questionnaire_link_id,
      new.request_key, new.media_type, new.laterality, new.toe_number, new.mime_type, new.size_bytes, new.checksum, new.replace_asset_id,
      new.quarantine_bucket, new.quarantine_path, new.object_bucket, new.object_path, new.created_at, new.expires_at)
      is distinct from row(old.id, old.organization_id, old.consultation_id, old.source, old.uploaded_by, old.questionnaire_link_id,
      old.request_key, old.media_type, old.laterality, old.toe_number, old.mime_type, old.size_bytes, old.checksum, old.replace_asset_id,
      old.quarantine_bucket, old.quarantine_path, old.object_bucket, old.object_path, old.created_at, old.expires_at) then
      raise exception 'media identity is immutable' using errcode = '23514';
    end if;
    if old.submission_id is not null then
      raise exception 'submitted media is immutable' using errcode = '23514';
    end if;
    if new.version <> old.version + 1 then
      raise exception 'media version must increase once' using errcode = '23514';
    end if;
    if new.submission_id is not null then
      if old.source <> 'QUESTIONNAIRE' or old.state <> 'READY' or new.state <> old.state
        or row(new.width, new.height, new.completed_at) is distinct from row(old.width, old.height, old.completed_at)
        or not exists (select 1 from public.questionnaire_submissions s where s.id = new.submission_id
          and s.organization_id = new.organization_id and s.consultation_id = new.consultation_id and s.link_id = new.questionnaire_link_id) then
        raise exception 'media submission binding does not match' using errcode = '23514';
      end if;
      if (select count(*) from public.media_assets m where m.submission_id = new.submission_id) >= 4 then
        raise exception 'questionnaire media limit exceeded' using errcode = '23514';
      end if;
    elsif old.state = 'PENDING' and new.state = 'READY' then
      if old.expires_at <= clock_timestamp() or new.completed_at is distinct from now() or new.width is null or new.height is null then
        raise exception 'media completion requires a current reservation and dimensions' using errcode = '23514';
      end if;
    elsif (old.state in ('PENDING', 'READY') and new.state = 'REMOVED') or (old.state = 'READY' and new.state = 'REPLACED') then
      if row(new.width, new.height, new.completed_at) is distinct from row(old.width, old.height, old.completed_at) then
        raise exception 'completed media facts are immutable' using errcode = '23514';
      end if;
    else
      raise exception 'media state transition is not allowed' using errcode = '23514';
    end if;
  end if;
  if new.source = 'QUESTIONNAIRE' then
    if consultation.status <> 'QUESTIONNAIRE' or not exists (select 1 from public.questionnaire_links l
      where l.organization_id = new.organization_id and l.consultation_id = new.consultation_id and l.id = new.questionnaire_link_id
        and l.revoked_at is null and l.submitted_at is null and l.expires_at > clock_timestamp()) then
      raise exception 'media questionnaire link is not open' using errcode = '23514';
    end if;
  end if;
  if new.replace_asset_id is not null and (tg_op = 'INSERT' or (old.state = 'PENDING' and new.state = 'READY')) and not exists (
    select 1 from public.media_assets m where m.organization_id = new.organization_id and m.consultation_id = new.consultation_id and m.id = new.replace_asset_id
      and m.state = 'READY' and m.submission_id is null and m.source = new.source
      and m.questionnaire_link_id is not distinct from new.questionnaire_link_id
      and row(m.media_type, m.laterality, m.toe_number) is not distinct from row(new.media_type, new.laterality, new.toe_number)
  ) then
    raise exception 'media replacement does not match a current original' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke execute on function public.media_assets_check_write() from public, anon, authenticated, service_role;
create trigger media_assets_check_write before insert or update on public.media_assets for each row execute function public.media_assets_check_write();

create function public.media_records_check_insert()
returns trigger language plpgsql set search_path = '' as $$
declare
  consultation record;
  latest_version integer;
begin
  select c.practitioner_id, c.status, c.deleted_at into consultation from public.consultations c
    where c.organization_id = new.organization_id and c.id = new.consultation_id for update of c;
  if not found or consultation.deleted_at is not null or consultation.status = 'FINALIZED' then
    raise exception 'consultation is not open for media records' using errcode = '23514';
  end if;
  if not exists (select 1 from public.app_users u join public.organizations o on o.id = u.organization_id
    where u.organization_id = new.organization_id and u.id = new.recorded_by and u.status = 'ACTIVE' and o.status = 'ACTIVE'
      and (u.role = 'ADMIN' or (u.role = 'PRACTITIONER' and u.id = consultation.practitioner_id))) then
    raise exception 'media recorder is not allowed' using errcode = '23514';
  end if;
  if tg_table_name = 'media_assessments' then
    if not exists (select 1 from public.media_assets m where m.organization_id = new.organization_id and m.consultation_id = new.consultation_id
      and m.id = new.media_id and m.state = 'READY' and (m.source = 'STAFF' or m.submission_id is not null)) then
      raise exception 'media assessment requires a visible ready original' using errcode = '23514';
    end if;
    select coalesce(max(version), 0) into latest_version from public.media_assessments where media_id = new.media_id;
  else
    if exists (select 1 from public.media_assets m where m.organization_id = new.organization_id and m.consultation_id = new.consultation_id
      and m.media_type = 'FOOTPRINT' and m.state = 'READY' and m.laterality = new.laterality) then
      raise exception 'footprint slot already has a ready original' using errcode = '23514';
    end if;
    select coalesce(max(version), 0) into latest_version from public.footprint_slot_records
      where consultation_id = new.consultation_id and laterality = new.laterality;
  end if;
  if new.version <> latest_version + 1 or new.created_at <> now() then
    raise exception 'media record must append the next version' using errcode = '23514';
  end if;
  return new;
end;
$$;
create function public.media_records_immutable()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'media records are immutable' using errcode = '23514';
end;
$$;
revoke execute on function public.media_records_check_insert(), public.media_records_immutable() from public, anon, authenticated, service_role;
create trigger media_assessments_check_insert before insert on public.media_assessments for each row execute function public.media_records_check_insert();
create trigger footprint_slot_records_check_insert before insert on public.footprint_slot_records for each row execute function public.media_records_check_insert();
create trigger media_assessments_no_update before update on public.media_assessments for each row execute function public.media_records_immutable();
create trigger footprint_slot_records_no_update before update on public.footprint_slot_records for each row execute function public.media_records_immutable();

alter table public.media_assets enable row level security;
alter table public.media_assessments enable row level security;
alter table public.footprint_slot_records enable row level security;
revoke all on public.media_assets, public.media_assessments, public.footprint_slot_records from public, anon, authenticated, service_role;
grant select (id, organization_id, consultation_id, source, uploaded_by, questionnaire_link_id, submission_id, request_key, media_type, laterality, toe_number,
  mime_type, size_bytes, checksum, replace_asset_id, quarantine_bucket, quarantine_path, object_bucket, object_path, state, version, width, height,
  created_at, expires_at, completed_at, source_owner_id, ready_footprint_side) on public.media_assets to outfoot_api;
grant insert (id, organization_id, consultation_id, source, uploaded_by, questionnaire_link_id, request_key, media_type, laterality, toe_number,
  mime_type, size_bytes, checksum, replace_asset_id, quarantine_bucket, quarantine_path, object_bucket, object_path) on public.media_assets to outfoot_api;
grant update (state, version, width, height, completed_at, submission_id) on public.media_assets to outfoot_api;
grant select (id, organization_id, consultation_id, media_id, quality, reason, version, recorded_by, created_at) on public.media_assessments to outfoot_api;
grant insert (organization_id, consultation_id, media_id, quality, reason, version, recorded_by) on public.media_assessments to outfoot_api;
grant select (id, organization_id, consultation_id, laterality, state, reason, version, recorded_by, created_at) on public.footprint_slot_records to outfoot_api;
grant insert (organization_id, consultation_id, laterality, state, reason, version, recorded_by) on public.footprint_slot_records to outfoot_api;
create policy media_assets_select_for_api on public.media_assets for select to outfoot_api using (true);
create policy media_assets_insert_for_api on public.media_assets for insert to outfoot_api with check (true);
create policy media_assets_update_for_api on public.media_assets for update to outfoot_api using (true) with check (true);
create policy media_assessments_select_for_api on public.media_assessments for select to outfoot_api using (true);
create policy media_assessments_insert_for_api on public.media_assessments for insert to outfoot_api with check (true);
create policy footprint_slot_records_select_for_api on public.footprint_slot_records for select to outfoot_api using (true);
create policy footprint_slot_records_insert_for_api on public.footprint_slot_records for insert to outfoot_api with check (true);

-- 기존 감사 metadata 금지·VISIT_SAVED 허용목록은 그대로 유지하고 파일 작업의 좁은 허용목록을 별도로 더합니다.
alter table public.audit_logs drop constraint audit_logs_action_check;
alter table public.audit_logs add constraint audit_logs_action_check check (action in (
  'USER_CREATED', 'USER_DEACTIVATED', 'USER_REACTIVATED', 'USER_ROLE_CHANGED', 'USER_PASSWORD_RESET', 'USER_PROVISIONING_CANCELLED',
  'PATIENT_CREATED', 'PATIENT_UPDATED', 'CONSULTATION_CREATED', 'CONSULTATION_REASSIGNED', 'QUESTIONNAIRE_LINK_ISSUED', 'QUESTIONNAIRE_LINK_REVOKED',
  'QUESTIONNAIRE_SUBMITTED', 'VISIT_SAVED', 'MEDIA_RESERVED', 'MEDIA_COMPLETED', 'MEDIA_REMOVED', 'MEDIA_ASSESSED', 'FOOTPRINT_SLOT_UPDATED'
));
alter table public.audit_logs drop constraint audit_logs_entity_type_check;
alter table public.audit_logs add constraint audit_logs_entity_type_check check (entity_type in ('APP_USER', 'PATIENT', 'CONSULTATION', 'QUESTIONNAIRE_LINK', 'QUESTIONNAIRE_SUBMISSION', 'MEDIA_ASSET'));
alter table public.audit_logs drop constraint audit_logs_link_actor_action;
alter table public.audit_logs add constraint audit_logs_link_actor_action check (actor_type <> 'QUESTIONNAIRE_LINK'
  or action in ('QUESTIONNAIRE_SUBMITTED', 'MEDIA_RESERVED', 'MEDIA_COMPLETED', 'MEDIA_REMOVED'));
alter table public.audit_logs add constraint audit_logs_media_metadata_check check (
  case when action in ('MEDIA_RESERVED', 'MEDIA_COMPLETED') then
    entity_type = 'MEDIA_ASSET' and metadata ?& array['mediaType', 'laterality']
    and metadata - (case when action = 'MEDIA_COMPLETED' then array['mediaType', 'laterality', 'replacedAssetId'] else array['mediaType', 'laterality'] end) = '{}'::jsonb
    and jsonb_typeof(metadata -> 'mediaType') = 'string' and metadata ->> 'mediaType' in ('FOOT_PHOTO', 'NAIL_PHOTO', 'FOOTPRINT')
    and jsonb_typeof(metadata -> 'laterality') = 'string' and metadata ->> 'laterality' in ('LEFT', 'RIGHT', 'UNSPECIFIED')
    and (not (metadata ? 'replacedAssetId') or (jsonb_typeof(metadata -> 'replacedAssetId') = 'string'
      and metadata ->> 'replacedAssetId' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'))
  when action = 'MEDIA_REMOVED' then
    entity_type = 'MEDIA_ASSET' and metadata ? 'mediaType' and metadata - 'mediaType' = '{}'::jsonb
    and jsonb_typeof(metadata -> 'mediaType') = 'string' and metadata ->> 'mediaType' in ('FOOT_PHOTO', 'NAIL_PHOTO', 'FOOTPRINT')
  when action = 'MEDIA_ASSESSED' then
    actor_type = 'STAFF' and entity_type = 'MEDIA_ASSET' and metadata ?& array['quality', 'revision'] and metadata - array['quality', 'revision'] = '{}'::jsonb
    and jsonb_typeof(metadata -> 'quality') = 'string' and metadata ->> 'quality' in ('NEEDS_REVIEW', 'USABLE', 'UNUSABLE')
    and jsonb_typeof(metadata -> 'revision') = 'string' and metadata ->> 'revision' ~ '^[1-9][0-9]*$'
  when action = 'FOOTPRINT_SLOT_UPDATED' then
    actor_type = 'STAFF' and entity_type = 'CONSULTATION' and metadata ?& array['laterality', 'state', 'revision']
    and metadata - array['laterality', 'state', 'revision'] = '{}'::jsonb
    and jsonb_typeof(metadata -> 'laterality') = 'string' and metadata ->> 'laterality' in ('LEFT', 'RIGHT')
    and jsonb_typeof(metadata -> 'state') = 'string' and metadata ->> 'state' in ('NOT_PROVIDED', 'CAPTURE_UNAVAILABLE')
    and jsonb_typeof(metadata -> 'revision') = 'string' and metadata ->> 'revision' ~ '^[1-9][0-9]*$'
  else true end
);
