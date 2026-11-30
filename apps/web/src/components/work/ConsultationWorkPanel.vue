<script setup lang="ts">
import { computed, inject, nextTick, onMounted, onUnmounted, ref } from "vue";
import { watch } from "vue";
import { isNavigationFailure, NavigationFailureType, RouterLink, useRoute, useRouter } from "vue-router";
import { visitFields } from "@outfoot/questionnaire-definitions";
import { errorAnchor, errorLabel } from "./visitErrors";
import { visitSections } from "./visitLayout";
import { visitEditorKey, workspaceKey, reloadWorkKey } from "../workspace/context";
import UiDialog from "../ui/UiDialog.vue";
import UiNotice from "../ui/UiNotice.vue";
import ConnectedVisitForm from "./ConnectedVisitForm.vue";
import OriginalAnswers from "./OriginalAnswers.vue";
import MediaPanel from "../media/MediaPanel.vue";
import FinalReportsPanel from "./FinalReportsPanel.vue";
import CaptureSummaryCard from "./CaptureSummaryCard.vue";
import FootprintJobsPanel from "./FootprintJobsPanel.vue";
import AnalysisStep from "./AnalysisStep.vue";
import { formatDateTime } from "../patients/patientFormat";
import { linkBadge } from "../consultations/consultationFormat";
const props = defineProps<{ consultationId: string }>();
const editor = inject(visitEditorKey);
if (!editor) throw new Error("Visit editor is required");
const workspace = inject(workspaceKey);
if (!workspace) throw new Error("Workspace is required");
const { work, draft, latestLoaded, dirty, conflict, editVersion, currentness, saving, gone, denied,
  definition, frozen, locked, errors, canSave, canComplete, completionErrors, reloading, resetGeneration, restart, startNewVisit, save, message } = editor;
