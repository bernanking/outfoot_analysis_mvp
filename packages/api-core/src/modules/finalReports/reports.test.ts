import { expect, it } from "vitest";
import { finalReportContentSchema } from "@outfoot/contracts";
import { finalizationBlocks, reportBasis, printReport } from "./reports.ts";
import { createAiFixture } from "../ai/fixtures.ts";
import { prepareAiInput } from "../ai/input.ts";
import { createMockAiProvider, analyzeAi } from "../ai/providers.ts";
const id = "00000000-0000-4000-8000-000000000015";
const content = finalReportContentSchema.parse({ decision: "ON_HOLD", internalConclusion: "비공개 메모", customer: { summary: "합성", direction: "", precautions: "합성 안내", followUpDate: null, followUpReason: "미정 사유" }, closureReason: "확인 필요", revisionReason: "", sourceRunId: null });
async function setup() {
 const snapshot = createAiFixture(), prepared = await prepareAiInput(snapshot);
 const execution = await analyzeAi(createMockAiProvider("SUCCESS"), snapshot, "2026-10-15T00:00:00.000Z");
 const source = { id, inputSnapshotHash: prepared.inputSnapshotHash, result: execution.result };
 const basis = reportBasis(snapshot, prepared.inputSnapshotHash, 3, null);
 const draft = { version: 1, baseRevisionId: null, content: structuredClone(content), basis, savedBy: id, savedAt: "2026-10-15T00:00:00.000Z", consumedBy: null };
 const context = { currentHash: prepared.inputSnapshotHash, source: null as typeof source | null, syntheticAllowed: true, appEnv: "local" as "local" | "production", status: "IN_VISIT" };
 return { snapshot, source, draft, context };
}
it.each(["REFER_MEDICAL", "ON_HOLD"] as const)("%s can close without AI, but cannot carry a care direction", async decision => {
 const s = await setup(); s.draft.content.decision = decision;
 expect(finalizationBlocks(s.draft, s.context)).toEqual([]);
 s.draft.content.customer.direction = "관리 계획";
 expect(finalizationBlocks(s.draft, s.context)).toContain("SPECIAL_CLOSURE_CARE_BLOCKED");
});
it("general conclusions require current AI and synthetic eligibility; SUMMARY_ONLY is not operational care permission", async () => {
 const s = await setup(); s.draft.content.decision = "CARE_PLANNED";
 expect(finalizationBlocks(s.draft, s.context)).toContain("AI_REQUIRED");
 s.draft.content.sourceRunId = id; s.context.source = s.source;
 s.draft.basis = reportBasis(s.snapshot, s.context.currentHash, 3, s.source);
 expect(finalizationBlocks(s.draft, s.context)).toEqual([]);
 s.context.appEnv = "production";
 expect(finalizationBlocks(s.draft, s.context)).toContain("MOCK_BLOCKED");
 s.context.syntheticAllowed = false;
 expect(finalizationBlocks(s.draft, s.context)).toContain("SYNTHETIC_ONLY");
});
it("source hash and draft basis are rechecked; no successful stale reference is accepted", async () => {
 const s = await setup(); s.draft.content.sourceRunId = id; s.context.source = s.source;
 s.draft.basis = reportBasis(s.snapshot, s.context.currentHash, 3, s.source);
 s.context.currentHash = "b".repeat(64);
 expect(finalizationBlocks(s.draft, s.context)).toContain("SOURCE_STALE");
 expect(s.source.result.reviewState).toBe("UNREVIEWED_DRAFT");
});
it("printing projects only frozen customer data, preserves mock and historical identity", async () => {
 const s = await setup(); const revision = { id, consultationId: s.snapshot.consultationId, revision: 1, previousRevisionId: null, content: s.draft.content,
 basis: { ...s.draft.basis, analysisOrigin: "MOCK" as const }, identity: { organizationName: "당시 기관", patientName: "당시 합성 이름", consultationAt: s.draft.savedAt, sequence: 1, concernTypes: s.snapshot.concernTypes, finalizerName: "당시 시술자" }, finalizedBy: id, finalizedAt: s.draft.savedAt, contentHash: "a".repeat(64) };
 const output = printReport(revision, null, "b".repeat(64));
 expect(output.identity.patientName).toBe("당시 합성 이름"); expect(output.analysisOrigin).toBe("MOCK");
 expect(output.isCurrentRevision).toBe(false); expect(output.inputCurrentness).toBe("STALE");
 expect(JSON.stringify(output)).not.toContain("비공개 메모"); expect(output).not.toHaveProperty("basis");
});
