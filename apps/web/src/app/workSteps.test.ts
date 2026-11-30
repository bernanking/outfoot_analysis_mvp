import { describe, expect, it } from "vitest";
import { defaultStepFor, stepFromRouteName, workProgressSteps, progressLabelFor } from "./workSteps";

describe("상담 단계 모델", () => {
  it("다섯 단계와 발도장·상담 사진의 경로를 구분한다", () => {
    expect(workProgressSteps.map(step => step.label)).toEqual(["접수", "사전질문", "방문상담", "족문분석", "AI 종합분석"]);
    expect(workProgressSteps[3]!.path("abc")).toBe("/consultations/abc/media");
    expect(stepFromRouteName("consultation-photos")).toBeNull();
    expect(defaultStepFor("IN_VISIT", "SUBMITTED", "FOOTPRINT")).toBe("capture");
    expect(progressLabelFor("IN_VISIT", "FOOTPRINT")).toBe("족문분석");
    expect(defaultStepFor("IN_VISIT", "SUBMITTED", "ANALYSIS")).toBe("analysis");
  });
  it.each([
    ["INTAKE", null, "intake"], ["QUESTIONNAIRE", "ACTIVE", "intake"], ["QUESTIONNAIRE", "EXPIRED", "intake"],
    ["QUESTIONNAIRE", "SUBMITTED", "visit"], ["IN_VISIT", "SUBMITTED", "visit"], ["ANALYSIS_REVIEW", "SUBMITTED", "analysis"], ["FINALIZED", "SUBMITTED", "result"],
  ] as const)("%s/%s 상담은 %s 단계로 연다", (status, link, step) => {
    expect(defaultStepFor(status, link)).toBe(step);
  });
  it("라우트 이름에서 단계를 찾는다", () => {
    expect(stepFromRouteName("consultation-media")).toBe("capture");
    expect(stepFromRouteName("consultation-intake")).toBe("intake");
    expect(stepFromRouteName("patients")).toBeNull();
  });
});
