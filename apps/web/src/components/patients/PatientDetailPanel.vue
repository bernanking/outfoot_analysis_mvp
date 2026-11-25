<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { RouterLink } from "vue-router";
import { consultationStatusSchema, type ConsultationStatus, type PatientConsultation, type PatientDetail, type PatientSummary } from "@outfoot/contracts";
import { safetySummary } from "../consultations/consultationFormat";
import DataList from "../lists/DataList.vue";
import { defaultStepFor, workSteps } from "../../app/workSteps";
import UiBreadcrumb from "../ui/UiBreadcrumb.vue";
import UiNotice from "../ui/UiNotice.vue";
import UiSelect from "../ui/UiSelect.vue";
import UiStatusBadge from "../ui/UiStatusBadge.vue";
import DuplicateCandidates from "./DuplicateCandidates.vue";
import LeaveGuardDialog from "./LeaveGuardDialog.vue";
import PatientForm from "./PatientForm.vue";
import { draftChanged, draftFromDetail, readDraft, type PatientDraft } from "./patientDraft";
import { addressText, ageText, concernText, consultationStatusLabel, consultationStatusTone, decisionLabel, formatDate, formatDateTime, phoneText, sexLabel } from "./patientFormat";
import { ApiError } from "../../services/http";
import { getPatient, listPatientConsultations, updatePatient } from "../../services/patients";
import { useSessionStore } from "../../stores/session";
import { useUnsavedGuard } from "../../composables/useUnsavedGuard";
import { usePatientListStore } from "../../stores/patientList";

// 환자 상세·수정·상담 회차(T05, 실제 API 연결). 같은 기관 직원은 조회·수정할 수 있고(docs/03), 기관 경계는 서버가 지킵니다.
// 수정은 화면에서 본 version으로 저장해 다른 직원의 최신 수정을 덮어쓰지 않습니다(AT-19). T06부터 새 상담 접수와 회차의 접수 상세가 실제로 연결되고,
// 회차별 수정 가능 여부(canEdit)는 서버가 판단한 값을 표시합니다. 상담 작업 화면(사전답변·방문상담 등)은 T07~T08입니다.
// 충돌·결과 불명 뒤 다시 읽은 저장값은 상세 상태에도 반영해, 수정을 취소하거나 다시 편집할 때 그 값과 버전을 씁니다(2026-10-05 검토 보완).
// 다시 읽지 못하면 화면 값을 "마지막으로 불러온 값"으로 표시하고 다시 불러오기 전에는 수정을 시작하지 않습니다.

type Message = { tone: "info" | "warning" | "danger" | "success"; title: string; body: string };
const props = defineProps<{ patientId: string }>();
const session = useSessionStore();
const patient = ref<PatientDetail | null>(null);
const loadState = ref<"loading" | "ready" | "not-found" | "error">("loading");
const loadError = ref("");
const consultations = ref<PatientConsultation[]>([]);
const historyState = ref<"loading" | "ready" | "error">("loading");
/**
 * 회차 상태 필터(S04, 화면에서만 거름). 서버가 돌려준 삭제되지 않은 전체 회차(회차 내림차순)를 그대로 두고 표시만 거릅니다.
 * 이 화면은 환자 ID로 새로 만들어지므로(PatientsPage :key) 다른 환자로 이동하면 "전체"로 돌아갑니다.
 */
const statusFilter = ref<"ALL" | ConsultationStatus>("ALL");
const statusOptions: ReadonlyArray<{ value: "ALL" | ConsultationStatus; label: string }> = [
  { value: "ALL", label: "전체" },
  ...consultationStatusSchema.options.map((value) => ({ value, label: consultationStatusLabel[value] })),
];
const visibleConsultations = computed(() => (statusFilter.value === "ALL" ? consultations.value : consultations.value.filter((item) => item.status === statusFilter.value)));
const historyCount = computed(() => (statusFilter.value === "ALL"
  ? `전체 ${consultations.value.length}회`
  : `전체 ${consultations.value.length}회 중 ${consultationStatusLabel[statusFilter.value]} ${visibleConsultations.value.length}회`));
