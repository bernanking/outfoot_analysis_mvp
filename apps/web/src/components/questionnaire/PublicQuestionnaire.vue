<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from "vue";
import { useRoute } from "vue-router";
import { mediaLimits, questionnaireTokenPattern, type PublicQuestionnaireOpenResponse } from "@outfoot/contracts";
import {
  cleanAnswers, concernTypesOf, definitionByVersion, effectiveOptions, isFieldVisible, stepsFor, validateAnswers,
  type AnswerValue, type ConcernType, type QuestionnaireDefinition, type QuestionnaireField, type QuestionnaireQuestion, type QuestionnaireStep,
} from "@outfoot/questionnaire-definitions";
import UiChoiceGroup from "../ui/UiChoiceGroup.vue";
import UiScoreSelect from "../ui/UiScoreSelect.vue";
import UiSelect from "../ui/UiSelect.vue";
import UiToeSelect from "../ui/UiToeSelect.vue";
import QuestionnaireReviewCard from "./QuestionnaireReviewCard.vue";
import { questionnaireReview } from "./questionnaireReview";
import UiNotice from "../ui/UiNotice.vue";
import MediaPanel from "../media/MediaPanel.vue";
import { ApiError } from "../../services/http";
import { openPublicQuestionnaire, submitPublicQuestionnaire } from "../../services/publicQuestionnaire";
import { hasQuestionnaireDrafts, openQuestionnaireDraftStore, type QuestionnaireDraft } from "../../services/questionnaireDraft";

// 환자 사전질문지 작성·제출(S06, T07 실제 연결, 구현 제안 P40~P42). 링크는 `/q#<토큰>`이고 토큰은 이 화면의 메모리에만 둡니다
// (주소의 조각은 서버로 전송되지 않음, 브라우저 저장소·로그에 넣지 않음). 직원 로그인·직원 화면과 무관하며 직원 토큰을 보내지 않습니다.
// - 질문 정의는 서버가 알려 준 버전의 공유 정의(@outfoot/questionnaire-definitions)로 그리고, 같은 정의로 숨은 답을 지운 뒤 제출합니다(서버도 다시 검증).
// - 제출 키는 이 화면을 연 동안 하나입니다. 결과를 모르면(응답 유실·서버 오류) 답변을 고정하고 같은 키·같은 답으로 다시 확인해 한 번만 저장되게 합니다.
// - 작성 중인 답은 링크의 유효기간 동안 이 브라우저에 암호화해 보관합니다. 복원 전에 서버에서 현재 링크와 제출 버전을 확인합니다.
// 동의 문구·개인정보·외부 AI 안내는 확정 전(O07)이라 표시하지 않습니다. 문항 문구·선택지는 확인 전(O03)입니다.

type Phase =
  | { kind: "invalid" } | { kind: "loading" } | { kind: "load-error"; message: string } | { kind: "not-found" }
  | { kind: "closed"; state: "EXPIRED" | "REVOKED" | "CLOSED"; reissued: boolean } | { kind: "submitted"; submittedAt: string | null }
  | { kind: "version-mismatch" } | { kind: "form"; definition: QuestionnaireDefinition; prefilled?: boolean } | { kind: "done"; submittedAt: string; created: boolean };

const route = useRoute();
const phase = ref<Phase>({ kind: "loading" });
const token = ref<string | null>(null);
const linkExpiresAt = ref<string | null>(null);
let submissionKey = crypto.randomUUID();
const savedRevision = ref<{ definition: QuestionnaireDefinition; version: number; answers: Record<string, AnswerValue>; mediaIds?: string[] } | null>(null);
const editingVersion = ref<number | null>(null);
const edited = ref(false);
const versionConflict = ref(false);
const canRetryEdit = ref(false);
const answers = reactive<Record<string, AnswerValue | undefined>>({});
const step = ref(0);
const returnToReview = ref(false);
const stepHeading = ref<HTMLElement | null>(null);
const showTypeError = ref(false);
const fieldErrors = ref<Record<string, string>>({});
const submitting = ref(false);
/** 결과를 모르는 제출(같은 키·같은 답으로 다시 확인). 있으면 답변을 고칠 수 없습니다. */
const unresolved = ref<Record<string, AnswerValue> | null>(null);
const frozenMediaIds = ref<string[] | null>(null);
const mediaOpened = ref(false);
const excludedPhotoIds = ref<string[]>([]);
const mediaState = ref({ readyIds: [] as string[], busy: false, unresolved: false, loaded: false });
const submitMessage = ref<{ tone: "danger" | "warning"; title: string; body: string } | null>(null);
let disposed = false;
let draftStore: ReturnType<typeof openQuestionnaireDraftStore> | undefined;
let draftWrite = 0;
let restoringDraft = false;
const draftStatus = ref<"idle" | "saving" | "saved" | "failed">("idle");

