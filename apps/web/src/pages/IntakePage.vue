<script setup lang="ts">
import { computed } from "vue";
import { useRoute } from "vue-router";
import ConsultationIntakeDetailPanel from "../components/consultations/ConsultationIntakeDetailPanel.vue";
import ConsultationIntakeNewPanel from "../components/consultations/ConsultationIntakeNewPanel.vue";

// 상담 접수(S05). T06부터 신규 접수(/consultations/new)와 접수 상세(/consultations/:id/intake)가 실제 API에 연결됩니다(합성 시안 대체).
const route = useRoute();
const consultationId = computed(() => (typeof route.params.consultationId === "string" ? route.params.consultationId : null));
</script>

<template>
  <ConsultationIntakeDetailPanel v-if="consultationId" :key="consultationId" :consultation-id="consultationId" />
  <ConsultationIntakeNewPanel v-else />
</template>
