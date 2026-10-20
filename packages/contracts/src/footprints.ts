import { z } from "zod";
import { mediaLimits, mediaMimeSchema, mediaQualitySchema } from "./media.ts";

// T10/P49 구현 제안. 후보 지표의 형식이며 실제 측정 지원·임상 승인을 뜻하지 않습니다.
const uuid = z.uuid().transform(value => value.toLowerCase());
const revision = z.int().positive();
const hash = z.string().regex(/^[a-f0-9]{64}$/);
const reason = z.string().trim().min(1).max(500);
const side = z.enum(["LEFT", "RIGHT"]);
const objectPath = z.string().regex(/^[a-f0-9-]{36}(\/[a-f0-9-]{36}){3}$/)
  .refine(value => value.split("/").every(part => z.uuid().safeParse(part).success));

/** URL과 quarantine 객체를 분석 입력으로 받지 않습니다. 현재 T09 final 객체 경로만 지원합니다. */
const legacyObjectRefSchema = z.strictObject({
  provider: z.literal("SUPABASE_STORAGE"),
  bucket: z.string().regex(/^[a-z0-9][a-z0-9_-]{0,62}$/).refine(value => value !== "outfoot-quarantine"),
  objectPath,
});
export const footprintObjectRefSchema = z.union([legacyObjectRefSchema, z.strictObject({
  provider: z.literal("S3"), refVersion: z.literal("media-ref-v2"), bucket: z.literal("outfoot-media-v2"), objectPath,
})]);
const assessmentSchema = z.strictObject({ version: z.int().nonnegative(), quality: mediaQualitySchema, reason: reason.nullable() })
  .superRefine((value, ctx) => {
    if (value.quality === "UNUSABLE" && value.reason === null) ctx.addIssue({ code: "custom", path: ["reason"], message: "사용 불가 사유가 필요합니다." });
    if (value.version === 0 && (value.quality !== "NEEDS_REVIEW" || value.reason !== null)) ctx.addIssue({ code: "custom", path: ["version"], message: "미확인 품질의 초기값이 아닙니다." });
  });
export const footprintInputMediaSchema = z.strictObject({
  id: uuid, status: z.literal("READY"), mediaType: z.literal("FOOTPRINT"), laterality: side, version: revision,
  object: footprintObjectRefSchema, checksum: hash, mimeType: mediaMimeSchema,
  sizeBytes: z.int().positive().max(mediaLimits.maxBytes), width: z.int().positive(), height: z.int().positive(), assessment: assessmentSchema,
}).refine(value => value.width * value.height <= mediaLimits.maxPixels, { message: "파일 화소 상한을 초과했습니다." });
const inputFootSchema = z.strictObject({
  state: z.enum(["FILE", "NOT_PROVIDED", "CAPTURE_UNAVAILABLE"]), slotRevision: z.int().nonnegative(),
  reason: reason.nullable(), media: footprintInputMediaSchema.nullable(),
}).superRefine((value, ctx) => {
  if ((value.state === "FILE") !== (value.media !== null)) ctx.addIssue({ code: "custom", path: ["media"], message: "파일 제공 상태와 참조가 다릅니다." });
  if (value.state === "FILE" && value.reason !== null) ctx.addIssue({ code: "custom", path: ["reason"], message: "FILE 슬롯에는 미제공 사유를 넣지 않습니다." });
  if (value.state === "CAPTURE_UNAVAILABLE" && (value.reason === null || value.slotRevision === 0)) ctx.addIssue({ code: "custom", path: ["reason"], message: "촬영 불가 개정과 사유가 필요합니다." });
});
export const footprintInputSnapshotSchema = z.strictObject({
  schemaVersion: z.enum(["footprint-input-v1", "footprint-input-v2"]),
  /** 서버가 검증 자료의 출처로 결정합니다. 브라우저가 SYNTHETIC으로 자기 선언할 수 있는 API는 제공하지 않습니다. */
  dataOrigin: z.enum(["SYNTHETIC", "UNVERIFIED"]),
  organizationId: uuid, consultationId: uuid, consultationVersion: revision,
  submission: z.strictObject({ id: uuid, definitionVersion: z.string().min(1).max(64) }).nullable(),
  visit: z.strictObject({
    version: revision, completionState: z.enum(["DRAFT", "COMPLETE"]),
    confirmedTypes: z.array(z.enum(["NAIL", "PAIN_INSOLE"])).min(1).max(2)
      .refine(values => new Set(values).size === values.length).transform(values => [...values].sort()),
  }).nullable(),
  feet: z.strictObject({ LEFT: inputFootSchema, RIGHT: inputFootSchema }),
}).superRefine((value, ctx) => {
  if (value.visit && !value.submission) ctx.addIssue({ code: "custom", path: ["visit"], message: "방문 개정의 원답 참조가 없습니다." });
  if (value.feet.LEFT.media && value.feet.LEFT.media.id === value.feet.RIGHT.media?.id) ctx.addIssue({ code: "custom", path: ["feet"], message: "하나의 파일을 좌우에 중복 지정할 수 없습니다." });
  for (const laterality of ["LEFT", "RIGHT"] as const) {
    const media = value.feet[laterality].media;
    if (!media) continue;
    if (value.schemaVersion === "footprint-input-v1" && media.object.provider !== "SUPABASE_STORAGE") ctx.addIssue({ code: "custom", path: ["schemaVersion"], message: "새 논리 참조는 v2 입력을 사용해야 합니다." });
    if (media.laterality !== laterality) ctx.addIssue({ code: "custom", path: ["feet", laterality], message: "좌우 파일이 다릅니다." });
    if (!media.object.objectPath.startsWith(`${value.organizationId}/${value.consultationId}/${media.id}/`)) {
      ctx.addIssue({ code: "custom", path: ["feet", laterality, "media", "object"], message: "기관·상담·파일 참조가 다릅니다." });
    }
  }
});
export type FootprintInputSnapshot = z.infer<typeof footprintInputSnapshotSchema>;
export type FootprintInputMedia = z.infer<typeof footprintInputMediaSchema>;

