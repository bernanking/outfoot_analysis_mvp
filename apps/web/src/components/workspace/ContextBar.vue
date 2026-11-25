<!-- ContextBar.vue -->
<script setup lang="ts">
import type { ConsultationWorkResponse } from "@outfoot/contracts";
import { computed, ref } from "vue";
import { progressLabelFor } from "../../app/workSteps";
import UiStatusBadge from "../ui/UiStatusBadge.vue";
import { workSafetyBadge } from "../consultations/consultationFormat";
import { concernText, consultationStatusTone, formatDate } from "../patients/patientFormat";
const props = defineProps<{ work: ConsultationWorkResponse; saveText: string; loadText?: string; readOnly: boolean; canReload: boolean; reloading: boolean; saving: boolean }>();
const emit = defineEmits<{ openSummary: []; reload: [event: MouseEvent] }>();
// 재조회 중 native disabled는 누른 버튼의 초점을 잃게 하므로 실행만 막습니다.
function reload(event: MouseEvent): void { if (!props.reloading && !props.saving) emit("reload", event); }
const status = ref<HTMLElement | null>(null);
function focusStatus(): void { if (status.value?.isConnected && !status.value.closest("[inert]")) status.value.focus({ preventScroll: true }); }
defineExpose({ focusStatus });
const c = computed(() => props.work.consultation);
// 최종 검토 R4: 사유(원답 없음·지원하지 않는 질문지)는 서버가 보낸 제출 원답으로만 구분합니다(Task 2 workSafetyBadge).
const safety = computed(() => workSafetyBadge(props.work));
const types = computed(() => { const original = concernText(c.value.concernTypes.patientSelected) || "유형 미선택"; const confirmed = props.work.visit?.confirmedTypes; return confirmed?.length ? `${original} → ${concernText(confirmed)}` : original; });
</script>
<template>
  <header class="context-bar" data-test="context-bar">
    <h1 class="context-title">{{ c.patient.name }} · {{ c.sequence }}회</h1>
    <span>{{ formatDate(c.createdAt) }}</span><span>{{ types }}</span><span>담당 {{ c.practitioner.displayName }}</span>
    <UiStatusBadge :label="progressLabelFor(c.status)" :tone="consultationStatusTone[c.status]" />
    <button class="badge-button" :class="`badge-button--${safety.tone}`" type="button" @click="emit('openSummary')">{{ safety.label }}</button>
    <UiStatusBadge v-if="readOnly" label="조회 전용" tone="neutral" />
    <span ref="status" tabindex="-1" class="save-status" role="status">{{ [loadText, saveText].filter(Boolean).join(" · ") }}</span>
    <button v-if="canReload" class="secondary-button" data-test="reload-work" type="button" :disabled="saving" :aria-disabled="reloading || undefined" :aria-busy="reloading || undefined" @click="reload">현재 저장값 불러오기</button>
    <button class="secondary-button narrow-only" type="button" @click="emit('openSummary')">요약·주의</button>
  </header>
</template>