const definition = computed(() => (phase.value.kind === "form" ? phase.value.definition : null));
const answerView = computed(() => answers as Record<string, AnswerValue>);
const concernTypes = computed<ConcernType[]>(() => concernTypesOf(answerView.value));
const canAttachPhotos = computed(() => concernTypes.value.includes("NAIL"));
const submittedPhotoIds = computed(() => editingVersion.value === null ? [] : savedRevision.value?.mediaIds ?? []);
const steps = computed(() => (definition.value ? stepsFor(definition.value, concernTypes.value) : []));
const current = computed(() => steps.value[Math.min(step.value, Math.max(steps.value.length - 1, 0))]);
const stepKey = (item: QuestionnaireStep) => item.questionIds[0] ?? item.kind;
const isLast = computed(() => step.value >= steps.value.length - 1);
const progressKnown = computed(() => concernTypes.value.length > 0);
const addedStepCount = computed(() => steps.value.filter((item) => item.scope === "nail" || item.scope === "pain").length);
const locked = computed(() => submitting.value || unresolved.value !== null);
const dirty = computed(() => phase.value.kind === "form" && edited.value);
// 사진 단계를 연 뒤에는 기존 첨부 목록도 확인해야 합니다. 첫 조회 실패를 사진 없음으로 제출하지 않습니다.
const tooManyPhotos = computed(() => canAttachPhotos.value && mediaState.value.readyIds.length > mediaLimits.perQuestionnaire);
const mediaBlocksSubmit = computed(() => canAttachPhotos.value && mediaOpened.value
  && (!mediaState.value.loaded || mediaState.value.busy || mediaState.value.unresolved || tooManyPhotos.value));
watch([current, canAttachPhotos], ([value, allowed]) => {
  if (allowed && (value?.kind === "photo" || value?.kind === "review")) mediaOpened.value = true;
});
watch(canAttachPhotos, allowed => {
  if (!allowed) {
    mediaOpened.value = false;
    mediaState.value = { readyIds: [], busy: false, unresolved: false, loaded: false };
  }
});

const typeChoice = computed({
  get: () => (concernTypes.value.length === 2 ? "BOTH" : concernTypes.value[0] ?? ""),
  set: (value: string) => {
    if (locked.value) return;
    setValue("C01", value === "BOTH" ? ["NAIL", "PAIN_INSOLE"] : value ? [value] : undefined);
    if (value) showTypeError.value = false;
  },
});

const questionOf = (id: string): QuestionnaireQuestion | undefined => definition.value?.questions.find((question) => question.id === id);
const fieldsOf = (questionId: string) => (definition.value?.fields ?? []).filter((field) => field.question === questionId && field.id !== "C01");
const visible = (field: QuestionnaireField) => (definition.value ? isFieldVisible(definition.value, field, answerView.value) : false);
const visibleQuestion = (questionId: string) => fieldsOf(questionId).some(visible);
const options = (field: QuestionnaireField) => (definition.value ? [...effectiveOptions(definition.value, field, answerView.value)] : []);
const noSourceOptions = (field: QuestionnaireField) => field.optionsFrom !== undefined && options(field).length === 0;
const dropdownPrompt = (field: QuestionnaireField) => noSourceOptions(field) ? "먼저 위 질문에 답해 주세요" : "선택하세요";
const dropdownOptions = (field: QuestionnaireField) => [{ value: "", label: dropdownPrompt(field) }, ...options(field)];
// 선택지가 적은 단일 선택은 칩, 점수는 점수 버튼, 다른 답에서 정해지는 선택지(P02·대표 발톱)는 선택 상자로 둡니다.
const asRadio = (field: QuestionnaireField) => field.kind === "single" && !field.optionsFrom && options(field).length <= 6;
const stepQuestions = computed(() => (current.value?.questionIds ?? []).filter((id) => id !== "C01" && visibleQuestion(id)).map((id) => questionOf(id)!));

function setValue(id: string, value: AnswerValue | undefined): void {
  if (locked.value) return;
  answers[id] = value;
  edited.value = true;
  if (fieldErrors.value[id]) { const next = { ...fieldErrors.value }; delete next[id]; fieldErrors.value = next; }
}
/** 참/거짓 칸. 켜면 이 칸이 꺼져 있을 때만 보이는 칸(예: 발길이 모름 → 발길이)의 값을 지웁니다. */
function setToggle(field: QuestionnaireField, checked: boolean): void {
  setValue(field.id, checked || undefined);
  if (!checked) return;
  for (const other of definition.value?.fields ?? []) {
    if (other.visibleWhen && "notTrue" in other.visibleWhen && other.visibleWhen.field === field.id) setValue(other.id, undefined);
  }
}
function numberValue(event: Event): number | undefined {
  const raw = (event.target as HTMLInputElement).value.trim();
  if (raw === "") return undefined;
  const value = Number(raw);
  return Number.isFinite(value) ? value : undefined;
}
const typeOptions = [
  { value: "NAIL", label: "발톱", description: "발톱 질문 3단계" },
  { value: "PAIN_INSOLE", label: "통증·인솔", description: "통증·인솔 질문 3단계" },
  { value: "BOTH", label: "발톱 + 통증·인솔", description: "공통 질문은 한 번만" },
];
function setType(value: string | string[] | undefined): void { if (typeof value === "string") typeChoice.value = value; }
const isToes = (field: QuestionnaireField) => field.id === "N01" && field.kind === "multiple" && !field.optionsFrom && options(field).length === 10 && options(field).every(option => /^[LR][1-5]$/.test(option.value));
const inputAttrs = (field: QuestionnaireField) => ({
  id: `answer-${field.id}`, "aria-invalid": Boolean(fieldErrors.value[field.id]),
  "aria-describedby": [questionOf(field.question)?.help ? `answer-${field.question}-help` : "", fieldErrors.value[field.id] ? `answer-${field.id}-error` : ""].filter(Boolean).join(" ") || undefined,
});

