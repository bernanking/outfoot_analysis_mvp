create or replace function public.media_assets_check_write()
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
    if new.version <> old.version + 1 then
      raise exception 'media version must increase once' using errcode = '23514';
    end if;
    if old.submission_id is not null then
      -- Only the owner-scoped revision operation may retire a submitted photo. File facts and bytes stay unchanged.
      if current_user <> pg_get_userbyid((select relowner from pg_catalog.pg_class where oid = 'public.media_assets'::regclass))
        or new.submission_id is not null or new.state <> 'REMOVED'
        or row(new.width, new.height, new.completed_at) is distinct from row(old.width, old.height, old.completed_at) then
        raise exception 'submitted media is immutable' using errcode = '23514';
      end if;
      return new;
    end if;
    if new.submission_id is not null then
      if old.source <> 'QUESTIONNAIRE' or old.state <> 'READY' or new.state <> old.state
        or row(new.width, new.height, new.completed_at) is distinct from row(old.width, old.height, old.completed_at)
        or not exists (select 1 from public.questionnaire_submissions s where s.id = new.submission_id
          and s.organization_id = new.organization_id and s.consultation_id = new.consultation_id
          and (case when s.revision = 1 then s.link_id else s.edit_link_id end) = new.questionnaire_link_id) then
        raise exception 'media submission binding does not match' using errcode = '23514';
      end if;
      if (select count(*) from public.media_assets m where m.submission_id = new.submission_id) >= 5 then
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
        and l.revoked_at is null and l.expires_at > clock_timestamp()) then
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

create function public.detach_questionnaire_media(
  p_organization uuid, p_consultation uuid, p_submission uuid, p_link uuid, p_keep uuid[]
)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if p_keep is null or cardinality(p_keep) > 5 or array_position(p_keep, null::uuid) is not null then
    raise exception 'invalid questionnaire attachments' using errcode = '23514';
  end if;

  -- The adapter already holds this lock during resubmission. Acquire it here as well for independent callers.
  perform 1 from public.consultations c
  join public.organizations o on o.id = c.organization_id
  where c.id = p_consultation and c.organization_id = p_organization and c.status = 'QUESTIONNAIRE'
    and c.deleted_at is null and o.status = 'ACTIVE'
  for update of c;
  if not found or not exists (
    select 1 from public.questionnaire_submissions s
    join public.questionnaire_links l on l.id = s.edit_link_id and l.consultation_id = s.consultation_id
      and l.organization_id = s.organization_id
    where s.id = p_submission and s.organization_id = p_organization and s.consultation_id = p_consultation
      and s.revision > 1 and l.id = p_link and l.revoked_at is null and l.expires_at > clock_timestamp()
  ) then
    raise exception 'questionnaire revision is not open for attachments' using errcode = '23514';
  end if;

  update public.media_assets
  set submission_id = null, state = 'REMOVED', version = version + 1
  where organization_id = p_organization and consultation_id = p_consultation
    and submission_id = p_submission and not (id = any(p_keep));
end;
$$;
revoke all on function public.detach_questionnaire_media(uuid, uuid, uuid, uuid, uuid[]) from public;
grant execute on function public.detach_questionnaire_media(uuid, uuid, uuid, uuid, uuid[]) to outfoot_api;
