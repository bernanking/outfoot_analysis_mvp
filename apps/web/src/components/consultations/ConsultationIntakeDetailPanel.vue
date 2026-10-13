<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from "vue";
import { RouterLink } from "vue-router";
import { questionnaireLinkTtlHours, type ConsultationAssigneesResponse, type ConsultationDetail } from "@outfoot/contracts";
import UiBreadcrumb from "../ui/UiBreadcrumb.vue";
import UiDialog from "../ui/UiDialog.vue";
import UiNotice from "../ui/UiNotice.vue";
import UiStatusBadge from "../ui/UiStatusBadge.vue";
import LeaveGuardDialog from "../patients/LeaveGuardDialog.vue";
import { consultationStatusLabel, consultationStatusTone, formatDate, formatDateTime, phoneText } from "../patients/patientFormat";
import { consultationErrorText, consultationTypeText, linkBadge, outcomeUnknown, practitionerText, revokeReasonLabel, sessionEnded } from "./consultationFormat";
import { ApiError } from "../../services/http";
import { getConsultation, issueQuestionnaireLink, listAssignees, questionnaireLinkUrl, reassignConsultation, revokeQuestionnaireLink } from "../../services/consultations";
import { useUnsavedGuard } from "../../composables/useUnsavedGuard";
import { useConsultationListStore } from "../../stores/consultationList";

// 접수 상세(S05, T06 실제 API 연결, 구현 제안 P38·P39). 같은 기관 직원은 조회하고, 담당 시술자·관리자만 질문지 링크를 다루며, 관리자만 담당자를 바꿉니다.
// 권한·단계·링크 상태는 서버가 판단한 값(permissions·questionnaireLink)을 그대로 따르고, 화면에서 숨기는 것만으로 막지 않습니다(서버가 다시 확인).
// 질문지 링크 원문은 발급 응답에만 담기므로 이 화면의 메모리에만 두고(브라우저 저장소·주소에 넣지 않음) 화면을 떠나거나 새로 고치면 다시 볼 수 없습니다.
// 그때 다시 전달하려면 재발급(이전 링크 폐기)합니다. 자동 문자·카카오·이메일 발송은 없습니다.

type Message = { tone: "info" | "warning" | "danger" | "success"; title: string; body: string };
const props = defineProps<{ consultationId: string }>();
const consultation = ref<ConsultationDetail | null>(null);
const loadState = ref<"loading" | "ready" | "not-found" | "error">("loading");
const loadError = ref("");
/** STALE: 처리 결과를 확인하려고 다시 읽지 못해 화면 값이 이미 바뀌었을 수 있음(다시 불러온 뒤 작업). */
const currentness = ref<"CURRENT" | "STALE">("CURRENT");
const pageMessage = ref<Message | null>(null);
const linkMessage = ref<Message | null>(null);
const assignMessage = ref<Message | null>(null);
/** 방금 발급한 링크(원문 포함). 발급한 링크 ID와 함께 두고, 그 링크가 더는 사용 가능 상태가 아니면 감춥니다. */
const issued = ref<{ linkId: string; url: string } | null>(null);
const copyState = ref<"idle" | "copied" | "failed">("idle");
const busy = ref<"issue" | "revoke" | "reassign" | null>(null);
const confirm = ref<"reissue" | "revoke" | null>(null);
const assignees = ref<ConsultationAssigneesResponse["assignees"]>([]);
/** 담당자 후보 목록 상태(관리자만 불러옴). 실패를 "지정할 시술자 없음"으로 보이지 않도록 빈 목록(ready)과 구분합니다(2026-10-06 검토 보완). */
const assigneeState = ref<"idle" | "loading" | "ready" | "error">("idle");
const assigneeError = ref("");
let assigneeSequence = 0;
const assigneeChoice = ref("");
let disposed = false;
let loadSequence = 0;
onUnmounted(() => { disposed = true; issued.value = null; });
const guard = useUnsavedGuard({ isDirty: () => false, isBusy: () => busy.value !== null });

