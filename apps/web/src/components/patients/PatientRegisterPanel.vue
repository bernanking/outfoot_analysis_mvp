<script setup lang="ts">
import { computed, onUnmounted, ref, useTemplateRef, watch } from "vue";
import { RouterLink, useRoute, useRouter } from "vue-router";
import { patientDuplicateCandidateLimit, type PatientSummary } from "@outfoot/contracts";
import type { CountryCode } from "libphonenumber-js/min";
import UiNotice from "../ui/UiNotice.vue";
import DuplicateCandidates from "./DuplicateCandidates.vue";
import LeaveGuardDialog from "./LeaveGuardDialog.vue";
import PatientForm from "./PatientForm.vue";
import { addressDraftFrom, readAddressDraft } from "./patientAddressDraft";
import { normalizeRegistrationPhone } from "./patientCountry";
import { draftChanged, emptyDraft, readDraft, type PatientDraft } from "./patientDraft";
import { ApiError } from "../../services/http";
import { createPatient, searchPatients } from "../../services/patients";
import { useUnsavedGuard } from "../../composables/useUnsavedGuard";
import { usePatientListStore } from "../../stores/patientList";

// 신규 환자 등록(T05, 실제 API 연결). 같은 전화번호 환자가 있으면 서버가 저장하지 않고 후보를 돌려주며(AT-02),
// 사용자가 기존 환자를 열거나 "다른 사람"을 확인한 뒤에만 그 후보 ID를 담아 다시 보냅니다. 자동 병합·덮어쓰기는 없습니다.
// 기관은 로그인한 직원의 업무 DB 기관이며 화면이 보내지 않습니다.

type Message = { tone: "info" | "warning" | "danger" | "success"; title: string; body: string };
const route = useRoute();
const router = useRouter();
const fromIntake = computed(() => route.query.from === "intake");
const cancelPath = computed(() => fromIntake.value ? "/consultations/new" : "/patients");
const draft = ref<PatientDraft>(emptyDraft());
const phoneCountry = ref<CountryCode>("KR");
const addressDraft = ref(addressDraftFrom());
const errors = ref<Record<string, string>>({});
const message = ref<Message | null>(null);
const submitting = ref(false);
/** 같은 전화번호 후보. 다음 검색 페이지가 있는 경우에는 정확한 총수를 알 수 없습니다. */
const candidates = ref<readonly PatientSummary[] | null>(null);
const candidateTotal = ref<number | null>(0);
const acknowledged = ref(false);
const phoneCheck = ref<"idle" | "checking" | "clear" | "matches" | "error">("idle");
const reviewDuplicates = ref(false);
const duplicateReview = useTemplateRef<HTMLElement>("duplicateReview");
watch(duplicateReview, (review) => { review?.focus(); });
let checkSequence = 0;
let disposed = false;
onUnmounted(() => { disposed = true; });

const dirty = computed(() => draftChanged(draft.value, emptyDraft())
  || JSON.stringify(addressDraft.value) !== JSON.stringify(addressDraftFrom()));
// 처리 중에도 일반 이동은 확인을 받습니다(이동해도 요청은 취소되지 않음). 결과가 오면 안내를 닫고 결과를 보여 줍니다.
const guard = useUnsavedGuard({ isDirty: () => dirty.value, isBusy: () => submitting.value });
const overLimit = computed(() => candidates.value !== null && (candidateTotal.value === null || candidateTotal.value > candidates.value.length));

const normalizedPhone = computed(() => normalizeRegistrationPhone(draft.value.phone, phoneCountry.value));
watch(normalizedPhone, () => {
  if (candidates.value && message.value?.tone === "warning") message.value = null;
  checkSequence += 1;
  phoneCheck.value = "idle";
  candidates.value = null;
  candidateTotal.value = 0;
  acknowledged.value = false;
  reviewDuplicates.value = false;
}, { flush: "sync" });

