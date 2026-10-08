import { questionnaireV1, type FieldCondition, type QuestionnaireQuestion } from "@outfoot/questionnaire-definitions";

// 질문지 화면 시안(/q/preview-…)과 직원 상담 작업 시안이 쓰는 문항 목록입니다. T07부터 공유 정의(@outfoot/questionnaire-definitions v1)에서
// 만들어 실제 질문지와 같은 문항·선택지·필수 여부·조건을 씁니다(시안 화면의 답은 표시 문구로 다루므로 선택지는 문구 목록입니다).

export interface PreviewQuestion {
  id: string;
  label: string;
  required: boolean;
  options?: string[];
  multiple?: boolean;
  note?: string;
}

const none = "없음";
const definition = questionnaireV1;
const fieldById = new Map(definition.fields.map((field) => [field.id, field]));
export const scoreOptions = Array.from({ length: 11 }, (_, index) => `${index}`);
export const toeOptions = (fieldById.get("N01")?.options ?? []).map((option) => option.label);

function toPreview(question: QuestionnaireQuestion): PreviewQuestion {
  const field = fieldById.get(question.id);
  const options = field?.kind === "score" ? scoreOptions : field?.options?.map((option) => option.label);
  return {
    id: question.id, label: question.label, required: question.required,
    ...(options ? { options } : {}), ...(field?.kind === "multiple" ? { multiple: true } : {}), ...(question.staffNote ? { note: question.staffNote } : {}),
  };
}
const questionsOf = (ids: readonly string[]) => ids.filter((id) => id !== "C01").map((id) => toPreview(definition.questions.find((question) => question.id === id)!));
const stepIds = (title: string) => definition.steps.find((step) => step.title === title)?.questionIds ?? [];
const scopeIds = (scope: "nail" | "pain") => definition.questions.filter((question) => question.scope === scope).map((question) => question.id);

export const previewQuestions: Record<string, PreviewQuestion[]> = {
  "상담 내용": questionsOf(stepIds("상담 내용")),
  "안전 확인": questionsOf(stepIds("안전 확인")),
  "생활과 목표": questionsOf(stepIds("생활과 목표")),
  "발톱 질문": questionsOf(scopeIds("nail")),
  "통증·인솔 질문": questionsOf(scopeIds("pain")),
};

// 환자 화면용 보조 설명입니다. 문항 코드·내부 조건 설명(note)은 환자에게 보이지 않고 직원 화면·문서에서만 씁니다.
export const patientHelp: Record<string, string> = Object.fromEntries(definition.questions.filter((question) => question.help).map((question) => [question.id, question.help!]));

function holds(condition: FieldCondition, answer: string | string[] | undefined): boolean {
  const list = Array.isArray(answer) ? answer : typeof answer === "string" ? [answer] : [];
  if ("equals" in condition) return answer === condition.equals;
  if ("oneOf" in condition) return typeof answer === "string" && condition.oneOf.includes(answer);
  if ("anyOtherThan" in condition) return Array.isArray(answer) && list.some((value) => !condition.anyOtherThan.includes(value));
  if ("includes" in condition) return list.includes(condition.includes);
  return false;
}

// 관련 답변을 골랐을 때만 나타나는 상세 입력입니다(공유 정의의 *_DETAIL 칸과 같은 조건).
export const detailPrompts: Record<string, { label: string; when: (answer: string | string[] | undefined) => boolean }> = Object.fromEntries(
  definition.fields.filter((field) => field.id.endsWith("_DETAIL") && field.visibleWhen).map((field) => [field.question, { label: field.label, when: (answer: string | string[] | undefined) => holds(field.visibleWhen!, answer) }]),
);

// 환자 질문지의 단계입니다. 긴 유형별 질문은 의미 단위로 나누되 문항 ID와 조건은 그대로 둡니다(T04B 제안, O03 문구 확정 전).
export interface PatientStep { title: string; group: "intro" | "common" | "nail" | "pain" | "photo" | "review"; ids: string[] }
export function patientSteps(nail: boolean, pain: boolean): PatientStep[] {
  return definition.steps
    .filter((step) => step.scope === "all" || step.scope === "common" || (step.scope === "nail" && nail) || (step.scope === "pain" && pain))
    .map((step): PatientStep => ({
      title: step.kind === "intro" ? "안내와 동의" : step.title,
      group: step.kind === "intro" ? "intro" : step.kind === "photo" ? "photo" : step.kind === "review" ? "review" : step.scope === "all" ? "common" : step.scope,
      ids: step.questionIds.filter((id) => id !== "C01"),
    }));
}
export const questionById = Object.fromEntries(Object.values(previewQuestions).flat().map((question) => [question.id, question]));

export function toggleExclusiveChoice(current: string[], option: string): string[] {
  if (current.includes(option)) return current.filter((value) => value !== option);
  if (option === none) return [none];
  return [...current.filter((value) => value !== none), option];
}
