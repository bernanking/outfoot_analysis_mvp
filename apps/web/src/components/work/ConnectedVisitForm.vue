<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue";
import type { ConsultationSubmission, VisitPayload } from "@outfoot/contracts";
import { answerText, concernTypesOf, deriveSafetyFlags, definitionByVersion, isFieldVisible, visitFields, visitFieldVisible, type AnswerValue, type QuestionnaireDefinition, type QuestionnaireField } from "@outfoot/questionnaire-definitions";
import WorkFieldInput from "./WorkFieldInput.vue";
import VisitAnswerList from "./VisitAnswerList.vue";
import MediaPanel from "../media/MediaPanel.vue";
import { visitSections, visitLabels } from "./visitLayout";
import { errorAnchor, errorLabel } from "./visitErrors";
import UiNotice from "../ui/UiNotice.vue";
import { concernText } from "../patients/patientFormat";

const props = defineProps<{ draft: VisitPayload; submission: ConsultationSubmission; disabled: boolean; errors: Readonly<Record<string, string>>; consultationId?: string }>();
// 초안은 이 화면의 부모가 소유합니다. 브라우저 저장소·합성 시안 스토어에 쓰지 않습니다.
const emit = defineEmits<{ "update:draft": [value: VisitPayload]; photosChanged: []; photoBusy: [busy: boolean] }>();
const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const definition = computed(() => definitionByVersion(props.submission.definitionVersion));
const selectedTypes = computed(() => definition.value ? concernTypesOf(props.submission.answers) : []);
const additionalTypes = computed(() => (["NAIL", "PAIN_INSOLE"] as const).filter(type => !selectedTypes.value.includes(type)));
const regionalCautions = computed(() => new Set<string>(deriveSafetyFlags(props.submission, null)
  .map(flag => flag.questionId).filter(id => id === "N02" || id === "P08")));
const submittedRows = computed(() => {
  const schema = definition.value;
  if (!schema) return [];
  const answers = props.submission.answers;
  const scopes = new Map(schema.questions.map(question => [question.id, question.scope]));
  return schema.fields.flatMap(field => {
    const scope = scopes.get(field.question);
    if (!scope || !isFieldVisible(schema, field, answers)) return [];
    const value = answers[field.id];
    const text = value === false ? "아니오" : answerText(schema, field, answers);
    if (!text) return [];
    return [{
      id: field.id,
      question: field.question,
      scope,
      label: field.label,
      text: field.kind === "score" && field.max !== undefined ? `${text} / ${field.max}` : text,
    }];
  });
});
const visitDefinition = computed<QuestionnaireDefinition>(() => ({
  version: "visit-ui", status: "DRAFT_REVIEW_REQUIRED", steps: [],
  questions: visitFields.map((field) => ({ id: field.id, scope: field.scope, label: field.label, required: field.required })),
  fields: visitFields.map((field): QuestionnaireField => ({ ...field, question: field.id, label: visitLabels[field.id] ?? field.label, options: field.options?.map((value) => ({ value, label: value, exclusive: ["없음", "모름", "미확인", "미측정", "해당없음"].includes(value) })), maxLength: field.kind === "text" ? 2000 : undefined, min: field.kind === "integer" || field.kind === "score" ? 0 : undefined, max: field.kind === "score" ? 10 : field.kind === "integer" ? 1000 : undefined })),
}));
const visibleFields = computed(() => visitDefinition.value.fields.filter(field => visitFieldVisible(visitFields.find(item => item.id === field.id)!, props.draft.confirmedTypes) && (!/^PV07_(LEFT|RIGHT)_/.test(field.id) || props.draft.fields.PV07_STATE === "측정")));
function conditionallyRequired(id: string): boolean {
  if (["V10_REASON", "V10_SAFETY"].includes(id)) return ["의료기관 우선", "보류"].includes(String(props.draft.fields.V10));
  return id.startsWith("PV07_") && id !== "PV07_STATE" && props.draft.fields.PV07_STATE === "측정";
}
const groups = computed(() => visitSections.map(section => {
  const blocks = section.blocks.map(block => {
    const sources = submittedRows.value.filter(row => block.questions.includes(row.question)
      || (block.key === "health" && regionalCautions.value.has(row.question)))
      .map(row => ({ ...row, anchor: block.questions.includes(row.question) ? `confirmation-${row.id}` : undefined }));
    const inputs = block.fields.flatMap(id => {
      const field = visibleFields.value.find(item => item.id === id);
      if (!field) return [];
      const required = field.required || conditionallyRequired(id);
      return [{ ...field, required }];
    });
    return { ...block, sources, inputs };
  });
  return {
    ...section,
    answers: blocks.flatMap(block => block.sources),
    blocks: blocks.filter(block => block.inputs.length || (block.key === "types" && (additionalTypes.value.length || props.errors.confirmedTypes))),
  };
}));
const hasSubmittedPhotos = computed(() => !!props.consultationId && !!props.submission.mediaIds?.length);
const formRoot = ref<HTMLElement | null>(null);
const activeSection = ref("today");
const visitPhotosOpened = ref(false);
watch(activeSection, section => { if (section === "observe") visitPhotosOpened.value = true; }, { flush: "sync" });
watch([() => props.submission.id, () => props.consultationId], () => {
  activeSection.value = "today";
  visitPhotosOpened.value = false;
  emit("photoBusy", false);
});

