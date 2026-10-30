import { aiJobSchema, footprintJobSchema, type AiJob, type FootprintJob } from "@outfoot/contracts";
import { workId, workTime } from "./workFixtures";

// 합성 저장 결과만 생성합니다. 공급자/Worker 실행 대역이 아닙니다.
export function analysisJob(kind: "ai" | "footprint", status: AiJob["status"] = "FAILED", patch: Record<string, unknown> = {}): AiJob | FootprintJob {
  const hash = "a".repeat(64), active = status === "QUEUED" || status === "RUNNING";
  const provenance = { kind: "MOCK", provider: "MOCK", providerVersion: kind === "ai" ? "ai-mock-v1" : "mock-v1", fixtureId: "SUCCESS" };
  const errorCode = status === "FAILED" ? "PROVIDER_FAILED" : status === "NOT_CONFIGURED" ? "PROVIDER_NOT_CONFIGURED" : status === "OUTCOME_UNKNOWN" ? "OUTCOME_UNKNOWN" : null;
  const common = { status, inputSnapshotHash: hash, provenance, analyzedAt: workTime, error: errorCode ? { code: errorCode, retryable: false } : null };
  const absent = { status: "NOT_PROVIDED", mediaId: null, quality: null, reason: "NOT_PROVIDED", measurements: null, observations: [] };
  const measure = (unit: string) => ({ status: "NOT_MEASURABLE", value: null, unit, method: null, reason: "MOCK_DOES_NOT_MEASURE" });
  const result = active ? null : kind === "ai" ? {
    ...common, schemaVersion: "ai-result-v1", mode: "SUMMARY_ONLY", reviewState: "UNREVIEWED_DRAFT", usage: null,
    configuration: { promptVersion: "synthetic-p1", knowledgeVersion: "synthetic-k1", schemaVersion: "ai-draft-v1", promptContentHash: "b".repeat(64), knowledgeContentHash: "c".repeat(64), status: "SYNTHETIC_TEST_ONLY" },
    validation: { status: status === "SUCCEEDED" ? "REVIEW_REQUIRED" : "NOT_RUN", reasons: status === "SUCCEEDED" ? ["HUMAN_REVIEW_REQUIRED"] : [] },
    draft: status === "SUCCEEDED" ? { schemaVersion: "ai-draft-v1", caseSummary: "합성 검토 초안", footFindings: { left: [], right: [], comparison: [] },
      evidence: [{ statement: "합성 원답 근거", sourceRefs: ["case:ORIGINAL:submission:C02"], kind: "SOURCE_SUMMARY", side: "UNSPECIFIED" }],
      missingInformation: [], followUpQuestions: [], safetyConsiderations: [], careDirectionDraft: [], patientFriendlyDraft: "합성 고객 안내 초안", limitations: ["합성 검증용"] } : null,
  } : { ...common, schemaVersion: "footprint-result-v1", screening: { status: "NOT_CONFIGURED", labels: [], criteriaVersion: null },
    feet: status === "SUCCEEDED" ? { LEFT: { status: "SUCCEEDED", mediaId: workId, quality: "USABLE", reason: null, measurements: { footLengthMm: measure("mm"), footWidthMm: measure("mm"), contactAreaMm2: measure("mm2") }, observations: [] }, RIGHT: absent } : null };
  const value = { id: crypto.randomUUID(), consultationId: workId, idempotencyKey: crypto.randomUUID(), inputVersion: 4, inputSnapshotHash: hash, requestedBy: workId, createdAt: workTime, finishedAt: active ? null : workTime,
    status, currentness: "CURRENT", attempt: active ? 0 : 1, maxAttempts: 3, runAfter: workTime, dispatchState: active ? "NOT_SENT" : "RESPONSE_STORED", retryOf: null, retryAcknowledgedAt: null,
    provenance, errorCode, result, events: [], ...patch };
  return kind === "ai" ? aiJobSchema.parse(value) : footprintJobSchema.parse(value);
}
