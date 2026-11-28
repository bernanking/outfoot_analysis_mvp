import { describe, expect, it } from "vitest";
import {
  answerText, cleanAnswers, concernTypesOf, currentQuestionnaire, definitionByVersion, effectiveOptions, fieldMap, isFieldVisible, questionnaireV1,
  stepsFor, toggleOption, validateAnswers, validationMessages, type QuestionnaireAnswers,
} from "./index.ts";

// 질문지 v1 정의와 판단 함수(T07). 합성 답변만 씁니다.
const def = questionnaireV1;
const fields = fieldMap(def);
const field = (id: string) => fields.get(id)!;

/** 공통 필수 문항만 채운 합성 답변(상담 유형은 인자로). */
const commonAnswers = (types: string[]): Record<string, unknown> => ({
  C01: types, C02: "합성 불편 내용", C03: "1~3개월", C04: 3, C05: ["없음"], C06: ["없음"], C07: "아니오", C08: ["없음"], C10: "없음",
  C11: ["운동화"], C13: ["상태 확인"],
});
const nailAnswers = { N01: ["R1", "L1"], N02: ["눌림"], N03: ["두꺼움"], N04: "반복", N06: "아니오", N07: "일자", N08: ["없음"], N09: "없음", N10: ["없음"], N13: "적당" };
const painAnswers = { P01: ["왼쪽 발바닥"], P02: "왼쪽 발바닥", P03: "서서히", P04: ["찌름"], P05: 6, P06: ["첫발"], P08: ["없음"], P09: ["없음"], P10: ["없음"], P13: ["없음"], P14: "없음" };

describe("질문지 v1 정의", () => {
  it("keeps question IDs and their scopes as in docs/05, without a BOTH code or a photo answer field", () => {
    expect(def.questions.filter((item) => item.scope === "common").map((item) => item.id)).toEqual(Array.from({ length: 13 }, (_, index) => `C${String(index + 1).padStart(2, "0")}`));
    expect(def.questions.filter((item) => item.scope === "nail").map((item) => item.id)).toEqual(Array.from({ length: 13 }, (_, index) => `N${String(index + 1).padStart(2, "0")}`));
    expect(def.questions.filter((item) => item.scope === "pain").map((item) => item.id)).toEqual(Array.from({ length: 15 }, (_, index) => `P${String(index + 1).padStart(2, "0")}`));
    expect(field("C01").options!.map((option) => option.value)).toEqual(["NAIL", "PAIN_INSOLE"]);
    expect(field("N01").options!.map((option) => option.value)).toEqual(["L1", "L2", "L3", "L4", "L5", "R1", "R2", "R3", "R4", "R5"]);
    expect(fields.has("N14")).toBe(false);
    expect(fields.has("P12")).toBe(false);
    expect(new Set(def.fields.map((item) => item.id)).size).toBe(def.fields.length);
    expect(def.status).toBe("DRAFT_REVIEW_REQUIRED");
    expect(currentQuestionnaire).toBe(def);
    expect(definitionByVersion(def.version)).toBe(def);
    expect(definitionByVersion("constructor")).toBeUndefined();
  });

  it("marks only the docs/05 optional questions as optional and every condition points at a known field", () => {
    const optional = def.questions.filter((item) => !item.required).map((item) => item.id);
    expect(optional).toEqual(["C09", "C12", "N11", "N12", "P07", "P11", "P12"]);
    for (const item of def.fields) {
      if (item.visibleWhen) expect(fields.has(item.visibleWhen.field), item.id).toBe(true);
      if (item.optionsFrom) expect(fields.has(item.optionsFrom), item.id).toBe(true);
      expect(def.questions.some((question) => question.id === item.question), item.id).toBe(true);
    }
  });
});

