<script setup lang="ts">
import { computed } from "vue";
import type { ConsultationSubmission, VisitRecord } from "@outfoot/contracts";
import { answerText, definitionByVersion, isFieldVisible, type AnswerValue } from "@outfoot/questionnaire-definitions";
import { RouterLink } from "vue-router";
import { formatDateTime } from "../patients/patientFormat";
import UiNotice from "../ui/UiNotice.vue";
import MediaPanel from "../media/MediaPanel.vue";

const props = defineProps<{ submission: ConsultationSubmission; visit: VisitRecord | null; base: string }>();
const definition = computed(() => definitionByVersion(props.submission.definitionVersion));
const visitAnswers = computed(() => ({ ...props.submission.answers, ...props.visit?.additionalAnswers, C01: props.visit?.confirmedTypes ?? props.submission.answers.C01 }));
const effectiveAnswers = computed<Record<string, AnswerValue>>(() => {
  const answers: Record<string, AnswerValue> = { ...visitAnswers.value };
  for (const [id, confirmation] of Object.entries(props.visit?.confirmations ?? {})) {
    if (confirmation.status === "CONFIRMED" && confirmation.value !== undefined) answers[id] = confirmation.value;
  }
  return answers;
});
const addedFields = computed(() => definition.value?.fields.filter(field => props.visit?.additionalAnswers[field.id] !== undefined) ?? []);
const extraConfirmations = computed(() => definition.value?.fields.filter(field => props.visit?.confirmations[field.id]?.status === "CONFIRMED" && !isFieldVisible(definition.value!, field, props.submission.answers) && !addedFields.value.some(added => added.id === field.id)) ?? []);
const groups = computed(() => ([{ scope: "common", title: "공통 원답" }, { scope: "nail", title: "발톱 원답" }, { scope: "pain", title: "통증·인솔 원답" }]).map((group) => ({
  ...group,
  fields: definition.value?.fields.filter((field) => definition.value!.questions.find((question) => question.id === field.question)?.scope === group.scope && isFieldVisible(definition.value!, field, props.submission.answers)) ?? [],
})).filter((group) => group.fields.length));
function confirmationStamp(id: string): string {
  const item = props.visit?.confirmations[id];
  return `${item?.confirmedBy?.displayName ?? "확인자 기록 없음"} · ${item?.confirmedAt ? formatDateTime(item.confirmedAt) : "확인시각 기록 없음"}`;
}
function confirmationText(id: string): string {
  const value = props.visit?.confirmations[id]?.value;
  const field = definition.value?.fields.find((item) => item.id === id);
  if (typeof value === "boolean") return value ? "예" : "아니오";
  return field && value !== undefined ? answerText(definition.value!, field, { ...visitAnswers.value, [id]: value }) ?? "미확인" : "미확인";
}
</script>

<template>
  <section class="surface-card form-stack" aria-labelledby="submission-title">
    <h2 id="submission-title">제출된 사전 원답 · 읽기 전용</h2>
    <p>제출시각 {{ formatDateTime(submission.submittedAt) }} · 질문지 버전 {{ submission.definitionVersion }}</p>
    <p class="field-help">환자 원답은 수정하지 않습니다. 동의 문구·버전 저장은 O07 결정 전이며 이 제출에는 동의 버전이 없습니다.</p>
    <UiNotice v-if="!definition" title="이 질문지 버전을 표시할 수 없습니다" tone="warning">현재 앱에 제출 당시 정의가 없습니다. 원답을 다른 버전으로 바꾸어 표시하지 않습니다.</UiNotice>
    <template v-else>
      <section v-for="group in groups" :key="group.scope" class="answer-group">
        <h3>{{ group.title }}</h3>
        <dl class="original-list">
          <div v-for="field in group.fields" :key="field.id">
            <dt>{{ field.id }} · {{ field.label }}</dt>
            <dd class="original-value">{{ answerText(definition, field, submission.answers) ?? '미응답' }}</dd>
            <dd v-if="visit?.confirmations[field.id]?.status === 'CONFIRMED'" class="confirmed-value">방문 확인값: {{ confirmationText(field.id) }}<br>정정 이유: {{ visit.confirmations[field.id]!.reason || '원답과 같음' }}<br>확인 메모: {{ visit.confirmations[field.id]!.note || '없음' }}<br>확인자: {{ confirmationStamp(field.id) }}</dd>
            <dd v-else-if="field.id !== 'C01'"><RouterLink v-if="isFieldVisible(definition, field, effectiveAnswers)" class="text-link" :to="`${base}/visit#confirmation-${field.id}`">방문 시 확인할 항목</RouterLink><span v-else class="field-help">저장된 방문 확인값에 따라 현재 확인 대상에서 제외된 항목입니다. 환자 원답은 보존됩니다.</span></dd>
          </div>
        </dl>
      </section>
      <section v-if="visit && addedFields.length" class="answer-group"><h3>저장된 추가 유형 방문 답변 · 원답과 별도 기록</h3><p>개정 저장자: {{ visit.recordedBy.displayName }} · {{ formatDateTime(visit.recordedAt) }}</p><dl class="original-list"><div v-for="field in addedFields" :key="field.id"><dt>{{ field.id }} · {{ field.label }}</dt><dd>{{ answerText(definition, field, visitAnswers) ?? '미응답' }}</dd><dd v-if="visit.confirmations[field.id]?.status === 'CONFIRMED'" class="confirmed-value">방문 확인값: {{ confirmationText(field.id) }}<br>정정 이유: {{ visit.confirmations[field.id]!.reason || '추가 답변과 같음' }}<br>확인 메모: {{ visit.confirmations[field.id]!.note || '없음' }}<br>확인자: {{ confirmationStamp(field.id) }}</dd></div></dl></section>
      <section v-if="visit && extraConfirmations.length" class="answer-group"><h3>정정 후 추가 확인 항목</h3><p>원답에는 없던 조건부 문항의 방문 확인값입니다. 개정 저장자: {{ visit.recordedBy.displayName }} · {{ formatDateTime(visit.recordedAt) }}</p><dl class="original-list"><div v-for="field in extraConfirmations" :key="field.id"><dt>{{ field.id }} · {{ field.label }}</dt><dd>{{ confirmationText(field.id) }}<br>정정 이유: {{ visit.confirmations[field.id]!.reason }}<br>확인 메모: {{ visit.confirmations[field.id]!.note || '없음' }}<br>확인자: {{ confirmationStamp(field.id) }}</dd></div></dl></section>
      <section class="answer-group"><h3>N14 · 제출된 사진</h3><MediaPanel v-if="submission.mediaIds?.length" :access="{ kind: 'staff', consultationId: base.split('/')[2]! }" :readonly-ids="submission.mediaIds" /><p v-else class="field-help">질문지에 첨부한 사진이 없습니다.</p></section>
    </template>
  </section>
</template>

<style scoped>
.original-list { margin: 0; }
.original-list > div { padding: 1rem 0; border-bottom: 1px solid var(--border, #e5e7eb); display: grid; grid-template-columns: minmax(8rem, 1fr) minmax(0, 2fr); gap: 0.5rem 1rem; }
.original-list dt { font-weight: 600; }
.original-list dd { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; }
.confirmed-value { grid-column: 2; }
@media (max-width: 767px) { .original-list > div { grid-template-columns: minmax(0, 1fr); } .confirmed-value { grid-column: 1; } }
</style>
