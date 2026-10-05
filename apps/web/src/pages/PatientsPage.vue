<script setup lang="ts">
import { computed } from "vue";
import { useRoute } from "vue-router";
import PatientDetailPanel from "../components/patients/PatientDetailPanel.vue";
import PatientListPanel from "../components/patients/PatientListPanel.vue";
import PatientRegisterPanel from "../components/patients/PatientRegisterPanel.vue";

// 환자 관리(S03·S04, T05부터 실제 API 연결). 목록·등록·상세를 경로로 나눠 보여 줍니다. 상담 접수·상담 작업 화면은 아직 합성 시안입니다(T06~T08).
const route = useRoute();
const patientId = computed(() => (typeof route.params.patientId === "string" ? route.params.patientId : null));
</script>

<template>
  <PatientRegisterPanel v-if="route.path === '/patients/new'" />
  <PatientDetailPanel v-else-if="patientId" :key="patientId" :patient-id="patientId" />
  <PatientListPanel v-else />
</template>
