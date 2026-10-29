<!-- ContextBar.vue -->
<script setup lang="ts">
import type { ConsultationWorkResponse } from "@outfoot/contracts";
import { computed } from "vue";
import UiStatusBadge from "../ui/UiStatusBadge.vue";
import { workSafetyBadge } from "../consultations/consultationFormat";
import { concernText, consultationStatusLabel, consultationStatusTone, formatDate } from "../patients/patientFormat";
const props = defineProps<{ work: ConsultationWorkResponse; saveText: string; readOnly: boolean; canReload: boolean; reloading: boolean; saving: boolean }>();
const emit = defineEmits<{ openSummary: []; reload: [] }>();
const c = computed(() => props.work.consultation);
// 최종 검토 R4: 사유(원답 없음·지원하지 않는 질문지)는 서버가 보낸 제출 원답으로만 구분합니다(Task 2 workSafetyBadge).
const safety = computed(() => workSafetyBadge(props.work));
const types = computed(() => { const original = concernText(c.value.concernTypes.patientSelected) || "유형 미선택"; const confirmed = props.work.visit?.confirmedTypes; return confirmed?.length ? `${original} → ${concernText(confirmed)}` : original; });
</script>
<template>
  <header class="context-bar" data-test="context-bar">
    <h1 class="context-title">{{ c.patient.name }} · {{ c.sequence }}회</h1>
    <span>{{ formatDate(c.createdAt) }}</span><span>{{ types }}</span><span>담당 {{ c.practitioner.displayName }}</span>
    <UiStatusBadge :label="consultationStatusLabel[c.status]" :tone="consultationStatusTone[c.status]" />
    <button class="badge-button" :class="`badge-button--${safety.tone}`" type="button" @click="emit('openSummary')">{{ safety.label }}</button>
    <UiStatusBadge v-if="readOnly" label="조회 전용" tone="neutral" />
    <span class="save-status" role="status">{{ saveText }}</span>
    <button v-if="canReload" class="secondary-button" data-test="reload-work" type="button" :disabled="saving || reloading" @click="emit('reload')">현재 저장값 불러오기</button>
    <button class="secondary-button narrow-only" type="button" @click="emit('openSummary')">요약·주의</button>
  </header>
</template>
