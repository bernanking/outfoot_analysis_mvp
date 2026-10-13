<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from "vue";
import { useRoute } from "vue-router";
import { questionnaireTokenPattern, type PublicQuestionnaireOpenResponse } from "@outfoot/contracts";
import {
  answerText, cleanAnswers, concernTypesOf, definitionByVersion, effectiveOptions, fieldMap, isAnswered, isFieldVisible, stepsFor, toggleOption, validateAnswers,
  type AnswerValue, type ConcernType, type QuestionnaireDefinition, type QuestionnaireField, type QuestionnaireQuestion,
} from "@outfoot/questionnaire-definitions";
import UiNotice from "../ui/UiNotice.vue";
import MediaPanel from "../media/MediaPanel.vue";
import { ApiError } from "../../services/http";
import { openPublicQuestionnaire, submitPublicQuestionnaire } from "../../services/publicQuestionnaire";

// 환자 사전질문지 작성·제출(S06, T07 실제 연결, 구현 제안 P40~P42). 링크는 `/q#<토큰>`이고 토큰은 이 화면의 메모리에만 둡니다
// (주소의 조각은 서버로 전송되지 않음, 브라우저 저장소·로그에 넣지 않음). 직원 로그인·직원 화면과 무관하며 직원 토큰을 보내지 않습니다.
// - 질문 정의는 서버가 알려 준 버전의 공유 정의(@outfoot/questionnaire-definitions)로 그리고, 같은 정의로 숨은 답을 지운 뒤 제출합니다(서버도 다시 검증).
// - 제출 키는 이 화면을 연 동안 하나입니다. 결과를 모르면(응답 유실·서버 오류) 답변을 고정하고 같은 키·같은 답으로 다시 확인해 한 번만 저장되게 합니다.
// - 답변 원문은 이 화면 메모리에만 있고 저장소에 남기지 않습니다(새로 고치면 처음부터). 작성 중 창을 닫으면 브라우저가 확인합니다.
// 동의 문구·개인정보·외부 AI 안내는 확정 전(O07)이라 표시하지 않고 시험 운영 안내만 둡니다. 문항 문구·선택지는 확인 전(O03)입니다.

type Phase =
  | { kind: "invalid" } | { kind: "loading" } | { kind: "load-error"; message: string } | { kind: "not-found" }
  | { kind: "closed"; state: "EXPIRED" | "REVOKED" | "CLOSED"; reissued: boolean } | { kind: "submitted"; submittedAt: string | null }
  | { kind: "version-mismatch" } | { kind: "form"; definition: QuestionnaireDefinition } | { kind: "done"; submittedAt: string; created: boolean };

const route = useRoute();
const phase = ref<Phase>({ kind: "loading" });
const token = ref<string | null>(null);
const submissionKey = crypto.randomUUID();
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
const mediaState = ref({ readyIds: [] as string[], busy: false, unresolved: false, hasAssets: false, loaded: false });
const submitMessage = ref<{ tone: "danger" | "warning"; title: string; body: string } | null>(null);
let disposed = false;

const definition = computed(() => (phase.value.kind === "form" ? phase.value.definition : null));
const fields = computed(() => (definition.value ? fieldMap(definition.value) : new Map<string, QuestionnaireField>()));
const answerView = computed(() => answers as Record<string, AnswerValue>);
const concernTypes = computed<ConcernType[]>(() => concernTypesOf(answerView.value));
const steps = computed(() => (definition.value ? stepsFor(definition.value, concernTypes.value) : []));
const current = computed(() => steps.value[Math.min(step.value, Math.max(steps.value.length - 1, 0))]);
const isLast = computed(() => step.value >= steps.value.length - 1);
const progressKnown = computed(() => concernTypes.value.length > 0);
const addedStepCount = computed(() => steps.value.filter((item) => item.scope === "nail" || item.scope === "pain").length);
const locked = computed(() => submitting.value || unresolved.value !== null);
const dirty = computed(() => phase.value.kind === "form" && Object.values(answers).some((value) => isAnswered(value)));
// 사진 단계를 연 뒤에는 기존 첨부 목록도 확인해야 합니다. 첫 조회 실패를 사진 없음으로 제출하지 않습니다.
const mediaBlocksSubmit = computed(() => (mediaOpened.value && !mediaState.value.loaded) || mediaState.value.busy || mediaState.value.unresolved);
watch(current, value => { if (value?.kind === "photo") mediaOpened.value = true; });

