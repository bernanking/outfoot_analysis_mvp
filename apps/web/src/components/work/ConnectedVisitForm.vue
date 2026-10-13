<script setup lang="ts">
import { computed } from "vue";
import { RouterLink } from "vue-router";
import type { ConsultationSubmission, VisitPayload } from "@outfoot/contracts";
import { answerText, concernTypesOf, deriveSafetyFlags, definitionByVersion, isFieldVisible, visitFields, visitFieldVisible, type AnswerValue, type QuestionnaireDefinition, type QuestionnaireField } from "@outfoot/questionnaire-definitions";
import WorkFieldInput from "./WorkFieldInput.vue";
import UiNotice from "../ui/UiNotice.vue";
import { concernText } from "../patients/patientFormat";

const props = defineProps<{ draft: VisitPayload; submission: ConsultationSubmission; disabled: boolean; errors: Readonly<Record<string, string>>; cautionIds: readonly string[]; mediaPath?: string }>();
// 초안은 이 화면의 부모가 소유합니다. 브라우저 저장소·합성 시안 스토어에 쓰지 않습니다.
const emit = defineEmits<{ "update:draft": [value: VisitPayload] }>();
const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const definition = computed(() => definitionByVersion(props.submission.definitionVersion));
const selectedTypes = computed(() => definition.value ? concernTypesOf(props.submission.answers) : []);
const combinedAnswers = computed<Record<string, AnswerValue>>(() => ({ ...props.submission.answers, ...props.draft.additionalAnswers, C01: props.draft.confirmedTypes }));
function effectiveFor(draft: VisitPayload): Record<string, AnswerValue> {
  const result: Record<string, AnswerValue> = { ...props.submission.answers, ...draft.additionalAnswers, C01: draft.confirmedTypes };
  for (const [id, item] of Object.entries(draft.confirmations)) if (item.status === "CONFIRMED" && item.value !== undefined) result[id] = item.value;
  return result;
}
const effectiveAnswers = computed(() => effectiveFor(props.draft));
const confirmationFields = computed(() => definition.value?.fields.filter((field) => field.id !== "C01" && isFieldVisible(definition.value!, field, effectiveAnswers.value)) ?? []);
const draftCautions = computed(() => deriveSafetyFlags(props.submission, props.draft).map(flag => flag.questionId));
const additionalFields = computed(() => definition.value?.fields.filter((field) => {
  const scope = definition.value!.questions.find((question) => question.id === field.question)?.scope;
  const type = scope === "nail" ? "NAIL" : scope === "pain" ? "PAIN_INSOLE" : null;
  return type && !selectedTypes.value.includes(type) && isFieldVisible(definition.value!, field, combinedAnswers.value);
}) ?? []);
const visitDefinition = computed<QuestionnaireDefinition>(() => ({
  version: "visit-ui", status: "DRAFT_REVIEW_REQUIRED", steps: [],
  questions: visitFields.map((field) => ({ id: field.id, scope: field.scope, label: field.label, required: field.required })),
  fields: visitFields.map((field): QuestionnaireField => ({ ...field, question: field.id, options: field.options?.map((value) => ({ value, label: value, exclusive: ["없음", "모름", "미확인", "미측정", "해당없음"].includes(value) })), maxLength: field.kind === "text" ? 2000 : undefined, min: field.kind === "integer" || field.kind === "score" ? 0 : undefined, max: field.kind === "score" ? 10 : field.kind === "integer" ? 1000 : undefined })),
}));
const groups = computed(() => ([{ scope: "common", title: "공통 방문 정보 · V01~V10" }, { scope: "nail", title: "발톱 방문 정보 · NV01~NV10" }, { scope: "pain", title: "통증·인솔 방문 정보 · PV01~PV12" }]).map((group) => ({
  ...group, fields: visitDefinition.value.fields.filter((field) => visitFields.find((item) => item.id === field.id)?.scope === group.scope && visitFieldVisible(visitFields.find((item) => item.id === field.id)!, props.draft.confirmedTypes) && (!/^PV07_(LEFT|RIGHT)_/.test(field.id) || props.draft.fields.PV07_STATE === "측정")),
})).filter((group) => group.fields.length));
const visitAnswers = computed(() => ({ ...props.draft.fields, C01: props.draft.confirmedTypes }));
function changeDraft(change: (next: VisitPayload) => void): void {
  if (props.disabled) return;
  const next = clone(props.draft);
  change(next);
  emit("update:draft", next);
}
function pruneHidden(next: VisitPayload): void {
  if (!definition.value) return;
  const raw = { ...props.submission.answers, ...next.additionalAnswers, C01: next.confirmedTypes };
  for (const field of definition.value.fields) if (!isFieldVisible(definition.value, field, raw)) delete next.additionalAnswers[field.id];
  const effective = effectiveFor(next);
  for (const field of definition.value.fields) if (!isFieldVisible(definition.value, field, effective)) delete next.confirmations[field.id];
}
function setAnswer(kind: "fields" | "additionalAnswers", id: string, value: AnswerValue | undefined): void {
  changeDraft(next => {
    const target = next[kind];
    if (value === undefined || value === "" || value === false || Array.isArray(value) && value.length === 0) delete target[id];
    else target[id] = Array.isArray(value) ? [...value] : value as string | number | boolean;
    if (id === "PV07_STATE" && value !== "측정") for (const key of Object.keys(target)) if (/^PV07_(LEFT|RIGHT)_/.test(key)) delete target[key];
    for (const field of visitFields) if (field.optionsFrom === id && (!Array.isArray(value) || !value.includes(String(target[field.id])))) delete target[field.id];
    if (kind === "additionalAnswers") pruneHidden(next);
  });
}
function toggleType(type: "NAIL" | "PAIN_INSOLE"): void {
  if (selectedTypes.value.includes(type)) return;
  changeDraft(next => {
    next.confirmedTypes = (["NAIL", "PAIN_INSOLE"] as const).filter(item => item === type ? !next.confirmedTypes.includes(item) : next.confirmedTypes.includes(item));
    for (const field of visitFields) if (!visitFieldVisible(field, next.confirmedTypes)) delete next.fields[field.id];
    pruneHidden(next);
  });
}
function setConfirmation(id: string, key: "status" | "value" | "reason" | "note", value: AnswerValue | undefined): void {
  changeDraft(next => {
    const current = next.confirmations[id] ?? { status: "UNCONFIRMED", reason: "", note: "" };
    if (key === "status") {
      current.status = value === "CONFIRMED" ? "CONFIRMED" : "UNCONFIRMED";
      if (current.status === "CONFIRMED" && current.value === undefined && combinedAnswers.value[id] !== undefined) current.value = clone(combinedAnswers.value[id]) as VisitPayload["fields"][string];
      if (current.status === "UNCONFIRMED") delete current.value;
    } else if (key === "value") {
      if (value === undefined) delete current.value;
      else current.value = Array.isArray(value) ? [...value] : value as string | number | boolean;
    } else current[key] = String(value ?? "");
    next.confirmations[id] = current;
    pruneHidden(next);
  });
}
function sourceLabel(field: QuestionnaireField): string {
  const scope = definition.value?.questions.find(question => question.id === field.question)?.scope;
  const type = scope === "nail" ? "NAIL" : scope === "pain" ? "PAIN_INSOLE" : null;
  if (type && !selectedTypes.value.includes(type)) return "추가 유형의 방문 답변";
  return props.submission.answers[field.id] === undefined ? "환자 원답(미응답)" : "환자 원답";
}
function fieldError(id: string): string | undefined { return props.errors[`fields.${id}`] ?? props.errors[id]; }
</script>