const link = computed(() => consultation.value?.questionnaireLink ?? null);
const badge = computed(() => linkBadge(link.value));
const permissions = computed(() => consultation.value?.permissions ?? { canEdit: false, canManageLink: false, canReassign: false });
/** 화면이 본 열린 링크(사용 가능·만료). 발급 요청의 확인값으로 보냅니다. */
const openLinkId = computed(() => (link.value && (link.value.state === "ACTIVE" || link.value.state === "EXPIRED") ? link.value.id : null));
const issuedNow = computed(() => (issued.value && link.value?.id === issued.value.linkId && link.value.state === "ACTIVE" ? issued.value : null));
const linkGuide = computed(() => {
  if (!link.value) return "아직 질문지 링크가 없습니다. 링크를 발급해 환자에게 전달합니다.";
  if (link.value.state === "ACTIVE") return issuedNow.value ? "링크를 복사해 환자에게 전달합니다." : "유효한 링크가 있습니다. 링크 원문은 발급 직후에만 볼 수 있어, 다시 전달하려면 재발급해 주세요(이전 링크는 폐기됩니다).";
  if (link.value.state === "EXPIRED") return "기존 링크는 유효 시간이 지나 사용할 수 없습니다. 새 링크를 발급해 전달합니다.";
  if (link.value.state === "REVOKED") return "기존 링크는 폐기되어 사용할 수 없습니다. 필요하면 새 링크를 발급합니다.";
  return "환자가 질문지를 제출했습니다. 제출된 링크로는 다시 제출할 수 없습니다.";
});
/** 링크를 다룰 수 없는 이유(서버가 준 권한·단계로 설명). */
const linkLockedReason = computed(() => {
  if (!consultation.value || permissions.value.canManageLink) return "";
  if (!permissions.value.canEdit) return "담당 시술자와 관리자만 질문지 링크를 발급·폐기할 수 있습니다.";
  if (link.value?.state === "SUBMITTED") return "제출된 질문지는 다시 발급하지 않습니다(상담마다 제출 1회, 고칠 내용은 방문 때 확인해 기록 — 구현 제안 P42).";
  return `현재 단계(${consultationStatusLabel[consultation.value.status]})에서는 질문지 링크를 발급하지 않습니다(접수·사전질문 단계만).`;
});

async function load(): Promise<boolean> {
  const current = ++loadSequence;
  try {
    const result = await getConsultation(props.consultationId);
    if (disposed || current !== loadSequence) return false;
    consultation.value = result.consultation;
    currentness.value = "CURRENT";
    loadState.value = "ready";
    if (assigneeChoice.value === "" || assigneeChoice.value === result.consultation.practitioner.id) assigneeChoice.value = result.consultation.practitioner.id;
    // 담당자 변경 권한이 있으면 후보 목록을 처음 한 번 불러옵니다(첫 조회가 실패한 뒤 "다시 시도"로 회복한 경우도 여기서 불러옴).
    if (result.consultation.permissions.canReassign && assigneeState.value === "idle") void loadAssignees();
    return true;
  } catch (error) {
    if (disposed || current !== loadSequence || sessionEnded(error)) return false;
    if (error instanceof ApiError && error.code === "NOT_FOUND") loadState.value = "not-found";
    else if (consultation.value) { currentness.value = "STALE"; loadError.value = consultationErrorText(error); }
    else { loadError.value = consultationErrorText(error); loadState.value = "error"; }
    return false;
  }
}

async function loadAssignees(): Promise<void> {
  const current = ++assigneeSequence;
  assigneeState.value = "loading";
  try {
    const result = await listAssignees();
    if (disposed || current !== assigneeSequence) return;
    assignees.value = result.assignees;
    assigneeState.value = "ready";
  } catch (error) {
    // 현재 담당자 표시는 상담 상세 값이라 그대로 둡니다. 세션이 끝났으면 로그인 이동에 맡깁니다.
    if (disposed || current !== assigneeSequence || sessionEnded(error)) return;
    assigneeError.value = consultationErrorText(error);
    assigneeState.value = "error";
  }
}

