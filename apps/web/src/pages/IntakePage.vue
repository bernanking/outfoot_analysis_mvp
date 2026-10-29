<script setup lang="ts">
import { computed } from "vue";
import { useRoute } from "vue-router";
import ConsultationIntakeDetailPanel from "../components/consultations/ConsultationIntakeDetailPanel.vue";
import ConsultationIntakeNewPanel from "../components/consultations/ConsultationIntakeNewPanel.vue";
import ConsultationWorkspace from "../components/workspace/ConsultationWorkspace.vue";

// 상담 접수(S05). T06부터 신규 접수(/consultations/new)와 접수 상세(/consultations/:id/intake)가 실제 API에 연결됩니다(합성 시안 대체).
const route = useRoute();
const consultationId = computed(() => (typeof route.params.consultationId === "string" ? route.params.consultationId : null));
</script>

<template>
  <ConsultationWorkspace v-if="consultationId" :key="route.path" v-slot="{ refreshWork }" :consultation-id="consultationId"><ConsultationIntakeDetailPanel :consultation-id="consultationId" @changed="refreshWork()" /></ConsultationWorkspace>
  <ConsultationIntakeNewPanel v-else />
</template>
