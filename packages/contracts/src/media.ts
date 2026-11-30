import { z } from "zod";

// T09/P46~P48 구현 제안. 파일 식별자는 서버 UUID이며 파일명/경로를 권한 근거로 받지 않습니다.
const photoLimit = 5;
export const mediaLimits = { maxBytes: 10 * 1024 * 1024, maxPixels: 40_000_000, perConsultation: 20, perQuestionnaire: photoLimit, perVisitPhotos: photoLimit, pendingMinutes: 30, downloadSeconds: 60 } as const;
export const mediaTypeSchema = z.enum(["FOOT_PHOTO", "NAIL_PHOTO", "FOOTPRINT"]);
export const mediaLateralitySchema = z.enum(["LEFT", "RIGHT", "UNSPECIFIED"]);
export const mediaQualitySchema = z.enum(["NEEDS_REVIEW", "USABLE", "UNUSABLE"]);
export const mediaMimeSchema = z.enum(["image/jpeg", "image/png", "image/webp"]);
export const mediaStatusSchema = z.enum(["PENDING", "READY", "REMOVED", "REPLACED", "REJECTED"]);
const uuid = z.uuid().transform(v => v.toLowerCase());
// DB의 선택 사유는 null 또는 비어 있지 않은 문자열입니다. 필수 사유는 정규화 뒤 검사합니다.
const reason = z.string().trim().max(500).nullable().default(null).transform(value => value === "" ? null : value);
export const mediaUploadRequestSchema = z.object({
  requestKey: uuid, mediaType: mediaTypeSchema, laterality: mediaLateralitySchema,
  toeNumber: z.number().int().min(1).max(5).nullable().default(null),
  mimeType: mediaMimeSchema, sizeBytes: z.number().int().positive().max(mediaLimits.maxBytes),
  checksum: z.string().regex(/^[a-f0-9]{64}$/), replaceAssetId: uuid.nullable().default(null),
}).strict().superRefine((v, ctx) => {
  if (v.mediaType === "FOOTPRINT" && (v.laterality === "UNSPECIFIED" || v.toeNumber !== null)) ctx.addIssue({ code: "custom", path: ["laterality"], message: "발도장의 좌우를 지정해 주세요." });
  if (v.toeNumber !== null && (v.mediaType !== "NAIL_PHOTO" || v.laterality === "UNSPECIFIED")) ctx.addIssue({ code: "custom", path: ["toeNumber"], message: "발톱 번호에는 좌우와 발톱 사진 유형이 필요합니다." });
});
/** Base64 wire overhead is bounded independently from the decoded 10MiB file. */
export const mediaTransferMaxBodyBytes = 14 * 1024 * 1024;
export const mediaTransferRequestSchema = z.strictObject({ mediaId: uuid,
  base64: z.string().min(4).max(4 * Math.ceil(mediaLimits.maxBytes / 3)).refine(v => v.length % 4 === 0 && /^[A-Za-z0-9+/]*={0,2}$/.test(v) && v.length / 4 * 3 - (v.endsWith("==") ? 2 : v.endsWith("=") ? 1 : 0) <= mediaLimits.maxBytes),
});
export const mediaCompleteRequestSchema = z.object({ mediaId: uuid }).strict();
export const mediaRemoveRequestSchema = z.object({ version: z.number().int().positive() }).strict();
export const mediaAssessmentRequestSchema = z.object({ version: z.number().int().nonnegative(), quality: mediaQualitySchema, reason }).strict().superRefine((v, ctx) => {
  if (v.quality === "UNUSABLE" && !v.reason) ctx.addIssue({ code: "custom", path: ["reason"], message: "사용 불가 사유를 입력해 주세요." });
});
export const mediaSlotRequestSchema = z.object({ version: z.number().int().nonnegative(), state: z.enum(["NOT_PROVIDED", "CAPTURE_UNAVAILABLE"]), reason }).strict().superRefine((v, ctx) => {
  if (v.state === "CAPTURE_UNAVAILABLE" && !v.reason) ctx.addIssue({ code: "custom", path: ["reason"], message: "촬영 불가 사유를 입력해 주세요." });
});
export const mediaAssessmentSchema = z.object({ version: z.number().int().nonnegative(), quality: mediaQualitySchema, reason: z.string().nullable(), recordedAt: z.iso.datetime().nullable() });
export const mediaAssetSchema = z.object({
  id: uuid, mediaType: mediaTypeSchema, laterality: mediaLateralitySchema, toeNumber: z.number().int().min(1).max(5).nullable(),
  source: z.enum(["STAFF", "QUESTIONNAIRE"]), status: mediaStatusSchema, mimeType: mediaMimeSchema,
  sizeBytes: z.number().int().positive(), checksum: z.string().regex(/^[a-f0-9]{64}$/),
  width: z.number().int().positive().nullable(), height: z.number().int().positive().nullable(), version: z.number().int().positive(),
  createdAt: z.iso.datetime(), expiresAt: z.iso.datetime(), uploadedByName: z.string().nullable(),
  assessment: mediaAssessmentSchema,
});
export const mediaSlotSchema = z.object({ laterality: z.enum(["LEFT", "RIGHT"]), state: z.enum(["FILE", "NOT_PROVIDED", "CAPTURE_UNAVAILABLE"]), mediaId: uuid.nullable(), version: z.number().int().nonnegative(), reason: z.string().nullable() });
export const mediaListResponseSchema = z.object({ assets: z.array(mediaAssetSchema), slots: z.array(mediaSlotSchema), canEdit: z.boolean() });
export const mediaUploadResponseSchema = z.object({ asset: mediaAssetSchema, uploadUrl: z.url().nullable(), expiresAt: z.iso.datetime().nullable(), transport: z.literal("NODE_JSON").optional() });
export const mediaDownloadResponseSchema = z.object({ url: z.url(), expiresAt: z.iso.datetime() });
export type MediaType = z.infer<typeof mediaTypeSchema>;
export type MediaLaterality = z.infer<typeof mediaLateralitySchema>;
export type MediaQuality = z.infer<typeof mediaQualitySchema>;
export type MediaMime = z.infer<typeof mediaMimeSchema>;
export type MediaStatus = z.infer<typeof mediaStatusSchema>;
export type MediaUploadRequest = z.infer<typeof mediaUploadRequestSchema>;
export type MediaAsset = z.infer<typeof mediaAssetSchema>;
export type MediaListResponse = z.infer<typeof mediaListResponseSchema>;
export type MediaUploadResponse = z.infer<typeof mediaUploadResponseSchema>;
export type MediaDownloadResponse = z.infer<typeof mediaDownloadResponseSchema>;
export type MediaSlot = z.infer<typeof mediaSlotSchema>;
export type MediaSlotRequest = z.infer<typeof mediaSlotRequestSchema>;
export type MediaAssessment = z.infer<typeof mediaAssessmentSchema>;
export type MediaAssessmentRequest = z.infer<typeof mediaAssessmentRequestSchema>;
