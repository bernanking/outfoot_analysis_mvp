import type {
  AnswerValue, ConcernType, FieldCondition, QuestionOption, QuestionnaireAnswers, QuestionnaireDefinition, QuestionnaireField, QuestionnaireStep,
} from "./types.ts";

// 질문지 판단 함수(T07). 웹 작성 화면과 서버 검증이 같은 함수를 써서 분기·필수·허용값 판단이 갈리지 않게 합니다.
// - 보이는 칸: 상담 유형(C01)에 맞는 범위이고 조건(visibleWhen)을 만족하는 칸. 조건이 가리키는 칸이 보이지 않으면 그 값은 없는 것으로 봅니다.
// - 빈 값(빈 문자열·빈 배열·false)은 답하지 않은 것으로 보고 저장하지 않습니다. 0은 답입니다.
// - 검증은 보이지 않는 칸의 답을 거부합니다(화면이 숨은 답을 지운 뒤 제출, 서버도 다시 확인).

export const concernTypeValues: readonly ConcernType[] = ["NAIL", "PAIN_INSOLE"];
const scopeType = { nail: "NAIL", pain: "PAIN_INSOLE" } as const;

export function fieldMap(definition: QuestionnaireDefinition): ReadonlyMap<string, QuestionnaireField> {
  return new Map(definition.fields.map((field) => [field.id, field]));
}

export function isAnswered(value: AnswerValue | undefined): boolean {
  if (value === undefined || value === false) return false;
  if (typeof value === "string") return value.trim() !== "";
  if (Array.isArray(value)) return value.length > 0;
  return true;
}

/** 답변에서 고른 상담 유형(C01, 정의 순서). */
export function concernTypesOf(answers: QuestionnaireAnswers): ConcernType[] {
  const value = answers.C01;
  return Array.isArray(value) ? concernTypeValues.filter((type) => value.includes(type)) : [];
}

function questionScope(definition: QuestionnaireDefinition, field: QuestionnaireField) {
  return definition.questions.find((question) => question.id === field.question)?.scope ?? "common";
}

/** 칸이 지금 보이는지. 조건이 가리키는 칸도 보일 때만 그 값을 씁니다(숨은 칸의 값으로 다른 칸을 열지 않음). */
export function isFieldVisible(definition: QuestionnaireDefinition, field: QuestionnaireField, answers: QuestionnaireAnswers, seen = new Set<string>()): boolean {
  const scope = questionScope(definition, field);
  if (scope !== "common" && !concernTypesOf(answers).includes(scopeType[scope])) return false;
  if (!field.visibleWhen) return true;
  if (seen.has(field.id)) return false;
  return conditionHolds(definition, field.visibleWhen, answers, new Set([...seen, field.id]));
}

function visibleValue(definition: QuestionnaireDefinition, fieldId: string, answers: QuestionnaireAnswers, seen: Set<string>): AnswerValue | undefined {
  const field = fieldMap(definition).get(fieldId);
  if (!field || !isFieldVisible(definition, field, answers, seen)) return undefined;
  return answers[fieldId];
}

function conditionHolds(definition: QuestionnaireDefinition, condition: FieldCondition, answers: QuestionnaireAnswers, seen: Set<string>): boolean {
  const value = visibleValue(definition, condition.field, answers, seen);
  const list = Array.isArray(value) ? (value as readonly string[]) : typeof value === "string" ? [value] : [];
  if ("includes" in condition) return list.includes(condition.includes);
  if ("equals" in condition) return value === condition.equals;
  if ("oneOf" in condition) return typeof value === "string" && condition.oneOf.includes(value);
  if ("anyOtherThan" in condition) return list.some((item) => !condition.anyOtherThan.includes(item));
  if ("nonEmpty" in condition) return isAnswered(value);
  return value !== true;
}

/** 칸의 선택지. optionsFrom이면 원래 칸에서 고른 값(원래 칸의 선택지 순서·문구)입니다. */
export function effectiveOptions(definition: QuestionnaireDefinition, field: QuestionnaireField, answers: QuestionnaireAnswers): readonly QuestionOption[] {
  if (!field.optionsFrom) return field.options ?? [];
  const source = fieldMap(definition).get(field.optionsFrom);
  const chosen = answers[field.optionsFrom];
  if (!source || !Array.isArray(chosen)) return [];
  return (source.options ?? []).filter((option) => (chosen as readonly string[]).includes(option.value)).map(({ value, label }) => ({ value, label }));
}

