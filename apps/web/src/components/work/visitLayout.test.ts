import { visitFields } from "@outfoot/questionnaire-definitions";
import { describe, expect, it } from "vitest";
import { sectionOf, visitSections } from "./visitLayout";

describe("방문상담 구역 배치", () => {
  it("5개 구역을 업무 순서로 두고 모든 방문 필드를 정확히 한 구역에 배정한다", () => {
    expect(visitSections.map((section) => section.title)).toEqual(["1. 오늘 달라진 점", "2. 안전정보 확인", "3. 생활·신발", "4. 부위별 관찰", "5. 오늘의 진행 결정"]);
    for (const field of visitFields) expect(visitSections.map((section) => section.key)).toContain(sectionOf(field.id));
  });
  it("처음부터 보이는 필드는 정의에 있는 ID만 쓴다", () => {
    const ids = new Set(visitFields.map((field) => field.id));
    for (const section of visitSections) for (const id of section.primary) expect(ids.has(id), id).toBe(true);
  });
});
// visitLayout.test.ts에 추가 — 오류 키 → 연결 ID·라벨(순수 함수)
import { definitionByVersion, questionnaireV1 } from "@outfoot/questionnaire-definitions";
import { errorAnchor, errorLabel } from "./visitErrors";
import { visitSaveRequestSchema } from "@outfoot/contracts";
it.each([
  ["fields.V04", "visit-V04", "현재 불편점수"], ["additionalAnswers.N02", "additional-N02", "현재 불편 (추가 유형)"],
  ["confirmations.N02.value", "confirmed-N02", "현재 불편 확인값"], ["confirmations.C05.reason", "confirm-reason-C05", "출혈·고름·상처·심한 붓기·열감 정정 이유"],
  ["confirmations.C05.note", "confirm-note-C05", "출혈·고름·상처·심한 붓기·열감 확인 메모"], ["confirmations.C05", "confirm-status-C05", "출혈·고름·상처·심한 붓기·열감 확인 상태"],
  ["confirmedTypes", "visit-types-title", "상담 유형 확인"], ["definitionVersion", null, "입력 확인"],
] as const)("%s → #%s · %s", (key, anchor, label) => {
  expect(errorAnchor(key)).toBe(anchor);
  expect(errorLabel(key, definitionByVersion(questionnaireV1.version))).toBe(label);
});
it("실제 스키마의 확인값 배열 원소 오류도 확인값 그룹으로 연결한다", () => {
  const parsed = visitSaveRequestSchema.safeParse({ version: 4, completionState: "DRAFT", confirmedTypes: ["NAIL"], fields: {}, additionalAnswers: {},
    confirmations: { C05: { status: "CONFIRMED", value: ["x".repeat(201)], reason: "", note: "" } } });
  expect(parsed.success).toBe(false);
  if (parsed.success) throw new Error("Expected synthetic schema error");
  const key = parsed.error.issues[0]!.path.join(".");
  expect(key).toBe("confirmations.C05.value.0");
  expect(errorAnchor(key)).toBe("confirmed-C05");
  expect(errorLabel(key, questionnaireV1)).toBe("출혈·고름·상처·심한 붓기·열감 확인값");
  expect(errorAnchor("confirmations.C05.value.unknown")).toBeNull();
});
