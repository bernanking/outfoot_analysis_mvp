<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, shallowRef, watch } from "vue";
import { RouterLink, useRoute, useRouter } from "vue-router";
import { z } from "zod";
import type { ConsultationAssigneesResponse, PatientConsultation, PatientDetail, PatientSummary } from "@outfoot/contracts";
import UiBreadcrumb from "../ui/UiBreadcrumb.vue";
import UiNotice from "../ui/UiNotice.vue";
import LeaveGuardDialog from "../patients/LeaveGuardDialog.vue";
import { ageText, consultationStatusLabel, phoneText } from "../patients/patientFormat";
import { consultationErrorText, outcomeUnknown, sessionEnded } from "./consultationFormat";
import { ApiError } from "../../services/http";
import { createConsultation, listAssignees } from "../../services/consultations";
import { getPatient, listPatientConsultations, searchPatients } from "../../services/patients";
import { useUnsavedGuard } from "../../composables/useUnsavedGuard";
import { useConsultationListStore } from "../../stores/consultationList";
import { useSessionStore } from "../../stores/session";

// 신규 상담 접수(S05, T06 실제 API 연결, 구현 제안 P37). 환자를 고르고(검색 또는 환자 상세·신규 등록에서 넘어온 환자) 담당자를 정해 회차를 만듭니다.
// - 담당자: 시술자는 본인, 관리자는 기관 내 사용 중 시술자 중 선택(서버가 업무 DB로 다시 확인).
// - 회차: 환자 회차 응답의 다음 회차(nextSequence)를 확인값으로 보내, 그사이 다른 접수가 저장됐으면 서버가 저장하지 않습니다(SEQUENCE_CONFLICT).
// - 중복 요청: 이 접수 시도마다 요청 키를 만들어 두고 결과를 모르면 같은 키로 다시 보냅니다(서버가 새 회차를 만들지 않고 처음 상담을 돌려줌).
//   결과를 모르는 요청은 보낸 값(환자·담당자·회차·키)을 그대로 두고 다시 확인할 때 같은 값을 보냅니다. 확인 전에는 환자·담당자를 바꾸지 않으며,
//   같은 키의 상담을 확인할 수 없으면(REQUEST_KEY_REUSED) "미접수"로 단정하지 않고, 새 요청 키는 사용자가 명시적으로 새 접수를 시작할 때만 만듭니다
//   (2026-10-06 검토 보완).
// - 처리 중 환자 변경(2026-10-07 재검토 보완): 같은 경로에서 환자(patientId)만 바뀌는 이동도 처리 중 확인을 거칩니다(guardQuery). 이동을 허용하면
//   그 요청은 원래 환자에 묶인 채 화면에서 떨어지고, 늦게 도착한 결과(성공·회차 충돌·키 재사용·결과 불명)는 새 환자의 화면·키·회차·담당자·목적지를
//   바꾸지 않고 원래 환자에 묶인 알림으로만 남깁니다. 결과를 적용하기 전과 환자를 다시 읽는 await 뒤마다 화면의 환자가 그대로인지 확인합니다.
// 상담 유형은 환자가 질문지에서 고르므로 접수 단계에서 입력하지 않습니다(S05).

const route = useRoute();
const router = useRouter();
const session = useSessionStore();
const isAdmin = computed(() => session.isAdmin);
const patientId = computed(() => {
  const parsed = z.uuid().safeParse(route.query.patientId);
  return parsed.success ? parsed.data : null;
});

