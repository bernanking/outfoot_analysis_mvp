import { z } from "zod";
import { footprintAnalysisResultSchema, footprintInputMediaSchema, footprintJobStatusSchema, footprintCurrentnessSchema } from "./footprints.ts";
import { footprintJobRequestSchema, footprintJobEventSchema, footprintJobErrorSchema } from "./footprintJobs.ts";

const uuid = z.uuid().transform(v => v.toLowerCase());
const hash = z.string().regex(/^[a-f0-9]{64}$/);
const version = z.string().min(1).max(100);
const text = z.string().trim().min(1).max(1500);
const types = z.array(z.enum(["NAIL", "PAIN_INSOLE"])).min(1).max(2).refine(v => new Set(v).size === v.length).transform(v => [...v].sort());
export const aiAnalysisModeSchema = z.enum(["SUMMARY_ONLY", "CARE_SUPPORT"]);
export type AiAnalysisMode = z.infer<typeof aiAnalysisModeSchema>;
const answer = z.union([z.string().max(2000), z.array(z.string().max(200)).max(50), z.number().finite(), z.boolean()]);
const answers = z.record(z.string().regex(/^[A-Z][A-Z0-9_]{1,39}$/), answer).refine(v => Object.keys(v).length <= 150);
const { object: storageObject, ...aiMediaShape } = footprintInputMediaSchema.shape;
void storageObject;
const inputFoot = z.strictObject({ state: z.enum(["FILE", "NOT_PROVIDED", "CAPTURE_UNAVAILABLE"]), slotRevision: z.int().nonnegative(),
  reason: z.string().max(500).nullable(), media: z.strictObject(aiMediaShape).nullable() });