const typeChoice = computed({
  get: () => (concernTypes.value.length === 2 ? "BOTH" : concernTypes.value[0] ?? ""),
  set: (value: string) => {
    answers.C01 = value === "BOTH" ? ["NAIL", "PAIN_INSOLE"] : value ? [value] : undefined;
    if (value) showTypeError.value = false;
  },
});

const questionOf = (id: string): QuestionnaireQuestion | undefined => definition.value?.questions.find((question) => question.id === id);
const fieldsOf = (questionId: string) => (definition.value?.fields ?? []).filter((field) => field.question === questionId && field.id !== "C01");
const visible = (field: QuestionnaireField) => (definition.value ? isFieldVisible(definition.value, field, answerView.value) : false);
const visibleQuestion = (questionId: string) => fieldsOf(questionId).some(visible);
const options = (field: QuestionnaireField) => (definition.value ? effectiveOptions(definition.value, field, answerView.value) : []);
// 선택지가 적은 단일 선택은 라디오, 점수·다른 답에서 정해지는 선택지(P02·대표 발톱)는 선택 상자로 둡니다(P15).
const asRadio = (field: QuestionnaireField) => field.kind === "single" && !field.optionsFrom && options(field).length <= 6;
const stepQuestions = computed(() => (current.value?.questionIds ?? []).filter((id) => id !== "C01" && visibleQuestion(id)).map((id) => questionOf(id)!));