const reloadFromUI = inject(reloadWorkKey);
if (!reloadFromUI) throw new Error("UI reload handler is required");
const route = useRoute();
const router = useRouter();
const tab = computed(() => String(route.name).replace("consultation-", ""));
const base = `/consultations/${props.consultationId}`;
const root = ref<HTMLElement | null>(null);
const photoBusy = ref(false);
const footprintJobs = ref<InstanceType<typeof FootprintJobsPanel> | null>(null);
function onFootprintsChanged() {
  footprintJobs.value?.refreshInputs();
  void workspace!.reloadSteps();
}
const offerSavedDraft = ref(tab.value === "visit" && !!definition.value && !!work.value?.permissions.canSave && work.value.visit?.completionState === "DRAFT");
async function chooseDraft(resume: boolean): Promise<void> {
  if (!resume) startNewVisit();
  offerSavedDraft.value = false;
  await nextTick();
  if (pendingHashNavigation) await focusHashTarget();
  else root.value?.querySelector<HTMLElement>('#visit-tab-today')?.focus({ preventScroll: true });
}
const messageNotice = ref<InstanceType<typeof UiNotice> | null>(null);
const visitForm = ref<InstanceType<typeof ConnectedVisitForm> | null>(null);
const completionHint = computed(() => {
  if (locked.value || canComplete.value) return null;
  const keys = Object.keys(completionErrors.value);
  const key = keys[0];
  if (!key) return null;
  const fieldId = key.split(".")[1];
  const section = key.startsWith("fields.") && fieldId
    ? visitSections.find(section => section.blocks.some(block => block.fields.includes(fieldId)))
    : undefined;
  const label = key === "fields.V10_SAFETY" ? "안전 안내" : errorLabel(key, definition.value);
  return {
    count: keys.length,
    label: section ? `${section.title} · ${label}` : label,
    anchor: section ? errorAnchor(key) : null,
    message: completionErrors.value[key],
  };
});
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
  const sectionTarget = hash === "#visit-safety" || hash === "#visit-observe";
  if (!sectionTarget && (!/^#confirmation-[A-Z][A-Z0-9_]{1,39}$/.test(hash)
    || !definition.value?.fields.some(field => hash === `#confirmation-${field.id}`))) return;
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
  if (target?.id) await visitForm.value?.revealAnchor(target.id);
  target?.focus();
}
async function restartFromUI(): Promise<void> {
  const generation = resetGeneration.value;
  const path = route.fullPath;
  restart();
  if (resetGeneration.value === generation) return;
  await nextTick();
  if (disposed || route.fullPath !== path) return;
  if (messageNotice.value?.$el instanceof HTMLElement) messageNotice.value.$el.focus();
}
// 최초/명시적 해시 이동이 데이터 도착을 기다릴 때만 이어 갑니다. 재조회는 새 이동 의도가 아닙니다.
const removeAfterLoad = editor.onAfterLoad(focusHashTarget);
const removeValidationErrors = editor.onValidationErrors(focusFirstError);
onMounted(requestHashNavigation);
onUnmounted(() => { disposed = true; removeAfterLoad(); removeValidationErrors(); removeRepeatedHash(); });
const blocked = computed(() => conflict.value || currentness.value === "STALE" || gone.value || denied.value);
const canCompareAfterError = computed(() => (conflict.value || denied.value || !!frozen.value) &&
  currentness.value === "CURRENT" && !gone.value && !latestLoaded.value);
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
    <UiNotice v-if="message && message.tone !== 'success'" ref="messageNotice" tabindex="-1" live :tone="message.tone" :title="message.title">
      {{ message.body }}
      <button v-if="canCompareAfterError" class="secondary-button" type="button" :disabled="saving" :aria-disabled="reloading || undefined" :aria-busy="reloading || undefined" @click="reloadFromUI($event)">저장 기록 비교</button>
    </UiNotice>
    <p v-if="latestLoaded" class="field-help">현재 저장값을 갱신했습니다. 내 입력과 편집 기준 버전 {{ editVersion }}은 유지했습니다.</p>
    <section v-if="latestLoaded && (dirty || conflict)" class="surface-card form-stack" aria-label="현재 저장값 비교"><h2>현재 저장값 · 상담 버전 {{ work.consultation.version }}</h2><p>{{ storedVisitText }}</p><p>주호소: {{ work.visit?.fields.V02 ?? '미입력' }} · 현재 불편점수: {{ work.visit?.fields.V04 ?? '미입력' }}</p><details><summary>현재 저장값 전체 비교</summary><dl class="current-value-list"><div v-for="(value, key) in work.visit?.fields ?? {}" :key="key"><dt>{{ visitFields.find(field => field.id === key)?.label ?? key }} · {{ key }}</dt><dd>{{ valueText(value) }}</dd></div></dl><OriginalAnswers v-if="work.submission" :submission="work.submission" :visit="work.visit" :base="base" :show-photos="false" /></details><button class="secondary-button" type="button" :disabled="saving || gone || currentness !== 'CURRENT'" @click="restartFromUI">내 입력 버리고 현재 값으로 다시 시작</button></section>
    <AnalysisStep v-if="tab === 'analysis'" :consultation-id="consultationId" />
    <FinalReportsPanel v-else-if="tab === 'result'" :consultation-id="consultationId" @changed="workspace.refreshWork" />
    <template v-else-if="tab === 'media'">
      <CaptureSummaryCard :capture="workspace.steps.value?.capture ?? null" :loading="workspace.stepsLoading.value" :consultation-id="consultationId" />
      <MediaPanel staff-view="footprints" :show-qr="false" :access="{ kind: 'staff', consultationId }" :footprint-required="footprintRequired" :target-label="`${work.consultation.patient.name} · ${work.consultation.sequence}회`" @changed="onFootprintsChanged" />
      <FootprintJobsPanel ref="footprintJobs" :consultation-id="consultationId" data-test="footprint-card" @changed="workspace.reloadSteps" />
    </template>
    <template v-else-if="!work.submission"><UiNotice title="사전질문지가 아직 제출되지 않았습니다">질문지 상태: {{ linkBadge(work.consultation.questionnaireLink).label }}. 제출된 원답이 있어야 방문 기록을 시작합니다.</UiNotice><RouterLink class="text-link" :to="`${base}/intake`">질문지 링크 관리</RouterLink></template>
    <OriginalAnswers v-else-if="tab === 'questionnaire'" :submission="work.submission" :visit="work.visit" :base="base" :show-summary="false" />
    <UiDialog v-else-if="offerSavedDraft && work.permissions.canSave" title="임시저장 데이터를 불러올까요?" persistent>
      <p>‘아니오’를 선택하면 사전질문 답변을 기본값으로 새 방문 기록을 시작합니다. 새로 저장할 때 기존 임시저장 기록에 반영됩니다.</p>
      <div class="action-bar">
        <button class="secondary-button" type="button" :disabled="locked" @click="chooseDraft(false)">아니오</button>
        <button class="primary-button" type="button" @click="chooseDraft(true)">예</button>
      </div>
    </UiDialog>
    <template v-else-if="draft">
      <ConnectedVisitForm ref="visitForm" v-model:draft="draft" :submission="work.submission" :disabled="locked" :errors="errors" :consultation-id="consultationId"
        @photos-changed="editor.markVisitPhotosChanged" @photo-busy="photoBusy = $event" />
      <p v-if="work.visit" class="field-help last-visit-save">{{ work.visit.completionState === 'COMPLETE' ? '방문 기록 완료' : '임시 저장' }} · 마지막 저장 {{ formatDateTime(work.visit.recordedAt) }}</p>
      <UiNotice v-if="successVisible && message?.tone === 'success'" live tone="success" :title="message.title">{{ message.body }}</UiNotice>
      <div v-if="work.permissions.canSave && definition && !blocked" class="work-action-bar visit-actions" role="group" aria-label="방문 기록 저장" data-test="work-action-bar">
        <p v-if="completionHint" id="visit-completion-hint" class="field-help visit-completion-hint">
          확인할 항목 {{ completionHint.count }}개 ·
          <a v-if="completionHint.anchor" :href="`#${completionHint.anchor}`" @click.prevent="visitForm?.focusAnchor(completionHint.anchor)">{{ completionHint.label }}</a>
          <span v-else>{{ completionHint.label }} · {{ completionHint.message }}</span>
        </p>
        <div class="action-buttons">
          <button class="secondary-button" type="button" :disabled="photoBusy || !canSave || saving || frozen?.completionState === 'COMPLETE'" @click="save('DRAFT')">임시저장</button>
          <button class="primary-button" type="button" :disabled="photoBusy || !canComplete" :aria-describedby="completionHint ? 'visit-completion-hint' : undefined" @click="save('COMPLETE')">상담 기록 저장</button>
        </div>
      </div>
    </template>
    <p v-if="tab === 'questionnaire' && work.submission" class="field-help">제출 {{ formatDateTime(work.submission.submittedAt) }}</p>
  </div>
</template>

<style scoped>
.visit-actions { justify-content: flex-end; flex-wrap: wrap; }
.visit-completion-hint { margin: 0 auto 0 0; overflow-wrap: anywhere; }
@media (height < 520px) {
  .visit-actions { position: static; }
}
.last-visit-save { margin: 0; }
.current-value-list { display: grid; gap: 0.8rem; }
.current-value-list dd { margin: 0.4rem 0 0; white-space: pre-wrap; overflow-wrap: anywhere; }
</style>