const historyColumns = [
  { key: "round", label: "회차·접수일" }, { key: "type", label: "상담 유형", class: "compact" },
  { key: "status", label: "상태" }, { key: "practitioner", label: "담당자", class: "compact" },
  { key: "decision", label: "결론", class: "compact" }, { key: "safety", label: "주의" },
];
// 회차 응답에는 질문지 링크 상태가 없으므로 제출을 추측하지 않고 기존 기본 단계 규칙을 적용합니다.
const historyStep = (item: PatientConsultation) => workSteps.find((step) => step.key === defaultStepFor(item.status, null))!;
const historyTo = (item: PatientConsultation) => historyStep(item).path(item.id);
const historyAction = (item: PatientConsultation) => ({ label: item.status === "FINALIZED" ? "최종결과" : `다음: ${historyStep(item).shortLabel}`, to: historyTo(item) });
const showNumber = ref(false);
const pageMessage = ref<Message | null>(null);
/** 상세 값이 현재 저장값인지. STALE이면 저장 결과를 확인하지 못했거나 새로 고침에 실패해 이미 바뀌었을 수 있습니다. */
const currentness = ref<"CURRENT" | "STALE">("CURRENT");
/** 편집 중 다시 읽기에서 환자를 찾을 수 없었음(삭제·접근 불가). 수정을 끝내면 "찾을 수 없음" 상태로 바꿉니다. */
const gone = ref(false);
// 수정
const editing = ref(false);
const draft = ref<PatientDraft | null>(null);
const editBase = ref<PatientDraft | null>(null);
/** 수정을 시작할 때 본 버전. 저장 요청에 이 값을 보내 다른 직원의 변경을 덮어쓰지 않습니다. */
const editVersion = ref(0);
const errors = ref<Record<string, string>>({});
const editMessage = ref<Message | null>(null);
const saving = ref(false);
/** 버전 충돌·결과 불명 뒤 다시 읽은 현재 저장값(입력 옆에 비교해 보여 줌, 상세 상태에도 반영). */
const latest = ref<PatientDetail | null>(null);
const latestFailed = ref(false);
const candidates = ref<readonly PatientSummary[] | null>(null);
const candidateTotal = ref(0);
const candidatesForPhone = ref("");
const acknowledged = ref(false);
let disposed = false;
let loadSequence = 0;
onUnmounted(() => { disposed = true; });

const dirty = computed(() => editing.value && draft.value !== null && editBase.value !== null && draftChanged(draft.value, editBase.value));
// 저장 요청 처리 중에도 일반 이동은 확인을 받습니다(이동해도 요청은 취소되지 않음). 결과가 오면 안내를 닫고 결과를 보여 줍니다.
const guard = useUnsavedGuard({ isDirty: () => dirty.value, isBusy: () => saving.value });
const overLimit = computed(() => candidates.value !== null && candidateTotal.value > candidates.value.length);
const isAdmin = computed(() => session.isAdmin);

watch(() => draft.value?.phone, (phone) => {
  if (candidates.value && (phone ?? "").trim() !== candidatesForPhone.value) { candidates.value = null; acknowledged.value = false; }
});

function accessHandled(error: unknown): boolean {
  // 인증 무효·사용 중지는 세션 스토어가 로그인 화면으로 보냅니다.
  return error instanceof ApiError && (error.code === "AUTH_INVALID" || error.code === "ACCOUNT_DISABLED");
}
function errorText(error: unknown): string {
  if (!(error instanceof ApiError)) return "요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.";
  if (error.code === "NETWORK_ERROR") return "서버 응답을 받지 못했습니다. 잠시 후 다시 시도해 주세요.";
  if (error.code === "INVALID_RESPONSE") return "서버 응답 형식이 올바르지 않습니다.";
  if (error.code === "CONFIG_INVALID") return "고객 기능의 서버 설정이 필요합니다. 운영 담당자에게 확인을 요청해 주세요.";
  return error.message;
}

