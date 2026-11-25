<script setup lang="ts">
import type { WorkStepSummary } from "@outfoot/contracts";
import { RouterLink } from "vue-router";
import { useTouchInput } from "../../app/useTouchInput";
import CaptureQr from "../media/CaptureQr.vue";
defineProps<{ capture: WorkStepSummary["capture"]; loading: boolean; mediaPath?: string; consultationId?: string }>();
const touch = useTouchInput();
const labels = { FILE: "등록됨", NOT_PROVIDED: "미등록", CAPTURE_UNAVAILABLE: "촬영 불가" };
</script>
<template>
  <section class="reference-box form-stack" data-test="capture-summary">
    <h3>발도장 촬영 요약</h3>
    <p v-if="loading" role="status">촬영 상태 확인 중</p>
    <p v-else-if="!capture">촬영 상태 확인 불가</p>
    <template v-else>
      <p>왼쪽 {{ labels[capture.left] }} · 오른쪽 {{ labels[capture.right] }}</p>
      <p v-if="capture.needsQualityCheck">품질 확인 필요 {{ capture.needsQualityCheck }}</p>
    </template>
    <p class="field-help">등록 여부와 품질 확인은 분석 결과가 아닙니다. 좌우별 품질은 촬영 단계에서 확인합니다.</p>
    <CaptureQr v-if="!touch && consultationId" :consultation-id="consultationId" />
    <RouterLink v-if="mediaPath" class="text-link" :to="mediaPath">{{ touch ? '촬영 화면 열기 →' : '사진·발도장 확인 →' }}</RouterLink>
  </section>
</template>
