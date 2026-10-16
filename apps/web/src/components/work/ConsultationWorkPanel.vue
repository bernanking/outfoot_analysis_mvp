<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from "vue";
import { RouterLink, useRoute } from "vue-router";
import { visitSaveRequestSchema, type ConsultationWorkResponse, type VisitPayload, type VisitSaveRequest } from "@outfoot/contracts";
import { cleanAnswers, definitionByVersion, isFieldVisible, visitFields, visitFieldVisible, validateVisitPayload, type AnswerValue } from "@outfoot/questionnaire-definitions";
import UiBreadcrumb from "../ui/UiBreadcrumb.vue";
import UiNotice from "../ui/UiNotice.vue";
import UiStatusBadge from "../ui/UiStatusBadge.vue";
import LeaveGuardDialog from "../patients/LeaveGuardDialog.vue";
import ConnectedVisitForm from "./ConnectedVisitForm.vue";
import OriginalAnswers from "./OriginalAnswers.vue";
import MediaPanel from "../media/MediaPanel.vue";
import FinalReportsPanel from "./FinalReportsPanel.vue";
import AiJobsPanel from "./AiJobsPanel.vue";
import FootprintJobsPanel from "./FootprintJobsPanel.vue";
import { concernText, consultationStatusLabel, consultationStatusTone, formatDateTime } from "../patients/patientFormat";
import { consultationErrorText, linkBadge, outcomeUnknown, sessionEnded } from "../consultations/consultationFormat";
import { getConsultationWork, saveConsultationVisit } from "../../services/consultationWork";
import { ApiError } from "../../services/http";
import { useSessionStore } from "../../stores/session";
import { useUnsavedGuard } from "../../composables/useUnsavedGuard";