async function focusStep(): Promise<void> {
  await nextTick();
  if (disposed) return;
  stepHeading.value?.focus();
  document.scrollingElement?.scrollTo?.({ top: 0, behavior: "instant" });
}
async function moveStep(direction: 1 | -1): Promise<void> {
  if (direction === 1 && current.value?.questionIds.includes("C01") && concernTypes.value.length === 0) {
    showTypeError.value = true;
    await nextTick();
    document.querySelector<HTMLInputElement>('#answer-C01 input')?.focus();
    return;
  }
  step.value = Math.max(0, Math.min(step.value + direction, steps.value.length - 1));
  await focusStep();
}
async function goToStep(index: number, fromReview = true): Promise<void> {
  returnToReview.value = fromReview;
  step.value = index;
  await focusStep();
}
async function backToReview(): Promise<void> {
  returnToReview.value = false;
  step.value = steps.value.length - 1;
  await focusStep();
}

// 확인 단계: 단계별 답과 문항별 오류(필수 미응답·서버 검증)를 보여 줍니다. 문항 코드(C/N/P)는 화면에 보이지 않습니다(P15).
const clientErrors = computed<Record<string, string>>(() => {
  if (!definition.value) return {};
  const result = validateAnswers(definition.value, cleanAnswers(definition.value, answerView.value));
  return result.ok ? {} : result.fieldErrors;
});
const reviewSections = computed(() => definition.value
  ? questionnaireReview(definition.value, answerView.value, fieldErrors.value, clientErrors.value)
  : []);
const missingRequired = computed(() => reviewSections.value.reduce((total, section) => total + section.missing, 0));
function firstMissing(): void {
  const section = reviewSections.value.find(item => item.missing > 0);
  if (section) void goToStep(section.index);
}
const errorCount = computed(() => reviewSections.value.flatMap((section) => section.rows).filter((row) => row.error).length);

function applyOpen(result: PublicQuestionnaireOpenResponse, hasCurrentDraft: boolean): void {
  const found = result.definitionVersion ? definitionByVersion(result.definitionVersion) : undefined;
  linkExpiresAt.value = result.expiresAt;
  canRetryEdit.value = false;
  savedRevision.value = found && result.revision ? { definition: found, ...result.revision } : null;
  if (result.state === "SUBMITTED" || savedRevision.value) phase.value = { kind: "submitted", submittedAt: result.submittedAt };
  else if (result.state === "OPEN" && found) {
    const defaults = hasCurrentDraft || !result.initialAnswers ? {} : cleanAnswers(found, result.initialAnswers);
    Object.assign(answers, defaults);
    phase.value = { kind: "form", definition: found, prefilled: Object.keys(defaults).length > 0 };
  } else if (result.state === "OPEN") phase.value = { kind: "version-mismatch" };
  else phase.value = { kind: "closed", state: result.state, reissued: result.revokeReason === "REISSUED" };
}

function saveDraft(): void {
  const def = definition.value;
  const currentStep = current.value;
  if (!def || !currentStep || restoringDraft || versionConflict.value || locked.value || !token.value) return;
  if (!dirty.value && !mediaOpened.value && (editingVersion.value !== null || step.value === 0) && draftStatus.value === "idle") return;
  const expiresAt = linkExpiresAt.value;
  if (!expiresAt || !(Date.parse(expiresAt) > Date.now())) {
    draftStatus.value = "failed";
    return;
  }
  const snapshot = cleanAnswers(def, answerView.value);
  const draft: QuestionnaireDraft = {
    definitionVersion: def.version,
    submissionVersion: editingVersion.value,
    answers: Object.fromEntries(Object.keys(snapshot).map(id => [id, answers[id]!])),
    step: stepKey(currentStep),
    returnToReview: returnToReview.value,
    mediaOpened: mediaOpened.value,
    excludedPhotoIds: [...excludedPhotoIds.value],
  };
  const write = ++draftWrite;
  draftStatus.value = "saving";
  draftStore ??= openQuestionnaireDraftStore(token.value);
  void draftStore.then(store => store?.save(draft, expiresAt, () => write === draftWrite)).then(saved => {
    if (write === draftWrite && !disposed) draftStatus.value = saved ? "saved" : "failed";
  });
}

