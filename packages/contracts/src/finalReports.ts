import { z } from "zod";
import { aiConfigurationSchema, aiProvenanceSchema } from "./ai.ts";
import { footprintAnalysisResultSchema, footprintJobStatusSchema } from "./footprints.ts";
const uuid = z.uuid().transform(v => v.toLowerCase());
const hash = z.string().regex(/^[a-f0-9]{64}$/);
const note = z.string().trim().max(2000);
const decision = z.enum(["CARE_PLANNED", "NEEDS_MORE_INFO", "REFER_MEDICAL", "ON_HOLD"]);
export const finalCustomerSchema = z.strictObject({ summary: note, direction: note, precautions: note, followUpDate: z.iso.date().nullable(), followUpReason: z.string().trim().max(500) });
export const finalReportContentSchema = z.strictObject({ decision, internalConclusion: note, customer: finalCustomerSchema,
  closureReason: z.string().trim().max(500), revisionReason: z.string().trim().max(500), sourceRunId: uuid.nullable() });
export type FinalReportContent = z.infer<typeof finalReportContentSchema>;
const cas = { idempotencyKey: uuid, version: z.int().positive(), draftVersion: z.int().nonnegative(), baseRevisionId: uuid.nullable() };
export const finalDraftSaveSchema = z.strictObject({ ...cas, content: finalReportContentSchema });
export type FinalDraftSave = z.infer<typeof finalDraftSaveSchema>;
export const finalizeReportSchema = z.strictObject({ ...cas, draftVersion: z.int().positive(), reviewed: z.literal(true) });
export type FinalizeReport = z.infer<typeof finalizeReportSchema>;
export const finalReportBasisSchema = z.strictObject({ inputHash: hash, consultationVersion: z.int().positive(), analysisInputVersion: z.int().positive(), visitVersion: z.int().positive().nullable(),
  configuration: aiConfigurationSchema, dataOrigin: z.enum(["SYNTHETIC", "UNVERIFIED"]), analysisOrigin: z.enum(["MOCK", "NONE", "REAL"]),
  ai: z.strictObject({ jobId: uuid, inputHash: hash, resultVersion: z.literal("ai-result-v1"), mode: z.literal("SUMMARY_ONLY"), provenance: aiProvenanceSchema, configuration: aiConfigurationSchema }).nullable(),
  footprint: z.strictObject({ jobId: uuid, inputHash: hash, status: footprintJobStatusSchema.exclude(["QUEUED", "RUNNING"]), currentness: z.enum(["CURRENT", "STALE"]), provenance: footprintAnalysisResultSchema.shape.provenance }).nullable(),
  practitionerSupplement: z.literal("NOT_STORED") });
export type FinalReportBasis = z.infer<typeof finalReportBasisSchema>;
export const finalReportDraftSchema = z.strictObject({ version: z.int().positive(), baseRevisionId: uuid.nullable(), content: finalReportContentSchema,
  basis: finalReportBasisSchema, savedBy: uuid, savedAt: z.iso.datetime(), consumedBy: uuid.nullable() });
export type FinalReportDraft = z.infer<typeof finalReportDraftSchema>;
export const finalPrintIdentitySchema = z.strictObject({ organizationName: z.string().min(1).max(200), patientName: z.string().min(1).max(100),
  consultationAt: z.iso.datetime(), sequence: z.int().positive(), concernTypes: z.array(z.enum(["NAIL", "PAIN_INSOLE"])).max(2), finalizerName: z.string().min(1).max(100) });
export type FinalPrintIdentity = z.infer<typeof finalPrintIdentitySchema>;
export const finalReportRevisionSchema = z.strictObject({ id: uuid, consultationId: uuid, revision: z.int().positive(), previousRevisionId: uuid.nullable(),
  content: finalReportContentSchema, basis: finalReportBasisSchema, identity: finalPrintIdentitySchema,
  finalizedBy: uuid, finalizedAt: z.iso.datetime(), contentHash: hash }).superRefine((r,ctx)=>{
  const b=r.basis, origin=b.ai?.provenance.kind==="MOCK"||b.footprint?.provenance.kind==="MOCK"?"MOCK":b.footprint?.provenance.kind==="REAL"?"REAL":"NONE";
  if(b.analysisOrigin!==origin || (origin==="MOCK"&&b.dataOrigin!=="SYNTHETIC") || r.content.sourceRunId!==(b.ai?.jobId??null)
    || (b.ai&&b.ai.inputHash!==b.inputHash) || ((r.revision===1)!==(r.previousRevisionId===null)))ctx.addIssue({code:"custom",message:"Final source/revision mismatch"});
});
export type FinalReportRevision = z.infer<typeof finalReportRevisionSchema>;
export const finalReportBlockSchema = z.enum(["NO_DRAFT", "DRAFT_CONSUMED", "SOURCE_STALE", "AI_REQUIRED", "AI_UNAVAILABLE", "REVIEW_FIELDS_REQUIRED", "REVISION_REASON_REQUIRED", "SYNTHETIC_ONLY", "MOCK_BLOCKED", "SPECIAL_CLOSURE_CARE_BLOCKED", "CONSULTATION_NOT_READY", "SOURCE_CHANGED"]);
export type FinalReportBlock = z.infer<typeof finalReportBlockSchema>;
export const finalReportsResponseSchema = z.strictObject({ consultationId: uuid, version: z.int().positive(), canEdit: z.boolean(), mockEligible: z.boolean(),
  currentRevisionId: uuid.nullable(), currentInputHash: hash, draft: finalReportDraftSchema.nullable(),
  blockingReasons: z.array(finalReportBlockSchema), revisions: z.array(finalReportRevisionSchema) });
export type FinalReportsResponse = z.infer<typeof finalReportsResponseSchema>;
export const finalReportMutationSchema = z.strictObject({ consultationId: uuid, replayed: z.boolean(), draft: finalReportDraftSchema.nullable(), revision: finalReportRevisionSchema.nullable() });
export type FinalReportMutation = z.infer<typeof finalReportMutationSchema>;
export const finalReportPrintSchema = z.strictObject({ schemaVersion: z.literal("final-print-v1"), id: uuid, consultationId: uuid, revision: z.int().positive(),
  isCurrentRevision: z.boolean(), inputCurrentness: z.enum(["CURRENT", "STALE"]), decision, customer: finalCustomerSchema, identity: finalPrintIdentitySchema,
  finalizedAt: z.iso.datetime(), dataOrigin: z.enum(["SYNTHETIC", "UNVERIFIED"]), analysisOrigin: z.enum(["MOCK", "NONE", "REAL"]) }).refine(r=>r.analysisOrigin!=="MOCK"||r.dataOrigin==="SYNTHETIC","Mock final must have approved synthetic origin");
export type FinalReportPrint = z.infer<typeof finalReportPrintSchema>;
export const finalReportPaths = { list: (id: string) => `/consultations/${encodeURIComponent(id)}/final-reports`,
  draft: (id: string) => `/consultations/${encodeURIComponent(id)}/final-report-draft`,
  print: (id: string, revisionId: string) => `/consultations/${encodeURIComponent(id)}/print-view/${encodeURIComponent(revisionId)}` };
export const finalPrintIndexSchema = z.strictObject({ consultationId: uuid, currentRevisionId: uuid.nullable(), revisions: z.array(z.strictObject({ id: uuid, revision: z.int().positive(), finalizedAt: z.iso.datetime() })) });
export type FinalPrintIndex = z.infer<typeof finalPrintIndexSchema>;
