<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { RouterLink, useRouter } from "vue-router";
import { normalizePatientPhone, type PatientAddress, type PatientDetail, type PatientSummary } from "@outfoot/contracts";
import UiNotice from "../ui/UiNotice.vue";
import DuplicateCandidates from "./DuplicateCandidates.vue";
import LeaveGuardDialog from "./LeaveGuardDialog.vue";
import PatientForm from "./PatientForm.vue";
import { addressDraftFrom, readAddressDraft } from "./patientAddressDraft";
import { normalizeRegistrationPhone, phoneEditDraft } from "./patientCountry";
import { draftChanged, draftFromDetail, readDraft, type PatientDraft } from "./patientDraft";
import { addressText, ageText, formatDateTime, phoneText, sexLabel } from "./patientFormat";
import { ApiError } from "../../services/http";
import { getPatient, updatePatient } from "../../services/patients";
import { useUnsavedGuard } from "../../composables/useUnsavedGuard";
import { usePatientListStore } from "../../stores/patientList";

type Message = { tone: "info" | "warning" | "danger" | "success"; title: string; body: string };
const props = defineProps<{ patientId: string }>();
const router = useRouter();
const patient = ref<PatientDetail | null>(null);
const loadState = ref<"loading" | "ready" | "not-found" | "error">("loading");
const loadError = ref("");
const registered = ref(false);
const gone = ref(false);
const draft = ref<PatientDraft | null>(null);
const editBase = ref<PatientDraft | null>(null);
const phoneCountry = ref(phoneEditDraft("").country);
const basePhoneCountry = ref(phoneCountry.value);
const originalPhone = ref("");
const addressDraft = ref(addressDraftFrom());
const originalAddress = ref<PatientAddress>();
/** 수정을 시작할 때 본 버전. 저장 요청에 이 값을 보내 다른 직원의 변경을 덮어쓰지 않습니다. */
const editVersion = ref(0);
const errors = ref<Record<string, string>>({});
const editMessage = ref<Message | null>(null);
const saving = ref(false);
/** 버전 충돌·결과 불명 뒤 다시 읽은 현재 저장값(입력 옆에 표시). */
const latest = ref<PatientDetail | null>(null);
const latestFailed = ref(false);
const candidates = ref<readonly PatientSummary[] | null>(null);
const candidateTotal = ref(0);
const candidatesForPhone = ref("");
const acknowledged = ref(false);
let disposed = false;
let loadSequence = 0;
onUnmounted(() => { disposed = true; });

const dirty = computed(() => draft.value !== null && editBase.value !== null
  && (draftChanged(draft.value, editBase.value) || phoneCountry.value !== basePhoneCountry.value
    || JSON.stringify(addressDraft.value) !== JSON.stringify(addressDraftFrom(originalAddress.value))));
// 저장 요청 처리 중에도 일반 이동은 확인을 받습니다(이동해도 요청은 취소되지 않음). 결과가 오면 안내를 닫고 결과를 보여 줍니다.
const guard = useUnsavedGuard({ isDirty: () => dirty.value, isBusy: () => saving.value });
const overLimit = computed(() => candidates.value !== null && candidateTotal.value > candidates.value.length);

const normalizedPhone = computed(() => {
  if (!draft.value) return null;
  if (draft.value.phone === editBase.value?.phone && phoneCountry.value === basePhoneCountry.value) {
    return normalizePatientPhone(originalPhone.value);
  }
  return normalizeRegistrationPhone(draft.value.phone, phoneCountry.value);
});

