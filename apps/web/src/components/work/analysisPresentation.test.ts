import { describe, expect, it } from "vitest";
import { footprintJobStatusSchema } from "@outfoot/contracts";
import { jobStateLabel } from "./analysisPresentation";

describe.each(footprintJobStatusSchema.options)("%s 상태·현재성·조회 성공의 독립 표시", status => {
  it.each(["CURRENT", "STALE", null] as const)("%s 조회 실패는 현재 일치를 주장하지 않는다", currentness => {
    const value = jobStateLabel(status, currentness, false);
    expect(value.label).toContain("최신 여부 확인 필요"); expect(value.label).not.toContain("현재 입력과 일치");
    expect(value.label).not.toContain("입력 변경됨"); expect(value.tone).toBe("warning");
  });
  it.each(["CURRENT", "STALE", null] as const)("%s 조회 성공도 작업 결과를 숨기거나 성공으로 바꾸지 않는다", currentness => {
    const value = jobStateLabel(status, currentness, true);
    const outcomes = { QUEUED: "실행 대기", RUNNING: "실행 중", SUCCEEDED: "분석 처리 완료", FAILED: "분석 실패", OUTCOME_UNKNOWN: "실행 결과 확인 필요", NOT_CONFIGURED: "분석 공급자 미구성" };
    expect(value.label).toContain(outcomes[status]);
    if (status !== "SUCCEEDED") { expect(value.label).not.toContain("분석 처리 완료"); expect(value.label).not.toContain("현재 입력과 일치"); expect(value.tone).not.toBe("success"); }
    if (currentness === "STALE") expect(value.label).toContain("입력 변경됨 · 확정에 사용 불가");
    else if (currentness === null) expect(value.label).toContain("최신 여부 확인 필요");
    else if (status === "SUCCEEDED") expect(value.label).toContain("현재 입력과 일치");
    if (status === "OUTCOME_UNKNOWN") expect(value.label).toContain("자동 재호출 중단");
  });
});
