<!-- StepRail.vue -->
<script lang="ts">
import type { ConsultationWorkResponse, WorkStepSummary } from "@outfoot/contracts";
import type { WorkStepKey } from "../../app/workSteps";
export function stepStatusText(key: WorkStepKey, work: ConsultationWorkResponse | null, steps: WorkStepSummary | null, definitionSupported = true, loading = false): string {
  if (!work && loading) return "확인 중";
  if (key === "intake") return !work ? "확인 불가" : work.consultation.questionnaireLink?.state === "SUBMITTED" ? "제출됨" : work.consultation.questionnaireLink?.state === "ACTIVE" ? "발급됨" : "발급 필요";
  if (key === "questionnaire") return !work ? "확인 불가" : !work.submission ? "제출 대기" : !definitionSupported ? "판정 불가" : (() => { const n = work.safetyFlags.filter((flag) => flag.reviewStatus === "UNCONFIRMED").length; return n ? `확인 ${n}` : "확인 완료"; })();   // 재검토 F5: 미지원 정의는 ‘확인 완료’가 아님
  if (key === "visit") return !work ? "확인 불가" : !work.visit ? "시작 전" : work.visit.completionState === "COMPLETE" ? "확인 완료" : "작성 중";
  if (loading) return "확인 중";
  if (key === "capture") {
    const c = steps?.capture; if (!c) return "확인 불가";
    if (c.left === "CAPTURE_UNAVAILABLE" && c.right === "CAPTURE_UNAVAILABLE") return "좌우 촬영 불가";
    if (c.left === "CAPTURE_UNAVAILABLE" || c.right === "CAPTURE_UNAVAILABLE") {
      const text = { FILE: "등록됨", NOT_PROVIDED: "미등록", CAPTURE_UNAVAILABLE: "촬영 불가" };
      return `왼쪽 ${text[c.left]} · 오른쪽 ${text[c.right]}`;
    }
    const l = c.left === "FILE", r = c.right === "FILE";
    return l && r ? (c.needsQualityCheck ? `품질 확인 ${c.needsQualityCheck}` : "좌우 등록됨") : l ? "왼쪽만 등록됨" : r ? "오른쪽만 등록됨" : "미등록";
  }
  if (key === "analysis") {
    // 재검토 F5: 두 작업의 조합을 모두 정의합니다. 우선순위: 일부 확인 불가 > 확인 필요 > 입력 변경됨 > 실행 중 > 결과 있음 > 미구성 > 요청 전.
    const a = steps?.ai ?? null, f = steps?.footprint ?? null;
    if (!steps || a === null || f === null) return "일부 확인 불가";
    if ([a, f].some((state) => state === "FAILED" || state === "UNKNOWN")) return "확인 필요";
    if ([a, f].includes("SUCCEEDED_CHANGED")) return "입력 변경됨";
    if ([a, f].includes("RUNNING")) return "실행 중";
    if (a === "SUCCEEDED_CURRENT" && f === "SUCCEEDED_CURRENT") return "발도장·AI 결과 있음";
    if (a === "SUCCEEDED_CURRENT") return "AI 초안 있음";
    if (f === "SUCCEEDED_CURRENT") return "발도장 결과 있음";
    if ([a, f].includes("NOT_CONFIGURED")) return "미구성";
    return "요청 전";   // a·f 모두 NONE일 때만
  }
  const r = steps?.result;
  if (!r) return "확인 불가";
  if (r.state !== "FINALIZED") return r.state === "DRAFT" ? "초안 있음" : "미작성";
  if (r.revision === null) return "확인 불가";
  return `확정 r${r.revision}${r.inputCurrentness === "CURRENT" ? "" : r.inputCurrentness === "STALE" ? " · 현재 입력과 다름" : " · 최신성 확인 불가"}`;
}
</script>
<script setup lang="ts">
import { computed, ref, watch } from "vue";
import UiSelect from "../ui/UiSelect.vue";
import { RouterLink, useRouter } from "vue-router";
import { workProgressSteps } from "../../app/workSteps";
const props = defineProps<{ consultationId: string; current: WorkStepKey | null; work: ConsultationWorkResponse | null; steps: WorkStepSummary | null; definitionSupported: boolean; loading?: boolean }>();
const router = useRouter();
const currentGroup = computed(() => workProgressSteps.find(step => step.routes.some(key => key === props.current))?.key ?? null);
const selection = ref<WorkStepKey | null>(currentGroup.value);
function progressStatus(key: WorkStepKey): string {
  const statusKey = key === "analysis" && props.work?.consultation.status === "FINALIZED" ? "result" : key;
  return stepStatusText(statusKey, props.work, props.steps, props.definitionSupported, props.loading);
}
const options = computed(() => workProgressSteps.map(step => ({
  value: step.key,
  label: `${step.number} ${step.label} · ${progressStatus(step.key)} (${step.number}/${workProgressSteps.length})`,
})));
watch(currentGroup, current => { selection.value = current; });
async function changeStep(value: WorkStepKey | null): Promise<void> {
  const step = workProgressSteps.find(item => item.key === value);
  if (!step) return;
  try {
    await router.push(step.path(props.consultationId));
  } finally {
    if (selection.value === value) selection.value = currentGroup.value;
  }
}
</script>
<template>
  <nav class="step-rail wide-only" data-test="step-rail" aria-label="상담 단계">
    <ol>
      <li v-for="step in workProgressSteps" :key="step.key">
        <RouterLink :to="step.path(consultationId)" :aria-current="currentGroup === step.key ? 'step' : undefined"><span class="step-number">{{ step.number }}</span><span class="step-label">{{ step.label }}</span><small>{{ progressStatus(step.key) }}</small></RouterLink>
      </li>
    </ol>
  </nav>
  <nav class="step-bar narrow-only desktop-only" data-test="step-bar" aria-label="상담 단계">
    <RouterLink v-for="step in workProgressSteps" :key="step.key" :to="step.path(consultationId)" :aria-current="currentGroup === step.key ? 'step' : undefined" :aria-label="`${step.number} ${step.label} · ${progressStatus(step.key)}`"><span class="step-bar-label">{{ step.number }} {{ step.label }}</span><small>{{ progressStatus(step.key) }}</small></RouterLink>
  </nav>
  <UiSelect v-model="selection" class="step-select mobile-only" data-test="step-select" aria-label="상담 단계" :options="options" @change="changeStep" />
</template>
