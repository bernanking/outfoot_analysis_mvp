import { z } from "zod";

const paragraph = z.string().trim().min(1).max(2000);
export const careAnalysisResultSchema = z.strictObject({
  summary: paragraph,
  procedure: z.array(paragraph).max(16),
  care: z.array(paragraph).max(16),
  cautions: z.array(paragraph).max(16),
});
export type CareAnalysisResult = z.infer<typeof careAnalysisResultSchema>;

const opinion = z.string().trim().max(4000);
export const careAnalysisRequestSchema = z.strictObject({ requestKey: z.uuid(), previousRunId: z.uuid().nullable() });
export const careAnalysisOpinionSchema = z.strictObject({ runId: z.uuid(), saveVersion: z.int().nonnegative(), opinion });
export const careAnalysisViewSchema = z.strictObject({
  consultationId: z.uuid(), patientName: z.string().min(1), sequence: z.int().positive(),
  canEdit: z.boolean(), available: z.boolean(), ready: z.boolean(),
  run: z.strictObject({
    id: z.uuid(), status: z.enum(["RUNNING", "SUCCEEDED", "FAILED", "OUTCOME_UNKNOWN"]), current: z.boolean(),
    result: careAnalysisResultSchema.nullable(), opinion, saveVersion: z.int().nonnegative(),
    savedAt: z.iso.datetime().nullable(), createdAt: z.iso.datetime(), model: z.string().min(1),
  }).refine(r => (r.status === "SUCCEEDED") === (r.result !== null) && (r.savedAt === null) === (r.saveVersion === 0)).nullable(),
});
export type CareAnalysisView = z.infer<typeof careAnalysisViewSchema>;
