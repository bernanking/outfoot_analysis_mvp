<script setup lang="ts">
import { onUnmounted, ref, watch } from "vue";
import { RouterLink } from "vue-router";
import type { ConsultationSearchResponse } from "@outfoot/contracts";
import { searchConsultations } from "../../services/consultations";
import { useSessionStore } from "../../stores/session";
import UiNotice from "../ui/UiNotice.vue";
const props = defineProps<{ userId: string }>();
const session = useSessionStore();
const state = ref<"loading" | "ready" | "error">("loading");
const result = ref<ConsultationSearchResponse | null>(null);
let sequence = 0;
async function load(): Promise<void> {
  const request = ++sequence;
  result.value = null; state.value = "loading";
  if (session.status !== "authenticated" || !session.isAdmin) return;
  try {
    const data = await searchConsultations({ assignee: props.userId, status: "OPEN", limit: 50 });
    if (request !== sequence) return;
    result.value = data; state.value = "ready";
  } catch {
    if (request === sequence) state.value = "error";
  }
}
watch([() => props.userId, () => session.status, () => session.userId, () => session.role, () => session.me?.organization.id], load, { immediate: true, flush: "sync" });
onUnmounted(() => { sequence++; });
</script>
<template>
  <section class="dialog-section">
    <h3>담당 진행 상담</h3>
    <p v-if="state === 'loading'" role="status">담당 진행 상담을 불러오는 중입니다.</p>
    <UiNotice v-else-if="state === 'error'" title="담당 진행 상담을 불러오지 못했습니다" tone="danger" live>
      <button class="secondary-button" type="button" @click="load">다시 시도</button>
    </UiNotice>
    <template v-else-if="result">
      <p data-test="assigned-count">{{ result.consultations.length }}건{{ result.nextCursor ? ' 이상' : '' }}</p>
      <p v-if="result.nextCursor" class="field-help">처음 50건을 표시합니다. 전체 건수는 확인하지 않았습니다.</p>
      <ul v-if="result.consultations.length" class="assigned-list">
        <li v-for="row in result.consultations" :key="row.id"><RouterLink class="text-link" :to="`/consultations/${row.id}/intake`">{{ row.patient.name }} · {{ row.sequence }}회차 · 상담 열기</RouterLink></li>
      </ul>
    </template>
  </section>
</template>
<style scoped>
.assigned-list { display: grid; gap: 8px; padding-left: 20px; }
.assigned-list a { display: inline-block; min-height: 44px; align-content: center; overflow-wrap: anywhere; }
</style>
