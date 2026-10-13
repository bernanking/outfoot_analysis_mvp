import type { MediaAsset, MediaListResponse, MediaUploadRequest } from "@outfoot/contracts";

export const syntheticMediaId = "00000000-0000-4000-8000-000000000901";
export const syntheticMediaConsultationId = "00000000-0000-4000-8000-000000000102";
export function syntheticMediaAsset(overrides: Partial<MediaAsset> = {}): MediaAsset {
  return {
    id: syntheticMediaId, mediaType: "FOOT_PHOTO", laterality: "LEFT", toeNumber: null, source: "STAFF", status: "READY",
    mimeType: "image/png", sizeBytes: 120, checksum: "a".repeat(64), width: 10, height: 12, version: 2,
    createdAt: "2026-10-13T00:00:00.000Z", expiresAt: "2026-10-13T00:30:00.000Z", uploadedByName: "합성 시술자",
    assessment: { version: 0, quality: "NEEDS_REVIEW", reason: null, recordedAt: null }, ...overrides,
  };
}
export const syntheticUploadBody = (): MediaUploadRequest => ({ requestKey: "00000000-0000-4000-8000-000000000801", mediaType: "FOOT_PHOTO", laterality: "LEFT", toeNumber: null, replaceAssetId: null, mimeType: "image/png", sizeBytes: 120, checksum: "a".repeat(64) });
export function syntheticMediaList(assets: MediaAsset[] = [], canEdit = true): MediaListResponse {
  return { assets, canEdit, slots: [
    { laterality: "LEFT", state: "NOT_PROVIDED", mediaId: null, version: 0, reason: null },
    { laterality: "RIGHT", state: "CAPTURE_UNAVAILABLE", mediaId: null, version: 1, reason: "합성 촬영 불가 사유" },
  ] };
}
