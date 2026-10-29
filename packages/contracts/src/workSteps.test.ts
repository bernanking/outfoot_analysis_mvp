import { describe, expect, it } from "vitest";
import { workStepSummarySchema } from "./workSteps.ts";
describe("단계 진행 요약 계약", () => {
  it("최종본 입력 최신성은 명시적으로 보내며 없는 값이나 임의 상태를 추정하지 않는다", () => {
    const summary = { capture: null, footprint: null, ai: null, result: { state: "FINALIZED", revision: 2, inputCurrentness: "STALE" } };
    expect(workStepSummarySchema.safeParse(summary).success).toBe(true);
    expect(workStepSummarySchema.safeParse({ ...summary, result: { ...summary.result, inputCurrentness: "UNKNOWN" } }).success).toBe(false);
    expect(workStepSummarySchema.safeParse({ ...summary, result: { state: "FINALIZED", revision: 2 } }).success).toBe(false);
  });
  it("알 수 없는 필드와 잘못된 상태를 거부한다", () => {
    expect(workStepSummarySchema.safeParse({ capture: null, footprint: "DONE", ai: null, result: null }).success).toBe(false);
    expect(workStepSummarySchema.safeParse({ capture: null, footprint: null, ai: null, result: null, raw: 1 }).success).toBe(false);
    expect(workStepSummarySchema.safeParse({ capture: null, footprint: "NOT_CONFIGURED", ai: "SUCCEEDED_CHANGED", result: { state: "FINALIZED", revision: 2, inputCurrentness: "CURRENT" } }).success).toBe(true);
  });
});
