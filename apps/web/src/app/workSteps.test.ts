import { describe, expect, it } from "vitest";
import { defaultStepFor, stepFromRouteName, workSteps } from "./workSteps";

describe("상담 단계 모델", () => {
  it("6단계를 업무 순서로 정의하고 기존 경로를 쓴다", () => {
    expect(workSteps.map((step) => `${step.number}.${step.label}`)).toEqual(["1.접수·질문지 링크", "2.사전답변", "3.방문상담", "4.발도장·사진 촬영", "5.분석", "6.최종결과"]);
    expect(workSteps[3].path("abc")).toBe("/consultations/abc/media");
    expect(workSteps.map((step) => step.shortLabel)).toEqual(["접수", "사전답변", "방문상담", "촬영", "분석", "최종결과"]);   // U1 가로 단계 막대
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
