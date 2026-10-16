import { z } from "zod";
import { footprintAnalysisResultSchema, footprintCurrentnessSchema, footprintJobStatusSchema } from "./footprints.ts";

const uuid = z.uuid().transform(value => value.toLowerCase());
export const footprintJobRequestSchema = z.strictObject({
  idempotencyKey: uuid, version: z.int().positive(), retryOf: uuid.nullable().default(null), acknowledgeDuplicate: z.boolean().default(false),
}).refine(value => (value.retryOf !== null) === value.acknowledgeDuplicate, { message: "수동 재시도 대상과 확인이 함께 필요합니다." });
export type FootprintJobRequest = z.infer<typeof footprintJobRequestSchema>;
export const footprintJobErrorSchema = z.enum([
  "INPUT_INCOMPLETE", "PROVIDER_FAILED", "PROVIDER_OUTPUT_INVALID", "PROVIDER_NOT_CONFIGURED", "OUTCOME_UNKNOWN",
  "ACCESS_REVOKED", "MAX_ATTEMPTS", "CONFIG_BLOCKED", "PRE_DISPATCH_TRANSIENT",
]);
export type FootprintJobError = z.infer<typeof footprintJobErrorSchema>;
export const footprintJobEventSchema = z.strictObject({
  sequence: z.int().positive(), attempt: z.int().nonnegative(),
  event: z.enum(["CREATED", "CLAIMED", "DISPATCHED", "RECOVERED", "RETRY_SCHEDULED", "FINISHED"]),
  status: footprintJobStatusSchema, errorCode: footprintJobErrorSchema.nullable(), occurredAt: z.iso.datetime(),
});
export const footprintJobSchema = z.strictObject({
  id: uuid, consultationId: uuid, idempotencyKey: uuid, inputVersion: z.int().positive(), inputSnapshotHash: z.string().regex(/^[a-f0-9]{64}$/),
  requestedBy: uuid, createdAt: z.iso.datetime(), finishedAt: z.iso.datetime().nullable(),
  status: footprintJobStatusSchema, currentness: footprintCurrentnessSchema, attempt: z.int().min(0).max(3), maxAttempts: z.literal(3),
  runAfter: z.iso.datetime(), dispatchState: z.enum(["NOT_SENT", "SENDING", "RESPONSE_STORED"]),
  retryOf: uuid.nullable(), retryAcknowledgedAt: z.iso.datetime().nullable(),
  provenance: footprintAnalysisResultSchema.shape.provenance, errorCode: footprintJobErrorSchema.nullable(),
  result: footprintAnalysisResultSchema.nullable(), events: z.array(footprintJobEventSchema).max(30),
}).superRefine((job, ctx) => {
  const reject = () => ctx.addIssue({ code: "custom", message: "작업과 결과 상태가 다릅니다." });
  const active = job.status === "QUEUED" || job.status === "RUNNING";
  if (active !== (job.finishedAt === null) || (active && job.result !== null)) reject();
  if ((job.retryOf === null) !== (job.retryAcknowledgedAt === null)) reject();
  if ((job.status === "SUCCEEDED" || job.status === "NOT_CONFIGURED") && !job.result) reject();
  if (job.result && (job.result.status !== job.status || job.result.inputSnapshotHash !== job.inputSnapshotHash
    || JSON.stringify(job.result.provenance) !== JSON.stringify(job.provenance) || job.result.error?.code !== (job.errorCode ?? undefined))) reject();
  if (job.status === "SUCCEEDED" && job.errorCode !== null) reject();
  if (["FAILED", "OUTCOME_UNKNOWN", "NOT_CONFIGURED"].includes(job.status) && job.errorCode === null) reject();
});
export type FootprintJob = z.infer<typeof footprintJobSchema>;
export const footprintJobsResponseSchema = z.strictObject({
  version: z.int().positive(), canRequest: z.boolean(), mockEligible: z.boolean(), jobs: z.array(footprintJobSchema).max(20),
});
export type FootprintJobsResponse = z.infer<typeof footprintJobsResponseSchema>;
export const footprintJobCreatedSchema = z.strictObject({ created: z.boolean(), job: footprintJobSchema });
export type FootprintJobCreated = z.infer<typeof footprintJobCreatedSchema>;