/** 처리 결과를 모를 때·충돌 때 현재 상태를 다시 읽고, 읽지 못하면 화면 값을 "마지막으로 불러온 값"으로 표시합니다. */
async function refreshAfter(messageRef: typeof linkMessage, next: Message): Promise<void> {
  messageRef.value = next;
  await load();
}

async function issue(): Promise<void> {
  if (!consultation.value || busy.value) return;
  confirm.value = null;
  linkMessage.value = null;
  copyState.value = "idle";
  busy.value = "issue";
  const expected = openLinkId.value;
  try {
    const result = await issueQuestionnaireLink(props.consultationId, expected);
    if (disposed) return;
    if (!(await guard.settleLeave()) || disposed) return;
    consultation.value = result.consultation;
    currentness.value = "CURRENT";
    issued.value = result.consultation.questionnaireLink ? { linkId: result.consultation.questionnaireLink.id, url: questionnaireLinkUrl(result.token) } : null;
    linkMessage.value = { tone: "success", title: expected ? "새 링크를 발급했습니다" : "질문지 링크를 발급했습니다", body: expected ? "이전 링크는 폐기되어 더는 쓸 수 없습니다. 아래 링크를 복사해 환자에게 전달해 주세요." : "아래 링크를 복사해 환자에게 전달해 주세요." };
  } catch (error) {
    if (disposed) return;
    if (!(await guard.settleLeave()) || disposed || sessionEnded(error)) return;
    if (error instanceof ApiError && error.code === "VERSION_CONFLICT") {
      await refreshAfter(linkMessage, { tone: "warning", title: "링크를 발급하지 않았습니다", body: "다른 직원이 먼저 링크를 발급·폐기했거나 앞선 발급 요청이 이미 처리되었습니다. 아래 현재 상태를 확인한 뒤 다시 시도해 주세요." });
    } else if (error instanceof ApiError && (error.code === "INVALID_STATE" || error.code === "FORBIDDEN")) {
      await refreshAfter(linkMessage, { tone: "warning", title: "링크를 발급하지 않았습니다", body: error.code === "FORBIDDEN" ? consultationErrorText(error) : "현재 상담 단계나 링크 상태에서는 발급할 수 없습니다. 아래 현재 상태를 확인해 주세요." });
    } else if (outcomeUnknown(error)) {
      await refreshAfter(linkMessage, { tone: "danger", title: "발급 결과를 확인하지 못했습니다", body: "발급됐을 수 있지만 링크 원문은 다시 볼 수 없습니다. 아래 현재 상태를 확인하고, 사용 가능한 링크가 있으면 재발급해 전달해 주세요." });
    } else {
      linkMessage.value = { tone: "danger", title: "링크를 발급하지 않았습니다", body: consultationErrorText(error) };
    }
  } finally {
    if (!disposed) { guard.clearBusy(); busy.value = null; }
  }
}

async function revoke(): Promise<void> {
  const target = link.value;
  if (!consultation.value || !target || busy.value) return;
  confirm.value = null;
  linkMessage.value = null;
  busy.value = "revoke";
  try {
    const result = await revokeQuestionnaireLink(props.consultationId, target.id);
    if (disposed) return;
    if (!(await guard.settleLeave()) || disposed) return;
    consultation.value = result.consultation;
    currentness.value = "CURRENT";
    issued.value = null;
    linkMessage.value = result.changed
      ? { tone: "success", title: "링크를 폐기했습니다", body: "이 링크로는 더 이상 질문지를 열거나 제출할 수 없습니다." }
      : { tone: "info", title: "이미 폐기된 링크입니다", body: "다른 직원이 먼저 폐기했거나 재발급되었습니다." };
  } catch (error) {
    if (disposed) return;
    if (!(await guard.settleLeave()) || disposed || sessionEnded(error)) return;
    if (outcomeUnknown(error)) {
      await refreshAfter(linkMessage, { tone: "danger", title: "폐기 결과를 확인하지 못했습니다", body: "폐기됐을 수 있습니다. 아래 현재 상태를 확인해 주세요." });
    } else {
      await refreshAfter(linkMessage, { tone: "warning", title: "링크를 폐기하지 않았습니다", body: consultationErrorText(error) });
    }
  } finally {
    if (!disposed) { guard.clearBusy(); busy.value = null; }
  }
}