describe("분기·단계", () => {
  it("shows nail or pain steps only for the chosen types and asks the common questions once for both", () => {
    expect(stepsFor(def, []).map((step) => step.title)).toEqual(["안내", "상담 내용", "안전 확인", "생활과 목표", "상담 부위 사진", "답변 확인"]);
    expect(stepsFor(def, ["NAIL"]).map((step) => step.title)).toContain("상담 부위 사진");
    expect(stepsFor(def, ["PAIN_INSOLE"]).map((step) => step.title)).toContain("상담 부위 사진");
    const both = stepsFor(def, ["NAIL", "PAIN_INSOLE"]);
    expect(both.filter((step) => step.scope === "common")).toHaveLength(3);
    expect(both.map((step) => step.title)).toEqual(["안내", "상담 내용", "안전 확인", "생활과 목표", "발톱 상태", "발톱 통증과 관리", "발톱 주변과 신발", "불편 부위와 느낌", "생활 속 불편", "신발과 인솔", "상담 부위 사진", "답변 확인"]);
  });

  it("opens N05 only with pain in N02, P15 only with insole goal in C13, and details only with the related answer", () => {
    const base = commonAnswers(["NAIL", "PAIN_INSOLE"]) as QuestionnaireAnswers;
    expect(isFieldVisible(def, field("N05"), { ...base, N02: ["눌림"] })).toBe(false);
    expect(isFieldVisible(def, field("N05"), { ...base, N02: ["통증"] })).toBe(true);
    expect(isFieldVisible(def, field("P15"), base)).toBe(false);
    expect(isFieldVisible(def, field("P15"), { ...base, C13: ["인솔 상담"] })).toBe(true);
    expect(isFieldVisible(def, field("C07_DETAIL"), { ...base, C07: "예" })).toBe(true);
    expect(isFieldVisible(def, field("N08_DETAIL"), { ...base, N08: ["없음"] })).toBe(false);
    expect(isFieldVisible(def, field("P10_DETAIL"), { ...base, P10: ["모름"] })).toBe(false);
    expect(isFieldVisible(def, field("P10_DETAIL"), { ...base, P10: ["MRI"] })).toBe(true);
    expect(isFieldVisible(def, field("P12_LENGTH"), { ...base, P12_LENGTH_UNKNOWN: true })).toBe(false);
    // 숨은 칸의 값으로 다른 칸을 열지 않음: 발톱 유형이 없으면 N02 통증이 있어도 N05는 숨김
    expect(isFieldVisible(def, field("N05"), { ...commonAnswers(["PAIN_INSOLE"]), N02: ["통증"] } as QuestionnaireAnswers)).toBe(false);
  });

  it("takes P02 and the representative toe options from what was chosen, in the source order", () => {
    expect(effectiveOptions(def, field("P02"), { P01: ["오른쪽 발목", "왼쪽 발가락"] }).map((option) => option.value)).toEqual(["왼쪽 발가락", "오른쪽 발목"]);
    expect(effectiveOptions(def, field("N01_REP"), { N01: ["R1"] })).toEqual([{ value: "R1", label: "R1 · 오른쪽 엄지" }]);
  });

  it("toggles the exclusive none option against other choices", () => {
    expect(toggleOption(field("C05"), ["출혈"], "없음")).toEqual(["없음"]);
    expect(toggleOption(field("C05"), ["없음"], "출혈")).toEqual(["출혈"]);
    expect(toggleOption(field("C05"), ["출혈", "고름"], "출혈")).toEqual(["고름"]);
  });

  it("cleans hidden and empty answers before submitting", () => {
    const answers = { ...commonAnswers(["PAIN_INSOLE"]), N01: ["L1"], P12_SHOE: "  ", C02: "  합성  ", P11: [], P12_LENGTH_UNKNOWN: false } as QuestionnaireAnswers;
    const cleaned = cleanAnswers(def, answers);
    expect(cleaned.N01).toBeUndefined();
    expect(cleaned.P12_SHOE).toBeUndefined();
    expect(cleaned.P11).toBeUndefined();
    expect(cleaned.P12_LENGTH_UNKNOWN).toBeUndefined();
    expect(cleaned.C02).toBe("합성");
  });
});

