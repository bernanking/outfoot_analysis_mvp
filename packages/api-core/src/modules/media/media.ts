import {
  mediaAssessmentRequestSchema, mediaCompleteRequestSchema, mediaLimits, mediaRemoveRequestSchema, mediaSlotRequestSchema,
  mediaUploadRequestSchema, mediaTransferRequestSchema, questionnaireTokenPattern,
  type MediaAsset, type MediaAssessmentRequest, type MediaDownloadResponse, type MediaListResponse, type MediaSlot, type MediaUploadRequest, type MediaUploadResponse,
} from "@outfoot/contracts";
import { z } from "zod";
import { RouteError } from "../../errors.ts";
import { MediaValidationError, type MediaAuditEntry, type MediaObjectStorage, type MediaRecord, type MediaStore, type MediaTransaction } from "../../mediaPorts.ts";
import type { ConsultationRecord, PublicQuestionnaireLink, StaffPrincipal } from "../../ports.ts";
import { canEditConsultation } from "../consultations/access.ts";
import { hashQuestionnaireToken } from "../consultations/questionnaireToken.ts";
import { publicQuestionnaireStateOf } from "../questionnaires/publicQuestionnaire.ts";
import { parseRequestBody } from "../shared/requestBody.ts";

export interface MediaService {
  transfer?(principal: StaffPrincipal, consultationId: string, body: unknown, signal?: AbortSignal): Promise<MediaAsset>;
  publicTransfer?(body: unknown, signal?: AbortSignal): Promise<MediaAsset>;
  list(principal: StaffPrincipal, consultationId: string): Promise<MediaListResponse>;
  reserve(principal: StaffPrincipal, consultationId: string, body: unknown, requestId: string): Promise<MediaUploadResponse>;
  complete(principal: StaffPrincipal, consultationId: string, body: unknown, requestId: string): Promise<MediaAsset>;
  remove(principal: StaffPrincipal, mediaId: string, body: unknown, requestId: string): Promise<MediaAsset>;
  assess(principal: StaffPrincipal, mediaId: string, body: unknown, requestId: string): Promise<MediaAsset>;
  updateSlot(principal: StaffPrincipal, consultationId: string, side: "LEFT" | "RIGHT", body: unknown, requestId: string): Promise<MediaSlot>;
  download(principal: StaffPrincipal, mediaId: string): Promise<MediaDownloadResponse>;
  publicList(body: unknown): Promise<MediaListResponse>;
  publicReserve(body: unknown, requestId: string): Promise<MediaUploadResponse>;
  publicComplete(body: unknown, requestId: string): Promise<MediaAsset>;
  publicRemove(body: unknown, requestId: string): Promise<MediaAsset>;
  publicDownload(body: unknown): Promise<MediaDownloadResponse>;
}
export interface MediaServiceDeps { store: MediaStore; storage: MediaObjectStorage; referenceVersion?: "media-ref-v2"; bucket?: string; quarantineBucket?: string; newId?: () => string }
type Access = { kind: "STAFF"; principal: StaffPrincipal; consultationId: string } | { kind: "QUESTIONNAIRE"; link: PublicQuestionnaireLink };
type Locked = { consultation: ConsultationRecord; actorId: string | null; linkId: string | null; canEdit: boolean };
const messages = { requestKey: "업로드 요청 정보를 확인해 주세요.", checksum: "파일 확인 정보를 확인해 주세요.", sizeBytes: "파일은 10MiB 이하만 올릴 수 있습니다.", mimeType: "JPEG·PNG·WebP 사진을 선택해 주세요.", reason: "사유는 500자 이하로 입력해 주세요." };
const notFound = () => new RouteError(404, "NOT_FOUND", { detail: "media:not_found" });
const invalid = (detail: string) => new RouteError(409, "INVALID_STATE", { detail: `media:${detail}` });
const conflict = () => new RouteError(409, "VERSION_CONFLICT", { detail: "media:version" });
const forbidden = () => new RouteError(403, "FORBIDDEN", { detail: "media:not_allowed" });
const uuid = z.uuid().transform((id) => id.toLowerCase());
const publicIdSchema = z.object({ token: z.string(), mediaId: uuid }).strict();
const publicRemoveSchema = publicIdSchema.extend({ version: z.number().int().positive() }).strict();
const publicListSchema = z.object({ token: z.string() }).strict();
const publicTransferSchema = mediaTransferRequestSchema.extend({token: z.string()});
const publicUploadSchema = mediaUploadRequestSchema.safeExtend({ token: z.string() });