function moveTab(event: KeyboardEvent, index: number): void {
  const last = groups.value.length - 1;
  let next: number;
  switch (event.key) {
    case "ArrowLeft": next = index === 0 ? last : index - 1; break;
    case "ArrowRight": next = index === last ? 0 : index + 1; break;
    case "Home": next = 0; break;
    case "End": next = last; break;
    default: return;
  }
  event.preventDefault();
  activeSection.value = groups.value[next]!.key;
  formRoot.value?.querySelector<HTMLButtonElement>(`#visit-tab-${activeSection.value}`)?.focus();
}

// 현재 화면에 있는 입력에만 오류 링크를 연결합니다.
const availableAnchors = ref<Record<string, string>>({});
watch([formRoot, () => props.errors, () => props.draft, () => props.submission], () => {
  const anchors: Record<string, string> = {};
  for (const key of Object.keys(props.errors)) {
    const anchor = errorAnchor(key);
    if (anchor && formRoot.value?.querySelector(`#${anchor}`)) anchors[key] = anchor;
  }
  availableAnchors.value = anchors;
}, { immediate: true, flush: "post" });
async function revealAnchor(anchor: string): Promise<HTMLElement | undefined> {
  const target = formRoot.value?.querySelector<HTMLElement>(`#${anchor}`);
  if (!target) return;
  const section = target.closest<HTMLElement>("[data-visit-section]")?.dataset.visitSection;
  if (section && section !== activeSection.value) {
    activeSection.value = section;
    await nextTick();
  }
  return target;
}
defineExpose({ revealAnchor, focusAnchor, activeSection });
async function focusAnchor(anchor: string): Promise<void> {
  const target = await revealAnchor(anchor);
  if (!target) return;
  if (!target.matches("input,select,textarea,button,a[href]")) target.tabIndex = -1;
  target.focus(); target.scrollIntoView?.({ block: "center" });
}
const visitAnswers = computed(() => ({ ...props.draft.fields, C01: props.draft.confirmedTypes }));
function changeDraft(change: (next: VisitPayload) => void): void {
  if (props.disabled) return;
  const next = clone(props.draft);
  change(next);
  emit("update:draft", next);
}
function setAnswer(id: string, value: AnswerValue | undefined): void {
  changeDraft(next => {
    const target = next.fields;
    if (value === undefined || value === "" || value === false || Array.isArray(value) && value.length === 0) delete target[id];
    else target[id] = Array.isArray(value) ? [...value] : value as string | number | boolean;
    if (id === "PV07_STATE" && value !== "측정") for (const key of Object.keys(target)) if (/^PV07_(LEFT|RIGHT)_/.test(key)) delete target[key];
    for (const field of visitFields) if (field.optionsFrom === id && (!Array.isArray(value) || !value.includes(String(target[field.id])))) delete target[field.id];
  });
}
function toggleType(type: "NAIL" | "PAIN_INSOLE"): void {
  if (selectedTypes.value.includes(type)) return;
  changeDraft(next => {
    next.confirmedTypes = (["NAIL", "PAIN_INSOLE"] as const).filter(item => item === type ? !next.confirmedTypes.includes(item) : next.confirmedTypes.includes(item));
    for (const field of visitFields) if (!visitFieldVisible(field, next.confirmedTypes)) delete next.fields[field.id];
    if (!next.confirmedTypes.includes(type)) {
      const scope = type === "NAIL" ? "nail" : "pain";
      const questionIds = new Set(definition.value?.questions.filter(question => question.scope === scope).map(question => question.id));
      for (const field of definition.value?.fields ?? []) if (questionIds.has(field.question)) {
        delete next.additionalAnswers[field.id];
        delete next.confirmations[field.id];
      }
    }
  });
}
function fieldError(id: string): string | undefined { return props.errors[`fields.${id}`] ?? props.errors[id]; }
</script>

