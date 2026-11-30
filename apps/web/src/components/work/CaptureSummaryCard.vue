<script setup lang="ts">
import type { WorkStepSummary } from "@outfoot/contracts";
import { useTouchInput } from "../../app/useTouchInput";
import CaptureQr from "../media/CaptureQr.vue";
defineProps<{ capture: WorkStepSummary["capture"]; loading: boolean; consultationId?: string }>();
const touch = useTouchInput();
const labels = { FILE: "등록됨", NOT_PROVIDED: "미등록", CAPTURE_UNAVAILABLE: "촬영 불가" };
</script>
<template>
  <section class="reference-box form-stack" data-test="capture-summary">
    <h2>족문분석</h2>
    <p v-if="loading" role="status">촬영 상태 확인 중</p>
    <p v-else-if="!capture">촬영 상태 확인 불가</p>
    <template v-else>
      <p>왼쪽 {{ labels[capture.left] }} · 오른쪽 {{ labels[capture.right] }}</p>
      <p v-if="capture.needsQualityCheck">품질 확인 필요 {{ capture.needsQualityCheck }}</p>
    </template>
    <CaptureQr v-if="!touch && consultationId" :consultation-id="consultationId" />
  </section>
</template>