type Message = { tone: "info" | "warning" | "danger" | "success"; title: string; body: string };
const patient = ref<PatientDetail | null>(null);
const rounds = ref<PatientConsultation[]>([]);
const nextSequence = ref<number | null>(null);
const patientState = ref<"idle" | "loading" | "ready" | "not-found" | "error">("idle");
const patientError = ref("");
// 환자 검색(이름 일부·전체 전화번호, 환자 목록과 같은 규칙)
const searchInput = ref("");
const searchState = ref<"idle" | "loading" | "ready" | "error">("idle");
const searchResults = ref<PatientSummary[]>([]);
const searchError = ref("");
// 담당자
const assignees = ref<ConsultationAssigneesResponse["assignees"]>([]);
const assigneeState = ref<"idle" | "loading" | "ready" | "error">("idle");
const assigneeId = ref("");
// 접수
/** 이 화면의 처리 중 접수 요청. epoch는 요청을 보낼 때의 환자 선택 순번이며, 환자가 바뀌면 요청은 화면에서 떨어집니다(원래 환자에 묶임). */
type InFlight = { attempt: IntakeAttempt; epoch: number };
// 객체 동일성으로 "이 요청"인지 비교하므로 반응형 프록시로 감싸지 않습니다(shallowRef).
const inFlight = shallowRef<InFlight | null>(null);
const submitting = computed(() => inFlight.value !== null);
const message = ref<Message | null>(null);
/** 이 접수 시도의 요청 키. 환자·담당자가 바뀌면 새로 만들고, 결과를 모르는 실패 뒤에는 그대로 둡니다(재전송 시 중복 접수 없음). */
const requestKey = ref(crypto.randomUUID());
/** 보낸 접수 요청의 값. 결과를 모르면 다시 확인할 때 이 값을 그대로 보냅니다(label은 화면 안내용 환자·회차·담당자). */
type IntakeAttempt = { patientId: string; practitionerId: string | null; expectedSequence: number; requestKey: string; label: string };
/** 결과를 모르는 접수 요청(응답 유실·서버 오류 뒤). 있으면 환자·담당자를 바꾸지 않고 "같은 요청으로 다시 확인"만 합니다. */
const unresolved = ref<IntakeAttempt | null>(null);
/** 같은 요청 키의 상담을 확인할 수 없음(지워졌거나 다른 요청에 쓰인 키). 사용자가 새 접수를 시작하기 전에는 접수하지 않습니다. */
const keyBlocked = ref(false);
/**
 * 화면에서 떨어진 앞선 요청의 결과(원래 환자에 묶음). UNKNOWN은 결과를 확인하지 못한 채 그만뒀거나 다른 환자로 바뀐 뒤 결과를 모르게 된 요청으로,
 * 접수됐을 수 있어 그 환자의 상담 회차를 확인하도록 계속 알립니다. CREATED·NOT_CREATED는 다른 환자로 바뀐 뒤 도착한 확정 결과입니다.
 */
type EarlierResult =
  | { kind: "UNKNOWN"; attempt: IntakeAttempt }
  | { kind: "CREATED"; attempt: IntakeAttempt; consultationId: string }
  | { kind: "NOT_CREATED"; attempt: IntakeAttempt; reason: string };
const earlier = ref<EarlierResult | null>(null);
const earlierTitle = computed(() => {
  if (earlier.value?.kind === "CREATED") return "앞선 접수 요청이 접수되었습니다";
  if (earlier.value?.kind === "NOT_CREATED") return "앞선 접수 요청은 접수되지 않았습니다";
  return "앞선 접수 요청의 결과를 확인하지 못했습니다";
});
let disposed = false;
let loadSequence = 0;
/** 환자 선택 순번. 환자 ID가 바뀔 때마다 올라가며, 처리 중 요청의 결과를 지금 화면에 적용해도 되는지 판단합니다. */
let patientEpoch = 0;
onUnmounted(() => { disposed = true; });
const guard = useUnsavedGuard({ isDirty: () => false, isBusy: () => submitting.value, guardQuery: ["patientId"] });

const openRounds = computed(() => rounds.value.filter((item) => item.status !== "FINALIZED"));
const assigneeName = computed(() => (isAdmin.value ? assignees.value.find((item) => item.id === assigneeId.value)?.displayName ?? "" : session.displayName));
// 화면에 보이는 환자와 주소의 환자가 같을 때만 접수합니다(다음 요청 대상 = 표시 중인 환자).
const ready = computed(() => patientState.value === "ready" && patient.value !== null && patient.value.id === patientId.value && nextSequence.value !== null
  && (!isAdmin.value || assigneeId.value !== ""));