/** 작업 상태와 값별 상태, 현재 입력과의 일치 여부를 별도로 유지합니다. */
export const footprintJobStatusSchema = z.enum(["QUEUED", "RUNNING", "SUCCEEDED", "FAILED", "NOT_CONFIGURED", "OUTCOME_UNKNOWN"]);
export const footprintCurrentnessSchema = z.enum(["CURRENT", "STALE"]);
export const footprintMockScenarioSchema = z.enum(["SUCCESS", "INPUT_INCOMPLETE", "NOT_CONFIGURED", "FAILED", "OUTCOME_UNKNOWN"]);
export type FootprintMockScenario = z.infer<typeof footprintMockScenarioSchema>;
const provenanceSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("MOCK"), provider: z.literal("MOCK"), providerVersion: z.string().min(1).max(64), fixtureId: footprintMockScenarioSchema }),
  z.strictObject({ kind: z.literal("NONE"), provider: z.literal("NOT_CONFIGURED"), providerVersion: z.literal("none-v1") }),
  // T11/12 이후의 계약 공간이며 실제 공급자 구현이나 지원 승인이 아닙니다.
  z.strictObject({ kind: z.literal("REAL"), provider: z.enum(["MANUAL_REVIEW", "OPENCV", "OPENAI_VISION", "HYBRID"]), providerVersion: z.string().min(1).max(64) }),
]);
function measurement(unit: "mm" | "mm2") {
  return z.discriminatedUnion("status", [
    z.strictObject({ status: z.enum(["MEASURED", "ESTIMATED"]), value: z.number().finite().nonnegative(), unit: z.literal(unit), method: reason, reason: z.null() }),
    z.strictObject({ status: z.enum(["NOT_PROVIDED", "NOT_MEASURABLE", "NOT_APPLICABLE"]), value: z.null(), unit: z.literal(unit), method: z.null(), reason }),
  ]);
}
export const footprintMeasurementsSchema = z.strictObject({ footLengthMm: measurement("mm"), footWidthMm: measurement("mm"), contactAreaMm2: measurement("mm2") });
export type FootprintMeasurements = z.infer<typeof footprintMeasurementsSchema>;
const footResultSchema = z.strictObject({
  status: z.enum(["SUCCEEDED", "NOT_PROVIDED", "NOT_MEASURABLE"]), mediaId: uuid.nullable(), quality: mediaQualitySchema.nullable(), reason: reason.nullable(),
  measurements: footprintMeasurementsSchema.nullable(),
  observations: z.array(z.strictObject({ text: reason, sourceMediaId: uuid })).max(20),
}).superRefine((value, ctx) => {
  const reject = () => ctx.addIssue({ code: "custom", message: "파일·품질·결과 상태가 일치하지 않습니다." });
  if (value.status === "SUCCEEDED") {
    if (!value.mediaId || value.quality !== "USABLE" || !value.measurements || value.reason !== null) reject();
  } else {
    if (value.reason === null || value.measurements !== null || value.observations.length > 0) reject();
    if (value.status === "NOT_PROVIDED" && (value.mediaId !== null || value.quality !== null)) reject();
  }
  if ((value.mediaId === null) !== (value.quality === null)) reject();
  if (value.observations.some(item => item.sourceMediaId !== value.mediaId)) reject();
});
const errorSchema = z.strictObject({
  code: z.enum(["INPUT_INCOMPLETE", "PROVIDER_FAILED", "PROVIDER_OUTPUT_INVALID", "PROVIDER_NOT_CONFIGURED", "OUTCOME_UNKNOWN"]),
  /** T10에서는 자동 재시도를 허용하지 않습니다. 실행 정책은 T10A에서 별도로 결정합니다. */
  retryable: z.literal(false),
});
export const footprintAnalysisResultSchema = z.strictObject({
  schemaVersion: z.literal("footprint-result-v1"), inputSnapshotHash: hash,
  status: z.enum(["SUCCEEDED", "FAILED", "NOT_CONFIGURED", "OUTCOME_UNKNOWN"]), provenance: provenanceSchema,
  analyzedAt: z.iso.datetime(), error: errorSchema.nullable(),
  feet: z.strictObject({ LEFT: footResultSchema, RIGHT: footResultSchema }).nullable(),
  screening: z.strictObject({ status: z.literal("NOT_CONFIGURED"), labels: z.array(z.never()).max(0), criteriaVersion: z.null() }),
}).superRefine((value, ctx) => {
  const reject = () => ctx.addIssue({ code: "custom", message: "분석 작업의 상태·출처·결과가 일치하지 않습니다." });
  if (value.status === "SUCCEEDED") {
    if (!value.feet || value.error || value.provenance.kind === "NONE") reject();
    if (value.feet && !Object.values(value.feet).some(foot => foot.status === "SUCCEEDED")) reject();
  } else {
    if (value.feet !== null || value.error === null) reject();
    if (value.status === "NOT_CONFIGURED" && value.error?.code !== "PROVIDER_NOT_CONFIGURED") reject();
    if (value.status === "OUTCOME_UNKNOWN" && value.error?.code !== "OUTCOME_UNKNOWN") reject();
    if (value.status === "FAILED" && !["INPUT_INCOMPLETE", "PROVIDER_FAILED", "PROVIDER_OUTPUT_INVALID"].includes(value.error?.code ?? "")) reject();
  }
  if (value.provenance.kind === "NONE" && value.status !== "NOT_CONFIGURED") reject();
  if (value.provenance.kind === "MOCK" && value.feet && Object.values(value.feet).some(foot => foot.measurements && Object.values(foot.measurements).some(item => item.value !== null))) reject();
});
export type FootprintAnalysisResult = z.infer<typeof footprintAnalysisResultSchema>;

/** 원본과 별도로 추가할 실측·관찰 계약. API 권한 검사·채번·영구 저장은 후속 작업입니다. */
export const footprintOverrideSchema = z.strictObject({
  analysisId: uuid, inputSnapshotHash: hash, revision, laterality: side,
  recordedBy: uuid, recordedAt: z.iso.datetime(), reason,
  note: z.string().trim().max(2000), measurements: footprintMeasurementsSchema.nullable(),
}).refine(value => value.note.length > 0 || value.measurements !== null, { message: "보완 내용이 필요합니다." });
export type FootprintOverride = z.infer<typeof footprintOverrideSchema>;