function setValue(id: string, value: AnswerValue | undefined): void {
  if (locked.value) return;
  answers[id] = value;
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
function toggle(field: QuestionnaireField, value: string): void {
  setValue(field.id, toggleOption(field, (answers[field.id] as string[] | undefined) ?? [], value));
}
function numberValue(event: Event): number | undefined {
  const raw = (event.target as HTMLInputElement | HTMLSelectElement).value.trim();
  if (raw === "") return undefined;
  const value = Number(raw);
  return Number.isFinite(value) ? value : undefined;
}
const isChecked = (field: QuestionnaireField, value: string) => ((answers[field.id] as string[] | undefined) ?? []).includes(value);

async function focusStep(): Promise<void> {
  await nextTick();
  stepHeading.value?.focus();
  document.scrollingElement?.scrollTo?.({ top: 0, behavior: "instant" });
}
async function moveStep(direction: 1 | -1): Promise<void> {
  if (direction === 1 && current.value?.questionIds.includes("C01") && concernTypes.value.length === 0) {
    showTypeError.value = true;
    await nextTick();
    document.getElementById("consultation-type-NAIL")?.focus();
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
interface ReviewRow { id: string; label: string; text: string; required: boolean; supplementary: boolean; error: string | null }
const clientErrors = computed<Record<string, string>>(() => {
  if (!definition.value) return {};
  const result = validateAnswers(definition.value, cleanAnswers(definition.value, answerView.value));
  return result.ok ? {} : result.fieldErrors;
});
const reviewSections = computed(() => steps.value.map((item, index) => ({ ...item, index })).filter((item) => item.kind === "questions").map((item) => ({
  ...item,
  rows: item.questionIds.flatMap((questionId): ReviewRow[] => {
    const question = questionOf(questionId)!;
    const shown = (questionId === "C01" ? [fields.value.get("C01")!] : fieldsOf(questionId)).filter(visible);
    return shown.map((field) => ({
      id: field.id, label: field.supplementary ? field.label : question.label, required: field.required, supplementary: Boolean(field.supplementary),
      text: (definition.value && answerText(definition.value, field, answerView.value)) ?? "미응답",
      error: fieldErrors.value[field.id] ?? (field.required ? clientErrors.value[field.id] ?? null : null),
    }));
  }),
})));
const missingRequired = computed(() => reviewSections.value.flatMap((section) => section.rows).filter((row) => row.required && row.text === "미응답").length);
const errorCount = computed(() => reviewSections.value.flatMap((section) => section.rows).filter((row) => row.error).length);

function applyOpen(result: PublicQuestionnaireOpenResponse): void {
  if (result.state === "OPEN") {
    const found = result.definitionVersion ? definitionByVersion(result.definitionVersion) : undefined;
    phase.value = found ? { kind: "form", definition: found } : { kind: "version-mismatch" };
  } else if (result.state === "SUBMITTED") phase.value = { kind: "submitted", submittedAt: result.submittedAt };
  else phase.value = { kind: "closed", state: result.state, reissued: result.revokeReason === "REISSUED" };
}

async function load(): Promise<void> {
  if (!token.value) { phase.value = { kind: "invalid" }; return; }
  phase.value = { kind: "loading" };
  try {
    const result = await openPublicQuestionnaire(token.value);
    if (!disposed) applyOpen(result);
  } catch (error) {
    if (disposed) return;
    phase.value = error instanceof ApiError && error.code === "NOT_FOUND"
      ? { kind: "not-found" }
      : { kind: "load-error", message: error instanceof ApiError && error.code === "NETWORK_ERROR" ? "인터넷 연결을 확인한 뒤 다시 시도해 주세요." : "잠시 후 다시 시도해 주세요." };
  }
}

const outcomeUnknown = (error: unknown) => error instanceof ApiError && (error.code === "NETWORK_ERROR" || error.code === "INVALID_RESPONSE" || (error.status >= 500 && error.code !== "CONFIG_INVALID"));

async function submit(): Promise<void> {
  const def = definition.value;
  if (!def || !token.value || submitting.value || mediaBlocksSubmit.value) return;
  const payload = unresolved.value ?? cleanAnswers(def, answerView.value);
  const mediaIds = frozenMediaIds.value ?? (concernTypes.value.includes("NAIL") ? [...mediaState.value.readyIds] : []);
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
    const result = await submitPublicQuestionnaire({ token: token.value, submissionKey, definitionVersion: def.version, answers: payload, mediaIds });
    if (disposed) return;
    unresolved.value = null;
    frozenMediaIds.value = null;
    phase.value = { kind: "done", submittedAt: result.submittedAt, created: result.created };
    await focusStep();
  } catch (error) {
    if (disposed) return;
    if (error instanceof ApiError && error.code === "QUESTIONNAIRE_ALREADY_SUBMITTED") {
      unresolved.value = null;
      frozenMediaIds.value = null;
      phase.value = { kind: "submitted", submittedAt: null };
    } else if (error instanceof ApiError && (error.code === "QUESTIONNAIRE_EXPIRED" || error.code === "QUESTIONNAIRE_REVOKED" || error.code === "QUESTIONNAIRE_CLOSED")) {
      unresolved.value = null;
      frozenMediaIds.value = null;
      phase.value = { kind: "closed", state: error.code === "QUESTIONNAIRE_EXPIRED" ? "EXPIRED" : error.code === "QUESTIONNAIRE_REVOKED" ? "REVOKED" : "CLOSED", reissued: false };
    } else if (error instanceof ApiError && error.code === "QUESTIONNAIRE_VERSION_MISMATCH") {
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
      phase.value = { kind: "not-found" };
    } else if (error instanceof ApiError && error.code === "QUESTIONNAIRE_CONCERN_CONFLICT") {
      submitMessage.value = { tone: "danger", title: "제출하지 않았습니다", body: "질문지를 접수할 수 없습니다. 상담 기관에 문의해 주세요." };
    } else {
      submitMessage.value = { tone: "danger", title: "제출하지 않았습니다", body: "잠시 후 다시 시도해 주세요." };
    }
  } finally {
    if (!disposed) submitting.value = false;
  }
}

function beforeUnload(event: BeforeUnloadEvent): void {
  if (!dirty.value && unresolved.value === null && !mediaBlocksSubmit.value) return;
  event.preventDefault();
}
const formatTime = (value: string | null) => (value ? new Intl.DateTimeFormat("ko-KR", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value)) : null);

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
  EXPIRED: { title: "링크 사용 기간이 지났습니다", body: "이 링크로는 더 이상 작성할 수 없습니다. 상담 기관에 새 링크를 요청해 주세요." },
  REVOKED: { title: "사용할 수 없는 링크입니다", body: "이 링크는 더 이상 쓸 수 없습니다. 상담 기관에 문의해 주세요." },
  CLOSED: { title: "이 링크로는 작성할 수 없습니다", body: "상담 진행 단계가 바뀌어 질문지를 받지 않습니다. 고칠 내용은 방문하실 때 담당자에게 말씀해 주세요." },
} as const;
</script>