const canSubmit = computed(() => !submitting.value && !keyBlocked.value && (unresolved.value !== null || ready.value));
const summaryText = computed(() => {
  if (unresolved.value) return `확인할 요청: ${unresolved.value.label}`;
  if (!patient.value || nextSequence.value === null) return "환자를 선택해 주세요";
  return `${patient.value.name} · ${nextSequence.value}회차 · ${assigneeName.value || "담당자 선택 필요"}`;
});
const submitLabel = computed(() => {
  if (submitting.value) return unresolved.value ? "확인 중…" : "접수 중…";
  return unresolved.value ? "같은 요청으로 다시 확인" : "상담 접수";
});
watch([patientId, assigneeId], ([nextPatient], [previousPatient]) => {
  // 결과를 모르는 요청은 보낸 값을 그대로 다시 보내므로 키를 바꾸지 않습니다. 다른 환자로 바뀌면(메뉴의 신규 접수 등) 그 요청을 그만두되 알림을 남깁니다.
  if (unresolved.value && nextPatient === unresolved.value.patientId) return;
  if (unresolved.value) { earlier.value = { kind: "UNKNOWN", attempt: unresolved.value }; unresolved.value = null; }
  // 확인할 수 없는 키 상태는 다른 환자를 고르거나 "새 접수 요청 시작"을 눌러야 풀립니다(담당자만 바꿔서는 풀지 않음).
  if (nextPatient !== previousPatient) keyBlocked.value = false;
  requestKey.value = crypto.randomUUID();
});

/** 사용자가 명시적으로 새 접수를 시작합니다(새 요청 키). 결과를 모르던 요청은 접수됐을 수 있으므로 알림으로 남기고 회차를 다시 불러옵니다. */
function startNewRequest(): void {
  if (submitting.value) return;
  if (unresolved.value) earlier.value = { kind: "UNKNOWN", attempt: unresolved.value };
  unresolved.value = null;
  keyBlocked.value = false;
  requestKey.value = crypto.randomUUID();
  if (patientId.value) void loadPatient(patientId.value);
}

async function loadPatient(id: string): Promise<void> {
  const current = ++loadSequence;
  patientState.value = "loading";
  message.value = null;
  try {
    const [detail, history] = await Promise.all([getPatient(id), listPatientConsultations(id)]);
    if (disposed || current !== loadSequence) return;
    patient.value = detail.patient;
    rounds.value = history.consultations;
    nextSequence.value = history.nextSequence;
    patientState.value = "ready";
  } catch (error) {
    if (disposed || current !== loadSequence || sessionEnded(error)) return;
    patient.value = null;
    nextSequence.value = null;
    if (error instanceof ApiError && error.code === "NOT_FOUND") patientState.value = "not-found";
    else { patientError.value = consultationErrorText(error); patientState.value = "error"; }
  }
}

async function loadAssignees(): Promise<void> {
  if (!isAdmin.value) return;
  assigneeState.value = "loading";
  try {
    const result = await listAssignees();
    if (disposed) return;
    assignees.value = result.assignees;
    if (assigneeId.value && !result.assignees.some((item) => item.id === assigneeId.value)) assigneeId.value = "";
    assigneeState.value = "ready";
  } catch (error) {
    if (disposed || sessionEnded(error)) return;
    assigneeState.value = "error";
  }
}

let searchSequence = 0;
async function runSearch(): Promise<void> {
  const current = ++searchSequence;
  searchState.value = "loading";
  searchError.value = "";
  try {
    const result = await searchPatients({ query: searchInput.value.trim() });
    if (disposed || current !== searchSequence) return;
    searchResults.value = result.patients;
    searchState.value = "ready";
  } catch (error) {
    if (disposed || current !== searchSequence || sessionEnded(error)) return;
    searchError.value = error instanceof ApiError && error.code === "VALIDATION_ERROR" && error.fieldErrors.query ? error.fieldErrors.query : consultationErrorText(error);
    searchState.value = error instanceof ApiError && error.code === "VALIDATION_ERROR" ? "ready" : "error";
  }
}

/** 환자 선택은 주소의 환자 ID로 남깁니다(이름·전화번호는 주소에 넣지 않음). */
function choosePatient(id: string | null): void {
  void router.replace({ path: "/consultations/new", query: id ? { patientId: id } : {} });
}