/** 상담 유형에 맞는 단계(유형을 고르기 전에는 공통 단계만). */
export function stepsFor(definition: QuestionnaireDefinition, concernTypes: readonly ConcernType[]): QuestionnaireStep[] {
  return definition.steps.filter((step) => step.scope === "all" || step.scope === "common" || concernTypes.includes(scopeType[step.scope]));
}

/** 지금 보이는 칸만 남기고 빈 값은 뺍니다(화면이 제출 전에 숨은 답을 정리할 때). */
export function cleanAnswers(definition: QuestionnaireDefinition, answers: QuestionnaireAnswers): Record<string, AnswerValue> {
  const result: Record<string, AnswerValue> = {};
  for (const field of definition.fields) {
    const value = answers[field.id];
    if (!isAnswered(value) || !isFieldVisible(definition, field, answers)) continue;
    result[field.id] = typeof value === "string" ? value.trim() : value!;
  }
  return result;
}

/** 다중 선택에서 값을 켜고 끕니다. 상호배타 값(없음)을 고르면 다른 값을 지우고, 다른 값을 고르면 상호배타 값을 지웁니다. */
export function toggleOption(field: QuestionnaireField, current: readonly string[], value: string): string[] {
  if (current.includes(value)) return current.filter((item) => item !== value);
  const exclusive = new Set((field.options ?? []).filter((option) => option.exclusive).map((option) => option.value));
  if (exclusive.has(value)) return [value];
  return [...current.filter((item) => !exclusive.has(item)), value];
}

export type ValidationResult =
  | { ok: true; answers: Record<string, AnswerValue>; concernTypes: ConcernType[] }
  | { ok: false; fieldErrors: Record<string, string> };

export const validationMessages = {
  shape: "답변 형식이 올바르지 않습니다.",
  unknown: "알 수 없는 문항입니다.",
  hidden: "지금 답할 수 없는 문항입니다. 화면을 새로 고친 뒤 다시 확인해 주세요.",
  required: "필수 질문입니다.",
  option: "선택할 수 없는 값입니다.",
  exclusive: "'없음'은 다른 선택과 함께 고를 수 없습니다.",
  duplicate: "같은 값을 두 번 고를 수 없습니다.",
  type: "답변 형식이 올바르지 않습니다.",
} as const;

type Normalized = { ok: true; value: AnswerValue | undefined } | { ok: false; message: string };

function normalizeType(field: QuestionnaireField, value: unknown): Normalized {
  switch (field.kind) {
    case "text": {
      if (typeof value !== "string") return { ok: false, message: validationMessages.type };
      const text = value.trim();
      if (text === "") return { ok: true, value: undefined };
      if (field.maxLength !== undefined && [...text].length > field.maxLength) return { ok: false, message: `${field.maxLength}자 이하로 입력해 주세요.` };
      return { ok: true, value: text };
    }
    case "single":
      if (typeof value !== "string") return { ok: false, message: validationMessages.type };
      return { ok: true, value: value === "" ? undefined : value };
    case "multiple":
    case "concernTypes": {
      if (!Array.isArray(value) || value.some((item) => typeof item !== "string")) return { ok: false, message: validationMessages.type };
      if (new Set(value).size !== value.length) return { ok: false, message: validationMessages.duplicate };
      return { ok: true, value: value.length === 0 ? undefined : (value as string[]) };
    }
    case "score":
    case "integer": {
      if (typeof value !== "number" || !Number.isInteger(value)) return { ok: false, message: validationMessages.type };
      if ((field.min !== undefined && value < field.min) || (field.max !== undefined && value > field.max)) return { ok: false, message: `${field.min}~${field.max} 사이 숫자로 답해 주세요.` };
      return { ok: true, value };
    }
    case "toggle":
      if (typeof value !== "boolean") return { ok: false, message: validationMessages.type };
      return { ok: true, value: value ? true : undefined };
  }
}

