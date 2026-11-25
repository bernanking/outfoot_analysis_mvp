<script setup lang="ts">
import { computed, inject, nextTick, onMounted, onUnmounted, ref } from "vue";
import { watch } from "vue";
import { isNavigationFailure, NavigationFailureType, RouterLink, useRoute, useRouter } from "vue-router";
import { visitFields } from "@outfoot/questionnaire-definitions";
import { visitEditorKey, workspaceKey, reloadWorkKey } from "../workspace/context";
import WorkActionBar from "../workspace/WorkActionBar.vue";
import UiNotice from "../ui/UiNotice.vue";
import ConnectedVisitForm from "./ConnectedVisitForm.vue";
import OriginalAnswers from "./OriginalAnswers.vue";
import MediaPanel from "../media/MediaPanel.vue";
import FinalReportsPanel from "./FinalReportsPanel.vue";
import AnalysisStep from "./AnalysisStep.vue";
import { formatDateTime } from "../patients/patientFormat";
import { linkBadge } from "../consultations/consultationFormat";
const props = defineProps<{ consultationId: string }>();
const editor = inject(visitEditorKey);
if (!editor) throw new Error("Visit editor is required");
const workspace = inject(workspaceKey);
if (!workspace) throw new Error("Workspace is required");
const { work, draft, latestLoaded, dirty, conflict, editVersion, currentness, saving, gone, denied,
  definition, frozen, locked, errors, saveText, canSave, reloading, resetGeneration, restart, save, message } = editor;
