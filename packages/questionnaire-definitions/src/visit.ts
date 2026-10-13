// T08 방문 입력·확인 기준(P43~P45 구현 제안). 임상 판단/진단/점수 경계가 아니라 문서06의 입력 형식입니다.
import { definitionByVersion } from "./index.ts";
import { questionnaireV1 } from "./v1.ts";
import { cleanAnswers, isAnswered, isFieldVisible, validateAnswers } from "./engine.ts";
import type { AnswerValue, ConcernType, QuestionnaireAnswers, QuestionnaireDefinition } from "./types.ts";

export interface VisitField {
  id: string; label: string; scope: "common" | "nail" | "pain"; kind: "text" | "single" | "multiple" | "score" | "integer";
  required: boolean; options?: string[]; optionsFrom?: string; help?: string;
}
const f = (id: string, label: string, kind: VisitField["kind"] = "text", required = false, options?: string[], extra: Partial<VisitField> = {}): VisitField => ({
  id, label, kind, required, scope: id.startsWith("NV") ? "nail" : id.startsWith("PV") ? "pain" : "common", ...(options ? { options } : {}), ...extra,
});
const toes = ["L1", "L2", "L3", "L4", "L5", "R1", "R2", "R3", "R4", "R5"];
export const visitFields: readonly VisitField[] = [
  f("V02", "오늘의 주호소", "text", true), f("V02_GOAL", "대표 목표", "text", true),
  f("V03", "사전 이후 변화", "single", true, ["호전", "동일", "악화", "새 증상", "모름", "미확인"]), f("V03_NOTE", "변화 메모"),
  f("V04", "현재 불편점수", "score", true), f("V06", "생활·업무·운동"),
  f("V07", "주사용 신발 종류·착화", "text", true), f("V07_SIZE", "신발 사이즈(mm)", "integer"), f("V07_PRESSURE", "압박·마모"),
  f("V08", "이전 진료·관리 반응", "text", false, undefined, { help: "환자 전달 정보로 기록합니다." }),
  f("V09_FACT", "현장 관찰 사실"), f("V09_JUDGEMENT", "시술자 판단"),
  f("V10", "오늘 진행 결정", "single", true, ["관리 검토", "추가확인", "의료기관 우선", "보류"]),
  f("V10_REASON", "진행 결정 이유"), f("V10_SAFETY", "안전 안내"),
  f("NV01", "대상 발톱", "multiple", true, toes), f("NV01_REP", "대표 발톱", "single", true, undefined, { optionsFrom: "NV01" }),
  f("NV02", "발톱 현재 통증·압박 점수", "score", true), f("NV02_PRESSURE", "압박 시 점수", "score"), f("NV02_LOCATION", "통증·압박 위치"),
  f("NV03", "발톱 형태", "multiple", true, ["두께 변화", "만곡", "파고듦", "들뜸", "갈라짐", "없음", "모름", "미확인", "해당없음"]), f("NV03_NOTE", "형태 메모"),
  f("NV04", "색·범위·표면 변화", "text", true), f("NV05", "주변조직·피부 관찰", "text", true),
  f("NV06", "진균 검사·진단·시기·반응", "text", true, undefined, { help: "외관만으로 진단을 확정하지 않습니다. 없음·모름·미확인을 구분해 기록하세요." }),
  f("NV07", "신발·발가락·보행·정리 습관·외상", "text", true),
  f("NV08", "관리 적합성 초안", "single", true, ["가능", "조건부", "의료기관 우선", "보류", "미확인"]), f("NV08_REASON", "적합성 초안 근거", "text", true),
  f("NV09", "예정 관리·홈케어 메모", "text", false, undefined, { help: "시술 종류·임상 기준은 미확정입니다. 승인된 관리 기준으로 표시하지 않습니다." }),
  f("NV10", "추후 확인 날짜·주기 또는 미정 사유", "text", true),
  f("PV01", "관심 부위(좌우 포함)", "multiple", true, questionnaireV1.fields.find((field) => field.id === "P01")!.options!.map((option) => option.value)), f("PV01_REP", "대표 부위(좌우 포함)", "single", true, undefined, { optionsFrom: "PV01" }),
  f("PV02_NOW", "현재 통증·불편 점수", "score", true), f("PV02_MAX", "최고 통증·불편 점수", "score", true), f("PV02", "유발 상황·기능 제한", "text", true),
  f("PV03", "아치·뒤꿈치·전족부·발가락·좌우 차이 관찰", "text", true), f("PV04", "피부·압박 흔적과 위치", "text", true),
  f("PV05", "선택 검사", "text", true, undefined, { help: "발목 가동·엄지 기능·균형 관찰 또는 미실시를 기록합니다. 자동 정상 판정은 없습니다." }),
  f("PV06", "보행 관찰", "text", true),
  f("PV07_STATE", "수동 실측 상태", "single", true, ["측정", "미측정", "해당없음"]),
  f("PV07_LEFT_LENGTH", "왼발 길이(mm)", "integer"), f("PV07_LEFT_WIDTH", "왼발 폭(mm)", "integer"),
  f("PV07_RIGHT_LENGTH", "오른발 길이(mm)", "integer"), f("PV07_RIGHT_WIDTH", "오른발 폭(mm)", "integer"), f("PV07_METHOD", "실측 방법 또는 미측정 사유"),
  f("PV08", "신발 내부공간·앞코·발등·뒤꿈치·마모", "text", true),
  f("PV11", "인솔 목적·검토 메모", "text", false, undefined, { help: "유형·설계 기준은 미확정이며 주문·제품 기능은 제공하지 않습니다." }),
  f("PV12", "적응·주의·재평가 계획 또는 미정 사유", "text", true),
];
export const visitFieldVisible = (field: VisitField, types: readonly ConcernType[]): boolean => field.scope === "common" || types.includes(field.scope === "nail" ? "NAIL" : "PAIN_INSOLE");
export interface VisitConfirmation { status: "UNCONFIRMED" | "CONFIRMED"; value?: AnswerValue; reason: string; note: string }
export interface VisitInput {
  completionState: "DRAFT" | "COMPLETE"; confirmedTypes: readonly ConcernType[]; fields: QuestionnaireAnswers;
  additionalAnswers: QuestionnaireAnswers; confirmations: Readonly<Record<string, VisitConfirmation>>;
}
export interface SubmittedAnswers { definitionVersion: string; answers: QuestionnaireAnswers }
export interface VisitSafetyFlag { questionId: string; label: string; values: string[]; reviewStatus: "UNCONFIRMED" | "CONFIRMED"; note: string }
export const visitCautionQuestionIds = ["C05", "C06", "C07", "C08", "C09", "C10", "N02", "P08"];
export const visitCautionExcludedValues = ["없음", "아니오", "외관만"] as const;
const cautionExcluded = new Set<string>(visitCautionExcludedValues);
export const visitNailCautionValues = ["붉음", "붓기", "출혈", "고름·진물"] as const;
const nailCautions = new Set<string>(visitNailCautionValues);
/** 원답 출처는 확인값이 달라도 없애지 않습니다. 정정·확인 상태와 메모를 따로 표시합니다. */
export function deriveSafetyFlags(submission: SubmittedAnswers | null, visit: (Pick<VisitInput, "confirmations"> & Partial<Pick<VisitInput, "additionalAnswers">>) | null): VisitSafetyFlag[] {
  if (!submission) return [];
  const definition = definitionByVersion(submission.definitionVersion);
  if (!definition) return [];
  return visitCautionQuestionIds.flatMap((questionId) => {
    const answer = submission.answers[questionId] ?? visit?.additionalAnswers?.[questionId];
    const confirmed = visit?.confirmations[questionId];
    const confirmedValue = confirmed?.status === "CONFIRMED" ? confirmed.value : undefined;
    const values = [...new Set([answer, confirmedValue].flatMap((v) => Array.isArray(v) ? [...v] : typeof v === "string" ? [v] : []))].filter((v) => !cautionExcluded.has(v) && (questionId !== "N02" || nailCautions.has(v)));
    if (!values.length) return [];
    const confirmation = visit?.confirmations[questionId];
    return [{ questionId, label: definition.questions.find((q) => q.id === questionId)?.label ?? questionId, values,
      reviewStatus: confirmation?.status === "CONFIRMED" ? "CONFIRMED" as const : "UNCONFIRMED" as const, note: confirmation?.note ?? "" }];
  });
}
export const sameVisitValue = (a: unknown, b: unknown): boolean => stableVisitValue(a) === stableVisitValue(b);
export function stableVisitValue(value: unknown): string {
  const normalize = (x: unknown): unknown => Array.isArray(x) ? x.map(normalize).sort((a,b) => JSON.stringify(a).localeCompare(JSON.stringify(b))) : x && typeof x === "object" ? Object.fromEntries(Object.entries(x).sort(([a],[b]) => a.localeCompare(b)).map(([k,v]) => [k,normalize(v)])) : x;
  return JSON.stringify(normalize(value));
}
/** 새로 추가한 유형의 사전질문 칸만 별도 방문 답변을 받을 수 있습니다. */
export function additionalVisitFields(definition: QuestionnaireDefinition, originalTypes: readonly ConcernType[], confirmedTypes: readonly ConcernType[]) {
  const addedScopes = new Set<string>(confirmedTypes.filter((t) => !originalTypes.includes(t)).map((t) => t === "NAIL" ? "nail" : "pain"));
  return definition.fields.filter((field) => addedScopes.has(definition.questions.find((q) => q.id === field.question)?.scope ?? "common"));
}
export function validateVisitPayload(payload: VisitInput, submission: SubmittedAnswers): { valid: boolean; fieldErrors: Record<string,string> } {
  const fieldErrors: Record<string,string> = {};
  const error = (id: string, text = "입력 형식과 허용값을 확인해 주세요.") => { fieldErrors[id] = text; };
  const definition = definitionByVersion(submission.definitionVersion);
  if (!definition) return { valid: false, fieldErrors: { definitionVersion: "이 질문지 버전은 확인할 수 없습니다." } };
  const originalTypes = (submission.answers.C01 ?? []) as readonly ConcernType[];
  if (!originalTypes.every((t) => payload.confirmedTypes.includes(t))) error("confirmedTypes", "환자가 선택한 유형은 해제할 수 없습니다.");
  const complete = payload.completionState === "COMPLETE";
  for (const [key, value] of Object.entries(payload.fields)) {
    const field = visitFields.find((f) => f.id === key);
    if (!field || !visitFieldVisible(field, payload.confirmedTypes)) { error(`fields.${key}`); continue; }
    const kindValid = field.kind === "multiple" ? Array.isArray(value) : field.kind === "integer" || field.kind === "score" ? typeof value === "number" : typeof value === "string";
    if (!kindValid) { error(`fields.${key}`); continue; }
    if (!isAnswered(value)) continue;
    const options = field.optionsFrom ? payload.fields[field.optionsFrom] : field.options;
    if (field.kind === "text" && (typeof value !== "string" || value.length > 2000)) error(`fields.${key}`);
    if ((field.kind === "score" || field.kind === "integer") && (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > (field.kind === "score" ? 10 : 1000))) error(`fields.${key}`);
    if (field.kind === "single" && (typeof value !== "string" || !Array.isArray(options) || !options.includes(value))) error(`fields.${key}`);
    if (field.kind === "multiple" && (!Array.isArray(value) || new Set(value).size !== value.length || value.some((v) => !field.options?.includes(v)) || (value.length > 1 && value.some((v) => ["없음","모름","미확인","해당없음"].includes(v))))) error(`fields.${key}`);
  }
  if (complete) for (const field of visitFields) if (field.required && visitFieldVisible(field, payload.confirmedTypes) && !isAnswered(payload.fields[field.id])) error(`fields.${field.id}`, "확인 완료 전에 입력해 주세요.");
  if (["의료기관 우선","보류"].includes(String(payload.fields.V10)) && complete) for (const id of ["V10_REASON","V10_SAFETY"]) if (!isAnswered(payload.fields[id])) error(`fields.${id}`, "이유와 안전 안내를 기록해 주세요.");
  const measured = payload.fields.PV07_STATE === "측정";
  for (const id of ["PV07_LEFT_LENGTH","PV07_LEFT_WIDTH","PV07_RIGHT_LENGTH","PV07_RIGHT_WIDTH"]) {
    if (!measured && isAnswered(payload.fields[id])) error(`fields.${id}`, "미측정 값은 측정값으로 저장할 수 없습니다.");
    if (measured && complete && !isAnswered(payload.fields[id])) error(`fields.${id}`, "좌우 실측값을 기록해 주세요.");
  }
  if (measured && complete && !isAnswered(payload.fields.PV07_METHOD)) error("fields.PV07_METHOD", "측정 방법을 기록해 주세요.");
  const flagIds = new Set(deriveSafetyFlags(submission,payload).map((f) => f.questionId));
  const confirmationSource: QuestionnaireAnswers = { ...submission.answers, C01: [...payload.confirmedTypes], ...payload.additionalAnswers };
  const effective: Record<string, AnswerValue> = { ...confirmationSource };
  for (const [id, confirmation] of Object.entries(payload.confirmations)) if (confirmation.status === "CONFIRMED" && confirmation.value !== undefined) effective[id] = confirmation.value;
  const effectiveCheck = validateAnswers(definition, cleanAnswers(definition,effective));
  for (const [id, confirmation] of Object.entries(payload.confirmations)) {
    const field = definition.fields.find((f) => f.id === id);
    if (id === "C01" || !field || !isFieldVisible(definition,field,effective)) { error(`confirmations.${id}`); continue; }
    if (confirmation.status === "UNCONFIRMED") { if (confirmation.value !== undefined) error(`confirmations.${id}`, "미확인 항목에는 확인값을 저장하지 않습니다."); continue; }
    const toggleValue = field.kind === "toggle" && typeof confirmation.value === "boolean";
    if (!toggleValue && !isAnswered(confirmation.value)) { error(`confirmations.${id}`, "확인값을 기록해 주세요."); continue; }
    if (!effectiveCheck.ok && effectiveCheck.fieldErrors[id]) error(`confirmations.${id}`);
    if (field.kind === "toggle" && !toggleValue) error(`confirmations.${id}`);
    if (!sameVisitValue(confirmation.value,confirmationSource[id]) && !confirmation.reason.trim()) error(`confirmations.${id}.reason`, "정정 이유를 기록해 주세요.");
    if (flagIds.has(id) && !confirmation.note.trim()) error(`confirmations.${id}.note`, "주의 항목의 확인 메모를 기록해 주세요.");
  }
  // 여러 정정값을 함께 적용해 대표 부위·조건부 항목의 모순을 막습니다. 사라진 원답은 보존하되 유효 확인값에서만 제외합니다.
  if (!effectiveCheck.ok) for (const [id,message] of Object.entries(effectiveCheck.fieldErrors)) {
    const field = definition.fields.find((f) => f.id === id);
    const wasVisible = field && isFieldVisible(definition,field,confirmationSource);
    const touched = field && (field.optionsFrom && payload.confirmations[field.optionsFrom]?.status === "CONFIRMED"
      || field.visibleWhen && payload.confirmations[field.visibleWhen.field]?.status === "CONFIRMED");
    if (touched && (complete || isAnswered(effective[id]) || wasVisible)) error(`confirmations.${id}`, message);
  }
  if (complete) for (const id of flagIds) if (payload.confirmations[id]?.status !== "CONFIRMED") error(`confirmations.${id}`, "주의 항목을 확인해 주세요.");
  const additionalFields = additionalVisitFields(definition,originalTypes,payload.confirmedTypes);
  const additionalIds = new Set(additionalFields.map((f) => f.id));
  for (const [id,value] of Object.entries(payload.additionalAnswers)) {
    const field = additionalFields.find(f=>f.id===id);
    if (!additionalIds.has(id) || !field) { error(`additionalAnswers.${id}`, "추가 유형의 문항만 별도로 기록할 수 있습니다."); continue; }
    const shapeValid = field.kind === "toggle" ? typeof value === "boolean" : field.kind === "score" || field.kind === "integer" ? typeof value === "number" : field.kind === "multiple" || field.kind === "concernTypes" ? Array.isArray(value) : typeof value === "string";
    if (!shapeValid) error(`additionalAnswers.${id}`);
  }
  const combined = { ...submission.answers, C01: [...payload.confirmedTypes], ...payload.additionalAnswers };
  const validation = validateAnswers(definition,combined);
  for (const field of additionalFields) if (!validation.ok && validation.fieldErrors[field.id] && (complete || isAnswered(payload.additionalAnswers[field.id]))) error(`additionalAnswers.${field.id}`, validation.fieldErrors[field.id]);
  return { valid: Object.keys(fieldErrors).length === 0, fieldErrors };
}