export const aiConfigurationSchema = z.strictObject({
  promptVersion: version, knowledgeVersion: version, schemaVersion: z.literal("ai-draft-v1"),
  promptContentHash: hash, knowledgeContentHash: hash, status: z.literal("SYNTHETIC_TEST_ONLY"),
});
export const aiInputSnapshotSchema = z.strictObject({
  schemaVersion: z.literal("ai-input-v1"), mode: z.literal("SUMMARY_ONLY"),
  organizationId: uuid, consultationId: uuid, consultationVersion: z.int().positive(),
  dataOrigin: z.enum(["SYNTHETIC", "UNVERIFIED"]), concernTypes: types.or(z.tuple([])),
  submission: z.strictObject({ id: uuid, definitionVersion: version, definitionStatus: z.enum(["AVAILABLE", "UNAVAILABLE"]),
    definitionContent: z.string().min(1).max(100000).refine(v => { try { return typeof JSON.parse(v) === "object" && JSON.parse(v) !== null; } catch { return false; } }), answers }).nullable(),
  visit: z.strictObject({ version: z.int().positive(), completionState: z.enum(["DRAFT", "COMPLETE"]), confirmedTypes: types,
    fields: answers, additionalAnswers: answers,
    confirmations: z.record(z.string().regex(/^[A-Z][A-Z0-9_]{1,39}$/), z.strictObject({ status: z.enum(["UNCONFIRMED", "CONFIRMED"]),
      value: answer.optional(), reason: z.string().max(1000), note: z.string().max(1000) })).refine(v => Object.keys(v).length <= 150),
  }).nullable(),
  safetyFlags: z.array(z.strictObject({ questionId: z.string().max(40), label: z.string().max(300), values: z.array(z.string().max(300)).max(50),
    reviewStatus: z.enum(["UNCONFIRMED", "CONFIRMED"]), note: z.string().max(1000) })).max(50),
  footprint: z.strictObject({ currentInputHash: hash,
    // Stable file/slot/quality metadata, without storage object paths or image bytes.
    feet: z.strictObject({ LEFT: inputFoot, RIGHT: inputFoot }),
    selected: z.strictObject({ jobId: uuid, inputSnapshotHash: hash, resultVersion: z.literal("footprint-result-v1").nullable(),
      status: footprintJobStatusSchema.exclude(["QUEUED", "RUNNING"]), currentness: footprintCurrentnessSchema,
      provenance: footprintAnalysisResultSchema.shape.provenance, errorCode: footprintJobErrorSchema.nullable(), result: footprintAnalysisResultSchema.nullable(),
    }).nullable(),
  }),
  practitionerSupplement: z.literal("NOT_STORED"), configuration: aiConfigurationSchema,
}).superRefine((v, ctx) => {
  if (v.visit && !v.submission) ctx.addIssue({ code: "custom", message: "Visit requires original submission" });
  for (const side of ["LEFT", "RIGHT"] as const) {
    const f = v.footprint.feet[side];
    if ((f.state === "FILE") !== (f.media !== null) || (f.media && f.media.laterality !== side)) ctx.addIssue({ code: "custom", message: "File side/state mismatch" });
  }
  const s = v.footprint.selected;
  if (s && ["SUCCEEDED", "NOT_CONFIGURED"].includes(s.status) && !s.result) ctx.addIssue({ code: "custom", message: "Footprint result missing" });
  if (s && (s.currentness !== (s.inputSnapshotHash === v.footprint.currentInputHash ? "CURRENT" : "STALE")
    || (s.result && (s.result.inputSnapshotHash !== s.inputSnapshotHash || s.result.status !== s.status || JSON.stringify(s.result.provenance) !== JSON.stringify(s.provenance)))
    || ((s.result !== null) !== (s.resultVersion !== null)))) ctx.addIssue({ code: "custom", message: "Footprint reference mismatch" });
});
export type AiInputSnapshot = z.infer<typeof aiInputSnapshotSchema>;
const refs = z.array(z.string().min(1).max(250)).min(1).max(20).refine(v => new Set(v).size === v.length);
const finding = z.strictObject({ text, sourceRefs: refs });
export const aiDraftSchema = z.strictObject({
  schemaVersion: z.literal("ai-draft-v1"), caseSummary: text,
  footFindings: z.strictObject({ left: z.array(finding).max(20), right: z.array(finding).max(20), comparison: z.array(finding).max(20) }),
  evidence: z.array(z.strictObject({ statement: text, sourceRefs: refs, kind: z.enum(["SOURCE_SUMMARY", "MEASUREMENT", "MISSING"]), side: z.enum(["LEFT", "RIGHT", "BOTH", "UNSPECIFIED"]) })).min(1).max(50),
  missingInformation: z.array(text).max(30), followUpQuestions: z.array(text).max(30), safetyConsiderations: z.array(finding).max(30),
  careDirectionDraft: z.array(z.never()).max(0), patientFriendlyDraft: text, limitations: z.array(text).min(1).max(20),
});
export type AiDraft = z.infer<typeof aiDraftSchema>;
export const aiMockScenarioSchema = z.enum(["SUCCESS", "INPUT_INCOMPLETE", "NOT_CONFIGURED", "FAILED", "REFUSED", "INVALID_STRUCTURE", "INVALID_EVIDENCE", "OUTCOME_UNKNOWN", "INJECTION"]);
export type AiMockScenario = z.infer<typeof aiMockScenarioSchema>;
export const aiProvenanceSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("MOCK"), provider: z.literal("MOCK"), providerVersion: z.literal("ai-mock-v1"), fixtureId: aiMockScenarioSchema }),
  z.strictObject({ kind: z.literal("NONE"), provider: z.literal("NOT_CONFIGURED"), providerVersion: z.literal("none-v1") }),
]);
export const aiValidationSchema = z.strictObject({ status: z.enum(["REVIEW_REQUIRED", "REJECTED", "NOT_RUN"]),
  reasons: z.array(z.enum(["HUMAN_REVIEW_REQUIRED", "STRUCTURE_INVALID", "REFERENCE_INVALID", "LATERALITY_INVALID", "MEASUREMENT_UNAVAILABLE", "SUMMARY_ONLY_VIOLATION", "RAW_TOO_LARGE", "INPUT_CONFLICT", "SOURCE_UNAVAILABLE"])).max(20) });
