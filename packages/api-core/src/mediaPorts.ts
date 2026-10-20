/** T09 파일 연동 경계. URL·파일명·환자 정보는 업무 DB에 저장하지 않습니다. */
import type { MediaAssessment, MediaUploadRequest } from "@outfoot/contracts";
import type { ConsultationRecord, LockedStaffRecord, PublicQuestionnaireLink, StoredObjectRef } from "./ports.ts";

export type MediaMime = "image/jpeg" | "image/png" | "image/webp";
export type MediaKind = "FOOT_PHOTO" | "NAIL_PHOTO" | "FOOTPRINT";
export type MediaSide = "LEFT" | "RIGHT" | "UNSPECIFIED";
export type MediaState = "PENDING" | "READY" | "REMOVED" | "REPLACED" | "REJECTED";
export type MediaReservationInput = MediaUploadRequest;
export interface MediaRecord extends MediaReservationInput {
  id: string; organizationId: string; consultationId: string;
  source: "STAFF" | "QUESTIONNAIRE"; submissionId: string | null; questionnaireLinkId: string | null; uploadedBy: string | null;
  state: MediaState; version: number; uploadedByName: string | null; assessment: MediaAssessment; quarantine: StoredObjectRef; object: StoredObjectRef;
  width: number | null; height: number | null; createdAt: string; expiresAt: string; completedAt: string | null;
  /** DB now 기준. 만료된 PENDING은 할당량·완료에서 제외합니다. */
  expired: boolean;
  /** 직원·제출binding 또는 열린 공개 링크의 자산만 quota에 포함. */
  quotaActive: boolean;
}
export type FootprintSide = "LEFT" | "RIGHT";
export type FootprintQuality = "NEEDS_REVIEW" | "USABLE" | "UNUSABLE";
export interface FootprintSlotRecord {
  laterality: FootprintSide; state: "NOT_PROVIDED" | "CAPTURE_UNAVAILABLE";
  reason: string | null; version: number;
  recordedBy: string; recordedAt: string;
}
export interface MediaAuditEntry {
  organizationId: string; consultationId: string; actorUserId: string | null; questionnaireLinkId: string | null;
  action: "MEDIA_RESERVED" | "MEDIA_COMPLETED" | "MEDIA_REMOVED" | "MEDIA_ASSESSED" | "FOOTPRINT_SLOT_UPDATED";
  entityId: string; requestId: string; metadata: Record<string, string>;
}
export interface MediaTransaction {
  lockStaff(organizationId: string, ids: readonly string[]): Promise<LockedStaffRecord[]>;
  /** 공개/직원 모두 상담을 배타 잠금. 삭제·다른 기관이면 null. */
  lockConsultation(organizationId: string, consultationId: string): Promise<ConsultationRecord | null>;
  readLink(linkId: string): Promise<PublicQuestionnaireLink | null>;
  lockOpenLink(linkId: string): Promise<boolean>;
  /** 상담 잠금 뒤 호출. 모든 상태·원래 requestKey 포함, link 제출 여부로 필터하지 않음. */
  listMedia(organizationId: string, consultationId: string): Promise<MediaRecord[]>;
  /** 동일 상담의 모든 행이 이미 상담 잠금으로 직렬화됨. 추가 행 잠금은 상담→링크→media 순. */
  lockMedia(organizationId: string, consultationId: string, id: string): Promise<MediaRecord | null>;
  insertMedia(input: Omit<MediaRecord, "createdAt" | "expiresAt" | "expired" | "quotaActive" | "completedAt" | "width" | "height" | "state" | "version" | "uploadedByName" | "assessment" | "submissionId">): Promise<MediaRecord>;
  /** 현재 PENDING만 READY로 변경. completedAt은 DB now. 이전 객체는 수정하지 않음. */
  completeMedia(id: string, dimensions: { width: number; height: number; storageReceipt?: string }): Promise<MediaRecord>;
  /** READY 교체/삭제 또는 PENDING 취소. 객체 물리 삭제 없음. */
  setMediaState(id: string, state: "REMOVED" | "REPLACED"): Promise<MediaRecord>;
  insertMediaAssessment(input: { mediaId: string; organizationId: string; consultationId: string; quality: FootprintQuality; reason: string | null; version: number; recordedBy: string }): Promise<MediaRecord>;
  listFootprintSlots(organizationId: string, consultationId: string): Promise<FootprintSlotRecord[]>;
  /** append-only, 각 laterality의 version 1부터. 슬롯 version은 API가 현재값을 확인한 후 지정. */
  insertFootprintSlot(input: { organizationId: string; consultationId: string; laterality: FootprintSide; state: FootprintSlotRecord["state"]; reason: string | null; version: number; recordedBy: string }): Promise<FootprintSlotRecord>;
  bumpConsultationVersion(consultationId: string): Promise<number>;
  appendMediaAudit(entry: MediaAuditEntry): Promise<void>;
}
export interface MediaStore {
  /** 직원 ID 경로를 상담 잠금에 연결할 조회. 권한 확정은 이후 잠금 트랜잭션에서만. */
  findMedia(organizationId: string, mediaId: string): Promise<MediaRecord | null>;
  findLinkByTokenHash(tokenHash: string): Promise<PublicQuestionnaireLink | null>;
  transaction<T>(work: (tx: MediaTransaction) => Promise<T>): Promise<T>;
}
export interface MediaUploadGrant { url: string; expiresAt: string; transport?: "NODE_JSON" }
export interface MediaObjectStorage {
  /** 격리 업로드만 허용. Supabase는 bucket 상한, Node는 NODE_JSON 수신 상한을 적용한다. 서명 PUT 자체가 최대 크기를 강제한다고 가정하지 않는다. */
  createUploadUrl(ref: StoredObjectRef): Promise<MediaUploadGrant>;
  /** Only a bounded server ingress may supply bytes; never a client-selected storage location. */
  stageBytes?(input: { signal?: AbortSignal; quarantine: StoredObjectRef; bytes: Uint8Array; size: number; mime: MediaMime; sha256: string }): Promise<void>;
  /**
   * 크기 상한을 스트림 읽기 중 적용하고 실제 구조·크기·MIME·sha256 검증 후 immutable final 경로로 promote.
   * 이미 final이 있으면 동일 내용임을 검증해 복사/DB 사이 실패의 같은 요청 재시도를 허용합니다.
   * final 객체를 덮어쓰거나 오류 때 삭제하지 않습니다. 반환 dimension은 실제 parser 결과.
   */
  inspectAndPromote(input: { quarantine: StoredObjectRef; object: StoredObjectRef; size: number; mime: MediaMime; sha256: string }): Promise<{ width: number; height: number; storageReceipt?: string }>;
  createReadUrl(ref: StoredObjectRef, expiresInSeconds: number): Promise<{ url: string; expiresAt: string }>;
}
/** 보관소 장애와 사용자 파일 검증 실패를 분리하고 공급자 응답·경로를 오류에 싣지 않습니다. */
export class MediaValidationError extends Error {
  constructor(readonly reason: "MISSING" | "SIZE" | "MIME" | "HASH" | "STRUCTURE" | "DIMENSIONS") { super(`media:${reason.toLowerCase()}`); this.name = "MediaValidationError"; }
}