watch(patientId, (id) => {
  patientEpoch += 1;
  // 처리 중 요청은 사용자가 이동을 허용한 경우에만 여기 옵니다(guardQuery). 그 요청은 원래 환자에 묶인 채 화면에서 떨어지고 결과는 알림으로만 남깁니다.
  if (inFlight.value && inFlight.value.attempt.patientId !== id) { inFlight.value = null; guard.clearBusy(); }
  message.value = null;
  if (id) void loadPatient(id);
  else {
    // 선택을 지우면 진행 중인 이전 환자 조회 결과도 버립니다(늦은 응답이 이전 환자를 되살리지 않음).
    loadSequence += 1;
    patient.value = null; rounds.value = []; nextSequence.value = null; patientState.value = "idle";
  }
});

/** 다른 환자로 바뀐 뒤 도착한 앞선 요청의 결과를 원래 환자에 묶인 알림으로 남깁니다(지금 화면의 키·회차·담당자·목적지는 바꾸지 않음). */
function keepEarlierResult(attempt: IntakeAttempt, outcome: { consultationId: string } | { error: unknown; resend: boolean }): void {
  if ("consultationId" in outcome) { earlier.value = { kind: "CREATED", attempt, consultationId: outcome.consultationId }; return; }
  const { error, resend } = outcome;
  if (error instanceof ApiError && error.code === "SEQUENCE_CONFLICT") {
    earlier.value = { kind: "NOT_CREATED", attempt, reason: "그사이 이 환자의 다른 상담이 먼저 접수되어 저장하지 않았습니다." };
  } else if ((error instanceof ApiError && error.code === "REQUEST_KEY_REUSED") || outcomeUnknown(error) || resend) {
    // 확인할 수 없는 키·결과 불명·다시 확인한 요청이 키 확인 전에 거부된 경우는 접수됐을 수 있습니다.
    earlier.value = { kind: "UNKNOWN", attempt };
  } else {
    earlier.value = { kind: "NOT_CREATED", attempt, reason: consultationErrorText(error) };
  }
}

