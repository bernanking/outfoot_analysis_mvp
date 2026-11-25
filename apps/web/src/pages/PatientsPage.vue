<script setup lang="ts">
import { computed } from "vue";
import { useRoute } from "vue-router";
import PatientEditPanel from "../components/patients/PatientEditPanel.vue";
import PatientListPanel from "../components/patients/PatientListPanel.vue";
import PatientRegisterPanel from "../components/patients/PatientRegisterPanel.vue";

// 환자 관리(S03·S04, T05부터 실제 API 연결). 목록·등록·수정을 경로로 나눠 보여 줍니다.
const route = useRoute();
const patientId = computed(() => (typeof route.params.patientId === "string" ? route.params.patientId : null));
</script>

<template>
  <PatientRegisterPanel v-if="route.path === '/patients/new'" />
  <PatientEditPanel v-else-if="patientId" :key="route.path" :patient-id="patientId" />
  <PatientListPanel v-else />
</template>