watch([answers, step, returnToReview, mediaOpened, excludedPhotoIds], saveDraft, { deep: true });

function discardDraft(): void {
  draftWrite++;
  void draftStore?.then(store => store?.clear());
  draftStatus.value = "idle";
}

function restoreDraft(draft: QuestionnaireDraft): void {
  const def = definition.value;
  if (!def) return;
  restoringDraft = true;
  for (const key of Object.keys(answers)) delete answers[key];
  for (const id of Object.keys(cleanAnswers(def, draft.answers))) answers[id] = draft.answers[id];
  edited.value = true;
  // Numeric steps were saved before the introductory page was removed.
  const savedStep = typeof draft.step === "number" ? draft.step - 1 : steps.value.findIndex(item => stepKey(item) === draft.step);
  step.value = Math.max(0, Math.min(savedStep, steps.value.length - 1));
  returnToReview.value = draft.returnToReview;
  excludedPhotoIds.value = draft.excludedPhotoIds;
  mediaOpened.value = canAttachPhotos.value && (draft.mediaOpened || current.value?.kind === "photo" || current.value?.kind === "review");
  draftStatus.value = "saved";
  void nextTick(() => { restoringDraft = false; });
}

function startEditing(draft?: QuestionnaireDraft): void {
  const revision = savedRevision.value;
  if (!revision) return;
  for (const key of Object.keys(answers)) delete answers[key];
  Object.assign(answers, revision.answers);
  editingVersion.value = revision.version;
  edited.value = false;
  versionConflict.value = false;
  step.value = 0;
  returnToReview.value = false;
  showTypeError.value = false;
  fieldErrors.value = {};
  mediaOpened.value = false;
  excludedPhotoIds.value = [];
  mediaState.value = { readyIds: [], busy: false, unresolved: false, loaded: false };
  submitMessage.value = null;
  submissionKey = crypto.randomUUID();
  phase.value = { kind: "form", definition: revision.definition };
  if (draft) restoreDraft(draft);
  void focusStep();
}

async function load(focusResult = false, edit = false): Promise<void> {
  if (!token.value) { phase.value = { kind: "invalid" }; return; }
  phase.value = { kind: "loading" };
  try {
    const linkToken = token.value;
    const result = await openPublicQuestionnaire(linkToken);
    if (disposed) return;
    const writable = result.state === "OPEN" || (result.state === "SUBMITTED" && !!result.revision);
    let draft: QuestionnaireDraft | null = null;
    if (hasQuestionnaireDrafts()) {
      const store = await (draftStore ??= openQuestionnaireDraftStore(linkToken));
      if (writable && result.expiresAt) draft = await store?.read(result.expiresAt) ?? null;
      else store?.clear();
    }
    if (disposed) return;
    const matchingDraft = draft?.definitionVersion === result.definitionVersion
      && draft.submissionVersion === (result.revision?.version ?? null) ? draft : null;
    if (draft && !matchingDraft) discardDraft();
    applyOpen(result, matchingDraft !== null);
    if (savedRevision.value && (edit || matchingDraft)) startEditing(matchingDraft ?? undefined);
    else if (matchingDraft && definition.value) {
      restoreDraft(matchingDraft);
      if (!focusResult) await focusStep();
    }
  } catch (error) {
    if (disposed) return;
    phase.value = error instanceof ApiError && error.code === "NOT_FOUND"
      ? { kind: "not-found" }
      : { kind: "load-error", message: error instanceof ApiError && error.code === "NETWORK_ERROR" ? "인터넷 연결을 확인한 뒤 다시 시도해 주세요." : "잠시 후 다시 시도해 주세요." };
  }
  if (focusResult && !disposed) await focusStep();
}

const outcomeUnknown = (error: unknown) => error instanceof ApiError && (error.code === "NETWORK_ERROR" || error.code === "INVALID_RESPONSE" || (error.status >= 500 && error.code !== "CONFIG_INVALID"));

