<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { z } from "zod";
import type { ConsultationWorkResponse } from "@outfoot/contracts";
import MediaPanel from "../components/media/MediaPanel.vue";
import UiNotice from "../components/ui/UiNotice.vue";
import { formatDate } from "../components/patients/patientFormat";
import { getConsultationWork } from "../services/consultationWork";
import { useSessionStore } from "../stores/session";

const route = useRoute(); const router = useRouter(); const session = useSessionStore();
const consultationId = computed(() => typeof route.params.consultationId === "string" ? route.params.consultationId : "");
const validId = computed(() => z.string().uuid().safeParse(consultationId.value).success);
const work = ref<ConsultationWorkResponse | null>(null);
const loading = ref(false); const failed = ref(false);
let generation = 0;
const targetLabel = computed(() => work.value ? `${work.value.consultation.patient.name} · ${work.value.consultation.sequence}회 · ${formatDate(work.value.consultation.createdAt)}` : "");
const footprintRequired = computed(() => {
  const types = work.value?.visit?.confirmedTypes ?? work.value?.consultation.concernTypes.patientSelected;
  return types?.length ? types.includes("PAIN_INSOLE") : undefined;
});
async function load(): Promise<void> {
  const owner = ++generation; const id = consultationId.value;
  work.value = null; loading.value = false; failed.value = false;
  if (session.status !== "authenticated" || !validId.value) return;
  loading.value = true;
  try {
    const result = await getConsultationWork(id);
    if (owner !== generation || session.status !== "authenticated") return;
    // 다른 상담 응답을 촬영 대상으로 표시하지 않습니다. 편집 여부는 MediaPanel의 파일 API 권한을 따릅니다.
    if (result.consultation.id !== id) { failed.value = true; return; }
    if (!result.submission) {
      await router.replace({ name: "consultation-intake", params: { consultationId: id } });
      return;
    }
    work.value = result;
  } catch {
    if (owner === generation) failed.value = true;
  } finally {
    if (owner === generation) loading.value = false;
  }
}
watch([consultationId, () => session.status], () => { void load(); }, { immediate: true, flush: "sync" });
onUnmounted(() => { generation++; work.value = null; });
</script>

<template>
  <section v-if="session.status === 'authenticated'" class="capture-page">
    <UiNotice v-if="!validId" title="촬영할 상담을 확인할 수 없습니다" tone="warning">올바른 상담 촬영 주소로 다시 열어 주세요.</UiNotice>
    <p v-else-if="loading" role="status">촬영할 상담을 확인하고 있습니다.</p>
    <UiNotice v-else-if="failed" title="촬영할 상담을 불러오지 못했습니다" tone="warning">
      상담 조회 권한과 연결 상태를 확인해 주세요.
      <button type="button" class="secondary-button" @click="load">다시 시도</button>
    </UiNotice>
    <template v-else-if="work">
      <header class="capture-heading">
        <h1 data-test="capture-title">{{ work.consultation.patient.name }} · {{ work.consultation.sequence }}회 · 발도장·사진 촬영</h1>
        <div data-test="capture-target" class="capture-target">{{ targetLabel }}</div>
        <p>사진을 고른 뒤 고객과 올릴 칸을 확인해 주세요.</p>
      </header>
      <MediaPanel :key="consultationId" :access="{ kind: 'staff', consultationId }" confirm-before-upload :show-qr="false" :target-label="targetLabel" :footprint-required="footprintRequired" />
      <p class="field-help">PC 화면에서 ‘목록 다시 확인’을 누르면 반영됩니다</p>
    </template>
  </section>
</template>

<style scoped>
.capture-page { display: grid; gap: 1.25rem; max-width: 960px; margin-inline: auto; }
.capture-heading { display: grid; gap: .5rem; }
.capture-heading h1, .capture-heading p { margin: 0; overflow-wrap: anywhere; }
.capture-target { font-size: var(--text-lg); font-weight: 700; overflow-wrap: anywhere; }
</style>
