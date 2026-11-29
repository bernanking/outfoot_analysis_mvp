import { describe, expect, it } from "vitest";
import type { WorkStepSummary } from "@outfoot/contracts";
import { stepStatusText } from "./StepRail.vue";
import { workFixture } from "../../test/workFixtures";

describe("단계 요약의 제공 상태와 최신성", () => {
  it("공통 정보가 없을 때만 첫 세 단계도 조회 중이며, 요약 조회 중 저장값은 숨기지 않는다", () => {
    for (const key of ["intake", "questionnaire", "visit"] as const) expect(stepStatusText(key, null, null, true, true)).toBe("확인 중");
    const work = workFixture();
    expect(stepStatusText("intake", work, null, true, true)).toBe("발급 필요");
    expect(stepStatusText("questionnaire", work, null, true, true)).toBe("확인 2");
    expect(stepStatusText("visit", work, null, true, true)).toBe("입력 가능");
  });
  it.each([
    ["NOT_PROVIDED", "NOT_PROVIDED", "미등록"],
    ["FILE", "NOT_PROVIDED", "왼쪽만 등록됨"],
    ["NOT_PROVIDED", "FILE", "오른쪽만 등록됨"],
    ["FILE", "FILE", "좌우 등록됨"],
    ["CAPTURE_UNAVAILABLE", "CAPTURE_UNAVAILABLE", "좌우 촬영 불가"],
    ["CAPTURE_UNAVAILABLE", "NOT_PROVIDED", "왼쪽 촬영 불가 · 오른쪽 미등록"],
    ["NOT_PROVIDED", "CAPTURE_UNAVAILABLE", "왼쪽 미등록 · 오른쪽 촬영 불가"],
    ["CAPTURE_UNAVAILABLE", "FILE", "왼쪽 촬영 불가 · 오른쪽 등록됨"],
    ["FILE", "CAPTURE_UNAVAILABLE", "왼쪽 등록됨 · 오른쪽 촬영 불가"],
  ] as const)("좌우 %s/%s를 미제공과 혼동하지 않는다", (left, right, expected) => {
    expect(stepStatusText("capture", null, { capture: { left, right, needsQualityCheck: 0, photoCount: 0 }, footprint: null, ai: null, result: null })).toBe(expected);
  });
  it.each([
    ["CURRENT", "확정 r2"], ["STALE", "확정 r2 · 현재 입력과 다름"], [null, "확정 r2 · 최신성 확인 불가"],
  ] as const)("확정본 입력 최신성 %s를 표시한다", (inputCurrentness, expected) => {
    expect(stepStatusText("result", null, { capture: null, footprint: null, ai: null, result: { state: "FINALIZED", revision: 2, inputCurrentness } })).toBe(expected);
  });
  it.each(["capture", "analysis", "result"] as const)("%s 재조회 중은 실패와 구분한다", key => {
    const steps: WorkStepSummary | null = null;
    expect(stepStatusText(key, null, steps, true, true)).toBe("확인 중");
  });
});