async function submit(): Promise<void> {
  const def = definition.value;
  if (!def || !token.value || submitting.value || mediaBlocksSubmit.value || versionConflict.value) return;
  const payload = unresolved.value ?? cleanAnswers(def, answerView.value);
  const mediaIds = frozenMediaIds.value ?? (canAttachPhotos.value && mediaOpened.value ? [...mediaState.value.readyIds] : []);
  if (!unresolved.value) {
    const checked = validateAnswers(def, payload);
    if (!checked.ok) {
      fieldErrors.value = checked.fieldErrors;
      submitMessage.value = { tone: "warning", title: "답하지 않았거나 확인할 질문이 있습니다", body: "아래 표시된 질문을 '수정'으로 고친 뒤 다시 제출해 주세요." };
      await focusStep();
      return;
    }
  }
  submitting.value = true;
  submitMessage.value = null;
  try {
    const attachments = editingVersion.value === null
      ? { mediaIds }
      : { expectedSubmissionVersion: editingVersion.value, revisionMediaIds: mediaIds };
    const result = await submitPublicQuestionnaire({
      token: token.value, submissionKey, definitionVersion: def.version, answers: payload, ...attachments,
    });
    discardDraft();
    if (disposed) return;
    unresolved.value = null;
    frozenMediaIds.value = null;
    phase.value = { kind: "done", submittedAt: result.submittedAt, created: result.created };
    await focusStep();
  } catch (error) {
    if (disposed) return;
    if (error instanceof ApiError && error.code === "QUESTIONNAIRE_ALREADY_SUBMITTED") {
      discardDraft();
      unresolved.value = null;
      frozenMediaIds.value = null;
      canRetryEdit.value = true;
      phase.value = { kind: "submitted", submittedAt: null };
    } else if (error instanceof ApiError && (error.code === "QUESTIONNAIRE_EXPIRED" || error.code === "QUESTIONNAIRE_REVOKED" || error.code === "QUESTIONNAIRE_CLOSED")) {
      discardDraft();
      unresolved.value = null;
      frozenMediaIds.value = null;
      phase.value = { kind: "closed", state: error.code === "QUESTIONNAIRE_EXPIRED" ? "EXPIRED" : error.code === "QUESTIONNAIRE_REVOKED" ? "REVOKED" : "CLOSED", reissued: false };
    } else if (error instanceof ApiError && error.code === "VERSION_CONFLICT") {
      discardDraft();
      unresolved.value = null;
      frozenMediaIds.value = null;
      versionConflict.value = true;
      submitMessage.value = { tone: "warning", title: "다른 창에서 새 답변을 제출했습니다", body: "현재 저장된 답변을 불러온 뒤 수정해 주세요." };
    } else if (error instanceof ApiError && error.code === "QUESTIONNAIRE_VERSION_MISMATCH") {
      discardDraft();
      unresolved.value = null;
      frozenMediaIds.value = null;
      phase.value = { kind: "version-mismatch" };
    } else if (unresolved.value !== null || outcomeUnknown(error)) {
      // 제출됐을 수 있습니다. 같은 키·같은 답으로 다시 확인하면 한 번만 저장되므로 답을 고정합니다.
      // 위의 확정된 질문지 상태 외 오류는 키 조회 전에도 날 수 있습니다(CONFIG_INVALID·본문 검증·출처·404 등).
      // 재확인 요청의 거부만으로 이전 제출을 미저장으로 바꾸거나, 검증 오류의 답 수정을 허용하지 않습니다.
      unresolved.value = payload;
      frozenMediaIds.value = mediaIds;
      submitMessage.value = { tone: "danger", title: "제출 결과를 확인하지 못했습니다", body: "접수됐을 수 있습니다. '같은 답변으로 다시 확인'을 누르면 두 번 저장되지 않습니다. 확인하기 전에는 답변을 고칠 수 없습니다." };
    } else if (error instanceof ApiError && error.code === "VALIDATION_ERROR") {
      fieldErrors.value = Object.fromEntries(Object.entries(error.fieldErrors).filter(([key]) => !key.startsWith("_")));
      submitMessage.value = { tone: "warning", title: "제출하지 않았습니다", body: Object.keys(fieldErrors.value).length ? "표시된 질문을 확인해 주세요." : "답변 형식을 확인한 뒤 다시 시도해 주세요." };
    } else if (error instanceof ApiError && error.code === "NOT_FOUND") {
      discardDraft();
      phase.value = { kind: "not-found" };
    } else if (error instanceof ApiError && error.code === "QUESTIONNAIRE_CONCERN_CONFLICT") {
      submitMessage.value = { tone: "danger", title: "제출하지 않았습니다", body: "질문지를 접수할 수 없습니다. 상담 기관에 문의해 주세요." };
    } else {
      submitMessage.value = { tone: "danger", title: "제출하지 않았습니다", body: "잠시 후 다시 시도해 주세요." };
    }
    await focusStep();
  } finally {
    if (!disposed) submitting.value = false;
  }
}

function beforeUnload(event: BeforeUnloadEvent): void {
  if (draftStatus.value !== "saving" && (!dirty.value || draftStatus.value === "saved") && !locked.value && !mediaBlocksSubmit.value) return;
  event.preventDefault();
  event.returnValue = "";
}
const formatTime = (value: string | null, hourCycle?: Intl.DateTimeFormatOptions["hourCycle"]) => (
  value ? new Intl.DateTimeFormat("ko-KR", { dateStyle: "medium", timeStyle: "short", hourCycle }).format(new Date(value)) : null
);

