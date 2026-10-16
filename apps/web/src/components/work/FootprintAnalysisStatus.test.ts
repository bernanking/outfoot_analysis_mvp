import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import FootprintAnalysisStatus from "./FootprintAnalysisStatus.vue";

const result = (status: "FAILED" | "NOT_CONFIGURED" | "OUTCOME_UNKNOWN", code: string) => ({
  schemaVersion: "footprint-result-v1", inputSnapshotHash: "a".repeat(64), status,
  provenance: { kind: "MOCK", provider: "MOCK", providerVersion: "mock-v1", fixtureId: status },
  analyzedAt: "2026-10-14T00:00:00.000Z", error: { code, retryable: false }, feet: null,
  screening: { status: "NOT_CONFIGURED", labels: [], criteriaVersion: null },
});
describe("T10 발도장 상태 표시", () => {
  it("결과가 없으면 미구성을 표시하고 실행·저장 동작을 제공하지 않는다", () => {
    const wrapper = mount(FootprintAnalysisStatus);
    expect(wrapper.text()).toContain("분석 공급자 미구성");
    expect(wrapper.text()).toContain("측정값이 없습니다");
    expect(wrapper.findAll("button, input, textarea")).toHaveLength(0);
    expect(wrapper.text()).not.toContain("처리 완료");
  });
  it.each([
    ["FAILED", "PROVIDER_FAILED", "분석 실패"],
    ["NOT_CONFIGURED", "PROVIDER_NOT_CONFIGURED", "분석 공급자 미구성"],
    ["OUTCOME_UNKNOWN", "OUTCOME_UNKNOWN", "실행 결과 확인 필요"],
  ] as const)("%s에도 mock 표시가 유지된다", (status, code, label) => {
    const wrapper = mount(FootprintAnalysisStatus, { props: { result: result(status, code), currentness: "STALE" } });
    expect(wrapper.text()).toContain(label);
    expect(wrapper.text()).toContain("합성 mock 분석 · 실제 측정 아님");
    expect(wrapper.text()).toContain("오래된 입력");
    expect(wrapper.find("button").exists()).toBe(false);
    expect(wrapper.text()).not.toContain("a".repeat(64));
  });
  it("계약 위반 결과는 원문이나 성공으로 표시하지 않는다", () => {
    const wrapper = mount(FootprintAnalysisStatus, { props: { result: { ...result("FAILED", "PROVIDER_FAILED"), raw: "private-synthetic-value" } } });
    expect(wrapper.text()).toContain("분석 결과를 확인할 수 없습니다");
    expect(wrapper.text()).not.toContain("private-synthetic-value");
  });
  it("mock 처리 완료도 좌우 제공 상태와 최신 여부 미확인을 구분한다", () => {
    const absent = (unit: string) => ({ status: "NOT_MEASURABLE", value: null, unit, method: null, reason: "MOCK_DOES_NOT_MEASURE" });
    const value = { ...result("FAILED", "PROVIDER_FAILED"), status: "SUCCEEDED", error: null,
      provenance: { kind: "MOCK", provider: "MOCK", providerVersion: "mock-v1", fixtureId: "SUCCESS" },
      feet: { LEFT: { status: "SUCCEEDED", mediaId: "00000000-0000-4000-8000-000000000004", quality: "USABLE", reason: null,
        measurements: { footLengthMm: absent("mm"), footWidthMm: absent("mm"), contactAreaMm2: absent("mm2") }, observations: [] },
      RIGHT: { status: "NOT_PROVIDED", mediaId: null, quality: null, reason: "NOT_PROVIDED", measurements: null, observations: [] } } };
    const wrapper = mount(FootprintAnalysisStatus, { props: { result: value } });
    expect(wrapper.text()).toContain("합성 mock 분석 · 실제 측정 아님");
    expect(wrapper.text()).toContain("최신 입력과 비교하기 전");
    expect(wrapper.get("dl").text()).toContain("왼쪽처리 완료");
    expect(wrapper.get("dl").text()).toContain("오른쪽미제공");
    expect(wrapper.text()).not.toContain(value.feet.LEFT.mediaId);
  });
});