async function loadPatient(): Promise<PatientDetail | null> {
  const sequence = ++loadSequence;
  try {
    const result = await getPatient(props.patientId);
    if (disposed || sequence !== loadSequence) return null;
    patient.value = result.patient;
    currentness.value = "CURRENT";
    loadState.value = "ready";
    return result.patient;
  } catch (error) {
    if (disposed || sequence !== loadSequence || accessHandled(error)) return null;
    if (error instanceof ApiError && error.code === "NOT_FOUND") loadState.value = "not-found";
    else if (patient.value) { currentness.value = "STALE"; loadError.value = errorText(error); }
    else { loadError.value = errorText(error); loadState.value = "error"; }
    return null;
  }
}

async function loadHistory(): Promise<void> {
  historyState.value = "loading";
  try {
    const result = await listPatientConsultations(props.patientId);
    if (disposed) return;
    consultations.value = result.consultations;
    historyState.value = "ready";
  } catch (error) {
    if (disposed || accessHandled(error)) return;
    if (error instanceof ApiError && error.code === "NOT_FOUND") loadState.value = "not-found";
    historyState.value = "error";
  }
}

onMounted(() => {
  if (usePatientListStore().takeNotice(props.patientId) === "CREATED") pageMessage.value = { tone: "success", title: "고객을 등록했습니다", body: "'새 상담 접수'로 이 고객의 상담을 시작할 수 있습니다." };
  void loadPatient();
  void loadHistory();
});

function startEdit(): void {
  if (!patient.value || currentness.value !== "CURRENT") return;
  draft.value = draftFromDetail(patient.value);
  editBase.value = draftFromDetail(patient.value);
  editVersion.value = patient.value.version;
  errors.value = {};
  editMessage.value = null;
  latest.value = null;
  latestFailed.value = false;
  gone.value = false;
  candidates.value = null;
  acknowledged.value = false;
  editing.value = true;
  pageMessage.value = null;
}
function cancelEdit(): void {
  editing.value = false;
  draft.value = null;
  editBase.value = null;
  latest.value = null;
  candidates.value = null;
  if (gone.value) loadState.value = "not-found";
}
/**
 * 버전 충돌·결과 불명 뒤 현재 저장값을 다시 읽습니다. 편집 입력과 편집 버전은 그대로 두고, 읽은 값은 입력 옆에 보여 주며 상세 상태에도 반영합니다
 * (수정 취소·다시 편집이 과거 값으로 돌아가지 않게). 읽지 못하면 상세 값을 "마지막으로 불러온 값"으로 표시하고, 대상이 없으면 수정을 끝낼 때 "찾을 수 없음"으로 바꿉니다.
 */
async function showLatest(): Promise<void> {
  latest.value = null;
  latestFailed.value = false;
  try {
    const current = (await getPatient(props.patientId)).patient;
    if (disposed) return;
    patient.value = current;
    latest.value = current;
    currentness.value = "CURRENT";
  } catch (error) {
    if (disposed || accessHandled(error)) return;
    if (error instanceof ApiError && error.code === "NOT_FOUND") {
      gone.value = true;
      editMessage.value = { tone: "danger", title: "고객을 찾을 수 없습니다", body: "삭제되었거나 접근할 수 없는 고객입니다. 저장 결과를 확인할 수 없으니 고객 목록에서 다시 확인해 주세요." };
      return;
    }
    latestFailed.value = true;
    currentness.value = "STALE";
    loadError.value = errorText(error);
  }
}
async function reloadPatient(): Promise<void> {
  await loadPatient();
}
/** 버전 충돌 뒤: 내 입력을 버리고 현재 저장값으로 다시 시작합니다. */
function restartFromLatest(): void {
  if (!latest.value) return;
  patient.value = latest.value;
  startEdit();
}

