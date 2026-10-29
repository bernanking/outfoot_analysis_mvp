import { mount } from "@vue/test-utils";
import { expect, it } from "vitest";
import { aiAnalysisResultSchema } from "@outfoot/contracts";
import AiAnalysisStatus from "./AiAnalysisStatus.vue";
const result = () => aiAnalysisResultSchema.parse({ schemaVersion: "ai-result-v1", mode: "SUMMARY_ONLY", inputSnapshotHash: "a".repeat(64), status: "SUCCEEDED",
  provenance: { kind: "MOCK", provider: "MOCK", providerVersion: "ai-mock-v1", fixtureId: "SUCCESS" }, analyzedAt: "2026-10-15T00:00:00.000Z",
  configuration: { promptVersion: "synthetic-p1", knowledgeVersion: "synthetic-k1", schemaVersion: "ai-draft-v1", promptContentHash: "b".repeat(64), knowledgeContentHash: "c".repeat(64), status: "SYNTHETIC_TEST_ONLY" },
  validation: { status: "REVIEW_REQUIRED", reasons: ["HUMAN_REVIEW_REQUIRED", "INPUT_CONFLICT"] }, error: null, usage: null, reviewState: "UNREVIEWED_DRAFT",
  draft: { schemaVersion: "ai-draft-v1", caseSummary: "<script>synthetic</script>", footFindings: { left: [], right: [], comparison: [] },
    evidence: [{ statement: "합성 근거", sourceRefs: ["case:ORIGINAL:submission:C02"], kind: "SOURCE_SUMMARY", side: "UNSPECIFIED" }], missingInformation: ["합성 부족 정보"],
    followUpQuestions: ["합성 추가 질문"], safetyConsiderations: [], careDirectionDraft: [], patientFriendlyDraft: "합성 고객 안내 초안", limitations: ["합성 한계"] } });
it("labels mock, unreviewed draft and all required sections without rendering HTML", () => {
  const w = mount(AiAnalysisStatus, { props: { result: result(), currentness: "CURRENT" } });
  for (const label of ["합성 mock", "시술자 검토 전 초안", "현재 입력과 일치", "요약 전용", "부족 정보", "추가 질문", "주의 확인", "시술자 검토용", "합성 근거", "원답과 확인값 차이"]) expect(w.text()).toContain(label);
  expect(w.find("script").exists()).toBe(false); expect(w.text()).toContain("<script>");
  expect(w.find("button").exists()).toBe(false); expect(w.find("a").exists()).toBe(false);
});
it.each(["STALE", null] as const)("%s never claims CURRENT", currentness => {
  const w = mount(AiAnalysisStatus, { props: { result: result(), currentness } });
  expect(w.text()).not.toContain("현재 입력과 일치"); expect(w.text()).not.toContain("CURRENT"); expect(w.text()).toContain(currentness ? "오래된 입력" : "최신 여부 확인 필요");   // Task 5: 화면 문구는 한국어(현재성 표시는 ‘현재 입력과 일치’)
});
it("invalid result is hidden instead of showing unsafe raw text", () => {
  const raw = { ...result(), rawResponse: "DO NOT DISPLAY" };
  const w = mount(AiAnalysisStatus, { props: { result: raw, currentness: "CURRENT" } });
  expect(w.text()).toContain("AI 결과 계약 오류"); expect(w.text()).not.toContain("DO NOT DISPLAY");
});