describe("서버 검증(validateAnswers)", () => {
  it("accepts a complete answer set for both types, keeps 0 scores and orders multi-choice values by the definition", () => {
    const result = validateAnswers(def, { ...commonAnswers(["PAIN_INSOLE", "NAIL"]), C04: 0, ...nailAnswers, ...painAnswers, N01_REP: "R1", C13: ["인솔 상담", "상태 확인"], P15: "운동화" });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.concernTypes).toEqual(["NAIL", "PAIN_INSOLE"]);
    expect(result.answers.C01).toEqual(["NAIL", "PAIN_INSOLE"]);
    expect(result.answers.C04).toBe(0);
    expect(result.answers.N01).toEqual(["L1", "R1"]);
    expect(result.answers.C13).toEqual(["상태 확인", "인솔 상담"]);
  });

  it("reports missing required visible questions, but not optional or hidden ones", () => {
    const result = validateAnswers(def, { C01: ["NAIL"] });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.fieldErrors.C02).toBe(validationMessages.required);
    expect(result.fieldErrors.N01).toBe(validationMessages.required);
    expect(result.fieldErrors.C09).toBeUndefined();
    expect(result.fieldErrors.N05).toBeUndefined();
    expect(result.fieldErrors.P01).toBeUndefined();
  });

  it("rejects unknown keys, hidden answers, values outside the options, none with others, duplicates and wrong types without echoing the values", () => {
    const result = validateAnswers(def, {
      ...commonAnswers(["NAIL"]), ...nailAnswers,
      X99: "합성", P01: ["왼쪽 발바닥"], C03: "2년", C05: ["없음", "출혈"], C11: ["운동화", "운동화"], C04: "3", N05: ["신발"], C07_DETAIL: "합성 상세",
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.fieldErrors).toMatchObject({
      X99: validationMessages.unknown, P01: validationMessages.hidden, C03: validationMessages.option, C05: validationMessages.exclusive,
      C11: validationMessages.duplicate, C04: validationMessages.type, N05: validationMessages.hidden, C07_DETAIL: validationMessages.hidden,
    });
    expect(JSON.stringify(result.fieldErrors)).not.toContain("합성");
    expect(validateAnswers(def, null)).toEqual({ ok: false, fieldErrors: { _answers: validationMessages.shape } });
    expect(validateAnswers(def, [])).toEqual({ ok: false, fieldErrors: { _answers: validationMessages.shape } });
  });

  it("checks dependent options and ranges: P02 must be one of P01, scores 0~10, text length", () => {
    const result = validateAnswers(def, { ...commonAnswers(["PAIN_INSOLE"]), ...painAnswers, P02: "오른쪽 발목", P05: 11, C02: "가".repeat(2001), P11: ["걷기"], P11_WEEKLY: -1 });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.fieldErrors.P02).toBe(validationMessages.option);
    expect(result.fieldErrors.P05).toBe("0~10 사이 숫자로 답해 주세요.");
    expect(result.fieldErrors.C02).toBe("2000자 이하로 입력해 주세요.");
    expect(result.fieldErrors.P11_WEEKLY).toBe("0~50 사이 숫자로 답해 주세요.");
  });

  it("does not accept a foot length together with 'length unknown', and rejects unknown concern codes", () => {
    const both = validateAnswers(def, { ...commonAnswers(["PAIN_INSOLE"]), ...painAnswers, P12_LENGTH: 250, P12_LENGTH_UNKNOWN: true });
    expect(both.ok === false && both.fieldErrors.P12_LENGTH).toBe(validationMessages.hidden);
    const bothCode = validateAnswers(def, { ...commonAnswers(["BOTH"]) });
    expect(bothCode.ok === false && bothCode.fieldErrors.C01).toBe(validationMessages.option);
    expect(validateAnswers(def, { ...commonAnswers([]) }).ok === false).toBe(true);
  });

  it("shows option labels for review and staff screens", () => {
    const answers = { ...commonAnswers(["NAIL"]), N01: ["L1", "R2"], N01_REP: "R2", C04: 0 } as QuestionnaireAnswers;
    expect(answerText(def, field("N01"), answers)).toBe("L1 · 왼쪽 엄지, R2 · 오른쪽 둘째");
    expect(answerText(def, field("N01_REP"), answers)).toBe("R2 · 오른쪽 둘째");
    expect(answerText(def, field("C01"), answers)).toBe("발톱");
    expect(answerText(def, field("C04"), answers)).toBe("0");
    expect(answerText(def, field("C09"), answers)).toBeNull();
    expect(concernTypesOf(answers)).toEqual(["NAIL"]);
  });
});