export const aiJobErrorSchema = z.enum([...footprintJobErrorSchema.options, "SAFETY_REFUSAL"]);
export type AiJobError = z.infer<typeof aiJobErrorSchema>;
export const aiAnalysisResultSchema = z.strictObject({
  schemaVersion: z.literal("ai-result-v1"), mode: z.literal("SUMMARY_ONLY"), inputSnapshotHash: hash,
  status: z.enum(["SUCCEEDED", "FAILED", "NOT_CONFIGURED", "OUTCOME_UNKNOWN"]), provenance: aiProvenanceSchema,
  configuration: aiConfigurationSchema, analyzedAt: z.iso.datetime(), validation: aiValidationSchema,
  draft: aiDraftSchema.nullable(), error: z.strictObject({ code: aiJobErrorSchema, retryable: z.literal(false) }).nullable(),
  usage: z.null(), reviewState: z.literal("UNREVIEWED_DRAFT"),
}).superRefine((v, ctx) => {
  if ((v.status === "SUCCEEDED") !== (v.draft !== null && v.error === null && v.validation.status === "REVIEW_REQUIRED")
    || (v.status !== "SUCCEEDED" && (v.draft !== null || v.error === null))) ctx.addIssue({ code: "custom", message: "AI outcome mismatch" });
  if (v.provenance.kind === "NONE" && v.status !== "NOT_CONFIGURED") ctx.addIssue({ code: "custom", message: "Unconfigured outcome mismatch" });
  if ((v.status === "NOT_CONFIGURED") !== (v.error?.code === "PROVIDER_NOT_CONFIGURED")
    || (v.status === "OUTCOME_UNKNOWN") !== (v.error?.code === "OUTCOME_UNKNOWN")) ctx.addIssue({ code: "custom", message: "Error outcome mismatch" });
});
export type AiAnalysisResult = z.infer<typeof aiAnalysisResultSchema>;
export const aiJobRequestSchema = footprintJobRequestSchema.safeExtend({ mode: z.literal("SUMMARY_ONLY").default("SUMMARY_ONLY") });
export type AiJobRequest = z.infer<typeof aiJobRequestSchema>;
export const aiJobSchema = z.strictObject({
  id: uuid, consultationId: uuid, idempotencyKey: uuid, inputVersion: z.int().positive(), inputSnapshotHash: hash,
  requestedBy: uuid, createdAt: z.iso.datetime(), finishedAt: z.iso.datetime().nullable(), status: footprintJobStatusSchema,
  currentness: footprintCurrentnessSchema, attempt: z.int().min(0).max(3), maxAttempts: z.literal(3), runAfter: z.iso.datetime(),
  dispatchState: z.enum(["NOT_SENT", "SENDING", "RESPONSE_STORED"]), retryOf: uuid.nullable(), retryAcknowledgedAt: z.iso.datetime().nullable(),
  provenance: aiProvenanceSchema, errorCode: aiJobErrorSchema.nullable(), result: aiAnalysisResultSchema.nullable(),
  events: z.array(footprintJobEventSchema.extend({ errorCode: aiJobErrorSchema.nullable() })).max(30),
}).superRefine((v, ctx) => {
  const active = v.status === "QUEUED" || v.status === "RUNNING";
  if (active !== (v.finishedAt === null) || (active && v.result !== null)
    || (["SUCCEEDED", "NOT_CONFIGURED"].includes(v.status) && !v.result)
    || (v.status === "SUCCEEDED" && v.errorCode !== null)
    || (["FAILED", "NOT_CONFIGURED", "OUTCOME_UNKNOWN"].includes(v.status) && v.errorCode === null)) ctx.addIssue({ code: "custom", message: "Job state mismatch" });
  if (v.result && (v.result.status !== v.status || v.result.inputSnapshotHash !== v.inputSnapshotHash || JSON.stringify(v.result.provenance) !== JSON.stringify(v.provenance))) ctx.addIssue({ code: "custom", message: "AI job result mismatch" });
  if (v.result && (v.result.error?.code ?? null) !== v.errorCode) ctx.addIssue({ code: "custom", message: "Job error mismatch" });
  if ((v.retryOf !== null) !== (v.retryAcknowledgedAt !== null)) ctx.addIssue({ code: "custom", message: "Retry confirmation missing" });
});
export type AiJob = z.infer<typeof aiJobSchema>;
export const aiJobsResponseSchema = z.strictObject({ version: z.int().positive(), canRequest: z.boolean(), mockEligible: z.boolean(), jobs: z.array(aiJobSchema).max(20) });
export type AiJobsResponse = z.infer<typeof aiJobsResponseSchema>;
export const aiJobCreatedSchema = z.strictObject({ created: z.boolean(), job: aiJobSchema });
export type AiJobCreated = z.infer<typeof aiJobCreatedSchema>;
export const aiRawMaxBytes = 64 * 1024;
export const aiJobPaths = { list: (id: string) => `/consultations/${encodeURIComponent(id)}/ai-jobs`,
  get: (id: string, jobId: string) => `/consultations/${encodeURIComponent(id)}/ai-jobs/${encodeURIComponent(jobId)}` };