<template>
  <div ref="formRoot" class="page-stack">
    <div v-if="Object.keys(errors).length" class="surface-card work-error-summary" tabindex="-1"><strong>입력 확인</strong><ul><li v-for="(error, key) in errors" :key="key"><a v-if="availableAnchors[key]" :href="`#${availableAnchors[key]}`" @click.prevent="focusAnchor(availableAnchors[key]!)">{{ errorLabel(String(key), definition) }}</a><span v-else>{{ errorLabel(String(key), definition) }}</span> · {{ error }}</li></ul></div>
    <UiNotice v-if="!definition" title="제출 당시 정의를 찾을 수 없어 입력할 수 없습니다" tone="warning">질문지 버전 {{ submission.definitionVersion }}을 지원하는 앱에서 확인해 주세요. 원답의 문항 의미를 확인할 수 없어 원답 해석과 방문 입력을 표시하지 않습니다.</UiNotice>
    <div v-else class="visit-form page-stack">
      <div class="visit-tabs" role="tablist" aria-label="방문상담 항목">
        <button
          v-for="(group, index) in groups" :id="`visit-tab-${group.key}`" :key="group.key" type="button" role="tab"
          :aria-selected="activeSection === group.key" :aria-controls="`visit-${group.key}`" :tabindex="activeSection === group.key ? 0 : -1"
          @click="activeSection = group.key" @keydown="moveTab($event, index)"
        >
          {{ group.title }}
        </button>
      </div>
      <section
        v-for="group in groups" v-show="activeSection === group.key" :id="`visit-${group.key}`" :key="group.key"
        class="visit-section" role="tabpanel" :data-visit-section="group.key" :aria-labelledby="`visit-tab-${group.key}`"
      >
        <h2 :id="`visit-section-${group.key}`" class="sr-only">{{ group.title }}</h2>
        <section v-if="group.answers.length || (group.key === 'observe' && hasSubmittedPhotos)" class="surface-card visit-sources" :aria-labelledby="`visit-${group.key}-answers-title`">
          <h3 :id="`visit-${group.key}-answers-title`" class="visit-sources-title">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">
              <rect x="5" y="4.5" width="14" height="17" rx="2" />
              <rect x="9" y="2.5" width="6" height="4" rx="1" />
              <path d="M9 11h6m-6 4h4" />
            </svg>
            사전 질문 답변
          </h3>
          <VisitAnswerList v-if="group.answers.length" :rows="group.answers" />
          <div v-if="group.key === 'observe' && hasSubmittedPhotos && consultationId" class="form-stack visit-source-photos">
            <h4>고객 첨부 사진</h4>
            <MediaPanel :access="{ kind: 'staff', consultationId }" :active="activeSection === 'observe'" :readonly-ids="submission.mediaIds" submitted-photo-gallery />
          </div>
        </section>
        <section class="surface-card visit-record" :aria-labelledby="`visit-${group.key}-record-title`">
          <div class="visit-record-heading">
            <h3 :id="`visit-${group.key}-record-title`">방문 상담 기록</h3>
          </div>
          <p v-if="group.key === 'decision' && draft.fields.V02_GOAL" class="visit-goal"><strong>오늘 상담 목표</strong> {{ draft.fields.V02_GOAL }}</p>
          <div v-for="block in group.blocks" :key="block.key" class="visit-block" :data-visit-block="block.key">
            <h4 v-if="block.title" :id="`visit-${block.key}-title`">{{ block.title }}</h4>
            <div v-if="block.key === 'types' && additionalTypes.length" class="visit-inputs">
              <fieldset class="visit-fields" aria-labelledby="visit-types-title" :disabled="disabled">
                <div class="choice-grid">
                  <label v-for="type in additionalTypes" :key="type" class="checkbox-row">
                    <input type="checkbox" :value="type" :checked="draft.confirmedTypes.includes(type)" @change="toggleType(type)">
                    {{ concernText([type]) }}
                  </label>
                </div>
              </fieldset>
            </div>
            <p v-if="block.key === 'types' && errors.confirmedTypes" class="field-error">{{ errors.confirmedTypes }}</p>
            <div v-if="block.inputs.length" class="visit-inputs">
              <WorkFieldInput
                v-for="field in block.inputs" :key="field.id" :field="field" :definition="visitDefinition"
                :answers="visitAnswers" :value="draft.fields[field.id]" prefix="visit" :disabled="disabled"
                :hide-text-label="field.id === 'V10_SAFETY'" :error="fieldError(field.id)" @change="setAnswer(field.id, $event)"
              />
            </div>
            <MediaPanel v-if="block.key === 'observations' && consultationId && visitPhotosOpened" staff-view="photos"
              :access="{ kind: 'staff', consultationId }" :disabled="disabled"
              @changed="emit('photosChanged')" @state="emit('photoBusy', $event.busy)" />
          </div>
        </section>
      </section>
    </div>
  </div>