onMounted(() => {
  // 토큰은 주소의 조각(#)에서 한 번 읽어 메모리에만 둡니다(라우터의 hash = 브라우저 주소의 조각). 형식이 틀리면 서버에 보내지 않습니다.
  const raw = route.hash.replace(/^#/, "");
  token.value = questionnaireTokenPattern.test(raw) ? raw : null;
  window.addEventListener("beforeunload", beforeUnload);
  void load();
});
onBeforeUnmount(() => {
  disposed = true;
  token.value = null;
  window.removeEventListener("beforeunload", beforeUnload);
});

const closedText = {
  EXPIRED: { title: "링크 사용 기간이 지났습니다", action: "상담 기관에 새 링크를 요청해 주세요", body: "이 링크로는 더 이상 작성할 수 없습니다." },
  REVOKED: { title: "사용할 수 없는 링크입니다", action: "상담 기관에 문의해 주세요", body: "이 링크는 더 이상 쓸 수 없습니다." },
  CLOSED: { title: "이 링크로는 작성할 수 없습니다", action: "고칠 내용은 방문하실 때 담당자에게 말씀해 주세요", body: "상담 진행 단계가 바뀌어 질문지를 받지 않습니다." },
} as const;
</script>

<template>
  <section class="questionnaire-body">
    <template v-if="phase.kind === 'loading'">
      <h1>질문지를 불러오고 있습니다</h1>
      <p class="muted">잠시만 기다려 주세요.</p>
    </template>
    <template v-else-if="phase.kind === 'invalid' || phase.kind === 'not-found'">
      <h1 ref="stepHeading" tabindex="-1">링크를 확인할 수 없습니다</h1>
      <UiNotice title="링크 주소를 다시 확인해 주세요" tone="warning">받은 링크 전체를 다시 열어 주세요. 계속 열리지 않으면 상담 기관에 새 링크를 요청해 주세요.</UiNotice>
    </template>
    <template v-else-if="phase.kind === 'load-error'">
      <h1 ref="stepHeading" tabindex="-1">질문지를 불러오지 못했습니다</h1>
      <UiNotice title="연결에 실패했습니다" tone="danger">{{ phase.message }}</UiNotice>
      <div class="action-row"><button class="primary-button" type="button" @click="load(true)">다시 시도</button></div>
    </template>
    <template v-else-if="phase.kind === 'closed'">
      <h1 ref="stepHeading" tabindex="-1">{{ closedText[phase.state].title }}</h1>
      <UiNotice :title="phase.reissued ? '가장 최근에 받은 링크로 작성해 주세요' : closedText[phase.state].action" tone="warning">{{ phase.reissued ? '새 링크가 발급되어 이 링크는 사용할 수 없습니다.' : closedText[phase.state].body }}</UiNotice>
    </template>
    <template v-else-if="phase.kind === 'submitted'">
      <h1 ref="stepHeading" tabindex="-1">이미 제출한 질문지입니다</h1>
      <UiNotice title="답변이 접수되어 있습니다" tone="success">{{ savedRevision ? '유효기간 안에 답변을 수정하고 다시 제출할 수 있습니다.' : '다시 작성할 필요가 없습니다. 고칠 내용이 있으면 방문하실 때 담당자에게 말씀해 주세요.' }}</UiNotice>
      <dl v-if="phase.submittedAt" class="detail-grid"><div><dt>제출 시각</dt><dd>{{ formatTime(phase.submittedAt) }}</dd></div></dl>
      <button v-if="savedRevision" class="primary-button" type="button" @click="startEditing()">답변 수정</button>
      <button v-else-if="canRetryEdit" class="primary-button" type="button" @click="load(true, true)">저장된 답변 불러오기</button>
    </template>
    <template v-else-if="phase.kind === 'version-mismatch'">
      <h1 ref="stepHeading" tabindex="-1">질문지가 새로 바뀌었습니다</h1>
      <UiNotice title="화면을 새로 고쳐 주세요" tone="warning">질문지가 바뀌어 이 화면으로는 제출할 수 없습니다. 새로 고친 뒤 다시 작성해 주세요.</UiNotice>
    </template>
    <template v-else-if="phase.kind === 'done'">
      <h1 ref="stepHeading" tabindex="-1">답변이 접수되었습니다</h1>
      <p>방문하시면 담당자가 답변을 함께 확인합니다. 유효기간 안에 답변을 수정할 수 있습니다.</p>
      <UiNotice v-if="!phase.created" title="앞서 보낸 답변이 이미 접수되어 있었습니다" tone="info">같은 답변을 두 번 저장하지 않았습니다.</UiNotice>
      <dl class="detail-grid"><div><dt>제출 시각</dt><dd>{{ formatTime(phase.submittedAt) }}</dd></div></dl>
      <button class="secondary-button" type="button" @click="load(true, true)">답변 수정</button>
    </template>
    <template v-else-if="current">
      <p class="eyebrow">{{ progressKnown ? `${step + 1} / ${steps.length} 단계` : `${step + 1}단계` }}</p>
      <progress v-if="progressKnown" :value="step + 1" :max="steps.length">{{ step + 1 }} / {{ steps.length }}</progress>
      <h1 ref="stepHeading" tabindex="-1">{{ current.title }}</h1>
      <p v-if="current.questionIds.includes('C01') && linkExpiresAt" class="field-help questionnaire-expiry">
        유효기간 <time :datetime="linkExpiresAt">{{ formatTime(linkExpiresAt, "h23") }}</time>까지 · 수정 가능
      </p>
      <p v-if="phase.kind === 'form' && phase.prefilled && current.questionIds.includes('C01')" class="field-help">
        이전 회차 답변을 불러왔습니다. 달라진 내용은 수정해 주세요.
      </p>
      <UiNotice v-if="submitMessage" live :title="submitMessage.title" :tone="submitMessage.tone">{{ submitMessage.body }}<template v-if="errorCount && submitMessage.tone === 'warning'"> (확인할 질문 {{ errorCount }}개)</template></UiNotice>
      <p v-else-if="draftStatus === 'failed' && dirty" class="field-help" role="status">이 브라우저에 임시 저장하지 못했습니다.</p>

      <section v-if="current.kind === 'review'" class="form-stack">
        <p>제출 전에 답변을 확인해 주세요. 고칠 단계의 '수정'을 누르면 그 단계로 이동합니다.</p>
        <UiNotice v-if="missingRequired" title="아직 답하지 않은 필수 질문이 있습니다" tone="warning">필수 질문 {{ missingRequired }}개가 비어 있습니다. 모두 답해야 제출할 수 있습니다.<button data-test="first-missing" class="text-button" type="button" :disabled="locked" @click="firstMissing">첫 미응답 질문으로 이동</button></UiNotice>
        <QuestionnaireReviewCard v-for="section in reviewSections" :key="section.title" :section="section">
          <template #actions>
            <button class="secondary-button" type="button" :disabled="locked" @click="goToStep(section.index)">수정<span class="sr-only"> · {{ section.title }}</span></button>
          </template>
        </QuestionnaireReviewCard>
      </section>

      <section v-else-if="current.kind === 'questions'" class="form-stack">
        <div v-if="current.questionIds.includes('C01')" class="surface-card form-stack" data-question-id="C01">
          <UiChoiceGroup id="answer-C01" :model-value="typeChoice" :options="typeOptions" :legend="questionOf('C01')!.label" variant="card" required :disabled="locked" :error="showTypeError ? '상담 유형을 선택해 주세요.' : fieldErrors.C01" @update:model-value="setType" />
          <p class="muted">{{ progressKnown ? `선택한 유형에 맞는 질문 ${addedStepCount}단계가 이어집니다. 공통 질문은 한 번만 작성합니다.` : '선택한 유형에 맞는 질문이 뒤에 추가됩니다.' }}</p>
        </div>
        <UiNotice v-if="current.title === '안전 확인'" title="방문 시 함께 확인합니다">해당하는 것이 없으면 '없음'을 골라 주세요.</UiNotice>
        <div v-for="question in stepQuestions" :key="question.id" class="surface-card form-stack question-card" :data-question-id="question.id">
          <component :is="fieldsOf(question.id).every(field => field.supplementary) ? 'fieldset' : 'div'" :class="fieldsOf(question.id).every(field => field.supplementary) ? 'choice-fieldset' : 'form-stack'">
            <template v-if="fieldsOf(question.id).every(field => field.supplementary)">
              <legend>{{ question.label }} <span v-if="!fieldsOf(question.id).some(field => field.required)" class="required-mark required-mark--optional">선택</span></legend>
              <p v-if="question.help" :id="`answer-${question.id}-help`" class="field-help">{{ question.help }}</p>
            </template>
            <template v-for="field in fieldsOf(question.id).filter(visible)" :key="field.id">
              <UiScoreSelect v-if="field.kind === 'score'" :id="`answer-${field.id}`" :data-field-id="field.id" :model-value="(answers[field.id] as number | undefined)" :legend="field.supplementary ? field.label : question.label" :required="field.required" show-optional :error="fieldErrors[field.id]" :disabled="locked" min-label="불편 없음" max-label="가장 심함" @update:model-value="setValue(field.id, $event)" />
              <UiToeSelect v-else-if="isToes(field)" :id="`answer-${field.id}`" :data-field-id="field.id" :model-value="(answers[field.id] as string[] | undefined) ?? []" :legend="question.label" :required="field.required" show-optional :help="field.supplementary ? undefined : question.help" :error="fieldErrors[field.id]" :disabled="locked" @update:model-value="setValue(field.id, $event)" />
              <UiChoiceGroup v-else-if="field.kind === 'multiple' || asRadio(field)" :id="`answer-${field.id}`" :data-field-id="field.id" :model-value="(answers[field.id] as string | string[] | undefined)" :options="options(field)" :multiple="field.kind === 'multiple'" :legend="field.supplementary ? field.label : question.label" :required="field.required" show-optional :help="field.supplementary ? undefined : question.help" :error="fieldErrors[field.id]" :disabled="locked" @update:model-value="setValue(field.id, $event)" />
              <label v-else-if="field.kind === 'toggle'" class="checkbox-row" :data-field-id="field.id">
                <input v-bind="inputAttrs(field)" type="checkbox" :checked="answers[field.id] === true" :disabled="locked" @change="setToggle(field, ($event.target as HTMLInputElement).checked)"> {{ field.label }}
                <span v-if="fieldErrors[field.id]" :id="`answer-${field.id}-error`" class="field-error">{{ fieldErrors[field.id] }}</span>
              </label>
              <div v-else-if="field.kind === 'single'" class="stacked-label">
                <UiSelect
                  :id="`answer-${field.id}`"
                  :data-field-id="field.id"
                  :model-value="(answers[field.id] as string | undefined) ?? ''"
                  :options="dropdownOptions(field)"
                  :placeholder="dropdownPrompt(field)"
                  :disabled="locked || noSourceOptions(field)"
                  :required="field.required"
                  :invalid="inputAttrs(field)['aria-invalid']"
                  :described-by="inputAttrs(field)['aria-describedby']"
                  @change="setValue(field.id, $event || undefined)"
                >
                  <template #label>
                    <span class="label-row">{{ field.supplementary ? field.label : question.label }} <span class="required-mark" :class="{ 'required-mark--optional': !field.required }">{{ field.required ? '필수' : '선택' }}</span></span>
                  </template>
                </UiSelect>
                <span v-if="fieldErrors[field.id]" :id="`answer-${field.id}-error`" class="field-error">{{ fieldErrors[field.id] }}</span>
              </div>
              <label v-else class="stacked-label" :data-field-id="field.id">
                <span class="label-row">{{ field.supplementary ? field.label : question.label }} <span class="required-mark" :class="{ 'required-mark--optional': !field.required }">{{ field.required ? '필수' : '선택' }}</span></span>
                <input v-if="field.kind === 'integer'" v-bind="inputAttrs(field)" type="number" inputmode="numeric" :min="field.min" :max="field.max" :value="answers[field.id] ?? ''" :disabled="locked" @input="setValue(field.id, numberValue($event))">
                <input v-else-if="field.maxLength !== undefined && field.maxLength <= 40" v-bind="inputAttrs(field)" type="text" :maxlength="field.maxLength" :value="answers[field.id] ?? ''" :disabled="locked" @input="setValue(field.id, ($event.target as HTMLInputElement).value)">
                <textarea v-else v-bind="inputAttrs(field)" :maxlength="field.maxLength" :value="(answers[field.id] as string | undefined) ?? ''" :required="field.required" :disabled="locked" @input="setValue(field.id, ($event.target as HTMLTextAreaElement).value)" />
                <span v-if="fieldErrors[field.id]" :id="`answer-${field.id}-error`" class="field-error">{{ fieldErrors[field.id] }}</span>
              </label>
              <p v-if="field.kind !== 'score' && !isToes(field) && field.kind !== 'multiple' && !asRadio(field) && !field.supplementary && question.help" :id="`answer-${field.id}-help`" class="field-help">{{ question.help }}</p>
            </template>
          </component>
        </div>
      </section>

      <MediaPanel v-if="token && mediaOpened && canAttachPhotos" v-show="current.kind === 'photo'" :access="{ kind: 'public', token }" :disabled="locked" :submitted-photo-ids="submittedPhotoIds" :initial-excluded-photo-ids="excludedPhotoIds" @photo-exclusions="excludedPhotoIds = $event; edited = true" @state="mediaState = $event" />
      <p v-if="current.kind === 'review' && canAttachPhotos" class="field-help">제출할 사진 {{ (frozenMediaIds ?? mediaState.readyIds).length }}장</p>
      <UiNotice v-if="tooManyPhotos && current.kind === 'review'" title="첨부 사진은 최대 5장입니다" tone="warning">사진 단계에서 사진을 빼고 다시 확인해 주세요.</UiNotice>
      <UiNotice v-else-if="mediaBlocksSubmit && current.kind === 'review'" title="사진 처리를 확인한 뒤 제출할 수 있습니다" tone="warning">사진 단계에서 업로드 상태를 확인해 주세요.</UiNotice>
      <div class="questionnaire-actions">
        <button v-if="versionConflict" class="secondary-button questionnaire-action-wide" type="button" @click="load(true, true)">저장된 답변 불러오기</button>
        <button v-if="step > 0" class="secondary-button" type="button" :disabled="locked" @click="moveStep(-1)">이전</button>
        <button v-if="!isLast" class="primary-button" type="button" @click="moveStep(1)">다음</button>
        <button v-else class="primary-button" type="button" :disabled="submitting || mediaBlocksSubmit || versionConflict" @click="submit">{{ submitting ? '제출 중…' : unresolved ? '같은 답변으로 다시 확인' : '제출하기' }}</button>
        <button v-if="returnToReview && !isLast" class="secondary-button questionnaire-action-wide" type="button" :disabled="locked" @click="backToReview">답변 확인으로</button>
      </div>
    </template>
  </section>
</template>

<style scoped>
.questionnaire-expiry { margin-block-start: calc(0px - var(--space-2)); }
</style>