async function checkPhone(): Promise<void> {
  const phone = normalizedPhone.value;
  if (!phone || submitting.value || phoneCheck.value === "checking") return;
  const current = ++checkSequence;
  phoneCheck.value = "checking";
  message.value = null;
  acknowledged.value = false;
  reviewDuplicates.value = false;
  try {
    const result = await searchPatients({ query: phone, limit: patientDuplicateCandidateLimit });
    if (disposed || current !== checkSequence) return;
    if (result.mode !== "PHONE") {
      phoneCheck.value = "error";
      return;
    }
    candidates.value = result.patients.length > 0 ? result.patients : null;
    candidateTotal.value = result.nextCursor === null ? result.patients.length : null;
    phoneCheck.value = candidates.value ? "matches" : "clear";
  } catch {
    if (!disposed && current === checkSequence) phoneCheck.value = "error";
  }
}

async function submit(): Promise<void> {
  if (submitting.value || phoneCheck.value === "checking") return;
  message.value = null;
  const { fields, errors: localErrors } = readDraft({
    ...draft.value,
    sex: draft.value.sex === "UNDISCLOSED" ? "" : draft.value.sex,
    ageMode: "BIRTH_YEAR",
  }, () => normalizedPhone.value);
  const { address, error: addressError } = readAddressDraft(addressDraft.value);
  if (addressError) localErrors.address = addressError;
  errors.value = localErrors;
  if (!fields || addressError) return;
  if (candidates.value && !acknowledged.value) {
    reviewDuplicates.value = true;
    if (!overLimit.value) message.value = { tone: "warning", title: "중복 후보를 먼저 확인해 주세요", body: "같은 사람이면 기존 고객을 열고, 다른 사람이면 확인란을 선택한 뒤 다시 등록해 주세요." };
    return;
  }
  submitting.value = true;
  try {
    const acknowledgedDuplicateIds = candidates.value && acknowledged.value ? candidates.value.map((item) => item.id) : [];
    const result = await createPatient({ ...fields, ...(address ? { address } : {}), acknowledgedDuplicateIds });
    if (disposed) return;
    // 사용자가 결과를 보지 않고 이동을 확정했다면 그 이동이 끝날 때까지 기다리고, 떠났으면 목적지를 바꾸지 않습니다.
    if (!(await guard.settleLeave()) || disposed) return;
    guard.clearBusy();
    submitting.value = false;
    draft.value = emptyDraft();
    addressDraft.value = addressDraftFrom();
    // 상담 접수에서 왔으면 등록한 환자를 고른 채로 접수 화면으로 돌아갑니다(T06). 고객 관리에서 등록했으면 정보 수정 화면을 엽니다.
    if (fromIntake.value) {
      await router.push({ path: "/consultations/new", query: { patientId: result.patient.id } });
      return;
    }
    usePatientListStore().pendingNotice = { patientId: result.patient.id, kind: "CREATED" };
    await router.push(`/patients/${result.patient.id}/edit`);
  } catch (error) {
    if (disposed) return;
    // 확정한 이동이 끝났으면 실패 안내를 남길 화면이 없습니다. 이동이 취소돼 화면에 남았으면 아래에서 실패를 보여 줍니다(입력 유지).
    if (!(await guard.settleLeave()) || disposed) return;
    guard.clearBusy();
    if (!(error instanceof ApiError)) {
      message.value = { tone: "danger", title: "등록하지 못했습니다", body: "요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요." };
    } else if (error.code === "AUTH_INVALID" || error.code === "ACCOUNT_DISABLED") {
      // 세션 스토어가 로그인 화면으로 보냅니다(입력은 화면과 함께 사라짐).
    } else if (error.code === "PATIENT_DUPLICATE_CANDIDATES") {
      candidates.value = error.duplicateCandidates;
      candidateTotal.value = error.duplicateCandidateTotal;
      acknowledged.value = false;
      phoneCheck.value = "matches";
      reviewDuplicates.value = true;
      message.value = { tone: "warning", title: "아직 등록하지 않았습니다", body: "등록 전에 중복 후보를 확인해 주세요." };
    } else if (error.code === "VALIDATION_ERROR") {
      errors.value = { ...error.fieldErrors };
      message.value = { tone: "danger", title: "입력값을 확인해 주세요", body: error.fieldErrors._unknown ?? "표시된 항목을 고친 뒤 다시 등록해 주세요." };
    } else if (error.code === "NETWORK_ERROR" || error.code === "INVALID_RESPONSE" || error.status >= 500) {
      message.value = error.code === "CONFIG_INVALID"
        ? { tone: "danger", title: "고객 기능의 서버 설정이 필요합니다", body: "운영 담당자에게 서버 설정(전화번호 보호 키 등) 확인을 요청해 주세요. 입력한 내용은 저장되지 않았습니다." }
        : { tone: "danger", title: "등록 결과를 확인하지 못했습니다", body: "이미 등록됐을 수 있습니다. 고객 목록에서 이름이나 전화번호로 검색해 확인해 주세요. 같은 정보로 다시 등록하면 같은 전화번호 후보로 알려 드립니다." };
    } else {
      message.value = { tone: "danger", title: "등록하지 못했습니다", body: error.message };
    }
  } finally {
    if (!disposed) submitting.value = false;
  }
}
</script>

