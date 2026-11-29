<script setup lang="ts">
import { computed, nextTick, onUnmounted, provide, ref, watch } from "vue";
import { RouterLink, useRoute } from "vue-router";
import type { WorkStepSummary } from "@outfoot/contracts";
import { stepFromRouteName, workProgressSteps, workSteps } from "../../app/workSteps";
import { getWorkSteps } from "../../services/workSteps";
import { useSessionStore } from "../../stores/session";
import { useConsultationWork } from "./useConsultationWork";
import { workspaceKey, visitEditorKey, reloadWorkKey } from "./context";
import ContextBar from "./ContextBar.vue";
import StepRail from "./StepRail.vue";
import UiNotice from "../ui/UiNotice.vue";
import UiStatusBadge from "../ui/UiStatusBadge.vue";
import LeaveGuardDialog from "../patients/LeaveGuardDialog.vue";

const props = defineProps<{ consultationId: string }>();
const route = useRoute(); const session = useSessionStore();
const editor = useConsultationWork(props.consultationId);
const { work, phase, loadError, currentness } = editor;
const steps = ref<WorkStepSummary | null>(null);
const stepsFailed = ref(false);
const stepsLoading = ref(false);
const current = computed(() => stepFromRouteName(String(route.name)));
const detailGroup = computed(() => workProgressSteps.find(step => step.routes.length > 1 && step.routes.some(key => key === current.value)));
const detailSteps = computed(() => workSteps.filter(step => detailGroup.value?.routes.includes(step.key)));
const intakeStep = computed(() => current.value === "intake");
const questionnaireStep = computed(() => current.value === "questionnaire");
const visitStep = computed(() => current.value === "visit" || questionnaireStep.value);
const loadText = computed(() => {
  const subject = visitStep.value ? "현재 저장값을" : "공통 상담 정보를";
  return editor.loadState.value === "loading" ? `${subject} 불러오는 중입니다` : editor.loadState.value === "success" ? `${subject} 불러왔습니다` : editor.loadState.value === "failure" ? `${subject} 불러오지 못했습니다` : "";
});
const statusText = computed(() => [loadText.value, current.value === "visit" ? editor.saveText.value : ""].filter(Boolean).join(" · "));
const readOnly = computed(() => visitStep.value && (!work.value?.permissions.canSave || editor.denied.value));
const definitionSupported = computed(() => !!editor.definition.value);
let disposed = false; let stepRequest = 0;
async function reloadSteps(): Promise<void> {
  const request = ++stepRequest;
  steps.value = null; stepsFailed.value = false; stepsLoading.value = false;
  if (!work.value || session.status !== "authenticated") return;
  stepsLoading.value = true;
  try {
    const result = await getWorkSteps(props.consultationId);
    if (!disposed && request === stepRequest && session.status === "authenticated") steps.value = result;
  } catch {
    if (!disposed && request === stepRequest && session.status === "authenticated") stepsFailed.value = true;
  } finally {
    if (!disposed && request === stepRequest) stepsLoading.value = false;
  }
}
// 하위 화면의 변경 알림만 합칩니다. 방문 편집기의 직접 재조회·저장·입력 고정 규칙은 그대로입니다.
let refreshQueued = false; let refreshing = false;
function refreshWork(): void { refreshQueued = true; void flushRefresh(); }
async function flushRefresh(): Promise<void> {
  if (disposed || session.status !== "authenticated") { refreshQueued = false; return; }
  if (!refreshQueued || refreshing || editor.reloading.value || editor.saving.value) return;
  refreshQueued = false; refreshing = true;
  try { await editor.load(); }
  finally { refreshing = false; if (refreshQueued) void flushRefresh(); }
}
watch([editor.reloading, editor.saving], () => { void flushRefresh(); });
watch(current, step => {
  if (step === "visit" && work.value && !work.value.visit && !editor.dirty.value) refreshWork();
});
const awaitingQuestionnaire = computed(() => visitStep.value && !editor.gone.value && !work.value?.submission
  && work.value?.consultation.questionnaireLink?.state === "ACTIVE");
