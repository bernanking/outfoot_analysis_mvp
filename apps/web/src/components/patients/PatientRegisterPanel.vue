<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from "vue";
import { RouterLink, useRoute, useRouter } from "vue-router";
import { patientAddressSchema, type PatientAddress, type PatientSummary } from "@outfoot/contracts";
import type { CountryCode } from "libphonenumber-js/min";
import UiNotice from "../ui/UiNotice.vue";
import UiSelect from "../ui/UiSelect.vue";
import DuplicateCandidates from "./DuplicateCandidates.vue";
import LeaveGuardDialog from "./LeaveGuardDialog.vue";
import PatientForm from "./PatientForm.vue";
import PatientAddressFields from "./PatientAddressFields.vue";
import { callingCodeOptions, normalizeRegistrationPhone, registrationPhonePlaceholder } from "./patientCountry";
import { draftChanged, emptyDraft, readDraft, type PatientDraft } from "./patientDraft";
import { ApiError } from "../../services/http";
import { createPatient } from "../../services/patients";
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
const residence = ref<PatientAddress["residence"]>("DOMESTIC");
const domestic = ref({ postalCode: "", addressLine1: "", addressLine2: "" });
const overseas = ref({ country: "" as CountryCode | "", postalCode: "", addressLine1: "", addressLine2: "", city: "", region: "" });
const hasAddress = (fields: Record<string, string>) => Object.values(fields).some(value => value.trim() !== "");
const errors = ref<Record<string, string>>({});
const message = ref<Message | null>(null);
const submitting = ref(false);
/** 서버가 알려 준 같은 번호 후보와, 그 후보를 받은 입력값(번호를 바꾸면 후보 확인이 무효). */
const candidates = ref<readonly PatientSummary[] | null>(null);
const candidateTotal = ref(0);
const candidatesForPhone = ref("");
const acknowledged = ref(false);
let disposed = false;
onUnmounted(() => { disposed = true; });

const dirty = computed(() => draftChanged(draft.value, emptyDraft())
  || hasAddress(domestic.value) || hasAddress(overseas.value));
// 처리 중에도 일반 이동은 확인을 받습니다(이동해도 요청은 취소되지 않음). 결과가 오면 안내를 닫고 결과를 보여 줍니다.
const guard = useUnsavedGuard({ isDirty: () => dirty.value, isBusy: () => submitting.value });
const overLimit = computed(() => candidates.value !== null && candidateTotal.value > candidates.value.length);

// 후보를 받은 뒤 전화번호를 바꾸면 그 후보 확인은 더 이상 이 입력에 해당하지 않으므로 지웁니다(다시 등록하면 서버가 새로 확인).
const normalizedPhone = computed(() => normalizeRegistrationPhone(draft.value.phone, phoneCountry.value));
watch(normalizedPhone, (phone) => {
  if (candidates.value && phone !== candidatesForPhone.value) { candidates.value = null; acknowledged.value = false; }
});

async function submit(): Promise<void> {
  if (submitting.value) return;
  message.value = null;
  const { fields, errors: localErrors } = readDraft({
    ...draft.value,
    sex: draft.value.sex === "UNDISCLOSED" ? "" : draft.value.sex,
    ageMode: "BIRTH_YEAR",
  }, () => normalizedPhone.value);
  const addressFields = residence.value === "DOMESTIC" ? domestic.value : overseas.value;
  const addressInput = hasAddress(addressFields) ? patientAddressSchema.safeParse({
    residence: residence.value,
    ...Object.fromEntries(Object.entries(addressFields).filter(([, value]) => value.trim() !== "")),
  }) : undefined;
  if (addressInput && !addressInput.success) {
    localErrors.address = residence.value === "DOMESTIC"
      ? "기본주소를 입력해 주세요. 우편번호는 숫자 5자리입니다."
      : "국가, 도로명·번지, 도시를 입력해 주세요.";
  }
  errors.value = localErrors;
  if (!fields || (addressInput && !addressInput.success)) return;
  if (overLimit.value) {
    message.value = { tone: "danger", title: "같은 번호 후보를 모두 확인할 수 없어 등록할 수 없습니다", body: `같은 번호로 등록된 고객이 ${candidateTotal.value}명입니다. 전화번호를 확인하거나 운영 담당자에게 문의해 주세요.` };
    return;
  }
  if (candidates.value && !acknowledged.value) {
    message.value = { tone: "warning", title: "중복 후보를 먼저 확인해 주세요", body: "같은 사람이면 기존 고객을 열고, 다른 사람이면 확인란을 선택한 뒤 다시 등록해 주세요." };
    return;
  }
  submitting.value = true;
  try {
    const acknowledgedDuplicateIds = candidates.value && acknowledged.value ? candidates.value.map((item) => item.id) : [];
    const result = await createPatient({ ...fields, ...(addressInput ? { address: addressInput.data } : {}), acknowledgedDuplicateIds });
    if (disposed) return;
    // 사용자가 결과를 보지 않고 이동을 확정했다면 그 이동이 끝날 때까지 기다리고, 떠났으면 목적지를 바꾸지 않습니다.
    if (!(await guard.settleLeave()) || disposed) return;
    guard.clearBusy();
    submitting.value = false;
    draft.value = emptyDraft();
    domestic.value = { postalCode: "", addressLine1: "", addressLine2: "" };
    overseas.value = { country: "", postalCode: "", addressLine1: "", addressLine2: "", city: "", region: "" };
    // 상담 접수에서 왔으면 등록한 환자를 고른 채로 접수 화면으로 돌아갑니다(T06). 그 밖에는 환자 상세로 이동합니다.
    if (fromIntake.value) {
      await router.push({ path: "/consultations/new", query: { patientId: result.patient.id } });
      return;
    }
    usePatientListStore().pendingNotice = { patientId: result.patient.id, kind: "CREATED" };
    await router.push(`/patients/${result.patient.id}`);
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
      candidatesForPhone.value = normalizedPhone.value ?? "";
      acknowledged.value = false;
      message.value = { tone: "warning", title: "아직 등록하지 않았습니다", body: "같은 전화번호로 등록된 고객이 있습니다. 아래 후보를 확인해 주세요." };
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
        <PatientForm v-model="draft" id-prefix="register" :errors="errors" :disabled="submitting" :phone-placeholder="registrationPhonePlaceholder(phoneCountry)" registration>
          <template #calling-code>
            <UiSelect id="register-calling-code" v-model="phoneCountry" aria-label="국가번호" filter-placeholder="국가 검색" :options="callingCodeOptions" :disabled="submitting" />
          </template>
          <template #address>
            <PatientAddressFields v-model:residence="residence" v-model:domestic="domestic" v-model:overseas="overseas" :disabled="submitting" :error="errors.address" />
          </template>
        </PatientForm>
      </section>
      <DuplicateCandidates v-if="candidates" v-model:acknowledged="acknowledged" :candidates="candidates" :total="candidateTotal" :disabled="submitting" action-label="등록" />
      <UiNotice v-if="message" live :title="message.title" :tone="message.tone">{{ message.body }}</UiNotice>
      <div class="action-bar">
        <RouterLink class="secondary-link" :to="cancelPath">취소</RouterLink>
        <button class="primary-button" type="submit" :disabled="submitting || overLimit">{{ submitting ? "등록 중…" : candidates && acknowledged ? "중복 아님 확인하고 등록" : "고객 등록" }}</button>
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