async function submit(): Promise<void> {
  if (!canSubmit.value) return;
  const resend = unresolved.value !== null;
  const attempt: IntakeAttempt | null = unresolved.value ?? (patient.value && ready.value && nextSequence.value !== null
    ? { patientId: patient.value.id, practitionerId: isAdmin.value ? assigneeId.value : null, expectedSequence: nextSequence.value, requestKey: requestKey.value, label: summaryText.value }
    : null);
  if (!attempt) return;
  message.value = null;
  const token: InFlight = { attempt, epoch: patientEpoch };
  inFlight.value = token;
  /** 이 요청의 결과를 지금 화면에 적용해도 되는지: 화면이 살아 있고, 요청이 화면에서 떨어지지 않았고, 환자 선택이 그대로임. */
  const stillCurrent = () => !disposed && inFlight.value === token && token.epoch === patientEpoch;
  const target = attempt.patientId;
  try {
    const result = await createConsultation(target, {
      expectedSequence: attempt.expectedSequence, requestKey: attempt.requestKey, ...(attempt.practitionerId ? { practitionerId: attempt.practitionerId } : {}),
    });
    if (disposed) return;
    // 사용자가 결과를 보지 않고 이동을 확정했다면 그 이동이 끝날 때까지 기다리고, 떠났으면 목적지를 바꾸지 않습니다(T05와 같은 처리).
    if (!(await guard.settleLeave()) || disposed) return;
    // 같은 경로에서 다른 환자로 바뀌었으면(이동 허용) 이 환자 화면이 아니므로 상세로 옮기지 않고 원래 환자에 묶인 알림만 남깁니다.
    if (!stillCurrent()) { keepEarlierResult(attempt, { consultationId: result.consultation.id }); return; }
    guard.clearBusy();
    inFlight.value = null;
    unresolved.value = null;
    useConsultationListStore().pendingNotice = { consultationId: result.consultation.id, kind: result.created ? "CREATED" : "REPLAYED" };
    await router.push(`/consultations/${result.consultation.id}/intake`);
  } catch (error) {
    if (disposed) return;
    if (!(await guard.settleLeave()) || disposed) return;
    if (sessionEnded(error)) { if (stillCurrent()) guard.clearBusy(); return; }
    if (!stillCurrent()) { keepEarlierResult(attempt, { error, resend }); return; }
    guard.clearBusy();
    // 서버는 같은 요청 키의 상담을 먼저 찾은 뒤 회차를 확인하므로, 회차 충돌은 이 키로 만든 상담이 없다는 뜻입니다(새 키로 다시 접수해도 중복 없음).
    if (error instanceof ApiError && error.code === "SEQUENCE_CONFLICT") {
      unresolved.value = null;
      requestKey.value = crypto.randomUUID();
      await loadPatient(target);
      // 다시 읽는 동안 다른 환자로 바뀌었으면(이동 허용) 안내를 새 환자 화면에 붙이지 않습니다.
      if (!stillCurrent()) { keepEarlierResult(attempt, { error, resend }); return; }
      message.value = { tone: "warning", title: "아직 접수하지 않았습니다", body: `그사이 이 환자의 다른 상담이 먼저 접수되었습니다. 회차를 다시 불러왔으니(새 상담은 ${nextSequence.value ?? "?"}회차) 진행 중 회차를 확인한 뒤 다시 접수해 주세요.` };
    } else if (error instanceof ApiError && error.code === "REQUEST_KEY_REUSED") {
      // 이 키의 상담이 지워졌거나 다른 요청에 쓰인 키입니다. 접수되지 않았다고 단정할 수 없으므로 회차를 다시 보여 주고, 새 접수는 사용자가 시작합니다.
      if (unresolved.value) earlier.value = { kind: "UNKNOWN", attempt: unresolved.value };
      unresolved.value = null;
      await loadPatient(target);
      if (!stillCurrent()) { keepEarlierResult(attempt, { error, resend }); return; }
      keyBlocked.value = true;
      message.value = { tone: "warning", title: "이 접수 요청의 상담을 확인할 수 없습니다", body: "같은 요청으로 만든 상담이 삭제되었거나 다른 접수 요청에 쓰인 요청입니다. 상담 회차를 다시 불러왔으니 확인한 뒤, 새로 접수하려면 '새 접수 요청 시작'을 눌러 주세요." };
    } else if (outcomeUnknown(error)) {
      unresolved.value = attempt;
      message.value = { tone: "danger", title: "접수 결과를 확인하지 못했습니다", body: "접수됐을 수 있습니다. '같은 요청으로 다시 확인'을 누르면 같은 요청으로 확인하므로 회차가 두 번 만들어지지 않습니다. 확인하기 전에는 환자·담당자를 바꿀 수 없습니다." };
    } else if (resend) {
      // 다시 확인하는 요청이 같은 키의 상담을 찾기 전에 거부됨(권한 변경·환자 삭제 등): 앞선 요청의 결과는 여전히 모릅니다.
      message.value = { tone: "danger", title: "접수 결과를 아직 확인하지 못했습니다", body: `${consultationErrorText(error)} 앞선 요청이 접수됐는지는 환자 상세의 상담 회차나 상담 목록에서 확인해 주세요.` };
    } else if (error instanceof ApiError && error.code === "VALIDATION_ERROR") {
      message.value = { tone: "danger", title: "접수하지 않았습니다", body: error.fieldErrors.practitionerId ?? error.fieldErrors._unknown ?? "입력값을 확인해 주세요." };
      if (error.fieldErrors.practitionerId) void loadAssignees();
    } else if (error instanceof ApiError && error.code === "NOT_FOUND") {
      message.value = { tone: "danger", title: "환자를 찾을 수 없습니다", body: "삭제되었거나 접근할 수 없는 환자입니다. 환자를 다시 선택해 주세요." };
    } else {
      message.value = { tone: "danger", title: "접수하지 않았습니다", body: consultationErrorText(error) };
    }
  } finally {
    // 화면에서 떨어진 요청은 지금 화면의 처리 중 상태(다른 환자의 요청일 수 있음)를 건드리지 않습니다.
    if (!disposed && inFlight.value === token) inFlight.value = null;
  }
}