async function save(): Promise<void> {
  if (!draft.value || saving.value) return;
  editMessage.value = null;
  const { fields, errors: localErrors } = readDraft(draft.value);
  errors.value = localErrors;
  if (!fields) return;
  if (overLimit.value) {
    editMessage.value = { tone: "danger", title: "같은 번호 후보를 모두 확인할 수 없어 저장할 수 없습니다", body: `바꾼 번호로 등록된 다른 고객이 ${candidateTotal.value}명입니다. 전화번호를 확인하거나 운영 담당자에게 문의해 주세요.` };
    return;
  }
  if (candidates.value && !acknowledged.value) {
    editMessage.value = { tone: "warning", title: "중복 후보를 먼저 확인해 주세요", body: "같은 사람이면 저장하지 말고 기존 고객을 확인하고, 다른 사람이면 확인란을 선택한 뒤 다시 저장해 주세요." };
    return;
  }
  saving.value = true;
  try {
    const acknowledgedDuplicateIds = candidates.value && acknowledged.value ? candidates.value.map((item) => item.id) : [];
    const result = await updatePatient(props.patientId, { version: editVersion.value, ...fields, acknowledgedDuplicateIds });
    if (disposed) return;
    patient.value = result.patient;
    currentness.value = "CURRENT";
    cancelEdit();
    pageMessage.value = result.changed
      ? { tone: "success", title: "고객 정보를 저장했습니다", body: "변경 내용이 기록되었습니다." }
      : { tone: "info", title: "바뀐 내용이 없습니다", body: "저장된 값과 같아 변경하지 않았습니다." };
  } catch (error) {
    if (disposed || accessHandled(error)) return;
    if (!(error instanceof ApiError)) {
      editMessage.value = { tone: "danger", title: "저장하지 못했습니다", body: errorText(error) };
    } else if (error.code === "VERSION_CONFLICT") {
      editMessage.value = { tone: "warning", title: "다른 사용자가 먼저 수정했습니다", body: "내 입력은 저장하지 않았고 아래에 그대로 있습니다. 현재 저장값을 확인한 뒤 다시 시작해 주세요." };
      await showLatest();
    } else if (error.code === "PATIENT_DUPLICATE_CANDIDATES") {
      candidates.value = error.duplicateCandidates;
      candidateTotal.value = error.duplicateCandidateTotal;
      candidatesForPhone.value = draft.value?.phone.trim() ?? "";
      acknowledged.value = false;
      editMessage.value = { tone: "warning", title: "아직 저장하지 않았습니다", body: "바꾼 전화번호로 등록된 다른 고객이 있습니다. 아래 후보를 확인해 주세요." };
    } else if (error.code === "VALIDATION_ERROR") {
      errors.value = { ...error.fieldErrors };
      editMessage.value = { tone: "danger", title: "입력값을 확인해 주세요", body: error.fieldErrors.version ?? error.fieldErrors._unknown ?? "표시된 항목을 고친 뒤 다시 저장해 주세요." };
    } else if (error.code === "NOT_FOUND") {
      gone.value = true;
      editMessage.value = { tone: "danger", title: "고객을 찾을 수 없습니다", body: "삭제되었거나 접근할 수 없는 고객입니다. 고객 목록에서 다시 확인해 주세요." };
    } else if (error.code === "NETWORK_ERROR" || error.code === "INVALID_RESPONSE" || (error.status >= 500 && error.code !== "CONFIG_INVALID")) {
      editMessage.value = { tone: "danger", title: "저장 결과를 확인하지 못했습니다", body: "저장됐을 수 있습니다. 입력은 그대로 두었습니다. 아래 현재 저장값과 비교해, 이미 반영됐으면 수정을 취소하고 아니면 현재 값으로 다시 시작해 주세요." };
      await showLatest();
    } else {
      editMessage.value = { tone: "danger", title: "저장하지 못했습니다", body: errorText(error) };
    }
  } finally {
    if (!disposed) {
      guard.clearBusy();
      saving.value = false;
    }
  }
}

const isMine = (item: PatientConsultation) => item.practitioner.id === session.me?.user.id;
</script>