<template>
  <UiNotice v-if="!definition" title="제출 당시 정의를 찾을 수 없어 입력할 수 없습니다" tone="warning">질문지 버전 {{ submission.definitionVersion }}을 지원하는 앱에서 확인해 주세요. 원답의 문항 의미를 확인할 수 없어 원답 해석과 방문 입력을 표시하지 않습니다.</UiNotice>
  <fieldset v-else class="visit-form page-stack" :disabled="disabled">
    <section class="surface-card form-stack" aria-labelledby="visit-types-title">
      <h2 id="visit-types-title">상담 유형 확인</h2>
      <p>환자 원선택: {{ concernText(selectedTypes) }}</p>
      <p class="field-help">환자 선택은 해제할 수 없습니다. 추가 유형의 질문은 방문에서 별도로 기록하고 원답에 합치지 않습니다.</p>
      <div class="choice-grid"><label v-for="type in (['NAIL', 'PAIN_INSOLE'] as const)" :key="type" class="checkbox-row"><input type="checkbox" :value="type" :checked="draft.confirmedTypes.includes(type)" :disabled="disabled || selectedTypes.includes(type)" @change="toggleType(type)"> {{ type === 'NAIL' ? '발톱' : '통증·인솔' }}</label></div>
      <p v-if="errors.confirmedTypes" class="field-error">{{ errors.confirmedTypes }}</p>
    </section>
    <section v-if="definition && additionalFields.length" class="surface-card form-stack" aria-labelledby="additional-title">
      <h2 id="additional-title">추가 유형의 방문 질문</h2>
      <p class="field-help">제출 당시 질문지 정의 {{ submission.definitionVersion }}의 추가 분기만 표시합니다.</p>
      <WorkFieldInput v-for="field in additionalFields" :key="field.id" :field="field" :definition="definition" :answers="combinedAnswers" :value="draft.additionalAnswers[field.id]" prefix="additional" :disabled="disabled" :error="errors[`additionalAnswers.${field.id}`]" @change="setAnswer('additionalAnswers', field.id, $event)" />
    </section>
    <section v-for="group in groups" :key="group.scope" class="surface-card form-stack">
      <h2>{{ group.title }}</h2>
      <template v-if="group.scope === 'common'"><p class="readonly-answer"><strong>V01 · 환자 주호소 원문</strong><br>{{ submission.answers.C02 ?? '미응답' }}</p><p>사전 불편점수: {{ submission.answers.C04 ?? '미응답' }} / 10</p></template>
      <div class="field-grid">
        <div v-for="field in group.fields" :key="field.id" class="form-stack">
          <WorkFieldInput :field="field" :definition="visitDefinition" :answers="visitAnswers" :value="draft.fields[field.id]" prefix="visit" :disabled="disabled" :error="fieldError(field.id)" @change="setAnswer('fields', field.id, $event)" />
          <p v-if="visitFields.find(item => item.id === field.id)?.help" class="field-help">{{ visitFields.find(item => item.id === field.id)?.help }}</p>
        </div>
      </div>
    </section>
    <section v-if="definition" id="visit-safety" class="surface-card form-stack" aria-labelledby="confirmations-title">
      <h2 id="confirmations-title">V05 · 원답 확인·정정</h2>
      <p class="field-help">원답과 다른 확인값에는 정정 이유를 기록합니다. 주의신호를 확인하면 메모도 남깁니다. 항목별 확인자·확인시각은 서버가 기록하고 변경 없는 확인은 유지합니다. 개정 저장자는 별도로 표시합니다.</p>
      <details v-for="field in confirmationFields" :id="`confirmation-${field.id}`" :key="field.id" :open="draftCautions.includes(field.question) || !!draft.confirmations[field.id]" class="reference-box">
        <summary>{{ field.id }} · {{ field.label }} · {{ draft.confirmations[field.id]?.status === 'CONFIRMED' ? '확인됨(입력값)' : '미확인' }}{{ draftCautions.includes(field.question) ? ' · 주의신호 출처' : '' }}</summary>
        <div class="confirmation-grid">
          <p class="readonly-answer"><strong>{{ sourceLabel(field) }}</strong><br>{{ answerText(definition, field, combinedAnswers) ?? '미응답' }}</p>
          <div class="form-stack">
            <label class="stacked-label" :for="`confirm-status-${field.id}`">확인 상태<select :id="`confirm-status-${field.id}`" :value="draft.confirmations[field.id]?.status ?? 'UNCONFIRMED'" @change="setConfirmation(field.id, 'status', ($event.target as HTMLSelectElement).value)"><option value="UNCONFIRMED">미확인</option><option value="CONFIRMED">확인됨</option></select></label>
            <WorkFieldInput :field="field" :definition="definition" :answers="effectiveAnswers" :value="draft.confirmations[field.id]?.value" prefix="confirmed" :disabled="disabled || draft.confirmations[field.id]?.status !== 'CONFIRMED'" :error="errors[`confirmations.${field.id}.value`]" @change="setConfirmation(field.id, 'value', $event)" />
            <label class="stacked-label" :for="`confirm-reason-${field.id}`">정정 이유<input :id="`confirm-reason-${field.id}`" :value="draft.confirmations[field.id]?.reason ?? ''" maxlength="1000" @input="setConfirmation(field.id, 'reason', ($event.target as HTMLInputElement).value)"></label>
            <label class="stacked-label" :for="`confirm-note-${field.id}`">확인 메모<textarea :id="`confirm-note-${field.id}`" :value="draft.confirmations[field.id]?.note ?? ''" maxlength="1000" @input="setConfirmation(field.id, 'note', ($event.target as HTMLTextAreaElement).value)" /></label>
            <p v-for="(error, key) in Object.fromEntries(Object.entries(errors).filter(([key]) => key === `confirmations.${field.id}` || key.startsWith(`confirmations.${field.id}.`)))" :key="key" class="field-error">{{ error }}</p>
          </div>
        </div>
      </details>
    </section>
    <UiNotice v-if="draft.confirmedTypes.includes('PAIN_INSOLE')" title="PV09 · 발도장 상태 / PV10 · 분석 결과·보완"><RouterLink v-if="mediaPath" class="text-link" :to="mediaPath">사진·발도장 관리에서 좌우 파일과 촬영 불가 사유 확인</RouterLink><p>분석 원본·보완은 이후 단계 연결 예정입니다. 파일 등록으로 자동 측정값이나 분석 결과를 만들지 않습니다.</p></UiNotice>
    <p class="field-help">입력 항목·선택지·주의 후보는 구현 제안입니다. 의료 진단이나 정상 판정이 아닙니다. 일반 케어 확정과 분석 기준은 O04·O05 결정 전입니다.</p>
  </fieldset>
</template>

<style scoped>
.confirmation-grid { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 1rem; padding-top: 1rem; }
.readonly-answer { white-space: pre-wrap; overflow-wrap: anywhere; }
@media (max-width: 767px) { .confirmation-grid { grid-template-columns: minmax(0, 1fr); } }
</style>