async function reassign(): Promise<void> {
  const current = consultation.value;
  if (!current || busy.value || assigneeChoice.value === "" || assigneeChoice.value === current.practitioner.id) return;
  assignMessage.value = null;
  busy.value = "reassign";
  try {
    const result = await reassignConsultation(props.consultationId, { version: current.version, practitionerId: assigneeChoice.value });
    if (disposed) return;
    if (!(await guard.settleLeave()) || disposed) return;
    consultation.value = result.consultation;
    currentness.value = "CURRENT";
    assigneeChoice.value = result.consultation.practitioner.id;
    assignMessage.value = result.changed
      ? { tone: "success", title: "담당자를 바꿨습니다", body: `이제 ${result.consultation.practitioner.displayName}이(가) 이 상담을 담당합니다.` }
      : { tone: "info", title: "바뀐 내용이 없습니다", body: "이미 같은 담당자입니다." };
  } catch (error) {
    if (disposed) return;
    if (!(await guard.settleLeave()) || disposed || sessionEnded(error)) return;
    if (error instanceof ApiError && error.code === "VERSION_CONFLICT") {
      await refreshAfter(assignMessage, { tone: "warning", title: "담당자를 바꾸지 않았습니다", body: "다른 변경이 먼저 반영되었습니다. 아래 현재 담당자를 확인한 뒤 다시 시도해 주세요." });
    } else if (error instanceof ApiError && error.code === "VALIDATION_ERROR") {
      assignMessage.value = { tone: "danger", title: "담당자를 바꾸지 않았습니다", body: error.fieldErrors.practitionerId ?? "담당자를 다시 선택해 주세요." };
      void loadAssignees();
    } else if (outcomeUnknown(error)) {
      await refreshAfter(assignMessage, { tone: "danger", title: "변경 결과를 확인하지 못했습니다", body: "바뀌었을 수 있습니다. 아래 현재 담당자를 확인해 주세요." });
    } else {
      await refreshAfter(assignMessage, { tone: "warning", title: "담당자를 바꾸지 않았습니다", body: error instanceof ApiError && error.code === "INVALID_STATE" ? "종결된 상담은 담당자를 바꿀 수 없습니다." : consultationErrorText(error) });
    }
  } finally {
    if (!disposed) { guard.clearBusy(); busy.value = null; }
  }
}

async function copyLink(): Promise<void> {
  if (!issuedNow.value) return;
  try {
    await navigator.clipboard.writeText(issuedNow.value.url);
    copyState.value = "copied";
  } catch {
    copyState.value = "failed";
  }
}

onMounted(async () => {
  const notice = useConsultationListStore().takeNotice(props.consultationId);
  if (notice === "CREATED") pageMessage.value = { tone: "success", title: "상담을 접수했습니다", body: "질문지 링크를 발급해 환자에게 전달할 수 있습니다." };
  if (notice === "REPLAYED") pageMessage.value = { tone: "info", title: "이미 접수된 상담입니다", body: "앞선 접수 요청이 처리되어 있어 새 회차를 만들지 않고 그 상담을 열었습니다." };
  await load();
});
</script>