<template>
  <div class="page-stack">
    <div class="page-heading">
      <div>
        <h1>고객 등록</h1>
        <p class="muted">기본정보를 입력합니다. 같은 전화번호로 등록된 고객이 있으면 저장하기 전에 확인합니다.</p>
      </div>
    </div>
    <UiNotice v-if="fromIntake" title="상담 접수에서 이동했습니다">등록을 마치면 상담 접수로 돌아가 이 고객을 선택합니다. 같은 전화번호 고객이 있으면 기존 고객인지 먼저 확인해 주세요.</UiNotice>
    <form class="form-stack" novalidate @submit.prevent="submit">
      <section class="surface-card form-stack" aria-labelledby="patient-basic-title">
        <div class="surface-heading"><h2 id="patient-basic-title">기본정보</h2></div>
        <PatientForm v-model="draft" v-model:phone-country="phoneCountry" v-model:address="addressDraft" id-prefix="register" :errors="errors" :disabled="submitting">
          <template #phoneAction>
            <button class="secondary-button phone-check-button" type="button" aria-label="전화번호 중복 확인" :disabled="!normalizedPhone || submitting || phoneCheck === 'checking'" @click="checkPhone">확인</button>
          </template>
          <template #phoneCheck>
            <span :class="{ 'sr-only': phoneCheck === 'idle', 'field-error': phoneCheck === 'matches' || phoneCheck === 'error', muted: phoneCheck === 'checking' || phoneCheck === 'clear' }" role="status">
              <template v-if="phoneCheck === 'checking'">확인 중…</template>
              <template v-else-if="phoneCheck === 'clear'">같은 전화번호로 등록된 고객이 없습니다.</template>
              <template v-else-if="phoneCheck === 'matches'">동일한 전화번호로 등록된 고객이 있습니다.</template>
              <template v-else-if="phoneCheck === 'error'">중복 여부를 확인하지 못했습니다. 다시 시도해 주세요.</template>
            </span>
          </template>
        </PatientForm>
      </section>
      <div v-if="reviewDuplicates && candidates" ref="duplicateReview" tabindex="-1">
        <DuplicateCandidates v-model:acknowledged="acknowledged" :candidates="candidates" :total="candidateTotal" :disabled="submitting" action-label="등록" />
      </div>
      <UiNotice v-if="message" live :title="message.title" :tone="message.tone">{{ message.body }}</UiNotice>
      <div class="action-bar">
        <RouterLink class="secondary-link" :to="cancelPath">취소</RouterLink>
        <button class="primary-button" type="submit" :disabled="submitting || phoneCheck === 'checking' || (reviewDuplicates && overLimit)">{{ submitting ? "등록 중…" : candidates && acknowledged ? "중복 아님 확인하고 등록" : "고객 등록" }}</button>
      </div>
    </form>
    <LeaveGuardDialog
      v-if="guard.pending.value" :pending="guard.pending.value"
      unsaved-title="저장하지 않은 입력이 있습니다" unsaved-text="입력한 고객 정보가 아직 등록되지 않았습니다. 자동으로 저장되지 않습니다."
      busy-text="이동한 뒤에는 고객 목록에서 이름이나 전화번호로 검색해 등록 여부를 확인할 수 있습니다."
      @stay="guard.stay()" @leave="guard.leave()"
    />
  </div>
</template>

<style scoped>
.phone-check-button { white-space: nowrap; }
@media (width < 400px) {
  .phone-check-button { padding-inline: var(--space-2); }
}
</style>
