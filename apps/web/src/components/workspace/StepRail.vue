<!-- StepRail.vue -->
<script lang="ts">
import type { ConsultationWorkResponse, WorkStepSummary } from "@outfoot/contracts";
import type { WorkStepKey } from "../../app/workSteps";
export function stepStatusText(key: WorkStepKey, work: ConsultationWorkResponse | null, steps: WorkStepSummary | null, definitionSupported = true, loading = false): string {
  if (!work && loading) return "확인 중";
  if (key === "intake") return !work ? "확인 불가" : work.consultation.questionnaireLink?.state === "SUBMITTED" ? "제출됨" : work.consultation.questionnaireLink?.state === "ACTIVE" ? "발급됨" : "발급 필요";
  if (key === "questionnaire") return !work ? "확인 불가" : !work.submission ? "제출 대기" : !definitionSupported ? "판정 불가" : (() => { const n = work.safetyFlags.filter((flag) => flag.reviewStatus === "UNCONFIRMED").length; return n ? `확인 ${n}` : "확인 완료"; })();   // 재검토 F5: 미지원 정의는 ‘확인 완료’가 아님
  if (key === "visit") {
    if (!work) return "확인 불가";
    if (!work.visit) return work.submission && work.permissions.canSave && definitionSupported ? "입력 가능" : "시작 전";
    return work.visit.completionState === "COMPLETE" ? "확인 완료" : "작성 중";
  }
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
        <RouterLink :to="step.path(consultationId)" :aria-current="currentGroup === step.key ? 'step' : undefined">
          <span class="step-number">{{ step.number }}</span>
          <span class="step-label">{{ step.label }}</span>
          <small>{{ progressStatus(step.key) }}</small>
        </RouterLink>
      </li>
    </ol>
  </nav>
  <nav class="step-bar narrow-only desktop-only" data-test="step-bar" aria-label="상담 단계">
    <RouterLink
      v-for="step in workProgressSteps" :key="step.key" :to="step.path(consultationId)"
      :aria-current="currentGroup === step.key ? 'step' : undefined"
      :aria-label="`${step.number} ${step.label} · ${progressStatus(step.key)}`"
    >
      <span class="step-number" aria-hidden="true">{{ step.number }}</span>
      <span class="step-label">{{ step.label }}</span>
      <small>{{ progressStatus(step.key) }}</small>
    </RouterLink>
  </nav>
  <UiSelect v-model="selection" class="step-select mobile-only" data-test="step-select" aria-label="상담 단계" :options="options" @change="changeStep" />
</template>

<style scoped>
.step-rail, .step-bar {
  padding: var(--space-1);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-card);
  background: var(--color-surface);
}
.step-rail ol {
  display: grid;
  gap: var(--space-1);
  margin: 0;
  padding: 0;
  list-style: none;
}
.step-bar {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--space-1);
}
:is(.step-rail, .step-bar) a {
  display: grid;
  grid-template-columns: 26px minmax(0, 1fr);
  align-content: center;
  align-items: center;
  column-gap: var(--space-2);
  min-width: 0;
  min-height: 56px;
  padding: var(--space-1) var(--space-2);
  border: 1px solid transparent;
  border-radius: var(--radius-control);
  color: var(--color-ink);
  line-height: 1.35;
  text-decoration: none;
}
.step-number {
  display: grid;
  grid-row: span 2;
  place-items: center;
  width: 26px;
  height: 26px;
  border-radius: var(--radius-pill);
  background: var(--color-neutral-bg);
  color: var(--color-muted);
  font-size: var(--text-xs);
  font-weight: 700;
}
.step-label {
  font-size: var(--text-md);
  font-weight: 700;
  overflow-wrap: anywhere;
}
small {
  grid-column: 2;
  overflow: hidden;
  color: var(--color-muted);
  font-size: var(--text-xs);
  text-overflow: ellipsis;
  white-space: nowrap;
}
:is(.step-rail, .step-bar) a:hover { background: var(--color-surface-subtle); }
:is(.step-rail, .step-bar) a[aria-current="step"] {
  border-color: var(--color-border-strong);
  background: var(--color-selected);
  color: var(--color-brand-hover);
}
a[aria-current="step"] .step-number {
  background: var(--color-brand-hover);
  color: var(--color-surface);
}
</style>