function optionError(definition: QuestionnaireDefinition, field: QuestionnaireField, answers: Record<string, AnswerValue>): string | null {
  const value = answers[field.id];
  if (field.kind === "concernTypes") {
    return (value as readonly string[]).every((item) => (concernTypeValues as readonly string[]).includes(item)) ? null : validationMessages.option;
  }
  if (field.kind !== "single" && field.kind !== "multiple") return null;
  const allowed = effectiveOptions(definition, field, answers);
  const values = field.kind === "single" ? [value as string] : (value as readonly string[]);
  if (!values.every((item) => allowed.some((option) => option.value === item))) return validationMessages.option;
  const exclusive = allowed.filter((option) => option.exclusive).map((option) => option.value);
  if (values.length > 1 && values.some((item) => exclusive.includes(item))) return validationMessages.exclusive;
  return null;
}

/** 다중 선택·상담 유형 값을 정의의 선택지 순서로 맞춥니다(같은 답은 같은 스냅샷). */
function ordered(definition: QuestionnaireDefinition, field: QuestionnaireField, answers: Record<string, AnswerValue>): AnswerValue {
  const value = answers[field.id];
  if (field.kind === "concernTypes") return concernTypeValues.filter((type) => (value as readonly string[]).includes(type));
  if (field.kind !== "multiple") return value;
  const order = effectiveOptions(definition, field, answers).map((option) => option.value);
  return [...(value as readonly string[])].sort((a, b) => order.indexOf(a) - order.indexOf(b));
}

/**
 * 제출 답변을 정의로 검증하고 저장할 형태로 맞춥니다(서버). 알 수 없는 문항·형식 오류·보이지 않는 문항의 답·보이는 필수 문항의 미응답·
 * 허용되지 않은 값·상호배타 위반을 문항별로 알려 줍니다. 오류 문장에는 답변 원문을 넣지 않습니다.
 */
export function validateAnswers(definition: QuestionnaireDefinition, raw: unknown): ValidationResult {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, fieldErrors: { _answers: validationMessages.shape } };
  const fields = fieldMap(definition);
  const errors: Record<string, string> = {};
  const typed: Record<string, AnswerValue> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const field = fields.get(key);
    if (!field) { errors[key] = validationMessages.unknown; continue; }
    const normalized = normalizeType(field, value);
    if (!normalized.ok) { errors[key] = normalized.message; continue; }
    if (normalized.value !== undefined) typed[key] = normalized.value;
  }
  for (const field of definition.fields) {
    if (errors[field.id]) continue;
    const visible = isFieldVisible(definition, field, typed);
    const present = typed[field.id] !== undefined;
    if (present && !visible) errors[field.id] = validationMessages.hidden;
    else if (visible && !present && field.required) errors[field.id] = validationMessages.required;
    else if (visible && present) {
      const problem = optionError(definition, field, typed);
      if (problem) errors[field.id] = problem;
    }
  }
  if (Object.keys(errors).length > 0) return { ok: false, fieldErrors: errors };
  const answers: Record<string, AnswerValue> = {};
  for (const field of definition.fields) if (typed[field.id] !== undefined) answers[field.id] = ordered(definition, field, typed);
  return { ok: true, answers, concernTypes: concernTypesOf(answers) };
}

/** 확인 단계·직원 화면용 표시 문구(저장값 → 선택지 문구). 답이 없으면 null입니다. */
export function answerText(definition: QuestionnaireDefinition, field: QuestionnaireField, answers: QuestionnaireAnswers): string | null {
  const value = answers[field.id];
  if (!isAnswered(value)) return null;
  const labelOf = (item: string) => (field.kind === "concernTypes" ? field.options : effectiveOptions(definition, field, answers))?.find((option) => option.value === item)?.label ?? item;
  if (Array.isArray(value)) return (value as readonly string[]).map(labelOf).join(", ");
  if (field.kind === "single") return labelOf(value as string);
  if (field.kind === "toggle") return "예";
  if (field.id === "P11_WEEKLY") return `주 ${value}회`;
  return String(value);
}