const props = defineProps<{ consultationId: string }>();
const route = useRoute();
const session = useSessionStore();
const tab = computed(() => String(route.name).replace("consultation-", ""));
const connectedTab = computed(() => tab.value === "questionnaire" || tab.value === "visit" || tab.value === "media");
const base = `/consultations/${props.consultationId}`;
const work = ref<ConsultationWorkResponse | null>(null);
const phase = ref<"loading" | "ready" | "error" | "not-found">("loading");
const loadError = ref("");
const currentness = ref<"CURRENT" | "STALE">("CURRENT");
const draft = ref<VisitPayload | null>(null);
const baseline = ref("");
const editVersion = ref<number | null>(null);
const errors = ref<Record<string, string>>({});
const saving = ref(false);
const reloading = ref(false);
const latestLoaded = ref(false);
const conflict = ref(false);
const gone = ref(false);
const denied = ref(false);
const frozen = ref<VisitSaveRequest | null>(null);
const message = ref<{ title: string; body: string; tone: "success" | "warning" | "danger" | "info" } | null>(null);
const summaryOpen = ref(false);
const root = ref<HTMLElement | null>(null);
let disposed = false;
let sequence = 0;
const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const definition = computed(() => work.value?.submission ? definitionByVersion(work.value.submission.definitionVersion) : undefined);
const footprintRequired = computed(() => {
  const types = work.value?.visit?.confirmedTypes ?? work.value?.consultation.concernTypes.patientSelected;
  return types?.length ? types.includes("PAIN_INSOLE") : undefined;
});
const dirty = computed(() => !!frozen.value || !!draft.value && JSON.stringify(draft.value) !== baseline.value);
const canSave = computed(() => !!work.value?.permissions.canSave && !!definition.value && !!work.value.submission && currentness.value === "CURRENT" && !gone.value && !denied.value && !conflict.value && !reloading.value);
const locked = computed(() => !canSave.value || saving.value || !!frozen.value);
const guard = useUnsavedGuard({ isDirty: () => dirty.value, isBusy: () => saving.value });
const pendingCautions = computed(() => work.value?.safetyFlags.filter((flag) => flag.reviewStatus === "UNCONFIRMED").length ?? 0);
const storedVisitText = computed(() => work.value?.visit ? `${work.value.visit.completionState === "COMPLETE" ? "확인 완료" : "작성 중"} · 개정 ${work.value.visit.version} · ${formatDateTime(work.value.visit.recordedAt)} · 개정 저장자 ${work.value.visit.recordedBy.displayName}` : "저장 기록 없음");
const valueText = (value: unknown) => Array.isArray(value) ? value.join(", ") : typeof value === "boolean" ? value ? "예" : "아니오" : String(value ?? "미입력");
const saveText = computed(() => saving.value ? "저장 중" : frozen.value ? "저장 결과 확인 필요 · 입력 고정" : dirty.value ? "저장하지 않은 변경 있음" : "화면 입력과 저장 기준이 같습니다");
function inputConfirmations(confirmations: VisitPayload["confirmations"]): VisitPayload["confirmations"] {
  return Object.fromEntries(Object.entries(confirmations).map(([id, item]) => [id, { status: item.status, ...(item.value === undefined ? {} : { value: item.value }), reason: item.reason, note: item.note }]));
}
function resetDraft(): void {
  if (!work.value) return;
  const saved = work.value.visit;
  draft.value = saved ? clone({ completionState: saved.completionState, confirmedTypes: saved.confirmedTypes, fields: saved.fields, additionalAnswers: saved.additionalAnswers, confirmations: inputConfirmations(saved.confirmations) }) : { completionState: "DRAFT", confirmedTypes: [...work.value.consultation.concernTypes.patientSelected], fields: {}, additionalAnswers: {}, confirmations: {} };
  baseline.value = JSON.stringify(draft.value);
  editVersion.value = work.value.consultation.version;
  errors.value = {};
  conflict.value = false;
  frozen.value = null;
  latestLoaded.value = false;
}
function clearPrivateState(): void {
  sequence++;
  work.value = null; draft.value = null; frozen.value = null; baseline.value = ""; editVersion.value = null; errors.value = {}; message.value = null;
}
watch(() => session.status, (status) => { if (status !== "authenticated") clearPrivateState(); }, { flush: "sync" });
function accessError(): boolean {
  if (session.status !== "authenticated") { clearPrivateState(); return true; }
  return false;
}
function workErrorText(error: unknown): string {
  return sessionEnded(error) ? "이전 요청의 인증을 확인하지 못했습니다. 현재 로그인 상태로 다시 불러와 주세요." : consultationErrorText(error);
}
async function focusHashTarget(): Promise<void> {
  if (disposed || tab.value !== "visit") return;
  const hash = route.hash;
  if (hash !== "#visit-safety" && !/^#confirmation-[A-Z][A-Z0-9_]{1,39}$/.test(hash)) return;
  if (hash !== "#visit-safety" && !definition.value?.fields.some(field => hash === `#confirmation-${field.id}`)) return;
  await nextTick();
  if (disposed || route.hash !== hash) return;
  const target = root.value?.querySelector<HTMLElement>(hash);
  if (!target) return;
  if (target instanceof HTMLDetailsElement) target.open = true;
  target.tabIndex = -1;
  target.focus();
  target.scrollIntoView?.({ block: "start" });
}
watch(() => route.hash, () => { void focusHashTarget(); });
async function load(initial = false): Promise<void> {
  if (saving.value || reloading.value || session.status !== "authenticated") return;
  const request = ++sequence;
  if (initial) phase.value = "loading";
  reloading.value = true;
  try {
    const result = await getConsultationWork(props.consultationId);
    if (disposed || request !== sequence || session.status !== "authenticated") return;
    work.value = result;
    phase.value = "ready";
    currentness.value = "CURRENT";
    gone.value = false;
    denied.value = false;
    if (initial || !draft.value || !dirty.value && !conflict.value) resetDraft();
    else latestLoaded.value = true;
    await focusHashTarget();
  } catch (error) {
    if (disposed || request !== sequence || accessError()) return;
    loadError.value = workErrorText(error);
    if (error instanceof ApiError && error.code === "NOT_FOUND") {
      gone.value = true;
      if (!work.value) phase.value = "not-found";
      else message.value = { title: "상담을 찾을 수 없습니다", body: "삭제되었거나 접근할 수 없습니다. 입력은 남겨 두었으며 저장할 수 없습니다.", tone: "danger" };
    } else if (!work.value) phase.value = "error";
    else { currentness.value = "STALE"; latestLoaded.value = false; }
  } finally { if (!disposed && request === sequence) reloading.value = false; }
}
function restart(): void {
  if (!work.value || currentness.value !== "CURRENT" || saving.value || gone.value) return;
  resetDraft();
  message.value = { title: "현재 저장값으로 다시 시작했습니다", body: "이전 입력과 결과 불명 요청은 화면에서 버렸습니다. 새 입력은 저장 버튼을 눌러야 기록됩니다.", tone: "info" };
}
function requestBody(completionState: "DRAFT" | "COMPLETE"): VisitSaveRequest | null {
  if (!draft.value || editVersion.value === null || !definition.value || !work.value?.submission) return null;
  const payload = clone(draft.value);
  payload.completionState = completionState;
  payload.confirmations = inputConfirmations(payload.confirmations);
  for (const field of visitFields) if (!visitFieldVisible(field, payload.confirmedTypes)) delete payload.fields[field.id];
  // 추가 분기 입력 중 지금 숨은 값만 제거합니다. 원답·확인값은 합치거나 덮어쓰지 않습니다.
  const combined = cleanAnswers(definition.value, { ...work.value.submission.answers, ...payload.additionalAnswers, C01: payload.confirmedTypes });
  const added: Record<string, AnswerValue> = {};
  for (const field of definition.value.fields) {
    const scope = definition.value.questions.find((question) => question.id === field.question)?.scope;
    const type = scope === "nail" ? "NAIL" : scope === "pain" ? "PAIN_INSOLE" : null;
    if (type && !work.value.consultation.concernTypes.patientSelected.includes(type) && combined[field.id] !== undefined && isFieldVisible(definition.value, field, combined)) added[field.id] = combined[field.id]!;
  }
  payload.additionalAnswers = clone(added) as VisitPayload["additionalAnswers"];
  const parsed = visitSaveRequestSchema.safeParse({ ...payload, version: editVersion.value });
  if (!parsed.success) { errors.value = Object.fromEntries(parsed.error.issues.map((issue) => [issue.path.join("."), "입력 형식을 확인해 주세요."])); return null; }
  const validation = validateVisitPayload(parsed.data, work.value.submission);
  if (!validation.valid) { errors.value = validation.fieldErrors; return null; }
  return parsed.data;
}
async function focusFirstError(): Promise<void> {
  await nextTick();
  const target = root.value?.querySelector<HTMLElement>('[aria-invalid="true"], .work-error-summary');
  const details = target?.closest("details");
  if (details) details.open = true;
  target?.focus();
}
async function save(completionState: "DRAFT" | "COMPLETE"): Promise<void> {
  if (!canSave.value || saving.value) return;
  const retrying = frozen.value !== null;
  const body = frozen.value ? clone(frozen.value) : requestBody(completionState);
  if (!body) { message.value = { title: "입력값을 확인해 주세요", body: "표시된 항목을 확인한 뒤 저장해 주세요. 아직 요청을 보내지 않았습니다.", tone: "danger" }; await focusFirstError(); return; }
  saving.value = true;
  errors.value = {};
  message.value = null;
  try {
    const result = await saveConsultationVisit(props.consultationId, body);
    if (disposed || !await guard.settleLeave() || disposed || session.status !== "authenticated") return;
    work.value = result.work;
    currentness.value = "CURRENT";
    resetDraft();
    message.value = { title: result.changed ? "방문 기록을 저장했습니다" : "현재 저장 기록을 확인했습니다", body: "환자 원답은 보존하고 방문 확인값을 별도 개정 기록으로 보관합니다.", tone: "success" };
  } catch (error) {
    if (disposed || !await guard.settleLeave() || disposed || accessError()) return;
    if (outcomeUnknown(error) || retrying) {
      frozen.value = clone(body);
      message.value = { title: "저장 결과를 확인하지 못했습니다", body: "저장됐을 수 있습니다. 같은 입력·버전으로만 다시 확인합니다. 현재 저장값을 불러와 비교해도 내 입력과 편집 기준은 바뀌지 않습니다.", tone: "warning" };
    }
    if (sessionEnded(error)) {
      currentness.value = "STALE";
      loadError.value = workErrorText(error);
      message.value = { title: "현재 로그인 상태로 다시 확인해 주세요", body: "이 요청의 인증을 확인하지 못했습니다. 화면 입력은 보존했습니다. 현재 저장값을 다시 불러와 주세요.", tone: "warning" };
    } else if (error instanceof ApiError && error.code === "VERSION_CONFLICT") {
      conflict.value = true;
      message.value = { title: "다른 저장 내용과 충돌했습니다", body: retrying ? "이전 요청의 결과는 아직 확정할 수 없습니다. 현재 저장값과 입력을 비교한 뒤 현재 값으로 다시 시작해 주세요." : "내 입력과 편집 버전은 그대로입니다. 현재 저장값을 불러와 비교한 뒤 명시적으로 다시 시작해 주세요.", tone: "warning" };
    } else if (error instanceof ApiError && error.code === "FORBIDDEN") {
      denied.value = true;
      message.value = { title: "저장 권한이 없습니다", body: "담당자나 권한이 변경됐을 수 있습니다. 입력은 보존하고 저장을 막았습니다. 현재 저장값을 다시 확인해 주세요.", tone: "warning" };
    } else if (error instanceof ApiError && error.code === "NOT_FOUND") {
      gone.value = true;
      message.value = { title: "상담을 찾을 수 없습니다", body: "삭제되었거나 접근할 수 없습니다. 저장 결과를 확인할 수 없으며 입력은 화면에 남아 있습니다.", tone: "danger" };
    } else if (error instanceof ApiError && error.code === "VALIDATION_ERROR" && !retrying) {
      errors.value = { ...error.fieldErrors };
      message.value = { title: "입력값을 확인해 주세요", body: "입력은 저장하지 않았습니다. 표시된 항목을 고쳐 다시 저장해 주세요.", tone: "danger" };
    } else if (!outcomeUnknown(error) && !retrying) message.value = { title: "저장하지 못했습니다", body: workErrorText(error), tone: "danger" };
  } finally {
    if (!disposed) { saving.value = false; guard.clearBusy(); if (Object.keys(errors.value).length) await focusFirstError(); }
  }
}
function beforeUnload(event: BeforeUnloadEvent): void { if (session.status === "authenticated" && (dirty.value || saving.value)) { event.preventDefault(); event.returnValue = ""; } }
onMounted(() => { void load(true); window.addEventListener("beforeunload", beforeUnload); });
onUnmounted(() => { disposed = true; clearPrivateState(); window.removeEventListener("beforeunload", beforeUnload); });
</script>

<template>
  <div v-if="session.status === 'authenticated'" ref="root" class="page-stack work-page">
    <UiNotice v-if="phase === 'loading'" live title="상담을 불러오는 중입니다">저장된 원답과 방문 기록을 확인하고 있습니다.</UiNotice>
    <template v-else-if="phase === 'not-found'"><h1>상담을 찾을 수 없습니다</h1><p>삭제되었거나 접근할 수 없는 상담입니다.</p><RouterLink class="text-link" to="/consultations">상담 목록으로</RouterLink></template>
    <template v-else-if="phase === 'error'"><h1>상담 작업</h1><UiNotice live tone="danger" title="상담을 불러오지 못했습니다">{{ loadError }}</UiNotice><button class="secondary-button" type="button" @click="load(true)">다시 시도</button></template>
    <template v-else-if="work">
      <div class="page-heading">
        <div><UiBreadcrumb :items="[{ label: '상담 관리', to: '/consultations' }, { label: work.consultation.patient.name, to: `/patients/${work.consultation.patient.id}` }, { label: tab === 'questionnaire' ? '사전답변' : tab === 'media' ? '사진·발도장' : tab === 'analysis' ? '분석 상태' : tab === 'result' ? '최종결과' : '방문상담' }]" /><h1>{{ work.consultation.patient.name }} · {{ work.consultation.sequence }}회 상담</h1><p class="muted">담당 {{ work.consultation.practitioner.displayName }} <template v-if="tab === 'visit' || tab === 'questionnaire'"> · {{ work.permissions.canSave ? '수정 가능' : '조회 전용' }}</template></p></div>
        <div class="heading-actions"><RouterLink class="quiet-link" to="/consultations">상담 목록으로</RouterLink><RouterLink class="quiet-link" :to="`${base}/intake`">접수·링크 관리</RouterLink></div>
      </div>
      <div class="context-strip" aria-label="상담 상태"><UiStatusBadge :label="consultationStatusLabel[work.consultation.status]" :tone="consultationStatusTone[work.consultation.status]" /><UiStatusBadge :label="!work.submission ? '주의신호 미확인' : definition ? `주의신호 ${work.safetyFlags.length} · 미확인 ${pendingCautions}` : '주의신호 판정 불가'" :tone="pendingCautions ? 'warning' : 'neutral'" /><span v-if="tab === 'visit'" class="save-status">{{ saveText }}</span></div>
      <UiNotice v-if="currentness === 'STALE'" live tone="warning" title="마지막으로 불러온 값입니다">현재 저장값을 확인하지 못했습니다. 아래 기록은 바뀌었을 수 있으며 다시 불러올 때까지 저장할 수 없습니다. {{ loadError }}</UiNotice>
      <UiNotice v-if="(tab === 'visit' || tab === 'questionnaire') && (!work.permissions.canSave || denied)" title="조회 전용 · 저장할 수 없습니다" tone="warning">담당 시술자·관리자만 허용된 상담 단계에서 방문 기록을 저장할 수 있습니다.</UiNotice>
      <nav class="work-tabs" aria-label="상담 작업 단계"><RouterLink :to="`${base}/questionnaire`" :aria-current="tab === 'questionnaire' ? 'page' : undefined">사전답변 <small>{{ work.submission ? '제출 완료' : '제출 대기' }}</small></RouterLink><RouterLink :to="`${base}/visit`" :aria-current="tab === 'visit' ? 'page' : undefined">방문상담 <small>{{ work.visit?.completionState === 'COMPLETE' ? '확인 완료' : work.visit ? '작성 중' : '시작 전' }}</small></RouterLink><RouterLink :to="`${base}/media`" :aria-current="tab === 'media' ? 'page' : undefined">사진·발도장</RouterLink><RouterLink :to="`${base}/analysis`" :aria-current="tab === 'analysis' ? 'page' : undefined">분석 상태</RouterLink><RouterLink :to="`${base}/result`" :aria-current="tab === 'result' ? 'page' : undefined">최종결과</RouterLink></nav>
      <section class="surface-card saved-context" aria-label="저장된 상담 요약">
        <button class="summary-toggle" type="button" :aria-expanded="summaryOpen" aria-controls="connected-summary" @click="summaryOpen = !summaryOpen">저장된 상담 요약 {{ summaryOpen ? '접기' : '펼치기' }}</button>
        <dl v-show="summaryOpen" id="connected-summary" class="detail-grid"><div><dt>환자 원선택</dt><dd>{{ concernText(work.consultation.concernTypes.patientSelected) || '미선택' }}</dd></div><div><dt>저장된 확인 유형</dt><dd>{{ concernText(work.visit?.confirmedTypes ?? []) || '미확인' }}</dd></div><div><dt>저장된 불편점수</dt><dd>{{ work.visit?.fields.V04 === undefined ? '미확인' : `${work.visit.fields.V04} / 10` }}</dd></div><div><dt>저장된 방문 기록</dt><dd>{{ storedVisitText }}</dd></div></dl>
      </section>
      <section v-if="work.safetyFlags.length" class="surface-card form-stack" aria-labelledby="safety-flags-title"><h2 id="safety-flags-title">원답 기반 주의신호 후보 · 저장된 확인 상태</h2><p class="field-help">질문 응답에서 정한 확인 후보이며 진단·위험 점수·의료 기준 판정이 아닙니다.</p><div v-for="flag in work.safetyFlags" :key="flag.questionId"><strong>{{ flag.questionId }} · {{ flag.label }}</strong><p>{{ flag.values.join(', ') }} · {{ flag.reviewStatus === 'CONFIRMED' ? '확인됨' : '미확인' }}</p><p>확인 메모: {{ flag.note || '없음' }}</p></div></section>
      <UiNotice v-if="message" live :tone="message.tone" :title="message.title">{{ message.body }}</UiNotice>
      <div class="action-row"><button class="secondary-button" type="button" :disabled="saving || reloading" @click="load()">{{ reloading ? '불러오는 중…' : '현재 저장값 불러오기' }}</button><span v-if="latestLoaded" class="field-help">현재 저장값을 갱신했습니다. 내 입력과 편집 기준 버전 {{ editVersion }}은 유지했습니다.</span></div>
      <section v-if="latestLoaded && (dirty || conflict)" class="surface-card form-stack" aria-label="현재 저장값 비교"><h2>현재 저장값 · 상담 버전 {{ work.consultation.version }}</h2><p>{{ storedVisitText }}</p><p>주호소: {{ work.visit?.fields.V02 ?? '미입력' }} · 현재 불편점수: {{ work.visit?.fields.V04 ?? '미입력' }}</p><details><summary>현재 저장값 전체 비교</summary><dl class="current-value-list"><div v-for="(value, key) in work.visit?.fields ?? {}" :key="key"><dt>{{ visitFields.find(field => field.id === key)?.label ?? key }} · {{ key }}</dt><dd>{{ valueText(value) }}</dd></div></dl><OriginalAnswers v-if="work.submission" :submission="work.submission" :visit="work.visit" :base="base" /></details><button class="secondary-button" type="button" :disabled="saving || gone || currentness !== 'CURRENT'" @click="restart">내 입력 버리고 현재 값으로 다시 시작</button></section>
      <AiJobsPanel v-if="tab === 'analysis'" :consultation-id="consultationId" />
      <FootprintJobsPanel v-if="tab === 'analysis'" :consultation-id="consultationId" />
      <FinalReportsPanel v-else-if="tab === 'result'" :consultation-id="consultationId" @changed="load" />
      <UiNotice v-else-if="!connectedTab" title="아직 연결되지 않은 상담 단계입니다">이 상담의 분석·최종결과는 후속 작업에서 연결합니다. 합성 시안의 결과를 이 상담에 표시하거나 저장하지 않습니다.</UiNotice>
      <MediaPanel v-else-if="tab === 'media'" :access="{ kind: 'staff', consultationId }" :footprint-required="footprintRequired" />
      <template v-else-if="!work.submission"><UiNotice title="사전질문지가 아직 제출되지 않았습니다">질문지 상태: {{ linkBadge(work.consultation.questionnaireLink).label }}. 제출된 원답이 있어야 방문 기록을 시작합니다.</UiNotice><RouterLink class="text-link" :to="`${base}/intake`">질문지 링크 관리</RouterLink></template>
      <OriginalAnswers v-else-if="tab === 'questionnaire'" :submission="work.submission" :visit="work.visit" :base="base" />
      <template v-else-if="draft">
        <section class="surface-card form-stack"><h2>저장된 방문 기록</h2><p>{{ storedVisitText }}</p><p class="field-help">저장할 때마다 별도 개정 기록을 남깁니다. 아래 입력 상태는 저장된 확인 완료 표시를 바꾸지 않습니다.</p></section>
        <ConnectedVisitForm v-model:draft="draft" :submission="work.submission" :disabled="locked" :errors="errors" :caution-ids="work.safetyFlags.map(flag => flag.questionId)" :media-path="`${base}/media`" />
        <div v-if="Object.keys(errors).length" class="surface-card work-error-summary" tabindex="-1"><strong>입력 확인</strong><ul><li v-for="(error, key) in errors" :key="key">{{ key }} · {{ error }}</li></ul></div>
        <div class="action-bar work-actions"><button class="secondary-button" type="button" :disabled="saving || !dirty || currentness !== 'CURRENT' || !!frozen || conflict || gone" @click="restart">변경 취소</button><template v-if="frozen"><button class="primary-button" type="button" :disabled="!canSave || saving" @click="save(frozen.completionState)">{{ saving ? '확인 중…' : '같은 입력으로 저장 결과 다시 확인' }}</button></template><template v-else><button class="secondary-button" type="button" :disabled="!canSave || saving" @click="save('DRAFT')">{{ saving ? '저장 중…' : '작성 중으로 저장' }}</button><button class="primary-button" type="button" :disabled="!canSave || saving" @click="save('COMPLETE')">확인 완료로 저장</button></template><RouterLink class="text-link" :to="`${base}/media`">사진·발도장 관리</RouterLink></div>
      </template>
      <div v-if="tab === 'questionnaire'" class="action-bar"><p class="muted">원답은 읽기 전용입니다. 확인값은 방문상담에서 입력합니다.</p><RouterLink class="primary-link" :to="`${base}/visit`">다음: 방문상담</RouterLink></div>
    </template>
    <LeaveGuardDialog v-if="guard.pending.value" :pending="guard.pending.value" unsaved-title="저장하지 않은 변경이 있습니다" unsaved-text="입력 또는 결과가 확인되지 않은 요청이 화면에 남아 있습니다. 이동하면 이 화면의 입력을 잃습니다. 자동으로 저장하지 않습니다." busy-text="이동한 뒤에는 같은 상담을 다시 열어 저장된 개정 기록을 확인해 주세요." @stay="guard.stay()" @leave="guard.leave()" />
  </div>
</template>

<style scoped>
.work-tabs span { min-width: 0; padding: 0.8rem; white-space: normal; overflow-wrap: anywhere; color: var(--color-muted); }
.saved-context dd { overflow-wrap: anywhere; }
.current-value-list { display: grid; gap: 0.8rem; }
.current-value-list dd { margin: 0.4rem 0 0; white-space: pre-wrap; overflow-wrap: anywhere; }
.work-actions { flex-wrap: wrap; }
</style>
