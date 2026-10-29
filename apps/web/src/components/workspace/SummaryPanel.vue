<script setup lang="ts">
import { computed } from "vue";
import { RouterLink } from "vue-router";
import type { ConsultationWorkResponse } from "@outfoot/contracts";
import { answerText, definitionByVersion } from "@outfoot/questionnaire-definitions";
import { workSafetyBadge } from "../consultations/consultationFormat";
import { concernText, formatDateTime } from "../patients/patientFormat";

const props = defineProps<{ work: ConsultationWorkResponse }>();
const emit = defineEmits<{ navigate: [] }>();
const base = computed(() => `/consultations/${props.work.consultation.id}`);
const definition = computed(() => props.work.submission ? definitionByVersion(props.work.submission.definitionVersion) : undefined);
const safety = computed(() => workSafetyBadge(props.work));
function original(id: string): string {
  const field = definition.value?.fields.find(item => item.id === id);
  return field && props.work.submission && definition.value ? answerText(definition.value, field, props.work.submission.answers) ?? "미입력" : "확인 불가";
}
const complaint = computed(() => definition.value ? props.work.visit?.fields.V02 ?? original("C02") : "확인 불가");
const representative = computed(() => definition.value ? props.work.visit?.fields.PV01_REP ?? props.work.visit?.fields.NV01_REP ?? `${original("N01_REP")} / ${original("P02")}` : "확인 불가");
</script>
<template>
  <aside class="workspace-summary" aria-label="저장된 상담 요약">
    <h2>요약·주의</h2>
    <dl class="summary-list">
      <div><dt>주호소</dt><dd>{{ complaint }}</dd></div>
      <div><dt>불편 점수 · 사전 → 현재</dt><dd>{{ original('C04') }} → {{ definition && work.visit?.fields.V04 !== undefined ? `${work.visit.fields.V04} / 10` : '미확인' }}</dd></div>
      <div><dt>대표 부위</dt><dd>{{ representative }}</dd></div>
      <div><dt>저장된 확인 유형</dt><dd>{{ concernText(work.visit?.confirmedTypes ?? []) || '미확인' }}</dd></div>
      <div><dt>저장된 방문 기록</dt><dd>{{ work.visit ? `${work.visit.completionState === 'COMPLETE' ? '확인 완료' : '작성 중'} · 개정 ${work.visit.version} · ${formatDateTime(work.visit.recordedAt)} · 개정 저장자 ${work.visit.recordedBy.displayName}` : '저장 기록 없음' }}</dd></div>
    </dl>
    <p class="badge-button" :class="`badge-button--${safety.tone}`">{{ safety.label }}</p>
    <section data-test="safety-list" aria-label="주의 확인 목록" tabindex="-1">
      <p v-if="work.safetyFlags.length" class="field-help">질문 응답에서 정한 확인 후보이며 진단·위험 점수·의료 기준 판정이 아닙니다.</p>
      <ul><li v-for="flag in work.safetyFlags" :key="flag.questionId"><RouterLink :to="`${base}/visit#confirmation-${flag.questionId}`" @click="emit('navigate')">{{ flag.label }} · {{ flag.reviewStatus === 'CONFIRMED' ? '확인됨' : '미확인' }}</RouterLink><p>{{ flag.values.join(', ') }}</p><p>확인 메모: {{ flag.note || '없음' }}</p></li></ul>
    </section>
    <!-- QR와 터치 입력 분기는 Task 17에서 연결합니다. 현재는 기존 파일 단계 이동만 제공합니다. -->
    <RouterLink class="text-link" :to="`${base}/media`" @click="emit('navigate')">④ 촬영으로 이동 →</RouterLink>
  </aside>
</template>