<template>
  <div class="page-stack">
    <template v-if="loadState === 'loading'">
      <div class="page-heading"><div><UiBreadcrumb :items="[{ label: '고객 관리', to: '/patients' }, { label: '고객 상세' }]" /><h1>고객 상세</h1></div></div>
      <UiNotice live title="불러오는 중">고객 정보를 불러오고 있습니다.</UiNotice>
    </template>

    <template v-else-if="loadState === 'not-found'">
      <div class="page-heading"><div><UiBreadcrumb :items="[{ label: '고객 관리', to: '/patients' }, { label: '고객 상세' }]" /><h1>고객을 찾을 수 없습니다</h1></div></div>
      <div class="empty-panel"><strong>고객을 찾을 수 없습니다</strong><p>삭제되었거나 다른 기관의 고객이거나 주소가 올바르지 않습니다.</p><RouterLink class="secondary-link" to="/patients">고객 목록으로</RouterLink></div>
    </template>

    <template v-else-if="loadState === 'error'">
      <div class="page-heading"><div><UiBreadcrumb :items="[{ label: '고객 관리', to: '/patients' }, { label: '고객 상세' }]" /><h1>고객 상세</h1></div></div>
      <UiNotice live tone="danger" title="고객 정보를 불러오지 못했습니다">{{ loadError }}</UiNotice>
      <div class="action-row"><button class="secondary-button" type="button" @click="loadState = 'loading'; loadPatient(); loadHistory()">다시 시도</button><RouterLink class="text-link" to="/patients">고객 목록으로</RouterLink></div>
    </template>

    <template v-else-if="patient">
      <div class="page-heading">
        <div>
          <UiBreadcrumb :items="[{ label: '고객 관리', to: '/patients' }, { label: patient.name }]" />
          <h1>{{ patient.name }}</h1>
          <p class="muted">{{ phoneText(patient.phone) }} · {{ sexLabel(patient.sex) }} · {{ ageText(patient) }}</p>
        </div>
        <div class="heading-actions">
          <RouterLink class="quiet-link" to="/patients">고객 목록으로</RouterLink>
          <RouterLink class="primary-link" :to="`/consultations/new?patientId=${patient.id}`">새 상담 접수</RouterLink>
        </div>
      </div>
      <UiNotice v-if="pageMessage" live :title="pageMessage.title" :tone="pageMessage.tone">{{ pageMessage.body }}</UiNotice>
      <UiNotice v-if="currentness === 'STALE' && !editing" live tone="warning" title="현재 저장값을 확인하지 못했습니다">
        아래 값은 마지막으로 불러온 값이며 이미 바뀌었을 수 있습니다. {{ loadError }} 다시 불러온 뒤 수정해 주세요.
        <button class="secondary-button" type="button" @click="reloadPatient">다시 불러오기</button>
      </UiNotice>

      <section class="surface-card form-stack" aria-labelledby="patient-info-title">
        <div class="surface-heading">
          <h2 id="patient-info-title">기본정보{{ currentness === 'STALE' ? ' (마지막으로 불러온 값)' : '' }}</h2>
          <button v-if="!editing" class="secondary-button" type="button" :disabled="currentness !== 'CURRENT'" @click="startEdit">정보 수정</button>
        </div>
        <template v-if="!editing">
          <dl class="detail-grid">
            <div>
              <dt>연락처</dt>
              <dd>
                <template v-if="patient.phone.status === 'AVAILABLE'">
                  <span>{{ showNumber ? patient.phone.number : patient.phone.masked }}</span>
                  <button class="text-button" type="button" :aria-pressed="showNumber" @click="showNumber = !showNumber">{{ showNumber ? '번호 가리기' : '번호 보기' }}</button>
                </template>
                <template v-else-if="patient.phone.status === 'NOT_PROVIDED'">전화번호 없음 <small class="muted">(수정에서 입력)</small></template>
                <template v-else>전화번호 확인 불가 <small class="muted">(저장된 값을 읽지 못함 · 운영 담당자 확인 필요)</small></template>
              </dd>
            </div>
            <div v-if="patient.address">
              <dt>주소</dt>
              <dd>{{ addressText(patient.address) }}</dd>
            </div>
            <div><dt>성별</dt><dd>{{ sexLabel(patient.sex) }}</dd></div>
            <div><dt>{{ patient.birthYear !== null ? '출생연도' : '나이' }}</dt><dd>{{ ageText(patient) }}</dd></div>
            <div><dt>등록일</dt><dd>{{ formatDate(patient.createdAt) }}</dd></div>
            <div><dt>최근 수정</dt><dd>{{ formatDateTime(patient.updatedAt) }}</dd></div>
          </dl>
        </template>
        <form v-else-if="draft" class="form-stack" novalidate @submit.prevent="save">
          <p v-if="patient.phone.status === 'NOT_PROVIDED'" class="field-help">저장된 전화번호가 없습니다. 저장하려면 전화번호를 입력해 주세요(필수, 제안).</p>
          <p v-else-if="patient.phone.status === 'UNREADABLE'" class="field-help">저장된 전화번호를 읽을 수 없습니다. 번호를 다시 입력해 저장하면 새로 암호화해 저장합니다(같은 번호여도 저장됨). 여러 고객에서 같은 문제가 보이면 운영 담당자에게 알려 주세요.</p>
          <PatientForm v-model="draft" id-prefix="edit" :errors="errors" :disabled="saving" age-label="등록 시 나이" :age-help="`등록일(${formatDate(patient.createdAt)}) 기준 나이입니다.`" />
          <DuplicateCandidates v-if="candidates" v-model:acknowledged="acknowledged" :candidates="candidates" :total="candidateTotal" :disabled="saving" action-label="저장" />
          <UiNotice v-if="editMessage" live :title="editMessage.title" :tone="editMessage.tone">{{ editMessage.body }}</UiNotice>
          <div v-if="latest" class="candidate-row" aria-live="polite">
            <div><strong>현재 저장값</strong><p class="muted">{{ latest.name }} · {{ phoneText(latest.phone) }} · {{ sexLabel(latest.sex) }} · {{ ageText(latest) }} · 최근 수정 {{ formatDateTime(latest.updatedAt) }}</p></div>
            <button class="secondary-button" type="button" @click="restartFromLatest">내 입력 버리고 현재 값으로 다시 시작</button>
          </div>
          <p v-else-if="latestFailed" class="field-error">현재 저장값도 불러오지 못했습니다. 입력은 그대로 두었습니다. 수정을 취소하면 마지막으로 불러온 값으로 표시되며, 다시 불러와 확인해야 수정할 수 있습니다.</p>
          <div class="action-bar">
            <button class="secondary-button" type="button" :disabled="saving" @click="cancelEdit">수정 취소</button>
            <button class="primary-button" type="submit" :disabled="saving || overLimit || gone">{{ saving ? "저장 중…" : candidates && acknowledged ? "중복 아님 확인하고 저장" : "저장" }}</button>
          </div>
        </form>
      </section>

      <section id="consultation-history" class="surface-card" aria-labelledby="history-title">
        <div class="surface-heading">
          <h2 id="history-title">상담 회차</h2>
          <span v-if="historyState === 'ready'" id="history-count" class="muted" aria-live="polite">{{ historyCount }}</span>
        </div>
        <p class="field-help">회차를 선택하면 진행 상태에 맞는 상담 단계로 이동합니다.</p>
        <p v-if="isAdmin" class="field-help">삭제된 상담은 이 목록에 나오지 않습니다.</p>
        <UiNotice v-if="historyState === 'loading'" live title="불러오는 중">상담 회차를 불러오고 있습니다.</UiNotice>
        <template v-else-if="historyState === 'error'">
          <UiNotice live tone="danger" title="상담 회차를 불러오지 못했습니다">잠시 후 다시 시도해 주세요.</UiNotice>
          <button class="secondary-button" type="button" @click="loadHistory">다시 시도</button>
        </template>
        <div v-else-if="consultations.length === 0" class="empty-panel"><strong>상담 이력이 없습니다</strong><p>새 상담을 접수하면 첫 회차가 만들어집니다.</p><RouterLink class="secondary-link" :to="`/consultations/new?patientId=${patient.id}`">새 상담 접수</RouterLink></div>
        <template v-else>
          <div class="filter-bar filter-bar--short">
            <UiSelect
              id="history-status-filter"
              v-model="statusFilter"
              label="진행 상태"
              :options="statusOptions"
              described-by="history-count"
            />
          </div>
          <div v-if="visibleConsultations.length === 0" class="empty-panel">
            <strong>{{ statusFilter === 'ALL' ? '' : consultationStatusLabel[statusFilter] }} 상태의 회차가 없습니다</strong>
            <p>다른 상태를 고르거나 전체 회차를 확인해 주세요.</p>
            <button class="secondary-button" type="button" @click="statusFilter = 'ALL'">전체 보기</button>
          </div>
          <DataList v-else :rows="visibleConsultations" :columns="historyColumns" :row-to="historyTo" :next-action="historyAction" label="상담 회차">
            <template #cell-round="{ row }">
              <strong>{{ row.sequence }}회</strong><small class="num">{{ formatDate(row.createdAt) }}</small>
              <span class="list-tablet-detail">{{ concernText(row.concernTypes.patientSelected) || '고객 미선택' }}<span v-if="row.concernTypes.practitionerConfirmed.length"> · 시술자 확인: {{ concernText(row.concernTypes.practitionerConfirmed) }}</span></span>
              <span class="list-tablet-detail">결론 {{ row.finalDecision ? decisionLabel[row.finalDecision] : '미확정' }}</span>
            </template>
            <template #cell-type="{ row }">
              {{ concernText(row.concernTypes.patientSelected) || '고객 미선택' }}
              <small v-if="row.concernTypes.practitionerConfirmed.length">시술자 확인: {{ concernText(row.concernTypes.practitionerConfirmed) }}</small>
            </template>
            <template #cell-status="{ row }">
              <UiStatusBadge :label="consultationStatusLabel[row.status]" :tone="consultationStatusTone[row.status]" />
              <span class="list-tablet-detail">담당 {{ row.practitioner.displayName }}{{ isMine(row) ? '(내 담당)' : '' }} · {{ row.canEdit ? '수정 가능' : '조회 전용' }}</span>
            </template>
            <template #cell-practitioner="{ row }">{{ row.practitioner.displayName }}<small>{{ isMine(row) ? '내 담당 · ' : '' }}{{ row.canEdit ? '수정 가능' : '조회 전용' }}</small></template>
            <template #cell-decision="{ row }">{{ row.finalDecision ? decisionLabel[row.finalDecision] : '미확정' }}</template>
            <template #cell-safety="{ row }">{{ safetySummary(row) }}</template>
            <template #card="{ row }">
              <div class="record-card-head"><strong>{{ row.sequence }}회 · {{ formatDate(row.createdAt) }}</strong><UiStatusBadge :label="consultationStatusLabel[row.status]" :tone="consultationStatusTone[row.status]" /></div>
              <p>{{ concernText(row.concernTypes.patientSelected) || '고객 미선택' }}<span v-if="row.concernTypes.practitionerConfirmed.length"> · 시술자 확인: {{ concernText(row.concernTypes.practitionerConfirmed) }}</span></p>
              <p class="muted">{{ row.practitioner.displayName }} · {{ isMine(row) ? '내 담당 · ' : '' }}{{ row.canEdit ? '수정 가능' : '조회 전용' }}</p>
              <p>결론 {{ row.finalDecision ? decisionLabel[row.finalDecision] : '미확정' }} · {{ safetySummary(row) }}</p>
            </template>
          </DataList>
        </template>
      </section>
    </template>

    <LeaveGuardDialog
      v-if="guard.pending.value" :pending="guard.pending.value"
      unsaved-title="저장하지 않은 변경이 있습니다" unsaved-text="고객 정보에서 바꾼 내용이 아직 저장되지 않았습니다. 자동으로 저장되지 않습니다."
      busy-text="이동한 뒤에는 이 고객 상세를 다시 열어 저장값을 확인할 수 있습니다."
      @stay="guard.stay()" @leave="guard.pending.value?.reason === 'UNSAVED' ? guard.leave(cancelEdit) : guard.leave()"
    />
  </div>
</template>