<template>
  <section class="questionnaire-body" aria-live="polite">
    <template v-if="phase.kind === 'loading'">
      <h1>질문지를 불러오고 있습니다</h1>
      <p class="muted">잠시만 기다려 주세요.</p>
    </template>
    <template v-else-if="phase.kind === 'invalid' || phase.kind === 'not-found'">
      <h1>링크를 확인할 수 없습니다</h1>
      <UiNotice title="링크 주소를 다시 확인해 주세요" tone="warning">받은 링크 전체를 다시 열어 주세요. 계속 열리지 않으면 상담 기관에 새 링크를 요청해 주세요.</UiNotice>
    </template>
    <template v-else-if="phase.kind === 'load-error'">
      <h1>질문지를 불러오지 못했습니다</h1>
      <UiNotice title="연결에 실패했습니다" tone="danger">{{ phase.message }}</UiNotice>
      <div class="action-row"><button class="primary-button" type="button" @click="load">다시 시도</button></div>
    </template>
    <template v-else-if="phase.kind === 'closed'">
      <h1>{{ closedText[phase.state].title }}</h1>
      <UiNotice :title="closedText[phase.state].title" tone="warning">{{ phase.reissued ? '새 링크가 발급되어 이 링크는 사용할 수 없습니다. 가장 최근에 받은 링크로 작성해 주세요.' : closedText[phase.state].body }}</UiNotice>
    </template>
    <template v-else-if="phase.kind === 'submitted'">
      <h1>이미 제출한 질문지입니다</h1>
      <UiNotice title="답변이 접수되어 있습니다" tone="success">다시 작성할 필요가 없습니다. 고칠 내용이 있으면 방문하실 때 담당자에게 말씀해 주세요.</UiNotice>
      <dl v-if="phase.submittedAt" class="detail-grid"><div><dt>제출 시각</dt><dd>{{ formatTime(phase.submittedAt) }}</dd></div></dl>
    </template>
    <template v-else-if="phase.kind === 'version-mismatch'">
      <h1>질문지가 새로 바뀌었습니다</h1>
      <UiNotice title="화면을 새로 고쳐 주세요" tone="warning">질문지가 바뀌어 이 화면으로는 제출할 수 없습니다. 새로 고친 뒤 다시 작성해 주세요.</UiNotice>
    </template>
    <template v-else-if="phase.kind === 'done'">
      <h1 ref="stepHeading" tabindex="-1">답변이 접수되었습니다</h1>
      <p>방문하시면 담당자가 답변을 함께 다시 확인합니다. 다시 작성하지 않아도 되며, 이 창을 닫아도 됩니다.</p>
      <UiNotice v-if="!phase.created" title="앞서 보낸 답변이 이미 접수되어 있었습니다" tone="info">같은 답변을 두 번 저장하지 않았습니다.</UiNotice>
      <dl class="detail-grid"><div><dt>제출 시각</dt><dd>{{ formatTime(phase.submittedAt) }}</dd></div></dl>
    </template>
    <template v-else-if="current">
      <p class="eyebrow">{{ progressKnown ? `${step + 1} / ${steps.length} 단계` : `${step + 1}단계` }}</p>
      <progress v-if="progressKnown" :value="step + 1" :max="steps.length">{{ step + 1 }} / {{ steps.length }}</progress>
      <h1 ref="stepHeading" tabindex="-1">{{ current.title }}</h1>

      <section v-if="current.kind === 'intro'" class="surface-card form-stack">
        <h2>작성 안내</h2>
        <p>상담 유형에 따라 질문이 달라집니다. 방문하시면 담당자가 답변을 다시 확인합니다. 제출한 뒤에는 이 화면에서 고칠 수 없습니다.</p>
        <UiNotice title="시험 운영 중 · 안내 문구 확정 전">개인정보 동의와 외부 AI 활용 안내는 확정 전이라 아직 표시하지 않습니다. 시험 운영 중에는 실제 개인정보 대신 안내받은 시험용 정보만 입력해 주세요.</UiNotice>
      </section>

      <section v-else-if="current.kind === 'photo'" class="surface-card form-stack">
        <h2>발톱 사진 · 선택</h2>
        <p>사진 없이 제출할 수 있으며, 필요하면 방문하실 때 촬영합니다. 등록 완료한 사진 중 첨부를 선택한 사진만 질문지에 함께 제출합니다.</p>
      </section>

      <section v-else-if="current.kind === 'review'" class="form-stack">
        <p>제출 전에 답변을 확인해 주세요. 고칠 단계의 '수정'을 누르면 그 단계로 이동합니다.</p>
        <UiNotice v-if="missingRequired" title="아직 답하지 않은 필수 질문이 있습니다" tone="warning">필수 질문 {{ missingRequired }}개가 비어 있습니다. 모두 답해야 제출할 수 있습니다.</UiNotice>
        <section v-for="section in reviewSections" :key="section.title" class="surface-card review-section" :aria-label="`${section.title} 답변`">
          <div class="surface-heading"><h2>{{ section.title }}</h2><button class="secondary-button" type="button" :disabled="locked" @click="goToStep(section.index)">수정<span class="sr-only"> · {{ section.title }}</span></button></div>
          <dl class="review-list">
            <div v-for="row in section.rows" :key="row.id" :data-question-id="row.id" :class="{ 'review-sub': row.supplementary }">
              <dt>{{ row.label }}</dt>
              <dd :class="{ 'review-missing': (row.text === '미응답' && row.required) || row.error }">{{ row.text }}<span v-if="row.error && row.text !== '미응답'" class="field-error"> · {{ row.error }}</span></dd>
            </div>
          </dl>
        </section>
      </section>

      <section v-else class="form-stack">
        <fieldset v-if="current.questionIds.includes('C01')" class="surface-card form-stack choice-fieldset" data-question-id="C01" :aria-describedby="showTypeError ? 'consultation-type-error' : 'consultation-type-help'">
          <legend>{{ questionOf('C01')?.label }} <span class="required-mark">필수</span></legend>
          <label class="checkbox-row"><input id="consultation-type-NAIL" v-model="typeChoice" type="radio" name="consultation-type" value="NAIL" :disabled="locked"> 발톱</label>
          <label class="checkbox-row"><input v-model="typeChoice" type="radio" name="consultation-type" value="PAIN_INSOLE" :disabled="locked"> 통증·인솔</label>
          <label class="checkbox-row"><input v-model="typeChoice" type="radio" name="consultation-type" value="BOTH" :disabled="locked"> 발톱 + 통증·인솔</label>
          <p v-if="showTypeError || fieldErrors.C01" id="consultation-type-error" class="field-error">상담 유형을 선택해 주세요.</p>
          <p id="consultation-type-help" class="muted">{{ progressKnown ? `선택한 유형에 맞는 질문 ${addedStepCount}단계가 이어집니다. 공통 질문은 한 번만 작성합니다.` : '선택한 유형에 맞는 질문이 뒤에 추가됩니다.' }}</p>
        </fieldset>
        <UiNotice v-if="current.title === '안전 확인'" title="방문 시 함께 확인합니다">해당하는 것이 없으면 '없음'을 골라 주세요.</UiNotice>
        <div v-for="question in stepQuestions" :key="question.id" class="surface-card form-stack question-card" :data-question-id="question.id">
          <template v-for="field in fieldsOf(question.id).filter(visible)" :key="field.id">
            <fieldset v-if="field.kind === 'multiple'" class="choice-fieldset" :aria-required="field.required" :data-field-id="field.id">
              <legend>{{ field.supplementary ? field.label : question.label }} <span class="required-mark" :class="{ 'required-mark--optional': !field.required }">{{ field.required ? '필수' : '선택' }}</span></legend>
              <p v-if="!field.supplementary && question.help" class="muted">{{ question.help }}</p>
              <div class="choice-grid"><label v-for="option in options(field)" :key="option.value" class="checkbox-row"><input type="checkbox" :checked="isChecked(field, option.value)" :disabled="locked" @change="toggle(field, option.value)"> {{ option.label }}</label></div>
              <p v-if="options(field).some((option) => option.exclusive)" class="field-help">‘없음’을 고르면 다른 선택은 해제됩니다.</p>
              <p v-if="fieldErrors[field.id]" class="field-error">{{ fieldErrors[field.id] }}</p>
            </fieldset>
            <fieldset v-else-if="asRadio(field)" class="choice-fieldset" :aria-required="field.required" :data-field-id="field.id">
              <legend>{{ field.supplementary ? field.label : question.label }} <span class="required-mark" :class="{ 'required-mark--optional': !field.required }">{{ field.required ? '필수' : '선택' }}</span></legend>
              <p v-if="!field.supplementary && question.help" class="muted">{{ question.help }}</p>
              <div class="choice-grid"><label v-for="option in options(field)" :key="option.value" class="checkbox-row"><input type="radio" :name="`answer-${field.id}`" :value="option.value" :checked="answers[field.id] === option.value" :disabled="locked" @change="setValue(field.id, option.value)"> {{ option.label }}</label></div>
              <p v-if="fieldErrors[field.id]" class="field-error">{{ fieldErrors[field.id] }}</p>
            </fieldset>
            <label v-else-if="field.kind === 'toggle'" class="checkbox-row" :data-field-id="field.id"><input type="checkbox" :checked="answers[field.id] === true" :disabled="locked" @change="setToggle(field, ($event.target as HTMLInputElement).checked)"> {{ field.label }}</label>
            <label v-else class="stacked-label" :data-field-id="field.id">
              <span class="label-row">{{ field.supplementary ? field.label : question.label }} <span class="required-mark" :class="{ 'required-mark--optional': !field.required }">{{ field.required ? '필수' : '선택' }}</span></span>
              <select v-if="field.kind === 'single' || field.kind === 'score'" :value="answers[field.id] ?? ''" :disabled="locked || (field.optionsFrom !== undefined && options(field).length === 0)" @change="setValue(field.id, field.kind === 'score' ? numberValue($event) : (($event.target as HTMLSelectElement).value || undefined))">
                <option value="">{{ field.optionsFrom && options(field).length === 0 ? '먼저 위 질문에 답해 주세요' : '선택하세요' }}</option>
                <template v-if="field.kind === 'score'"><option v-for="score in 11" :key="score - 1" :value="score - 1">{{ score - 1 }}</option></template>
                <template v-else><option v-for="option in options(field)" :key="option.value" :value="option.value">{{ option.label }}</option></template>
              </select>
              <input v-else-if="field.kind === 'integer'" type="number" inputmode="numeric" :min="field.min" :max="field.max" :value="answers[field.id] ?? ''" :disabled="locked" @input="setValue(field.id, numberValue($event))">
              <input v-else-if="field.maxLength !== undefined && field.maxLength <= 40" type="text" :maxlength="field.maxLength" :value="answers[field.id] ?? ''" :disabled="locked" @input="setValue(field.id, ($event.target as HTMLInputElement).value)">
              <textarea v-else :maxlength="field.maxLength" :value="(answers[field.id] as string | undefined) ?? ''" :required="field.required" :disabled="locked" @input="setValue(field.id, ($event.target as HTMLTextAreaElement).value)" />
              <span v-if="!field.supplementary && question.help" class="field-help">{{ question.help }}</span>
              <span v-if="fieldErrors[field.id]" class="field-error">{{ fieldErrors[field.id] }}</span>
            </label>
          </template>
        </div>
      </section>

      <UiNotice v-if="!concernTypes.includes('NAIL') && (mediaState.hasAssets || mediaState.unresolved)" title="발톱 유형에서 올린 사진은 이번 답변에 첨부하지 않습니다" tone="warning">사진은 자동 삭제되지 않습니다. 아래 목록에서 필요 없는 사진을 삭제하거나, 발톱 유형을 다시 선택해 첨부할 수 있습니다.</UiNotice>
      <MediaPanel v-if="token && mediaOpened" v-show="current.kind === 'photo' || !concernTypes.includes('NAIL') && (mediaState.hasAssets || mediaState.unresolved)" :access="{ kind: 'public', token }" :disabled="locked" @state="mediaState = $event" />
      <p v-if="current.kind === 'review' && concernTypes.includes('NAIL')" class="field-help">제출할 사진 {{ (frozenMediaIds ?? mediaState.readyIds).length }}장 · 등록 완료하고 첨부를 선택한 사진만 제출합니다.</p>
      <UiNotice v-if="mediaBlocksSubmit" title="사진 처리를 확인한 뒤 제출할 수 있습니다" tone="warning">사진 목록이나 처리 결과를 아직 확인하지 못했습니다. 사진 단계에서 목록을 다시 확인하고, 완료 확인 전 사진이 있으면 확인하거나 삭제해 주세요.</UiNotice>
      <UiNotice v-if="submitMessage" live :title="submitMessage.title" :tone="submitMessage.tone">{{ submitMessage.body }}<template v-if="errorCount && submitMessage.tone === 'warning'"> (확인할 질문 {{ errorCount }}개)</template></UiNotice>
      <div class="questionnaire-actions">
        <button class="secondary-button" type="button" :disabled="step === 0 || locked" @click="moveStep(-1)">이전</button>
        <button v-if="returnToReview && !isLast" class="secondary-button" type="button" :disabled="locked" @click="backToReview">답변 확인으로</button>
        <button v-if="!isLast" class="primary-button" type="button" @click="moveStep(1)">다음</button>
        <button v-else class="primary-button" type="button" :disabled="submitting || mediaBlocksSubmit" @click="submit">{{ submitting ? '제출 중…' : unresolved ? '같은 답변으로 다시 확인' : '제출하기' }}</button>
      </div>
    </template>
  </section>
</template>
