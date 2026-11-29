// T09 PostgreSQL 연동. URL·토큰·파일명은 저장하지 않으며 모든 쿼리는 outfoot_api 트랜잭션 안에서만 실행합니다.
import type postgres from "postgres";
import type { MediaRecord, MediaStore, MediaTransaction, FootprintSlotRecord, PublicQuestionnaireLink } from "@outfoot/api-core";
import { consultationOperations, createPostgresPublicQuestionnaireStore, withApiRole } from "./database.ts";

type Transaction = postgres.TransactionSql;
type Fragment = postgres.PendingQuery<postgres.Row[]>;
type MediaRow = Omit<MediaRecord, "createdAt" | "expiresAt" | "completedAt" | "assessment" | "quarantine" | "object"> & {
  createdAt: Date; expiresAt: Date; completedAt: Date | null;
  quarantineBucket: string; quarantinePath: string; objectBucket: string; objectPath: string;
  assessmentVersion: number; quality: MediaRecord["assessment"]["quality"]; reason: string | null; assessedAt: Date | null;
};
type SlotRow = Omit<FootprintSlotRecord, "recordedAt"> & { recordedAt: Date };
type LinkRow = Omit<PublicQuestionnaireLink, "expiresAt" | "revokedAt" | "submittedAt"> & {
  expiresAt: Date; revokedAt: Date | null; submittedAt: Date | null;
};

const toMedia = (row: MediaRow): MediaRecord => {
  const { quarantineBucket, quarantinePath, objectBucket, objectPath, assessmentVersion, quality, reason, assessedAt, ...rest } = row;
  return {
    ...rest, createdAt: row.createdAt.toISOString(), expiresAt: row.expiresAt.toISOString(), completedAt: row.completedAt?.toISOString() ?? null,
    quarantine: { provider: objectBucket === "outfoot-media-v2" ? "S3" : "SUPABASE_STORAGE", bucket: quarantineBucket, objectPath: quarantinePath },
    object: objectBucket === "outfoot-media-v2" ? { provider: "S3", refVersion: "media-ref-v2", bucket: objectBucket, objectPath } : { provider: "SUPABASE_STORAGE", bucket: objectBucket, objectPath },
    assessment: { version: assessmentVersion, quality, reason, recordedAt: assessedAt?.toISOString() ?? null },
  };
};
const toSlot = (row: SlotRow): FootprintSlotRecord => ({ ...row, recordedAt: row.recordedAt.toISOString() });