<template>
  <div class="page-stack">
    <template v-if="loadState === 'loading'">
      <div class="page-heading"><div><UiBreadcrumb :items="[{ label: '상담 관리', to: '/consultations' }, { label: '접수 상세' }]" /><h1>접수 상세</h1></div></div>
      <UiNotice live title="불러오는 중">상담 정보를 불러오고 있습니다.</UiNotice>
    </template>
    <template v-else-if="loadState === 'not-found'">
      <div class="page-heading"><div><UiBreadcrumb :items="[{ label: '상담 관리', to: '/consultations' }, { label: '접수 상세' }]" /><h1>상담을 찾을 수 없습니다</h1></div></div>
      <div class="empty-panel"><strong>상담을 찾을 수 없습니다</strong><p>삭제되었거나 다른 기관의 상담이거나 주소가 올바르지 않습니다.</p><RouterLink class="secondary-link" to="/consultations">상담 목록으로</RouterLink></div>
    </template>
    <template v-else-if="loadState === 'error'">
      <div class="page-heading"><div><UiBreadcrumb :items="[{ label: '상담 관리', to: '/consultations' }, { label: '접수 상세' }]" /><h1>접수 상세</h1></div></div>
      <UiNotice live tone="danger" title="상담 정보를 불러오지 못했습니다">{{ loadError }}</UiNotice>
      <div class="action-row"><button class="secondary-button" type="button" @click="loadState = 'loading'; load()">다시 시도</button><RouterLink class="text-link" to="/consultations">상담 목록으로</RouterLink></div>
    </template>
    <template v-else-if="consultation">
      <div class="page-heading">
        <div>
          <UiBreadcrumb :items="[{ label: '상담 관리', to: '/consultations' }, { label: consultation.patient.name, to: `/patients/${consultation.patient.id}` }, { label: '접수 상세' }]" />
          <h1>{{ consultation.patient.name }} · {{ consultation.sequence }}회 접수</h1>
          <p class="muted">{{ formatDate(consultation.createdAt) }} 접수 · 담당 {{ practitionerText(consultation.practitioner) }} · {{ consultationTypeText(consultation) }}</p>
        </div>
        <UiStatusBadge :label="consultationStatusLabel[consultation.status]" :tone="consultationStatusTone[consultation.status]" />
      </div>
      <UiNotice v-if="pageMessage" live :title="pageMessage.title" :tone="pageMessage.tone">{{ pageMessage.body }}</UiNotice>
      <UiNotice v-if="currentness === 'STALE'" live tone="warning" title="현재 상태를 확인하지 못했습니다">
        아래 값은 마지막으로 불러온 값이며 이미 바뀌었을 수 있습니다. {{ loadError }}
        <button class="secondary-button" type="button" @click="load">다시 불러오기</button>
      </UiNotice>
      <UiNotice v-if="!permissions.canEdit" tone="info" title="조회 전용">담당 시술자와 관리자만 이 상담을 바꿀 수 있습니다(서버가 매 요청 다시 확인).</UiNotice>

      <section class="surface-card form-stack" aria-labelledby="intake-summary-title">
        <h2 id="intake-summary-title">상담 요약</h2>
        <dl class="detail-grid">
          <div><dt>환자</dt><dd><RouterLink class="text-link" :to="`/patients/${consultation.patient.id}`">{{ consultation.patient.name }}</RouterLink> <small class="muted">{{ phoneText(consultation.patient.phone) }}</small></dd></div>
          <div><dt>회차</dt><dd>{{ consultation.sequence }}회</dd></div>
          <div><dt>담당자</dt><dd>{{ practitionerText(consultation.practitioner) }}</dd></div>
          <div><dt>접수</dt><dd>{{ formatDateTime(consultation.createdAt) }}</dd></div>
          <div><dt>현재 단계</dt><dd>{{ consultationStatusLabel[consultation.status] }}</dd></div>
        </dl>
        <UiNotice v-if="consultation.practitioner.status !== 'ACTIVE'" tone="warning" title="담당자 계정이 사용 중지되었습니다">
          배정은 자동으로 바뀌지 않습니다. 관리자가 담당자를 바꿀 수 있습니다(진행 중 상담을 어떻게 넘길지는 운영 결정 필요).
        </UiNotice>
        <form v-if="permissions.canReassign" class="filter-bar filter-bar--short" @submit.prevent="reassign">
          <label for="intake-reassign">담당자 변경(관리자)
            <select id="intake-reassign" v-model="assigneeChoice" :disabled="busy !== null || currentness !== 'CURRENT' || assigneeState !== 'ready'" aria-describedby="intake-reassign-state">
              <option v-if="!assignees.some((item) => item.id === consultation!.practitioner.id)" :value="consultation.practitioner.id">{{ practitionerText(consultation.practitioner) }}(현재)</option>
              <option v-for="person in assignees" :key="person.id" :value="person.id">{{ person.displayName }}{{ person.id === consultation.practitioner.id ? '(현재)' : '' }}</option>
            </select>
          </label>
          <div class="action-row"><button class="secondary-button" type="submit" :disabled="busy !== null || currentness !== 'CURRENT' || assigneeState !== 'ready' || assigneeChoice === consultation.practitioner.id">{{ busy === 'reassign' ? '바꾸는 중…' : '담당자 변경' }}</button></div>
        </form>
        <div v-if="permissions.canReassign" id="intake-reassign-state">
          <p v-if="assigneeState === 'loading'" class="muted">담당자 목록을 불러오고 있습니다.</p>
          <p v-else-if="assigneeState === 'error'" class="field-error" role="alert">
            담당자 목록을 불러오지 못했습니다. {{ assigneeError }}
            <button class="text-button" type="button" @click="loadAssignees">담당자 목록 다시 불러오기</button>
          </p>
          <p v-else-if="assigneeState === 'ready' && !assignees.some((item) => item.id !== consultation!.practitioner.id)" class="muted">
            현재 담당자 외에 지정할 수 있는 사용 중 시술자가 없습니다. 사용자 관리에서 확인해 주세요.
          </p>
        </div>
        <UiNotice v-if="assignMessage" live :title="assignMessage.title" :tone="assignMessage.tone">{{ assignMessage.body }}</UiNotice>
      </section>

      <section class="surface-card form-stack link-card" aria-labelledby="link-title">
        <div class="surface-heading"><h2 id="link-title">질문지 링크</h2><UiStatusBadge :label="badge.label" :tone="badge.tone" /></div>
        <p>{{ linkGuide }}</p>
        <dl class="detail-grid">
          <div><dt>만료시각</dt><dd>{{ link ? formatDateTime(link.expiresAt) : '—' }}</dd></div>
          <div><dt>최근 발급</dt><dd>{{ link ? `${formatDateTime(link.issuedAt)} · ${link.issuedBy.displayName}` : '—' }}</dd></div>
          <div><dt>제출</dt><dd>{{ link?.submittedAt ? formatDateTime(link.submittedAt) : '미제출' }}</dd></div>
          <div v-if="link?.revokedAt"><dt>폐기</dt><dd>{{ formatDateTime(link.revokedAt) }} · {{ link.revokeReason ? revokeReasonLabel[link.revokeReason] : '' }}</dd></div>
          <div><dt>제출 가능 횟수</dt><dd>1회 · 제안값</dd></div>
        </dl>
        <div v-if="issuedNow" class="form-stack issued-link" aria-live="polite">
          <label for="issued-link-url">방금 발급한 링크
            <input id="issued-link-url" :value="issuedNow.url" type="text" readonly @focus="($event.target as HTMLInputElement).select()">
          </label>
          <div class="action-row">
            <button class="primary-button" type="button" @click="copyLink">링크 복사</button>
            <span v-if="copyState === 'copied'" class="muted" role="status">복사했습니다. 환자에게 직접 전달해 주세요.</span>
            <span v-else-if="copyState === 'failed'" class="field-error" role="alert">자동으로 복사하지 못했습니다. 위 칸을 선택해 직접 복사해 주세요.</span>
          </div>
          <p class="field-help">이 링크 원문은 지금만 표시됩니다. 화면을 떠나거나 새로 고치면 다시 볼 수 없으니, 다시 전달하려면 재발급해 주세요.</p>
        </div>
        <UiNotice v-if="linkMessage" live :title="linkMessage.title" :tone="linkMessage.tone">{{ linkMessage.body }}</UiNotice>
        <div v-if="permissions.canManageLink" class="action-row">
          <button v-if="!link || link.state === 'REVOKED'" class="primary-button" type="button" :disabled="busy !== null || currentness !== 'CURRENT'" @click="issue">{{ busy === 'issue' ? '발급 중…' : '질문지 링크 발급' }}</button>
          <button v-else-if="link.state === 'EXPIRED'" class="primary-button" type="button" :disabled="busy !== null || currentness !== 'CURRENT'" @click="issue">{{ busy === 'issue' ? '발급 중…' : '새 링크 발급' }}</button>
          <template v-else-if="link.state === 'ACTIVE'">
            <button class="secondary-button" type="button" :disabled="busy !== null || currentness !== 'CURRENT'" @click="confirm = 'reissue'">재발급</button>
            <button class="secondary-button" type="button" :disabled="busy !== null || currentness !== 'CURRENT'" @click="confirm = 'revoke'">링크 폐기</button>
          </template>
        </div>
        <p v-else-if="linkLockedReason" class="field-help">{{ linkLockedReason }}</p>
        <p class="muted">유효 {{ questionnaireLinkTtlHours }}시간·제출 1회는 운영 확정 전 제안값입니다. 재발급하면 이전 링크는 폐기됩니다. 자동 문자·카카오·이메일 발송은 제공하지 않으며 복사한 링크를 직원이 전달합니다.</p>
        <p class="field-help">발급한 링크에서 환자가 사전질문을 작성·제출할 수 있습니다. 제출한 원답은 상담 작업에서 확인합니다.</p>
      </section>
      <div class="action-row"><RouterLink class="primary-link" :to="`/consultations/${consultation.id}/questionnaire`">사전답변 확인</RouterLink><RouterLink class="secondary-link" :to="`/consultations/${consultation.id}/visit`">방문상담 {{ consultation.permissions.canEdit ? '작성' : '조회' }}</RouterLink></div><p class="field-help">사전답변·방문상담은 실제 서버에 연결됩니다. 사진·분석·최종결과는 이후 연결 예정입니다.</p>
    </template>

    <UiDialog v-if="confirm === 'reissue'" title="링크를 재발급할까요?" @close="confirm = null">
      <p>새 링크를 만들면 지금 링크는 즉시 폐기되어 환자가 열 수 없습니다. 이미 전달한 링크가 있다면 새 링크를 다시 전달해 주세요.</p>
      <div class="action-bar">
        <button class="secondary-button" type="button" @click="confirm = null">취소</button>
        <button class="primary-button" type="button" @click="issue">재발급</button>
      </div>
    </UiDialog>
    <UiDialog v-if="confirm === 'revoke'" title="링크를 폐기할까요?" @close="confirm = null">
      <p>폐기하면 이 링크로는 질문지를 열거나 제출할 수 없습니다. 잘못 전달했을 때 사용합니다. 필요하면 새 링크를 발급할 수 있습니다.</p>
      <div class="action-bar">
        <button class="secondary-button" type="button" @click="confirm = null">취소</button>
        <button class="primary-button" type="button" @click="revoke">링크 폐기</button>
      </div>
    </UiDialog>
    <LeaveGuardDialog
      v-if="guard.pending.value" :pending="guard.pending.value"
      unsaved-title="처리 중입니다" unsaved-text="요청을 처리하고 있습니다."
      busy-text="이동한 뒤에는 이 접수 상세를 다시 열어 현재 상태를 확인할 수 있습니다. 링크를 발급 중이었다면 원문은 다시 볼 수 없으니 필요하면 재발급해 주세요."
      @stay="guard.stay()" @leave="guard.leave()"
    />
  </div>
</template>

<style scoped>
.issued-link input { font-family: var(--font-mono, monospace); }
</style>