const reloadFromUI = inject(reloadWorkKey);
if (!reloadFromUI) throw new Error("UI reload handler is required");
const route = useRoute();
const router = useRouter();
const tab = computed(() => String(route.name).replace("consultation-", ""));
const base = `/consultations/${props.consultationId}`;
const root = ref<HTMLElement | null>(null);
const actionBar = ref<InstanceType<typeof WorkActionBar> | null>(null);
const messageNotice = ref<InstanceType<typeof UiNotice> | null>(null);
const visitForm = ref<InstanceType<typeof ConnectedVisitForm> | null>(null);
let disposed = false;
let pendingHashNavigation: string | null = null;
const footprintRequired = computed(() => {
  const types = work.value?.visit?.confirmedTypes ?? work.value?.consultation.concernTypes.patientSelected;
  return types?.length ? types.includes("PAIN_INSOLE") : undefined;
});
const storedVisitText = computed(() => work.value?.visit ? `${work.value.visit.completionState === "COMPLETE" ? "확인 완료" : "작성 중"} · 개정 ${work.value.visit.version} · ${formatDateTime(work.value.visit.recordedAt)} · 개정 저장자 ${work.value.visit.recordedBy.displayName}` : "저장 기록 없음");
const valueText = (value: unknown) => Array.isArray(value) ? value.join(", ") : typeof value === "boolean" ? value ? "예" : "아니오" : String(value ?? "미입력");
async function focusHashTarget(): Promise<void> {
  if (disposed || tab.value !== "visit") return;
  const hash = pendingHashNavigation;
  if (!hash || route.hash !== hash) return;
  if (hash !== "#visit-safety" && !/^#confirmation-[A-Z][A-Z0-9_]{1,39}$/.test(hash)) return;
  if (hash !== "#visit-safety" && !definition.value?.fields.some(field => hash === `#confirmation-${field.id}`)) return;
  await nextTick();
  if (disposed || route.hash !== hash || pendingHashNavigation !== hash) return;
  const target = await visitForm.value?.revealAnchor(hash.slice(1));
  if (!target || disposed || route.hash !== hash || pendingHashNavigation !== hash) return;
  pendingHashNavigation = null;
  target.tabIndex = -1;
  target.focus();
  target.scrollIntoView?.({ block: "start" });
}
function requestHashNavigation(): void {
  pendingHashNavigation = route.hash;
  void focusHashTarget();
}
watch(() => route.hash, requestHashNavigation);
// 같은 해시의 재클릭은 route watcher를 깨우지 않지만 실제 링크 이동 의도입니다.
const removeRepeatedHash = router.afterEach((to, _from, failure) => {
  if (isNavigationFailure(failure, NavigationFailureType.duplicated) && to.fullPath === route.fullPath) requestHashNavigation();
});
async function focusFirstError(): Promise<void> {
  await nextTick();
  if (disposed) return;
  const target = root.value?.querySelector<HTMLElement>('[aria-invalid="true"]') ?? root.value?.querySelector<HTMLElement>(".work-error-summary");
  let parent = target?.parentElement;
  while (parent) { if (parent instanceof HTMLDetailsElement) parent.open = true; parent = parent.parentElement; }
  target?.focus();
}
// 같은 화면의 명시적 이동입니다. 해시·저장 상태를 바꾸거나 뒤늦게 초점을 옮기지 않습니다.
function focusVisitStart(): void {
  const input = root.value?.querySelector<HTMLElement>("#visit-V02:not(:disabled)");
  const target = input ?? root.value?.querySelector<HTMLElement>("#visit-section-today");
  if (!target) return;
  if (!input) target.tabIndex = -1;
  target.focus({ preventScroll: true });
  target.scrollIntoView?.({ block: "center" });
}
async function restartFromUI(): Promise<void> {
  const generation = resetGeneration.value;
  const path = route.fullPath;
  restart();
  if (resetGeneration.value === generation) return;
  await nextTick();
  if (disposed || route.fullPath !== path) return;
  if (actionBar.value) actionBar.value.focusStatus();
  else if (messageNotice.value?.$el instanceof HTMLElement) messageNotice.value.$el.focus();
}
// 최초/명시적 해시 이동이 데이터 도착을 기다릴 때만 이어 갑니다. 재조회는 새 이동 의도가 아닙니다.
const removeAfterLoad = editor.onAfterLoad(focusHashTarget);
const removeValidationErrors = editor.onValidationErrors(focusFirstError);
onMounted(requestHashNavigation);
onUnmounted(() => { disposed = true; removeAfterLoad(); removeValidationErrors(); removeRepeatedHash(); });
const blocked = computed(() => conflict.value || currentness.value === "STALE" || gone.value || denied.value);
const actionStatus = computed(() => !work.value?.permissions.canSave ? "조회 전용 · 담당 시술자와 관리자만 저장합니다" : blocked.value ? message.value?.title ?? "현재 저장값 확인 필요" : saveText.value);
// 성공 알림의 표시만 끝냅니다. 저장 상태·오류·결과 불명 요청은 편집기가 계속 소유합니다.
const successVisible = ref(false);
let successTimer: ReturnType<typeof setTimeout> | undefined;
watch(message, value => {
  clearTimeout(successTimer);
  successVisible.value = value?.tone === "success";
  if (successVisible.value) successTimer = setTimeout(() => { successVisible.value = false; }, 2000);
});
onUnmounted(() => { clearTimeout(successTimer); });
</script>

<template>
  <div v-if="work" ref="root" class="page-stack work-page">
    <UiNotice v-if="message && message.tone !== 'success'" ref="messageNotice" tabindex="-1" live :tone="message.tone" :title="message.title">{{ message.body }}</UiNotice>
    <p v-if="latestLoaded" class="field-help">현재 저장값을 갱신했습니다. 내 입력과 편집 기준 버전 {{ editVersion }}은 유지했습니다.</p>
    <section v-if="latestLoaded && (dirty || conflict)" class="surface-card form-stack" aria-label="현재 저장값 비교"><h2>현재 저장값 · 상담 버전 {{ work.consultation.version }}</h2><p>{{ storedVisitText }}</p><p>주호소: {{ work.visit?.fields.V02 ?? '미입력' }} · 현재 불편점수: {{ work.visit?.fields.V04 ?? '미입력' }}</p><details><summary>현재 저장값 전체 비교</summary><dl class="current-value-list"><div v-for="(value, key) in work.visit?.fields ?? {}" :key="key"><dt>{{ visitFields.find(field => field.id === key)?.label ?? key }} · {{ key }}</dt><dd>{{ valueText(value) }}</dd></div></dl><OriginalAnswers v-if="work.submission" :submission="work.submission" :visit="work.visit" :base="base" :show-photos="false" /></details><button class="secondary-button" type="button" :disabled="saving || gone || currentness !== 'CURRENT'" @click="restartFromUI">내 입력 버리고 현재 값으로 다시 시작</button></section>
    <AnalysisStep v-if="tab === 'analysis'" :consultation-id="consultationId" />
    <FinalReportsPanel v-else-if="tab === 'result'" :consultation-id="consultationId" @changed="workspace.refreshWork" />
    <MediaPanel v-else-if="tab === 'media'" :access="{ kind: 'staff', consultationId }" :footprint-required="footprintRequired" :target-label="`${work.consultation.patient.name} · ${work.consultation.sequence}회`" />
    <template v-else-if="!work.submission"><UiNotice title="사전질문지가 아직 제출되지 않았습니다">질문지 상태: {{ linkBadge(work.consultation.questionnaireLink).label }}. 제출된 원답이 있어야 방문 기록을 시작합니다.</UiNotice><RouterLink class="text-link" :to="`${base}/intake`">질문지 링크 관리</RouterLink></template>
    <OriginalAnswers v-else-if="tab === 'questionnaire'" :submission="work.submission" :visit="work.visit" :base="base" />
    <template v-else-if="draft">
      <section class="surface-card form-stack visit-record-summary"><a v-if="definition" class="secondary-link visit-entry-link" href="#visit-today" @click.prevent="focusVisitStart">오늘 달라진 점으로 이동</a><div class="visit-record-heading"><h2>저장된 방문 기록</h2><p>{{ storedVisitText }}</p></div><p class="field-help">저장할 때마다 별도 개정 기록을 남깁니다. 아래 입력 상태는 저장된 확인 완료 표시를 바꾸지 않습니다.</p></section>
      <ConnectedVisitForm ref="visitForm" v-model:draft="draft" :submission="work.submission" :disabled="locked" :errors="errors" :caution-ids="work.safetyFlags.map(flag => flag.questionId)" :media-path="`${base}/media`" :consultation-id="consultationId" :reset-key="editor.resetGeneration.value" :topic-reset-key="editor.topicResetGeneration.value" :capture="workspace.steps.value?.capture ?? null" :capture-loading="workspace.stepsLoading.value" />
      <UiNotice v-if="successVisible && message?.tone === 'success'" live tone="success" :title="message.title">{{ message.body }}</UiNotice>
      <WorkActionBar ref="actionBar" :status-text="actionStatus" :tone="message?.tone">
        <template v-if="work.permissions.canSave && !blocked && !frozen" #secondary><button class="secondary-button" type="button" :disabled="!canSave || saving" @click="save('DRAFT')">{{ saving ? '저장 중…' : '작성 중으로 저장' }}</button></template>
        <template v-else-if="work.permissions.canSave && blocked" #secondary><button class="secondary-button" type="button" :disabled="saving" :aria-disabled="reloading || undefined" :aria-busy="reloading || undefined" @click="reloadFromUI($event)">현재 저장값 불러오기</button></template>
        <template v-if="work.permissions.canSave && !blocked" #primary><button v-if="frozen" class="primary-button" type="button" :disabled="!canSave || saving" @click="save(frozen.completionState)">{{ saving ? '확인 중…' : '같은 입력으로 저장 결과 다시 확인' }}</button><button v-else class="primary-button" type="button" :disabled="!canSave || saving" @click="save('COMPLETE')">확인 완료로 저장</button></template>
        <template v-if="work.permissions.canSave && (!blocked && !frozen || latestLoaded && currentness === 'CURRENT' && !saving && !gone)" #more><button v-if="!blocked && !frozen" class="secondary-button" type="button" :disabled="saving || !dirty || currentness !== 'CURRENT'" @click="restartFromUI">변경 취소</button><button v-else class="secondary-button" type="button" @click="restartFromUI">현재 저장값으로 다시 시작</button></template>
      </WorkActionBar>
    </template>
    <WorkActionBar v-if="tab === 'questionnaire'" ref="actionBar" :status-text="work.submission ? `제출 ${formatDateTime(work.submission.submittedAt)}` : '제출 대기'"><template #primary><RouterLink class="primary-link" :to="`${base}/visit`">방문상담 시작 →</RouterLink></template></WorkActionBar>
  </div>
</template>

<style scoped>
/* 저장값 안내는 모두 보이게 두고 제목과 상태만 같은 행에서 자연스럽게 줄바꿈합니다. */
.visit-entry-link { justify-self: start; max-width: 100%; white-space: normal; }
.visit-record-summary { padding: var(--space-3) var(--space-4); gap: var(--space-2); }
.visit-record-heading { display: flex; flex-wrap: wrap; align-items: baseline; gap: var(--space-1) var(--space-3); min-width: 0; }
.visit-record-heading > h2 { margin: 0; font-size: var(--text-card-title); font-weight: 700; letter-spacing: -.01em; }
.visit-record-heading > p { margin: 0; overflow-wrap: anywhere; }

.current-value-list { display: grid; gap: 0.8rem; }
.current-value-list dd { margin: 0.4rem 0 0; white-space: pre-wrap; overflow-wrap: anywhere; }
</style>
