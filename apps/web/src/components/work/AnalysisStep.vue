<script setup lang="ts">
import { computed, inject } from "vue";
import { RouterLink } from "vue-router";
import { workspaceKey, visitEditorKey } from "../workspace/context";
import FootprintJobsPanel from "./FootprintJobsPanel.vue";
import AiJobsPanel from "./AiJobsPanel.vue";
const props = defineProps<{ consultationId: string }>();
const workspace = inject(workspaceKey);
if (!workspace) throw new Error("Workspace is required");
const editor = inject(visitEditorKey);
const { work, steps, stepsLoading } = workspace;
const base = computed(() => `/consultations/${props.consultationId}`);
const visitText = computed(() => {
  if (!work.value) return editor?.reloading.value || editor?.phase.value === "loading" ? "방문 확인 조회 중" : "방문 확인 상태를 확인할 수 없음";
  if (editor?.currentness.value === "STALE") return "방문 확인 최신 여부 확인 필요";
  return work.value.visit?.completionState === "COMPLETE" ? "방문 확인 완료" : work.value.visit ? "방문 확인 작성 중" : "방문 확인 저장 기록 없음";
});
const visitComplete = computed(() => work.value?.visit?.completionState === "COMPLETE" && editor?.currentness.value !== "STALE");
const footText = (side: "left" | "right") => stepsLoading.value ? "조회 중" : !steps.value?.capture ? "확인 불가"
  : ({ FILE: "등록됨", NOT_PROVIDED: "미제공", CAPTURE_UNAVAILABLE: "촬영 불가" })[steps.value.capture[side]];
</script>
<template>
  <div class="form-stack analysis-step">
    <section class="surface-card form-stack" data-test="analysis-preflight" aria-label="요청 전 확인">
      <h2>요청 전 확인</h2>
      <ul>
        <li>{{ visitText }} <RouterLink v-if="!visitComplete" :to="`${base}/visit`">③ 방문상담에서 확인 →</RouterLink></li>
        <li v-for="(label, side) in { left: '왼쪽', right: '오른쪽' }" :key="side">
          {{ label }} 발도장 {{ footText(side) }}
          <RouterLink v-if="stepsLoading || !steps?.capture || steps.capture[side] !== 'FILE'" :to="`${base}/media`">사진·발도장에서 확인 →</RouterLink>
        </li>
      </ul>
      <p v-if="!stepsLoading && steps?.capture?.needsQualityCheck" class="field-help">품질 확인 필요 {{ steps.capture.needsQualityCheck }}건 · <RouterLink :to="`${base}/media`">사진·발도장에서 확인 →</RouterLink></p>
      <p class="field-help">표시 기준이며 요청 가능 여부는 서버가 판단합니다. 방문 확인 완료·파일 등록은 분석 허가·품질 합격·임상 승인이 아닙니다.</p>
    </section>
    <FootprintJobsPanel :consultation-id="consultationId" data-test="footprint-card" />
    <AiJobsPanel :consultation-id="consultationId" data-test="ai-card" />
  </div>
</template>
<style scoped>
.analysis-step { min-width: 0; overflow-wrap: anywhere; }
ul { margin: 0; padding-inline-start: 1.5rem; }
li + li { margin-block-start: .5rem; }
</style>
