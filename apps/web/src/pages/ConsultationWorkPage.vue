<script setup lang="ts">
import { computed } from "vue";
import { useRoute } from "vue-router";
import { consultationFor } from "../data/preview";
import PreviewConsultationWorkPage from "./PreviewConsultationWorkPage.vue";
import ConsultationWorkPanel from "../components/work/ConsultationWorkPanel.vue";
import ConsultationWorkspace from "../components/workspace/ConsultationWorkspace.vue";

const route = useRoute();
const id = computed(() => String(route.params.consultationId));
// 명시된 합성 ID만 시안으로 엽니다. 실제 UUID·잘못된 ID를 합성 환자에 대응시키지 않습니다.
const isPreview = computed(() => Boolean(consultationFor(id.value)));
</script>

<template>
  <PreviewConsultationWorkPage v-if="isPreview" />
  <ConsultationWorkspace v-else :key="route.path" :consultation-id="id"><ConsultationWorkPanel :consultation-id="id" /></ConsultationWorkspace>
</template>
