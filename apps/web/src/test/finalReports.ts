import { finalReportDraftSchema, finalReportRevisionSchema, finalReportsResponseSchema, type FinalDecision, type FinalReportContent, type FinalReportDraft, type FinalReportsResponse } from "@outfoot/contracts";
import { workId, workTime } from "./workFixtures";
export const finalBasis = () => ({ inputHash: "a".repeat(64), consultationVersion: 3, analysisInputVersion: 3, visitVersion: 1,
  configuration: { promptVersion: "synthetic-v1", knowledgeVersion: "synthetic-v1", schemaVersion: "ai-draft-v1", status: "SYNTHETIC_TEST_ONLY", promptContentHash: "a".repeat(64), knowledgeContentHash: "b".repeat(64) },
  dataOrigin: "SYNTHETIC", analysisOrigin: "NONE", ai: null, footprint: null, practitionerSupplement: "NOT_STORED" });
export function savedFinalDraft(decision: FinalDecision = "ON_HOLD", content: Partial<FinalReportContent> = {}, patch: Partial<Omit<FinalReportDraft, "content">> = {}) {
  return finalReportDraftSchema.parse({ version: 2, baseRevisionId: null, content: { decision, internalConclusion: "내부 합성 메모",
    customer: { summary: "저장된 합성 고객 요약", direction: "", precautions: "합성 고객 주의 안내", followUpDate: null, followUpReason: "합성 미정 사유" },
    closureReason: "합성 종결 사유", revisionReason: "", sourceRunId: null, ...content }, basis: finalBasis(), savedBy: workId, savedAt: workTime, consumedBy: null, ...patch });
}
export const revisionId = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
export function finalRevision(n = 1) {
  const content = savedFinalDraft().content;
  return finalReportRevisionSchema.parse({ id: revisionId(n), consultationId: workId, revision: n, previousRevisionId: n === 1 ? null : revisionId(n - 1),
    content: { ...content, customer: { ...content.customer, summary: `과거 고객 안내 ${n}` } }, basis: finalBasis(), contentHash: "c".repeat(64),
    identity: { organizationName: "합성 기관", patientName: `확정 당시 고객 ${n}`, consultationAt: workTime, sequence: n, concernTypes: ["NAIL"], finalizerName: "확정 당시 시술자" }, finalizedBy: workId, finalizedAt: workTime });
}
export const finalResponse = (patch: Partial<FinalReportsResponse> = {}) => finalReportsResponseSchema.parse({ consultationId: workId, version: 3, canEdit: true, mockEligible: true,
  currentRevisionId: null, currentInputHash: "a".repeat(64), draft: null, blockingReasons: ["NO_DRAFT"], revisions: [], ...patch });
