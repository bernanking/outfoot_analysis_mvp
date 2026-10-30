<script setup lang="ts">
import { computed, useId } from "vue";
import type { ConsultationSubmission, VisitRecord } from "@outfoot/contracts";
import { answerText, definitionByVersion, deriveSafetyFlags, isFieldVisible, type AnswerValue } from "@outfoot/questionnaire-definitions";
import { RouterLink } from "vue-router";
import { formatDateTime } from "../patients/patientFormat";
import UiNotice from "../ui/UiNotice.vue";
import MediaPanel from "../media/MediaPanel.vue";

const props = withDefaults(defineProps<{ submission: ConsultationSubmission; visit: VisitRecord | null; base: string; showPhotos?: boolean }>(), { showPhotos: true });
const titleId = useId();
// 상단은 환자 원답의 후보만 설명합니다. 방문 추가·정정 후보는 공통 요약과 방문 화면에 남습니다.
const originalFlags = computed(() => deriveSafetyFlags(props.submission, null));
const unconfirmedOriginalCount = computed(() => originalFlags.value.filter(flag => props.visit?.confirmations[flag.questionId]?.status !== "CONFIRMED").length);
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
const groups = computed(() => ([{ scope: "common", title: "공통 답변" }, { scope: "nail", title: "발톱 답변" }, { scope: "pain", title: "통증·인솔 답변" }]).map((group) => ({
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
  <section class="surface-card form-stack" :aria-labelledby="titleId">
    <h2 :id="titleId">제출된 사전 원답 · 읽기 전용</h2>
    <p>제출 {{ formatDateTime(submission.submittedAt) }} · 원답은 수정하지 않습니다</p>
    <details data-tech><summary>기술 정보</summary><p>질문지 버전 {{ submission.definitionVersion }}</p><p>동의 문구·버전 저장 방식이 아직 정해지지 않아 이 제출에는 동의 버전이 없습니다.</p></details>
    <UiNotice v-if="!definition" title="이 질문지 버전을 표시할 수 없습니다" tone="warning">현재 앱에 제출 당시 정의가 없습니다. 원답을 다른 버전으로 바꾸어 표시하지 않습니다.</UiNotice>
    <template v-else>
      <section data-test="to-confirm" class="reference-box">
        <h3>원답 기반 확인 후보 {{ originalFlags.length }} · 미확인 {{ unconfirmedOriginalCount }}</h3>
        <p class="field-help">환자 원답에서 나온 확인 후보이며 진단이 아닙니다.</p>
        <ul v-if="originalFlags.length"><li v-for="flag in originalFlags" :key="flag.questionId"><strong>{{ flag.label }}</strong> — {{ flag.values.join(', ') }} · {{ visit?.confirmations[flag.questionId]?.status === 'CONFIRMED' ? '확인됨' : '미확인' }} <RouterLink class="text-link" :to="`${base}/visit#confirmation-${flag.questionId}`">방문에서 확인 →</RouterLink></li></ul>
        <p v-else class="field-help">원답에서 나온 확인 후보가 없습니다. 방문 확인을 대신하지 않습니다.</p>
      </section>
      <details v-for="(group, index) in groups" :key="group.scope" class="answer-group" :open="index === 0">
        <summary>{{ group.title }} {{ group.fields.length }}</summary>
        <dl class="answer-list original-list">
          <div v-for="field in group.fields" :key="field.id" :data-field-id="field.id">
            <dt>{{ field.label }} <span class="field-code">{{ field.id }}</span></dt>
            <dd class="original-value">{{ answerText(definition, field, submission.answers) ?? '미응답' }}</dd>
            <dd v-if="visit?.confirmations[field.id]?.status === 'CONFIRMED'" class="confirmed-value">방문 확인값: {{ confirmationText(field.id) }}<br>정정 이유: {{ visit.confirmations[field.id]!.reason || '원답과 같음' }}<br>확인 메모: {{ visit.confirmations[field.id]!.note || '없음' }}<br>확인자: {{ confirmationStamp(field.id) }}</dd>
            <dd v-else-if="field.id !== 'C01' && !isFieldVisible(definition, field, effectiveAnswers)" class="field-help">저장된 방문 확인값에 따라 현재 확인 대상에서 제외된 항목입니다. 환자 원답은 보존됩니다.</dd>
          </div>
        </dl>
      </details>
      <details v-if="visit && addedFields.length" class="answer-group"><summary>저장된 추가 유형 방문 답변 · 원답과 별도 기록</summary><p>개정 저장자: {{ visit.recordedBy.displayName }} · {{ formatDateTime(visit.recordedAt) }}</p><dl class="answer-list original-list"><div v-for="field in addedFields" :key="field.id"><dt>{{ field.label }} <span class="field-code">{{ field.id }}</span></dt><dd>{{ answerText(definition, field, visitAnswers) ?? '미응답' }}</dd><dd v-if="visit.confirmations[field.id]?.status === 'CONFIRMED'" class="confirmed-value">방문 확인값: {{ confirmationText(field.id) }}<br>정정 이유: {{ visit.confirmations[field.id]!.reason || '추가 답변과 같음' }}<br>확인 메모: {{ visit.confirmations[field.id]!.note || '없음' }}<br>확인자: {{ confirmationStamp(field.id) }}</dd></div></dl></details>
      <details v-if="visit && extraConfirmations.length" class="answer-group"><summary>정정 후 추가 확인 항목</summary><p>원답에는 없던 조건부 문항의 방문 확인값입니다. 개정 저장자: {{ visit.recordedBy.displayName }} · {{ formatDateTime(visit.recordedAt) }}</p><dl class="answer-list original-list"><div v-for="field in extraConfirmations" :key="field.id"><dt>{{ field.label }} <span class="field-code">{{ field.id }}</span></dt><dd>{{ confirmationText(field.id) }}<br>정정 이유: {{ visit.confirmations[field.id]!.reason }}<br>확인 메모: {{ visit.confirmations[field.id]!.note || '없음' }}<br>확인자: {{ confirmationStamp(field.id) }}</dd></div></dl></details>
      <details v-if="showPhotos" class="answer-group"><summary>환자 첨부 사진 {{ submission.mediaIds?.length ?? 0 }}</summary><MediaPanel v-if="submission.mediaIds?.length" :access="{ kind: 'staff', consultationId: base.split('/')[2]! }" :readonly-ids="submission.mediaIds" allow-submitted-assessment /><p v-else class="field-help">질문지에 첨부한 사진이 없습니다.</p></details>
    </template>
  </section>
</template>

<style scoped>
.answer-list dt { font-weight: 600; }
.answer-list dd { white-space: pre-wrap; overflow-wrap: anywhere; }
</style>
