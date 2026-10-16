import { expect, it } from "vitest";
import { finalDraftSaveSchema, finalReportContentSchema, finalReportPrintSchema, finalizeReportSchema } from "./finalReports.ts";
const id = "00000000-0000-4000-8000-000000000015";
const content = { decision: "ON_HOLD", internalConclusion: "내부 검토", customer: { summary: "합성 안내", direction: "", precautions: "합성 주의", followUpDate: null, followUpReason: "추후 확인" }, closureReason: "추가 확인", revisionReason: "", sourceRunId: null };
it("accepts incomplete saved draft but rejects injected server provenance and unknown fields", () => {
  expect(finalReportContentSchema.parse(content).internalConclusion).toBe("내부 검토");
  const request = { idempotencyKey: id, version: 2, draftVersion: 0, baseRevisionId: null, content };
  expect(finalDraftSaveSchema.safeParse(request).success).toBe(true);
  for (const patch of [{ dataOrigin: "SYNTHETIC" }, { inputHash: "a".repeat(64) }, { finalizedBy: id }, { draftVersion: -1 }]) expect(finalDraftSaveSchema.safeParse({ ...request, ...patch }).success).toBe(false);
  expect(finalReportContentSchema.safeParse({ ...content, internalConclusion: "x".repeat(2001) }).success).toBe(false);
});
it("requires explicit review of a saved draft; client cannot submit replacement content at finalization", () => {
  const request = { idempotencyKey: id, version: 2, draftVersion: 1, baseRevisionId: null, reviewed: true };
  expect(finalizeReportSchema.safeParse(request).success).toBe(true);
  for (const patch of [{ reviewed: false }, { content }, { draftVersion: 0 }]) expect(finalizeReportSchema.safeParse({ ...request, ...patch }).success).toBe(false);
});
it("print contract excludes internal notes, raw AI, and unsaved drafts", () => {
  const print = { schemaVersion: "final-print-v1", id, consultationId: id, revision: 1, isCurrentRevision: true, inputCurrentness: "CURRENT", decision: "ON_HOLD", customer: content.customer,
    identity: { organizationName: "합성 기관", patientName: "합성 고객", consultationAt: "2026-10-15T00:00:00.000Z", sequence: 1, concernTypes: ["NAIL"], finalizerName: "합성 직원" },
    finalizedAt: "2026-10-15T01:00:00.000Z", dataOrigin: "SYNTHETIC", analysisOrigin: "MOCK" };
  expect(finalReportPrintSchema.safeParse(print).success).toBe(true);
  for (const patch of [{ internalConclusion: "private" }, { rawOutput: "private" }, { status: "DRAFT" }, { analysisOrigin: "REAL", dataOrigin: "WRONG" }]) expect(finalReportPrintSchema.safeParse({ ...print, ...patch }).success).toBe(false);
});
it("rejects claiming unverified mock as a valid printable final", () => {
 const p={schemaVersion:"final-print-v1",id,consultationId:id,revision:1,isCurrentRevision:true,inputCurrentness:"CURRENT",decision:"ON_HOLD",customer:content.customer,
 identity:{organizationName:"기관",patientName:"합성",consultationAt:"2026-10-15T00:00:00.000Z",sequence:1,concernTypes:[],finalizerName:"직원"},finalizedAt:"2026-10-15T00:00:00.000Z",dataOrigin:"UNVERIFIED",analysisOrigin:"MOCK"};
 expect(finalReportPrintSchema.safeParse(p).success).toBe(false);
});
