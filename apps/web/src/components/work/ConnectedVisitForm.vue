<script setup lang="ts">
import { computed, ref, watch } from "vue";
import type { ConsultationSubmission, VisitPayload, WorkStepSummary } from "@outfoot/contracts";
import { concernTypesOf, deriveSafetyFlags, definitionByVersion, isFieldVisible, visitFields, visitFieldVisible, type AnswerValue, type QuestionnaireDefinition, type QuestionnaireField, type VisitConfirmation } from "@outfoot/questionnaire-definitions";
import WorkFieldInput from "./WorkFieldInput.vue";
import ConfirmationItem from "./ConfirmationItem.vue";
import CaptureSummaryCard from "./CaptureSummaryCard.vue";
import { visitSections, sectionOf } from "./visitLayout";
import { errorAnchor, errorLabel } from "./visitErrors";
import UiNotice from "../ui/UiNotice.vue";
import { concernText } from "../patients/patientFormat";

const props = defineProps<{ draft: VisitPayload; submission: ConsultationSubmission; disabled: boolean; errors: Readonly<Record<string, string>>; cautionIds: readonly string[]; mediaPath?: string; consultationId?: string; resetKey: number; capture?: WorkStepSummary["capture"]; captureLoading?: boolean }>();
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
const confirmationFields = computed(() => (definition.value?.fields.filter((field) => field.id !== "C01" && isFieldVisible(definition.value!, field, effectiveAnswers.value)) ?? []).sort((a, b) => Number(draftCautions.value.includes(b.question)) - Number(draftCautions.value.includes(a.question))));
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
const visibleFields = computed(() => visitDefinition.value.fields.filter(field => visitFieldVisible(visitFields.find(item => item.id === field.id)!, props.draft.confirmedTypes) && (!/^PV07_(LEFT|RIGHT)_/.test(field.id) || props.draft.fields.PV07_STATE === "측정")));
const scopes = [{ key: "common", label: "공통" }, { key: "nail", label: "발톱" }, { key: "pain", label: "통증·인솔" }] as const;
const groups = computed(() => visitSections.map(section => {
  const fields = visibleFields.value.filter(field => sectionOf(field.id) === section.key);
  return { ...section, primaryFields: fields.filter(field => (section.primary as readonly string[]).includes(field.id)),
    rest: scopes.map(scope => ({ ...scope, fields: fields.filter(field => !(section.primary as readonly string[]).includes(field.id) && visitFields.find(item => item.id === field.id)?.scope === scope.key) })).filter(scope => scope.fields.length) };
}));
const formRoot = ref<HTMLElement | null>(null);
// 조건부 필드·정정 모드가 실제 렌더된 뒤에만 오류 링크를 만듭니다.
// 매핑 가능한 키라도 현재 입력이 없으면 메시지만 남깁니다.
const availableAnchors = ref<Record<string, string>>({});
watch([formRoot, () => props.errors, () => props.draft, () => props.resetKey, () => props.submission], () => {
  const anchors: Record<string, string> = {};
  for (const key of Object.keys(props.errors)) {
    const anchor = errorAnchor(key);
    if (anchor && formRoot.value?.querySelector(`#${anchor}`)) anchors[key] = anchor;
  }
  availableAnchors.value = anchors;
}, { immediate: true, flush: "post" });
function focusAnchor(anchor: string): void {
  const target = formRoot.value?.querySelector<HTMLElement>(`#${anchor}`);
  if (!target) return;
  let parent = target.parentElement;
  while (parent) { if (parent instanceof HTMLDetailsElement) parent.open = true; parent = parent.parentElement; }
  if (!target.matches("input,select,textarea,button,a[href]")) target.tabIndex = -1;
  target.focus(); target.scrollIntoView?.({ block: "nearest" });
}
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
function setConfirmationItem(id: string, item: VisitConfirmation): void {
  changeDraft(next => {
    // 편집기의 inputConfirmations와 키 순서를 맞춰 같은 값으로 돌아오면 dirty도 해제합니다.
    next.confirmations[id] = {
      status: item.status,
      ...(item.status === "CONFIRMED" && item.value !== undefined ? { value: Array.isArray(item.value) ? [...item.value] : item.value as string | number | boolean } : {}),
      reason: item.reason,
      note: item.note,
    };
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
  <div ref="formRoot" class="page-stack">
    <div v-if="Object.keys(errors).length" class="surface-card work-error-summary" tabindex="-1"><strong>입력 확인</strong><ul><li v-for="(error, key) in errors" :key="key"><a v-if="availableAnchors[key]" :href="`#${availableAnchors[key]}`" @click.prevent="focusAnchor(availableAnchors[key]!)">{{ errorLabel(String(key), definition) }}</a><span v-else>{{ errorLabel(String(key), definition) }}</span> · {{ error }}</li></ul></div>
    <UiNotice v-if="!definition" title="제출 당시 정의를 찾을 수 없어 입력할 수 없습니다" tone="warning">질문지 버전 {{ submission.definitionVersion }}을 지원하는 앱에서 확인해 주세요. 원답의 문항 의미를 확인할 수 없어 원답 해석과 방문 입력을 표시하지 않습니다.</UiNotice>
    <div v-else class="visit-form page-stack">
      <fieldset class="surface-card form-stack visit-fields" :disabled="disabled" aria-labelledby="visit-types-title">
        <h2 id="visit-types-title">상담 유형 확인</h2>
        <p>환자 원선택: {{ concernText(selectedTypes) }}</p>
        <p class="field-help">환자 선택은 해제할 수 없습니다. 추가 유형의 질문은 방문에서 별도로 기록하고 원답에 합치지 않습니다.</p>
        <div class="choice-grid"><label v-for="type in (['NAIL', 'PAIN_INSOLE'] as const)" :key="type" class="checkbox-row"><input type="checkbox" :value="type" :checked="draft.confirmedTypes.includes(type)" :disabled="disabled || selectedTypes.includes(type)" @change="toggleType(type)"> {{ type === 'NAIL' ? '발톱' : '통증·인솔' }}</label></div>
        <p v-if="errors.confirmedTypes" class="field-error">{{ errors.confirmedTypes }}</p>
      </fieldset>
      <fieldset v-if="definition && additionalFields.length" class="surface-card form-stack visit-fields" :disabled="disabled" aria-labelledby="additional-title">
        <h2 id="additional-title">추가 유형의 방문 질문</h2>
        <p class="field-help">제출 당시 질문지 정의 {{ submission.definitionVersion }}의 추가 분기만 표시합니다.</p>
        <WorkFieldInput v-for="field in additionalFields" :key="field.id" :field="field" :definition="definition" :answers="combinedAnswers" :value="draft.additionalAnswers[field.id]" prefix="additional" :disabled="disabled" :error="errors[`additionalAnswers.${field.id}`]" @change="setAnswer('additionalAnswers', field.id, $event)" />
      </fieldset>
      <section v-for="group in groups" :id="group.key === 'safety' ? 'visit-safety' : `visit-${group.key}`" :key="group.key" class="surface-card form-stack visit-section" :aria-labelledby="`visit-section-${group.key}`">
        <h2 :id="`visit-section-${group.key}`">{{ group.title }}</h2>
        <fieldset class="form-stack visit-fields visit-fields--group" :disabled="disabled" :aria-labelledby="`visit-section-${group.key}`">
          <template v-if="group.key === 'today'"><p class="readonly-answer"><strong>환자 주호소 원문</strong><br>{{ submission.answers.C02 ?? '미응답' }}</p><p>사전 불편점수: {{ submission.answers.C04 ?? '미응답' }} / 10</p></template>
          <template v-if="group.key === 'safety'">
            <p class="field-help">원답과 다른 확인값에는 정정 이유를 기록합니다. 주의신호를 확인하면 메모도 남깁니다. 항목별 확인자·확인시각은 서버가 기록하고 변경 없는 확인은 유지합니다. 개정 저장자는 별도로 표시합니다.</p>
            <ConfirmationItem v-for="field in confirmationFields" :key="field.id" :field="field" :definition="definition" :answers="effectiveAnswers" :original="combinedAnswers[field.id]" :value="draft.confirmations[field.id]" :note-required="draftCautions.includes(field.id)" :caution-source="draftCautions.includes(field.question)" :reset-key="resetKey" :errors="errors" :disabled="disabled" :source-label="sourceLabel(field)" @update="setConfirmationItem(field.id, $event)" />
          </template>
          <div v-if="group.primaryFields.length" class="field-grid">
            <div v-for="field in group.primaryFields" :key="field.id" class="form-stack">
              <WorkFieldInput :field="field" :definition="visitDefinition" :answers="visitAnswers" :value="draft.fields[field.id]" prefix="visit" :disabled="disabled" :error="fieldError(field.id)" @change="setAnswer('fields', field.id, $event)" />
              <p v-if="visitFields.find(item => item.id === field.id)?.help" class="field-help">{{ visitFields.find(item => item.id === field.id)?.help }}</p>
            </div>
          </div>
          <details v-for="scope in group.rest" :key="scope.key" class="reference-box visit-rest">
            <summary>나머지 {{ scope.label }} 항목 {{ scope.fields.length }}</summary>
            <div class="field-grid">
              <div v-for="field in scope.fields" :key="field.id" class="form-stack">
                <WorkFieldInput :field="field" :definition="visitDefinition" :answers="visitAnswers" :value="draft.fields[field.id]" prefix="visit" :disabled="disabled" :error="fieldError(field.id)" @change="setAnswer('fields', field.id, $event)" />
                <p v-if="visitFields.find(item => item.id === field.id)?.help" class="field-help">{{ visitFields.find(item => item.id === field.id)?.help }}</p>
              </div>
            </div>
          </details>
        </fieldset>
        <!-- 촬영 주소 안내는 방문 입력 잠금과 별개입니다. 실제 촬영 권한은 파일 API에서 확인합니다. -->
        <CaptureSummaryCard v-if="group.key === 'observe'" :capture="capture ?? null" :loading="captureLoading ?? false" :media-path="mediaPath" :consultation-id="consultationId" />
      </section>
      <p class="field-help">입력 항목·선택지·주의 후보는 구현 제안입니다. 의료 진단이나 정상 판정이 아닙니다. 일반 케어 확정과 분석 기준은 아직 정해지지 않았습니다.</p>
    </div>
  </div>
</template>

<style scoped>
.readonly-answer { white-space: pre-wrap; overflow-wrap: anywhere; }
.visit-fields { min-width: 0; margin: 0; }
.visit-fields--group { border: 0; padding: 0; }

</style>