onMounted(() => {
  if (patientId.value) void loadPatient(patientId.value);
  void loadAssignees();
});
</script>

<template>
  <div class="page-stack">
    <div class="page-heading"><div><UiBreadcrumb :items="[{ label: '상담 관리', to: '/consultations' }, { label: '신규 상담 접수' }]" /><h1>신규 상담 접수</h1><p class="muted">환자와 담당자를 정해 새 상담 회차를 만듭니다. 상담 유형은 환자가 질문지에서 선택합니다.</p></div></div>
    <UiNotice title="상담 접수는 실제 서버에 연결되어 있습니다">접수하면 업무 DB에 새 회차가 만들어집니다. 실제 환자정보 수집 전에는 합성 정보만 입력해 주세요(동의·보관 정책 O07 확정 전).</UiNotice>
    <form class="form-stack" novalidate @submit.prevent="submit">
      <section class="surface-card form-stack" aria-labelledby="intake-patient-title">
        <h2 id="intake-patient-title">환자</h2>
        <UiNotice v-if="patientState === 'loading'" live title="불러오는 중">환자 정보와 상담 회차를 불러오고 있습니다.</UiNotice>
        <template v-else-if="patientState === 'not-found'">
          <UiNotice live tone="danger" title="환자를 찾을 수 없습니다">삭제되었거나 다른 기관의 환자이거나 주소가 올바르지 않습니다.</UiNotice>
          <button class="secondary-button" type="button" @click="choosePatient(null)">환자 다시 찾기</button>
        </template>
        <template v-else-if="patientState === 'error'">
          <UiNotice live tone="danger" title="환자 정보를 불러오지 못했습니다">{{ patientError }}</UiNotice>
          <button class="secondary-button" type="button" @click="patientId && loadPatient(patientId)">다시 시도</button>
        </template>
        <template v-else-if="patientState === 'ready' && patient">
          <div class="candidate-row">
            <div>
              <strong>{{ patient.name }}</strong>
              <p class="muted">{{ phoneText(patient.phone) }} · {{ ageText(patient) }} · 새 상담은 {{ nextSequence }}회차</p>
            </div>
            <button class="secondary-button" type="button" :disabled="submitting || unresolved !== null" @click="choosePatient(null)">환자 변경</button>
          </div>
          <UiNotice v-if="openRounds.length" tone="info" title="진행 중인 상담이 있습니다">
            {{ openRounds.map((item) => `${item.sequence}회(${consultationStatusLabel[item.status]} · 담당 ${item.practitioner.displayName})`).join(', ') }}. 같은 상담을 다시 만드는 것이 아닌지 확인해 주세요.
          </UiNotice>
        </template>
        <template v-else>
          <div class="filter-bar filter-bar--short" role="search">
            <label for="intake-patient-search">이름 또는 전화번호
              <input id="intake-patient-search" v-model="searchInput" type="search" maxlength="60" autocomplete="off" placeholder="예: 합성 환자 가 또는 010-0000-0000" @keydown.enter.prevent="runSearch">
              <span v-if="searchError" class="field-error">{{ searchError }}</span>
              <span v-else class="field-help">이름은 일부만, 전화번호는 전체 번호로 찾습니다(뒤 네 자리 검색 없음).</span>
            </label>
            <div class="action-row"><button class="secondary-button" type="button" :disabled="searchState === 'loading'" @click="runSearch">환자 찾기</button></div>
          </div>
          <UiNotice v-if="searchState === 'loading'" live title="찾는 중">환자를 찾고 있습니다.</UiNotice>
          <UiNotice v-else-if="searchState === 'error'" live tone="danger" title="환자를 찾지 못했습니다">{{ searchError }}</UiNotice>
          <fieldset v-else-if="searchState === 'ready'" class="choice-fieldset">
            <legend class="sr-only">검색된 환자</legend>
            <p v-if="searchResults.length === 0" class="muted">조건에 맞는 환자가 없습니다.</p>
            <ul v-else class="candidate-list">
              <li v-for="person in searchResults" :key="person.id" class="candidate-row">
                <div><strong>{{ person.name }}</strong><p class="muted">{{ phoneText(person.phone) }} · {{ ageText(person) }} · 상담 {{ person.consultationCount }}회</p></div>
                <button class="secondary-button" type="button" @click="choosePatient(person.id)">이 환자로 접수</button>
              </li>
            </ul>
          </fieldset>
          <RouterLink class="text-link" to="/patients/new?from=intake">찾는 환자가 없으면 신규 환자 등록</RouterLink>
        </template>
      </section>
      <section class="surface-card form-stack" aria-labelledby="intake-owner-title">
        <h2 id="intake-owner-title">담당자</h2>
        <template v-if="isAdmin">
          <label for="intake-assignee" class="stacked-label">담당 시술자
            <select id="intake-assignee" v-model="assigneeId" :disabled="submitting || assigneeState !== 'ready' || unresolved !== null" aria-describedby="intake-assignee-help">
              <option value="">선택해 주세요</option>
              <option v-for="person in assignees" :key="person.id" :value="person.id">{{ person.displayName }}</option>
            </select>
            <span id="intake-assignee-help" class="field-help">사용 중인 같은 기관 시술자만 고를 수 있습니다(관리자 담당은 O11 결정 전이라 두지 않음).</span>
          </label>
          <p v-if="assigneeState === 'loading'" class="muted">담당자 목록을 불러오고 있습니다.</p>
          <p v-else-if="assigneeState === 'error'" class="field-error">담당자 목록을 불러오지 못했습니다. <button class="text-button" type="button" @click="loadAssignees">다시 불러오기</button></p>
          <p v-else-if="assigneeState === 'ready' && assignees.length === 0" class="field-error">지정할 수 있는 사용 중 시술자가 없습니다. 사용자 관리에서 확인해 주세요.</p>
        </template>
        <p v-else>{{ session.displayName }} <span class="muted">· 로그인한 시술자가 담당합니다. 다른 담당자는 관리자가 지정·변경합니다.</span></p>
      </section>
      <UiNotice v-if="earlier" :tone="earlier.kind === 'UNKNOWN' ? 'warning' : 'info'" :title="earlierTitle">
        <template v-if="earlier.kind === 'UNKNOWN'">
          {{ earlier.attempt.label }} 요청은 접수됐을 수 있습니다. 같은 상담을 다시 만들지 않도록
          <RouterLink class="text-link" :to="`/patients/${earlier.attempt.patientId}`">그 환자의 상담 회차</RouterLink>에서 먼저 확인해 주세요.
        </template>
        <template v-else-if="earlier.kind === 'CREATED'">
          {{ earlier.attempt.label }} 요청이 접수되었습니다(다른 환자로 바꾼 뒤 도착한 결과).
          <RouterLink class="text-link" :to="`/consultations/${earlier.consultationId}/intake`">그 접수 상세 열기</RouterLink>
        </template>
        <template v-else>{{ earlier.attempt.label }} 요청은 접수되지 않았습니다. {{ earlier.reason }}</template>
      </UiNotice>
      <UiNotice v-if="message" live :title="message.title" :tone="message.tone">{{ message.body }}</UiNotice>
      <div class="action-bar">
        <RouterLink class="secondary-link" to="/consultations">취소</RouterLink>
        <p class="muted action-bar-summary">{{ summaryText }}</p>
        <button v-if="unresolved || keyBlocked" class="secondary-button" type="button" :disabled="submitting" @click="startNewRequest">새 접수 요청 시작</button>
        <button class="primary-button" type="submit" :disabled="!canSubmit">{{ submitLabel }}</button>
      </div>
    </form>
    <LeaveGuardDialog
      v-if="guard.pending.value" :pending="guard.pending.value"
      unsaved-title="접수하지 않았습니다" unsaved-text="선택한 내용은 저장되지 않습니다."
      busy-text="이동한 뒤에는 환자 상세의 상담 회차나 상담 목록에서 접수 여부를 확인할 수 있습니다."
      @stay="guard.stay()" @leave="guard.leave()"
    />
  </div>
</template>