watch(awaitingQuestionnaire, (waiting, _previous, onCleanup) => {
  if (!waiting) return;
  const timer = window.setInterval(() => {
    if (!document.hidden && !editor.reloading.value) refreshWork();
  }, 5000);
  onCleanup(() => window.clearInterval(timer));
});
watch(work, () => { void reloadSteps(); });
watch(() => session.status, status => { if (status !== "authenticated") { refreshQueued = false; stepRequest++; steps.value = null; stepsFailed.value = false; stepsLoading.value = false; } }, { flush: "sync" });
provide(visitEditorKey, editor);
provide(workspaceKey, { work, steps, stepsLoading, definitionSupported, reloadSteps, refreshWork });
provide(reloadWorkKey, reloadFromUI);

// 정보 줄의 실제 높이만 관찰합니다. 고정 크기로 기기나 권한을 추측하지 않습니다.
const root = ref<HTMLElement | null>(null);
const status = ref<HTMLElement | null>(null);
const contextBar = ref<InstanceType<typeof ContextBar> | null>(null);
let cancelReloadFocus: (() => void) | null = null;
// 사용자가 누른 재조회 버튼이 성공 후 사라진 경우에만 가까운 안정적 상태로 이동합니다.
async function reloadFromUI(event: Event): Promise<void> {
  if (editor.reloading.value || editor.saving.value) return;
  const trigger = event.currentTarget;
  const path = route.fullPath;
  let ownsFocus = trigger instanceof HTMLElement && document.activeElement === trigger;
  const moved = (event: FocusEvent) => { ownsFocus = event.target === trigger; };
  const pointed = (event: PointerEvent) => { if (trigger instanceof Node && event.target instanceof Node && !trigger.contains(event.target)) ownsFocus = false; };
  const cleanup = () => { document.removeEventListener("focusin", moved); document.removeEventListener("pointerdown", pointed, true); };
  document.addEventListener("focusin", moved);
  document.addEventListener("pointerdown", pointed, true);
  cancelReloadFocus = () => { ownsFocus = false; cleanup(); };
  try {
    await editor.load(false, true);
    await nextTick();
    if (disposed || route.fullPath !== path || session.status !== "authenticated" || editor.reloading.value || editor.saving.value) return;
    if (ownsFocus && trigger instanceof HTMLElement && !trigger.isConnected && document.activeElement === document.body && status.value?.isConnected && !status.value.closest("[inert]")) {
      status.value.focus({ preventScroll: true });
    }
  } finally { cleanup(); cancelReloadFocus = null; }
}
let observer: ResizeObserver | null = null;
watch(contextBar, bar => {
  observer?.disconnect(); observer = null;
  const element = bar?.$el;
  if (!(element instanceof HTMLElement)) return;
  const measure = () => root.value?.style.setProperty("--context-bar-height", `${element.getBoundingClientRect().height}px`);
  measure();
  if (typeof ResizeObserver !== "undefined") { observer = new ResizeObserver(measure); observer.observe(element); }
}, { flush: "post" });
onUnmounted(() => { disposed = true; refreshQueued = false; stepRequest++; observer?.disconnect(); cancelReloadFocus?.(); });
</script>
<template>
  <div v-if="session.status === 'authenticated'" ref="root" class="workspace" :class="{ 'workspace--readonly': readOnly }">
    <!-- 접수 본문은 자체 상세 API의 권한과 오류를 따릅니다. 공통 work 실패로 이를 숨기지 않습니다. -->
    <template v-if="work || intakeStep">
      <h1 v-if="!work">{{ phase === 'not-found' ? '상담을 찾을 수 없습니다' : '접수·질문지 링크' }}</h1>
      <ContextBar v-if="work" ref="contextBar" :consultation="work.consultation" />
      <UiNotice v-else-if="editor.reloading.value || phase === 'loading'" live title="공통 상담 정보를 확인하는 중입니다">접수 내용은 접수 상세 조회를 기준으로 표시합니다.</UiNotice>
      <UiNotice v-else live tone="warning" title="공통 상담 정보를 확인하지 못했습니다">상단 정보와 단계 상태를 확인할 수 없습니다. {{ loadError }} <button class="secondary-button" type="button" :disabled="editor.saving.value || editor.reloading.value" @click="editor.load()">공통 정보 다시 불러오기</button></UiNotice>
      <div class="workspace-grid">
        <StepRail :consultation-id="consultationId" :current="current" :work="work" :steps="steps" :definition-supported="definitionSupported" :loading="stepsLoading || (!work && (editor.reloading.value || phase === 'loading'))" />
        <div class="workspace-body" data-test="step-body">
          <nav v-if="detailGroup" class="workspace-step-details" data-test="step-details" :aria-label="`${detailGroup.label} 세부 화면`">
            <RouterLink v-for="step in detailSteps" :key="step.key" class="text-link" :to="step.path(consultationId)">{{ step.label }}</RouterLink>
          </nav>
          <div v-if="work" class="workspace-tools" data-test="workspace-tools">
            <UiStatusBadge v-if="readOnly && !questionnaireStep" label="조회 전용" tone="neutral" />
            <span ref="status" tabindex="-1" class="save-status" :class="{ 'sr-only': questionnaireStep || !statusText }" role="status">{{ statusText }}</span>
            <button v-if="current === 'visit'" class="secondary-button" data-test="reload-work" type="button" :disabled="editor.saving.value" :aria-disabled="editor.reloading.value || undefined" :aria-busy="editor.reloading.value || undefined" @click="reloadFromUI">현재 저장값 불러오기</button>
          </div>
          <UiNotice v-if="work && currentness === 'STALE'" data-test="stale-work" live tone="warning" title="마지막으로 불러온 값입니다">
            <template v-if="visitStep">현재 저장값을 확인하지 못했습니다. 아래 기록은 바뀌었을 수 있으며 다시 불러올 때까지 방문 기록을 저장할 수 없습니다.</template>
            <template v-else>공통 상담 정보를 확인하지 못했습니다. 상단 정보는 마지막 조회 값이며 바뀌었을 수 있습니다.</template>
            {{ loadError }} <button class="secondary-button" type="button" :disabled="editor.saving.value" :aria-disabled="editor.reloading.value || undefined" :aria-busy="editor.reloading.value || undefined" @click="reloadFromUI($event)">{{ visitStep ? '현재 저장값 불러오기' : '공통 정보 다시 불러오기' }}</button>
          </UiNotice>
          <UiNotice v-if="stepsFailed" tone="warning" title="단계 상태를 확인하지 못했습니다">파일·분석·최종결과 상태를 없음으로 표시하지 않습니다. <button class="secondary-button" type="button" :disabled="stepsLoading" @click="reloadSteps">단계 상태 다시 확인</button></UiNotice>
          <slot :work="work" :steps="steps" :refresh-work="refreshWork" />
        </div>
      </div>
    </template>
    <UiNotice v-else-if="phase === 'loading'" live title="상담을 불러오는 중입니다">저장된 원답과 방문 기록을 확인하고 있습니다.</UiNotice>
    <template v-else-if="phase === 'not-found'"><h1>상담을 찾을 수 없습니다</h1><p>삭제되었거나 접근할 수 없는 상담입니다.</p><RouterLink class="text-link" to="/consultations">상담 목록으로</RouterLink></template>
    <template v-else-if="phase === 'error'"><h1>상담 작업</h1><UiNotice live tone="danger" title="상담을 불러오지 못했습니다">{{ loadError }}</UiNotice><button class="secondary-button" type="button" @click="editor.load(true)">다시 시도</button></template>
    <LeaveGuardDialog v-if="editor.guard.pending.value" :pending="editor.guard.pending.value" unsaved-title="저장하지 않은 변경이 있습니다" unsaved-text="입력 또는 결과가 확인되지 않은 요청이 화면에 남아 있습니다. 이동하면 이 화면의 입력을 잃습니다. 자동으로 저장하지 않습니다." busy-text="이동한 뒤에는 같은 상담을 다시 열어 저장된 개정 기록을 확인해 주세요." @stay="editor.guard.stay()" @leave="editor.guard.leave()" />
  </div>
</template>

<style scoped>
.workspace-tools {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
}
.workspace-tools:not(:has(> :not(.sr-only))) { display: contents; }
.workspace-step-details {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2) var(--space-4);
  margin-bottom: var(--space-3);
}
.workspace-step-details a[aria-current="page"] {
  color: var(--color-ink);
  font-weight: 700;
}
</style>