</template>

<style scoped>
.visit-form { gap: var(--space-3); }
.visit-tabs {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--space-1);
  padding: var(--space-1);
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-card);
}
.visit-tabs button {
  min-height: 44px;
  padding: var(--space-2);
  border: 1px solid transparent;
  border-radius: var(--radius-control);
  background: transparent;
  color: var(--color-ink-soft);
  font: inherit;
  font-weight: 600;
  word-break: keep-all;
  cursor: pointer;
}
.visit-tabs button:hover { background: var(--color-surface-subtle); }
.visit-tabs button[aria-selected="true"] {
  border-color: var(--color-border-strong);
  background: var(--color-selected);
  color: var(--color-brand-hover);
}
@media (max-width: 600px) {
  .visit-tabs { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
.visit-section, .visit-sources, .visit-record, .visit-block, .visit-inputs { display: grid; min-width: 0; }
.visit-section, .visit-record { gap: var(--space-4); }
.visit-block, .visit-inputs { gap: var(--space-3); }
.visit-record { padding: clamp(1rem, 2.5vw, 1.5rem); }
.visit-sources {
  --answer-gutter: clamp(1rem, 2.5vw, 1.5rem);
  padding: 0;
  border-color: var(--color-border-strong);
}
.visit-sources-title {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-3) var(--answer-gutter);
  background: var(--color-surface-subtle);
  border-bottom: 1px solid var(--color-border);
  border-radius: var(--radius-card) var(--radius-card) 0 0;
  letter-spacing: -.02em;
}
.visit-sources-title svg { flex: none; color: var(--color-brand-hover); }
.visit-sources-title rect:nth-child(2) { fill: var(--color-surface-subtle); }
.visit-source-photos {
  min-width: 0;
  padding: var(--space-4) var(--answer-gutter);
}
.visit-answer-group + .visit-source-photos { border-top: 1px solid var(--color-border); }
.visit-section h2, .visit-section h3, .visit-section h4 { margin: 0; }
.visit-section h3 { font-size: 1.125rem; }
.visit-record-heading { display: flex; align-items: center; justify-content: space-between; gap: var(--space-2) var(--space-4); flex-wrap: wrap; }
.visit-block > h4 { color: var(--color-ink-soft); font-size: 1rem; }
.visit-block + .visit-block { border-top: 1px solid var(--color-border); padding-top: var(--space-4); }
.visit-fields { min-width: 0; border: 0; padding: 0; margin: 0; }
.visit-goal { margin: 0; overflow-wrap: anywhere; }
</style>
