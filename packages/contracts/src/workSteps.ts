import { z } from "zod";
export const stepJobStateSchema = z.enum(["NONE", "NOT_CONFIGURED", "RUNNING", "SUCCEEDED_CURRENT", "SUCCEEDED_CHANGED", "FAILED", "UNKNOWN"]);
export const workStepSummarySchema = z.strictObject({
  capture: z.strictObject({
    left: z.enum(["FILE", "NOT_PROVIDED", "CAPTURE_UNAVAILABLE"]), right: z.enum(["FILE", "NOT_PROVIDED", "CAPTURE_UNAVAILABLE"]),
    photoCount: z.int().nonnegative(), needsQualityCheck: z.int().nonnegative(),
  }).nullable(),
  footprint: stepJobStateSchema.nullable(), ai: stepJobStateSchema.nullable(),
  result: z.strictObject({ state: z.enum(["NONE", "DRAFT", "FINALIZED"]), revision: z.int().positive().nullable(), inputCurrentness: z.enum(["CURRENT", "STALE"]).nullable() }).nullable(),
});
export type WorkStepSummary = z.infer<typeof workStepSummarySchema>;
export type StepJobState = z.infer<typeof stepJobStateSchema>;