export function mediaOperations() {
  const { transactionFor: consultationTransactionFor } = consultationOperations();
  const columns = (tx: Transaction): Fragment => tx`
    m.id::text as "id", m.organization_id::text as "organizationId", m.consultation_id::text as "consultationId",
    m.source as "source", m.submission_id::text as "submissionId", m.questionnaire_link_id::text as "questionnaireLinkId",
    m.uploaded_by::text as "uploadedBy", u.display_name as "uploadedByName", m.request_key::text as "requestKey",
    m.media_type as "mediaType", m.laterality as "laterality", m.toe_number as "toeNumber", m.mime_type as "mimeType",
    m.size_bytes as "sizeBytes", m.checksum as "checksum", m.replace_asset_id::text as "replaceAssetId",
    m.state as "state", m.version as "version", m.width as "width", m.height as "height",
    m.quarantine_bucket as "quarantineBucket", m.quarantine_path as "quarantinePath", m.object_bucket as "objectBucket", m.object_path as "objectPath",
    m.created_at as "createdAt", m.expires_at as "expiresAt", m.completed_at as "completedAt", (m.expires_at <= clock_timestamp()) as "expired",
    (m.source = 'STAFF' or m.submission_id is not null or exists (
      select 1 from public.questionnaire_links q
      join public.consultations c on c.organization_id = q.organization_id and c.id = q.consultation_id
      join public.organizations o on o.id = q.organization_id
      where q.id = m.questionnaire_link_id and q.organization_id = m.organization_id and q.consultation_id = m.consultation_id
        and q.revoked_at is null and q.expires_at > clock_timestamp()
        and not exists (
          select 1 from public.questionnaire_submissions s
          where s.organization_id = m.organization_id and s.consultation_id = m.consultation_id and s.submitted_at >= m.created_at
        )
        and c.status = 'QUESTIONNAIRE' and c.deleted_at is null and o.status = 'ACTIVE'
    )) as "quotaActive",
    coalesce(a.version, 0) as "assessmentVersion", coalesce(a.quality, 'NEEDS_REVIEW') as "quality", a.reason as "reason", a.created_at as "assessedAt"`;
  const from = (tx: Transaction): Fragment => tx`
    from public.media_assets m
    left join public.app_users u on u.organization_id = m.organization_id and u.id = m.uploaded_by
    left join lateral (select aa.version, aa.quality, aa.reason, aa.created_at from public.media_assessments aa
      where aa.organization_id = m.organization_id and aa.consultation_id = m.consultation_id and aa.media_id = m.id
      order by aa.version desc limit 1) a on true`;
  const read = async (tx: Transaction, where: Fragment, tail: Fragment = tx``): Promise<MediaRecord[]> =>
    (await tx<MediaRow[]>`select ${columns(tx)} ${from(tx)} where ${where} ${tail}`).map(toMedia);
  const required = async (tx: Transaction, id: string): Promise<MediaRecord> => {
    const [row] = await read(tx, tx`m.id = ${id}::uuid`);
    if (!row) throw new Error("파일 기록을 찾지 못했습니다.");
    return row;
  };
  const slotColumns = (tx: Transaction): Fragment => tx`
    laterality as "laterality", state as "state", reason as "reason", version as "version", recorded_by::text as "recordedBy", created_at as "recordedAt"`;
  const transactionFor = (tx: Transaction): MediaTransaction => {
    const { lockStaff, lockConsultation } = consultationTransactionFor(tx);
    return {
      lockStaff, lockConsultation,
      async readLink(linkId) {
        const [row] = await tx<LinkRow[]>`
          select l.id::text as "linkId", l.organization_id::text as "organizationId", l.consultation_id::text as "consultationId",
            l.expires_at as "expiresAt", (l.expires_at <= clock_timestamp()) as "expired", l.revoked_at as "revokedAt", l.revoke_reason as "revokeReason",
            l.submitted_at as "submittedAt", c.status as "consultationStatus", (c.deleted_at is not null) as "consultationDeleted",
            (o.status = 'ACTIVE') as "organizationActive"
          from public.questionnaire_links l join public.consultations c on c.organization_id = l.organization_id and c.id = l.consultation_id
          join public.organizations o on o.id = l.organization_id where l.id = ${linkId}::uuid`;
        return row ? { ...row, expiresAt: row.expiresAt.toISOString(), revokedAt: row.revokedAt?.toISOString() ?? null,
          submittedAt: row.submittedAt?.toISOString() ?? null } : null;
      },
      async lockOpenLink(linkId) {
        const rows = await tx`select 1 from public.questionnaire_links where id = ${linkId}::uuid and revoked_at is null and submitted_at is null
          and expires_at > clock_timestamp() for update`;
        return rows.length === 1;
      },
      listMedia: (org, consultation) => read(tx, tx`m.organization_id = ${org}::uuid and m.consultation_id = ${consultation}::uuid`, tx`order by m.created_at, m.id`),
      async lockMedia(org, consultation, id) {
        return (await read(tx, tx`m.organization_id = ${org}::uuid and m.consultation_id = ${consultation}::uuid and m.id = ${id}::uuid`, tx`for update of m`))[0] ?? null;
      },
      async insertMedia(input) {
        if (!(input.object.provider === "SUPABASE_STORAGE" && input.quarantine.provider === "SUPABASE_STORAGE") && !(input.object.provider === "S3" && input.object.refVersion === "media-ref-v2" && input.object.bucket === "outfoot-media-v2" && input.quarantine.provider === "S3" && input.quarantine.bucket === "outfoot-quarantine-v2")) throw new Error("파일 보관소 설정 오류");
        await tx`insert into public.media_assets (
          id, organization_id, consultation_id, source, questionnaire_link_id, uploaded_by, request_key,
          media_type, laterality, toe_number, mime_type, size_bytes, checksum, replace_asset_id, quarantine_bucket, quarantine_path, object_bucket, object_path
        ) values (
          ${input.id}::uuid, ${input.organizationId}::uuid, ${input.consultationId}::uuid, ${input.source}, ${input.questionnaireLinkId}::uuid,
          ${input.uploadedBy}::uuid, ${input.requestKey}::uuid, ${input.mediaType}, ${input.laterality}, ${input.toeNumber}, ${input.mimeType},
          ${input.sizeBytes}, ${input.checksum}, ${input.replaceAssetId}::uuid, ${input.quarantine.bucket}, ${input.quarantine.objectPath}, ${input.object.bucket}, ${input.object.objectPath})`;
        return required(tx, input.id);
      },
      async completeMedia(id, dimensions) {
        if (dimensions.storageReceipt) await tx`select file_storage.activate_pending(${id}::uuid, ${dimensions.storageReceipt}::uuid, ${dimensions.width}, ${dimensions.height})`;
        const rows = await tx`update public.media_assets set state = 'READY', version = version + 1, width = ${dimensions.width}, height = ${dimensions.height},
          completed_at = now() where id = ${id}::uuid and state = 'PENDING' and expires_at > clock_timestamp() returning id`;
        if (rows.length !== 1) throw new Error("파일 완료 기록 실패");
        return required(tx, id);
      },
      async setMediaState(id, state) {
        const rows = await tx`update public.media_assets set state = ${state}, version = version + 1
          where id = ${id}::uuid and state in ('PENDING', 'READY') and submission_id is null returning id`;
        if (rows.length !== 1) throw new Error("파일 상태 기록 실패");
        return required(tx, id);
      },
      async insertMediaAssessment(input) {
        await tx`insert into public.media_assessments (organization_id, consultation_id, media_id, quality, reason, version, recorded_by)
          values (${input.organizationId}::uuid, ${input.consultationId}::uuid, ${input.mediaId}::uuid, ${input.quality}, ${input.reason}, ${input.version}, ${input.recordedBy}::uuid)`;
        return required(tx, input.mediaId);
      },
      async listFootprintSlots(org, consultation) {
        const rows = await tx<SlotRow[]>`select distinct on (laterality) ${slotColumns(tx)} from public.footprint_slot_records
          where organization_id = ${org}::uuid and consultation_id = ${consultation}::uuid order by laterality, version desc`;
        return rows.map(toSlot);
      },
      async insertFootprintSlot(input) {
        const [row] = await tx<SlotRow[]>`insert into public.footprint_slot_records (organization_id, consultation_id, laterality, state, reason, version, recorded_by)
          values (${input.organizationId}::uuid, ${input.consultationId}::uuid, ${input.laterality}, ${input.state}, ${input.reason}, ${input.version}, ${input.recordedBy}::uuid)
          returning ${slotColumns(tx)}`;
        return toSlot(row);
      },
      async bumpConsultationVersion(id) {
        const [row] = await tx<{ version: number }[]>`update public.consultations set version = version + 1 where id = ${id}::uuid and deleted_at is null returning version`;
        if (!row) throw new Error("상담 개정 기록 실패");
        return row.version;
      },
      async appendMediaAudit(entry) {
        // 링크 행위자는 해당 자산의 링크와 일치해야 합니다. 식별자만 사용하며 URL·토큰·자유입력 사유는 감사에 넣지 않습니다.
        if ((entry.actorUserId === null) !== (entry.questionnaireLinkId !== null)) throw new Error("파일 감사 기록 실패");
        if (entry.action !== "FOOTPRINT_SLOT_UPDATED") {
          const rows = await tx`select 1 from public.media_assets where organization_id = ${entry.organizationId}::uuid
            and consultation_id = ${entry.consultationId}::uuid and id = ${entry.entityId}::uuid
            and (${entry.actorUserId !== null} or questionnaire_link_id = ${entry.questionnaireLinkId}::uuid)`;
          if (rows.length !== 1) throw new Error("파일 감사 기록 실패");
        } else if (entry.entityId !== entry.consultationId || entry.actorUserId === null) throw new Error("파일 감사 기록 실패");
        await tx`insert into public.audit_logs (organization_id, actor_user_id, actor_type, action, entity_type, entity_id, metadata, request_id)
          values (${entry.organizationId}::uuid, ${entry.actorUserId}::uuid, ${entry.actorUserId ? "STAFF" : "QUESTIONNAIRE_LINK"}, ${entry.action},
            ${entry.action === "FOOTPRINT_SLOT_UPDATED" ? "CONSULTATION" : "MEDIA_ASSET"}, ${entry.entityId}::uuid, ${tx.json(entry.metadata)}, ${entry.requestId.slice(0, 100)})`;
      },
    };
  };
  return { read, transactionFor };
}

export function createPostgresMediaStore(sql: postgres.Sql): MediaStore {
  const { read, transactionFor } = mediaOperations();
  const publicStore = createPostgresPublicQuestionnaireStore(sql);
  return {
    async findMedia(org, id) { return (await withApiRole(sql, (tx) => read(tx, tx`m.organization_id = ${org}::uuid and m.id = ${id}::uuid`)))[0] ?? null; },
    findLinkByTokenHash: (hash) => publicStore.findLinkByTokenHash(hash),
    transaction: (work) => withApiRole(sql, (tx) => work(transactionFor(tx))),
  };
}