watch(normalizedPhone, (phone) => {
  if (candidates.value && phone !== candidatesForPhone.value) { candidates.value = null; acknowledged.value = false; }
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

async function loadPatient(): Promise<void> {
  const sequence = ++loadSequence;
  try {
    const result = await getPatient(props.patientId);
    if (disposed || sequence !== loadSequence) return;
    startEdit(result.patient);
    loadState.value = "ready";
  } catch (error) {
    if (disposed || sequence !== loadSequence || accessHandled(error)) return;
    if (error instanceof ApiError && error.code === "NOT_FOUND") loadState.value = "not-found";
    else { loadError.value = errorText(error); loadState.value = "error"; }
  }
}

onMounted(() => {
  registered.value = usePatientListStore().takeNotice(props.patientId) === "CREATED";
  void loadPatient();
});

function startEdit(record: PatientDetail): void {
  patient.value = record;
  const fields = draftFromDetail(record);
  originalPhone.value = fields.phone;
  const selectedPhone = phoneEditDraft(fields.phone);
  fields.phone = selectedPhone.value;
  phoneCountry.value = selectedPhone.country;
  basePhoneCountry.value = selectedPhone.country;
  originalAddress.value = record.address;
  addressDraft.value = addressDraftFrom(record.address);
  draft.value = fields;
  editBase.value = { ...fields };
  editVersion.value = record.version;
  errors.value = {};
  editMessage.value = null;
  latest.value = null;
  latestFailed.value = false;
  gone.value = false;
  candidates.value = null;
  acknowledged.value = false;
}

/** 충돌·결과 불명 시에는 편집값을 보존하고 현재 저장값을 별도로 읽습니다. */
async function showLatest(): Promise<void> {
  latest.value = null;
  latestFailed.value = false;
  try {
    const current = (await getPatient(props.patientId)).patient;
    if (disposed) return;
    latest.value = current;
  } catch (error) {
    if (disposed || accessHandled(error)) return;
    if (error instanceof ApiError && error.code === "NOT_FOUND") {
      gone.value = true;
      editMessage.value = { tone: "danger", title: "고객을 찾을 수 없습니다", body: "삭제되었거나 접근할 수 없는 고객입니다. 저장 결과를 확인할 수 없으니 고객 목록에서 다시 확인해 주세요." };
      return;
    }
    latestFailed.value = true;
  }
}
function retryLoad(): void {
  loadState.value = "loading";
  void loadPatient();
}
/** 버전 충돌 뒤: 내 입력을 버리고 현재 저장값으로 다시 시작합니다. */
function restartFromLatest(): void {
  if (!latest.value) return;
  startEdit(latest.value);
}

async function save(): Promise<void> {
  if (!draft.value || saving.value) return;
  editMessage.value = null;
  const ageMode = draft.value.birthYear.trim() !== "" ? "BIRTH_YEAR" : draft.value.ageMode;
  const { fields, errors: localErrors } = readDraft({ ...draft.value, ageMode }, () => normalizedPhone.value);
  const { address, error: addressError } = readAddressDraft(addressDraft.value);
  if (addressError) localErrors.address = addressError;
  errors.value = localErrors;
  if (!fields || addressError) return;
  const addressChange = JSON.stringify(address) !== JSON.stringify(originalAddress.value)
    ? { address: address ?? null }
    : {};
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
    const result = await updatePatient(props.patientId, { version: editVersion.value, ...fields, ...addressChange, acknowledgedDuplicateIds });
    if (disposed) return;
    if (!(await guard.settleLeave()) || disposed) return;
    guard.clearBusy();
    saving.value = false;
    startEdit(result.patient);
    await router.replace("/patients");
  } catch (error) {
    if (disposed || accessHandled(error)) return;
    if (!(await guard.settleLeave()) || disposed) return;
    if (!(error instanceof ApiError)) {
      editMessage.value = { tone: "danger", title: "저장하지 못했습니다", body: errorText(error) };
    } else if (error.code === "VERSION_CONFLICT") {
      editMessage.value = { tone: "warning", title: "다른 사용자가 먼저 수정했습니다", body: "내 입력은 저장하지 않았고 아래에 그대로 있습니다. 현재 저장값을 확인한 뒤 다시 시작해 주세요." };
      await showLatest();
    } else if (error.code === "PATIENT_DUPLICATE_CANDIDATES") {
      candidates.value = error.duplicateCandidates;
      candidateTotal.value = error.duplicateCandidateTotal;
      candidatesForPhone.value = normalizedPhone.value ?? "";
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
</script>

<template>
  <div class="page-stack">
    <div class="page-heading"><h1>고객 정보 수정</h1></div>
    <UiNotice v-if="loadState === 'loading'" live title="불러오는 중">고객 정보를 불러오고 있습니다.</UiNotice>
    <div v-else-if="loadState === 'not-found'" class="empty-panel">
      <strong>고객을 찾을 수 없습니다</strong>
      <p>삭제되었거나 다른 기관의 고객이거나 주소가 올바르지 않습니다.</p>
      <RouterLink class="secondary-link" to="/patients">고객 목록으로</RouterLink>
    </div>
    <template v-else-if="loadState === 'error'">
      <UiNotice live tone="danger" title="고객 정보를 불러오지 못했습니다">{{ loadError }}</UiNotice>
      <div class="action-row">
        <button class="secondary-button" type="button" @click="retryLoad">다시 시도</button>
        <RouterLink class="text-link" to="/patients">고객 목록으로</RouterLink>
      </div>
    </template>
    <template v-else-if="patient && draft">
      <UiNotice v-if="registered" live tone="success" title="고객을 등록했습니다" />
      <form class="form-stack" novalidate @submit.prevent="save">
        <section class="surface-card form-stack" aria-labelledby="patient-info-title">
          <div class="surface-heading"><h2 id="patient-info-title">기본정보</h2></div>
          <p v-if="patient.phone.status === 'NOT_PROVIDED'" class="field-help">저장된 전화번호가 없습니다. 전화번호를 입력해 주세요.</p>
          <p v-else-if="patient.phone.status === 'UNREADABLE'" class="field-help">저장된 전화번호를 읽을 수 없습니다. 번호를 다시 입력해 저장하면 새로 암호화해 저장합니다.</p>
          <PatientForm v-model="draft" v-model:phone-country="phoneCountry" v-model:address="addressDraft" id-prefix="edit" :errors="errors" :disabled="saving" />
        </section>
        <DuplicateCandidates v-if="candidates" v-model:acknowledged="acknowledged" :candidates="candidates" :total="candidateTotal" :disabled="saving" action-label="저장" />
        <UiNotice v-if="editMessage" live :title="editMessage.title" :tone="editMessage.tone">{{ editMessage.body }}</UiNotice>
        <div v-if="latest" class="candidate-row" aria-live="polite">
          <div>
            <strong>현재 저장값</strong>
            <p class="muted">{{ latest.name }} · {{ phoneText(latest.phone) }} · {{ sexLabel(latest.sex) }} · {{ ageText(latest) }} · 최근 수정 {{ formatDateTime(latest.updatedAt) }}</p>
            <p v-if="latest.address" class="muted">{{ addressText(latest.address) }}</p>
          </div>
          <button class="secondary-button" type="button" :disabled="saving" @click="restartFromLatest">내 입력 버리고 현재 값으로 다시 시작</button>
        </div>
        <p v-else-if="latestFailed" class="field-error">현재 저장값도 불러오지 못했습니다. 고객 목록에서 다시 열어 확인해 주세요.</p>
        <div class="action-bar">
          <RouterLink class="secondary-link" to="/patients">수정 취소</RouterLink>
          <button class="primary-button" type="submit" :disabled="saving || overLimit || gone">{{ saving ? "저장 중…" : candidates && acknowledged ? "중복 아님 확인하고 저장" : "저장" }}</button>
        </div>
      </form>
    </template>
    <LeaveGuardDialog
      v-if="guard.pending.value" :pending="guard.pending.value"
      unsaved-title="저장하지 않은 변경이 있습니다" unsaved-text="고객 정보에서 바꾼 내용이 아직 저장되지 않았습니다. 자동으로 저장되지 않습니다."
      busy-text="이동한 뒤에는 고객 목록에서 이 고객을 다시 열어 저장값을 확인할 수 있습니다."
      @stay="guard.stay()" @leave="guard.leave()"
    />
  </div>
</template>
