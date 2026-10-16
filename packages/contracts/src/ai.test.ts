import { expect, it } from "vitest";
import { aiJobSchema, aiJobRequestSchema, aiAnalysisModeSchema } from "./ai.ts";
const id = "00000000-0000-4000-8000-000000000013";
const queued = () => ({ id: id, consultationId: id, idempotencyKey: id, inputVersion: 1,
  inputSnapshotHash: "a".repeat(64), requestedBy: id, createdAt: "2026-10-15T00:00:00.000Z", finishedAt: null, status: "QUEUED",
  currentness: "CURRENT", attempt: 0, maxAttempts: 3, runAfter: "2026-10-15T00:00:00.000Z", dispatchState: "NOT_SENT", retryOf: null, retryAcknowledgedAt: null,
  provenance: { kind: "MOCK", provider: "MOCK", providerVersion: "ai-mock-v1", fixtureId: "SUCCESS" }, errorCode: null, result: null, events: [] });
it("does not mistake execution completion or a missing error for a valid draft", () => {
  expect(aiJobSchema.safeParse(queued()).success).toBe(true);
  for (const patch of [{ status: "SUCCEEDED", finishedAt: "2026-10-15T00:00:00.000Z" }, { status: "FAILED", finishedAt: "2026-10-15T00:00:00.000Z" },
    { finishedAt: "2026-10-15T00:00:00.000Z" }, { status: "NOT_CONFIGURED", errorCode: "PROVIDER_NOT_CONFIGURED" }]) {
    expect(aiJobSchema.safeParse({ ...queued(), ...patch }).success).toBe(false);
  }
});
it("only SUMMARY_ONLY and paired retry acknowledgement are accepted", () => {
  const base = { version: 1, idempotencyKey: id };
  expect(aiJobRequestSchema.parse(base).mode).toBe("SUMMARY_ONLY");
  expect(aiAnalysisModeSchema.parse("CARE_SUPPORT")).toBe("CARE_SUPPORT"); // Reserved contract, request remains blocked.
  for (const patch of [{ mode: "CARE_SUPPORT" }, { acknowledgeDuplicate: true }, { retryOf: id }, { dataOrigin: "SYNTHETIC" }, { inputSnapshotHash: "a".repeat(64) }]) {
    expect(aiJobRequestSchema.safeParse({ ...base, ...patch }).success).toBe(false);
  }
});