function assetOf(row: MediaRecord): MediaAsset {
  return { id: row.id, mediaType: row.mediaType, laterality: row.laterality, toeNumber: row.toeNumber,
    source: row.source, status: row.state, mimeType: row.mimeType, sizeBytes: row.sizeBytes, checksum: row.checksum,
    width: row.width, height: row.height, version: row.version, createdAt: row.createdAt, expiresAt: row.expiresAt,
    uploadedByName: row.uploadedByName, assessment: row.assessment };
}
const identityOf = (row: MediaUploadRequest) => JSON.stringify([row.requestKey, row.mediaType, row.laterality, row.toeNumber, row.mimeType, row.sizeBytes, row.checksum, row.replaceAssetId]);
const active = (row: MediaRecord) => row.state === "READY" || row.state === "PENDING" && !row.expired;

export function createMediaService(deps: MediaServiceDeps): MediaService {
  const newId = deps.newId ?? (() => crypto.randomUUID());
  async function publicAccess(body: unknown): Promise<Access> {
    if (body === null || typeof body !== "object" || !("token" in body) || typeof body.token !== "string" || !questionnaireTokenPattern.test(body.token)) throw notFound();
    const link = await deps.store.findLinkByTokenHash(await hashQuestionnaireToken(body.token));
    if (!link || link.consultationDeleted) throw notFound();
    return { kind: "QUESTIONNAIRE", link };
  }
  async function lock(tx: MediaTransaction, access: Access, mutation: boolean): Promise<Locked> {
    if (access.kind === "STAFF") {
      const { principal, consultationId } = access;
      const [actor] = await tx.lockStaff(principal.organizationId, [principal.appUserId]);
      if (!actor || actor.status !== "ACTIVE" || actor.organizationStatus !== "ACTIVE") throw new RouteError(403, "ACCOUNT_DISABLED", { detail: "media:actor_inactive" });
      const consultation = await tx.lockConsultation(principal.organizationId, consultationId);
      if (!consultation) throw notFound();
      const canEdit = canEditConsultation({ appUserId: actor.id, role: actor.role }, consultation.practitionerId, consultation.status);
      if (mutation && !canEdit) throw consultation.status === "FINALIZED" ? invalid("finalized") : forbidden();
      return { consultation, actorId: actor.id, linkId: null, canEdit };
    }
    const consultation = await tx.lockConsultation(access.link.organizationId, access.link.consultationId);
    if (!consultation) throw notFound();
    const assertEditable = (link: PublicQuestionnaireLink | null) => {
      if (!link || link.consultationDeleted) throw notFound();
      const state = publicQuestionnaireStateOf(link);
      if (state !== "OPEN" && state !== "SUBMITTED") {
        const code = state === "EXPIRED" ? "QUESTIONNAIRE_EXPIRED" : state === "REVOKED" ? "QUESTIONNAIRE_REVOKED" : "QUESTIONNAIRE_CLOSED";
        throw new RouteError(409, code, { detail: "media:public_link_closed" });
      }
      if (link.organizationId !== consultation.organizationId || link.consultationId !== consultation.id) throw notFound();
      return state;
    };
    if (assertEditable(await tx.readLink(access.link.linkId)) === "OPEN") {
      // A submitted link is protected by the consultation lock and cannot be locked for update by the API role.
      if (!await tx.lockOpenLink(access.link.linkId) && assertEditable(await tx.readLink(access.link.linkId)) !== "SUBMITTED") {
        throw invalid("link_lock");
      }
      assertEditable(await tx.readLink(access.link.linkId));
    }
    return { consultation, actorId: null, linkId: access.link.linkId, canEdit: true };
  }
  async function visible(tx: MediaTransaction, context: Locked, row: MediaRecord): Promise<boolean> {
    if (row.organizationId !== context.consultation.organizationId || row.consultationId !== context.consultation.id) return false;
    if (context.linkId) return row.source === "QUESTIONNAIRE"
      && (row.submissionId !== null || row.questionnaireLinkId === context.linkId && (row.quotaActive || row.state === "REMOVED"));
    if (row.source === "STAFF") return true;
    if (!row.questionnaireLinkId) return false;
    return row.submissionId !== null;
  }
  async function owned(tx: MediaTransaction, context: Locked, id: string): Promise<MediaRecord> {
    const row = await tx.lockMedia(context.consultation.organizationId, context.consultation.id, id);
    if (!row || !await visible(tx, context, row)) throw notFound();
    return row;
  }
  function mutableMedia(context: Locked, row: MediaRecord) {
    if (row.submissionId !== null || !context.linkId && row.source === "QUESTIONNAIRE") throw forbidden(); // 제출 원본은 직원도 교체·제거하지 않습니다.
  }
  async function audit(tx: MediaTransaction, context: Locked, action: MediaAuditEntry["action"], entityId: string, requestId: string, metadata: Record<string, string>) {
    await tx.appendMediaAudit({ organizationId: context.consultation.organizationId, consultationId: context.consultation.id,
      actorUserId: context.actorId, questionnaireLinkId: context.linkId, action, entityId, requestId, metadata });
  }
  async function replacement(tx: MediaTransaction, context: Locked, input: MediaUploadRequest) {
    if (!input.replaceAssetId) return;
    const target = await owned(tx, context, input.replaceAssetId);
    mutableMedia(context, target);
    if (target.state !== "READY") throw invalid("replacement_not_current");
    if (target.mediaType !== input.mediaType || target.laterality !== input.laterality || target.toeNumber !== input.toeNumber) throw invalid("replacement_metadata_mismatch");
  }
  async function list(access: Access): Promise<MediaListResponse> {
    return deps.store.transaction(async (tx) => {
      const context = await lock(tx, access, false);
      const rows = await tx.listMedia(context.consultation.organizationId, context.consultation.id);
      const shown: MediaRecord[] = [];
      for (const row of rows) if (active(row) && await visible(tx, context, row)) shown.push(row);
      const records = context.linkId ? [] : await tx.listFootprintSlots(context.consultation.organizationId, context.consultation.id);
      const slots: MediaSlot[] = context.linkId ? [] : (["LEFT", "RIGHT"] as const).map((laterality) => {
        const slot = records.find((row) => row.laterality === laterality);
        const file = shown.find((row) => row.mediaType === "FOOTPRINT" && row.laterality === laterality && row.state === "READY");
        return { laterality, state: file ? "FILE" : slot?.state ?? "NOT_PROVIDED", mediaId: file?.id ?? null, version: slot?.version ?? 0, reason: file ? null : slot?.reason ?? null };
      });
      return { assets: shown.map(assetOf), slots, canEdit: context.canEdit };
    });
  }
  async function reserve(access: Access, input: MediaUploadRequest, requestId: string): Promise<MediaUploadResponse> {
    if (access.kind === "QUESTIONNAIRE" && input.mediaType === "FOOTPRINT") throw forbidden();
    const row = await deps.store.transaction(async (tx) => {
      const context = await lock(tx, access, true);
      const rows = await tx.listMedia(context.consultation.organizationId, context.consultation.id);
      const previous = rows.find((item) => item.requestKey === input.requestKey);
      if (previous) {
        if (!await visible(tx, context, previous) || previous.source !== access.kind || identityOf(previous) !== identityOf(input)) throw new RouteError(409, "REQUEST_KEY_REUSED", { detail: "media:request_key_reused" });
        return previous;
      }
      await replacement(tx, context, input);
      const counted = rows.filter((item) => item.quotaActive && active(item) && item.id !== input.replaceAssetId);
      const visitPhotoLimitReached = access.kind === "STAFF" && input.mediaType !== "FOOTPRINT" && !input.replaceAssetId &&
        counted.filter(item => item.source === "STAFF" && item.mediaType !== "FOOTPRINT").length >= mediaLimits.perVisitPhotos;
      if (visitPhotoLimitReached || counted.length >= mediaLimits.perConsultation || context.linkId && counted.filter(item => item.questionnaireLinkId === context.linkId && item.submissionId === null).length >= mediaLimits.perQuestionnaire) throw new RouteError(409, "MEDIA_LIMIT_REACHED", { detail: "media:limit_reached" });
      if (input.mediaType === "FOOTPRINT" && counted.some((item) => item.mediaType === "FOOTPRINT" && item.laterality === input.laterality)) throw invalid("footprint_slot_occupied");
      const id = newId().toLowerCase();
      const base = `${context.consultation.organizationId}/${context.consultation.id}/${id}`;
      const inserted = await tx.insertMedia({ ...input, id, organizationId: context.consultation.organizationId, consultationId: context.consultation.id,
        source: access.kind, questionnaireLinkId: context.linkId, uploadedBy: context.actorId,
        quarantine: { provider: deps.referenceVersion ? "S3" : "SUPABASE_STORAGE", bucket: deps.quarantineBucket ?? "outfoot-quarantine", objectPath: base },
        object: { ...(deps.referenceVersion ? { refVersion: deps.referenceVersion } : {}), provider: deps.referenceVersion ? "S3" : "SUPABASE_STORAGE", bucket: deps.bucket ?? "outfoot-media", objectPath: `${base}/${newId().toLowerCase()}` } });
      await audit(tx, context, "MEDIA_RESERVED", inserted.id, requestId, { mediaType: inserted.mediaType, laterality: inserted.laterality });
      return inserted;
    });
    if (row.state !== "PENDING" || row.expired) return { asset: assetOf(row), uploadUrl: null, expiresAt: null };
    const grant = await deps.storage.createUploadUrl(row.quarantine);
    return deps.store.transaction(async (tx) => {
      const context = await lock(tx, access, true);
      const current = await owned(tx, context, row.id);
      mutableMedia(context, current);
      if (current.state !== "PENDING" || current.expired) return { asset: assetOf(current), uploadUrl: null, expiresAt: null };
      if (current.quarantine.provider !== row.quarantine.provider || current.quarantine.bucket !== row.quarantine.bucket || current.quarantine.objectPath !== row.quarantine.objectPath) throw invalid("upload_target_changed");
      await replacement(tx, context, current);
      return { asset: assetOf(current), uploadUrl: grant.url, expiresAt: grant.expiresAt, ...(grant.transport ? {transport: grant.transport} : {}) };
    });
  }
  async function transfer(access: Access, input: {mediaId: string; base64: string}, signal?: AbortSignal): Promise<MediaAsset> {
    if (!deps.storage.stageBytes) throw new RouteError(503, "CONFIG_INVALID", {detail:"media:ingress_unavailable"});
    const check = async (tx: MediaTransaction) => {
      const context = await lock(tx, access, true); const row = await owned(tx, context, input.mediaId);
      mutableMedia(context,row);
      if(row.state !== "PENDING" || row.expired) throw invalid("upload_closed");
      await replacement(tx,context,row); return row;
    };
    const row=await deps.store.transaction(check);
    const raw=atob(input.base64);
    if(raw.length!==row.sizeBytes || raw.length>mediaLimits.maxBytes || btoa(raw)!==input.base64) throw new RouteError(400,"MEDIA_INVALID_FILE",{detail:"media:transfer_size"});
    const bytes=Uint8Array.from(raw,c=>c.charCodeAt(0));
    try {await deps.storage.stageBytes({signal,quarantine:row.quarantine,bytes,size:row.sizeBytes,mime:row.mimeType,sha256:row.checksum});}
    catch(e){if(e instanceof MediaValidationError)throw new RouteError(400,"MEDIA_INVALID_FILE",{detail:"media:transfer_validation"});throw e;}
    return assetOf(await deps.store.transaction(check));
  }
  async function complete(access: Access, id: string, requestId: string): Promise<MediaAsset> {
    const before = await deps.store.transaction(async (tx) => {
      const context = await lock(tx, access, true);
      const row = await owned(tx, context, id);
      mutableMedia(context, row);
      if (row.state === "READY") return row;
      if (row.state !== "PENDING") throw invalid("upload_closed");
      if (row.expired) throw new RouteError(409, "MEDIA_UPLOAD_EXPIRED", { detail: "media:upload_expired" });
      await replacement(tx, context, row);
      return row;
    });
    if (before.state === "READY") return assetOf(before);
    let dimensions: { width: number; height: number; storageReceipt?: string };
    try {
      dimensions = await deps.storage.inspectAndPromote({ quarantine: before.quarantine, object: before.object, size: before.sizeBytes, mime: before.mimeType, sha256: before.checksum });
    } catch (error) {
      if (error instanceof MediaValidationError) throw new RouteError(400, "MEDIA_INVALID_FILE", { fieldErrors: { file: "파일의 형식·크기·내용을 확인한 뒤 새로 올려 주세요." }, detail: `media:invalid_file:${error.reason.toLowerCase()}` });
      throw error;
    }
    return deps.store.transaction(async (tx) => {
      const context = await lock(tx, access, true); // Storage 검증 사이 담당·계정·링크·삭제 상태가 바뀔 수 있습니다.
      const row = await owned(tx, context, id);
      mutableMedia(context, row);
      if (row.state === "READY") return assetOf(row);
      if (row.state !== "PENDING") throw invalid("upload_closed");
      if (row.expired) throw new RouteError(409, "MEDIA_UPLOAD_EXPIRED", { detail: "media:upload_expired" });
      await replacement(tx, context, row);
      if (row.mediaType === "FOOTPRINT") {
        const others = await tx.listMedia(context.consultation.organizationId, context.consultation.id);
        if (others.some((item) => item.id !== row.id && item.id !== row.replaceAssetId && item.state === "READY" && item.mediaType === "FOOTPRINT" && item.laterality === row.laterality)) throw invalid("footprint_slot_occupied");
      }
      const ready = await tx.completeMedia(id, dimensions);
      if (row.replaceAssetId) await tx.setMediaState(row.replaceAssetId, "REPLACED");
      await tx.bumpConsultationVersion(context.consultation.id);
      await audit(tx, context, "MEDIA_COMPLETED", id, requestId, { mediaType: ready.mediaType, laterality: ready.laterality, ...(row.replaceAssetId ? { replacedAssetId: row.replaceAssetId } : {}) });
      return assetOf(ready);
    });
  }
  async function staffAccess(principal: StaffPrincipal, mediaId: string): Promise<Access> {
    const row = await deps.store.findMedia(principal.organizationId, mediaId);
    if (!row) throw notFound();
    return { kind: "STAFF", principal, consultationId: row.consultationId };
  }
  async function remove(access: Access, id: string, version: number, requestId: string) {
    return deps.store.transaction(async (tx) => {
      const context = await lock(tx, access, true);
      const row = await owned(tx, context, id);
      mutableMedia(context, row);
      if (row.state === "REMOVED") return assetOf(row);
      if (row.version !== version) throw conflict();
      if (row.state !== "READY" && row.state !== "PENDING") throw invalid("not_removable");
      const removed = await tx.setMediaState(id, "REMOVED");
      await tx.bumpConsultationVersion(context.consultation.id);
      await audit(tx, context, "MEDIA_REMOVED", id, requestId, { mediaType: row.mediaType });
      return assetOf(removed);
    });
  }
  async function download(access: Access, id: string) {
    const row = await deps.store.transaction(async (tx) => {
      const context = await lock(tx, access, false);
      const row = await owned(tx, context, id);
      if (row.state !== "READY") throw notFound();
      return row;
    });
    const grant = await deps.storage.createReadUrl(row.object, mediaLimits.downloadSeconds);
    // 보관소 서명 호출 동안의 사용 중지·링크 종료·제거/교체를 확인하고 통과한 URL만 전달합니다.
    // 이미 생성된 URL은 전달하지 않더라도 저장소 TTL까지 존재하며, 마지막 검사 후 네트워크 전달은 원자적이지 않습니다.
    return deps.store.transaction(async (tx) => {
      const context = await lock(tx, access, false);
      const current = await owned(tx, context, id);
      if (current.state !== "READY" || current.object.provider !== row.object.provider || current.object.bucket !== row.object.bucket || current.object.objectPath !== row.object.objectPath) throw notFound();
      return grant;
    });
  }
  async function assess(principal: StaffPrincipal, id: string, input: MediaAssessmentRequest, requestId: string) {
    const access = await staffAccess(principal, id);
    return deps.store.transaction(async (tx) => {
      const context = await lock(tx, access, true);
      const row = await owned(tx, context, id);
      if (row.state !== "READY") throw invalid("not_ready");
      if (row.assessment.quality === input.quality && row.assessment.reason === input.reason) return assetOf(row);
      if (row.assessment.version !== input.version) throw conflict();
      const changed = await tx.insertMediaAssessment({ mediaId: id, organizationId: context.consultation.organizationId, consultationId: context.consultation.id,
        quality: input.quality, reason: input.reason, version: input.version + 1, recordedBy: context.actorId! });
      await tx.bumpConsultationVersion(context.consultation.id);
      await audit(tx, context, "MEDIA_ASSESSED", id, requestId, { quality: input.quality, revision: String(input.version + 1) });
      return assetOf(changed);
    });
  }
  return {
    transfer: async (principal, consultationId, body, signal) => transfer({kind:"STAFF",principal,consultationId},parseRequestBody(mediaTransferRequestSchema,body,messages),signal),
    publicTransfer: async (body,signal) => {const access=await publicAccess(body);const input=parseRequestBody(publicTransferSchema,body,messages);return transfer(access,input,signal);},
    list: (principal, consultationId) => list({ kind: "STAFF", principal, consultationId }),
    reserve: async (principal, consultationId, body, requestId) => reserve({ kind: "STAFF", principal, consultationId }, parseRequestBody(mediaUploadRequestSchema, body, messages), requestId),
    complete: async (principal, consultationId, body, requestId) => complete({ kind: "STAFF", principal, consultationId }, parseRequestBody(mediaCompleteRequestSchema, body, messages).mediaId, requestId),
    async remove(principal, id, body, requestId) { const input = parseRequestBody(mediaRemoveRequestSchema, body, messages); return remove(await staffAccess(principal, id), id, input.version, requestId); },
    async assess(principal, id, body, requestId) { return assess(principal, id, parseRequestBody(mediaAssessmentRequestSchema, body, messages), requestId); },
    async updateSlot(principal, consultationId, laterality, body, requestId) {
      const input = parseRequestBody(mediaSlotRequestSchema, body, messages);
      return deps.store.transaction(async (tx) => {
        const context = await lock(tx, { kind: "STAFF", principal, consultationId }, true);
        const rows = await tx.listMedia(principal.organizationId, consultationId);
        if (rows.some((row) => row.state === "READY" && row.mediaType === "FOOTPRINT" && row.laterality === laterality)) throw invalid("footprint_has_file");
        const previous = (await tx.listFootprintSlots(principal.organizationId, consultationId)).find((row) => row.laterality === laterality);
        if (previous && previous.state === input.state && previous.reason === input.reason) return { laterality, state: previous.state, reason: previous.reason, version: previous.version, mediaId: null };
        if ((previous?.version ?? 0) !== input.version) throw conflict();
        const changed = await tx.insertFootprintSlot({ organizationId: principal.organizationId, consultationId, laterality,
          state: input.state, reason: input.reason, version: input.version + 1, recordedBy: context.actorId! });
        await tx.bumpConsultationVersion(consultationId);
        await audit(tx, context, "FOOTPRINT_SLOT_UPDATED", consultationId, requestId, { laterality, state: input.state, revision: String(changed.version) });
        return { laterality, state: changed.state, reason: changed.reason, version: changed.version, mediaId: null };
      });
    },
    async download(principal, id) { return download(await staffAccess(principal, id), id); },
    async publicList(body) { const access = await publicAccess(body); parseRequestBody(publicListSchema, body, messages); return list(access); },
    async publicReserve(body, requestId) { const access = await publicAccess(body); const { token: _token, ...input } = parseRequestBody(publicUploadSchema, body, messages); void _token; return reserve(access, input, requestId); },
    async publicComplete(body, requestId) { const access = await publicAccess(body); const input = parseRequestBody(publicIdSchema, body, messages); return complete(access, input.mediaId, requestId); },
    async publicRemove(body, requestId) { const access = await publicAccess(body); const input = parseRequestBody(publicRemoveSchema, body, messages); return remove(access, input.mediaId, input.version, requestId); },
    async publicDownload(body) { const access = await publicAccess(body); const input = parseRequestBody(publicIdSchema, body, messages); return download(access, input.mediaId); },
  };
}
