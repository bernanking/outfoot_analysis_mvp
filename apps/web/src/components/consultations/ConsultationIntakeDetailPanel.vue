<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { RouterLink } from "vue-router";
import { type ConsultationAssigneesResponse, type ConsultationDetail } from "@outfoot/contracts";
import UiNotice from "../ui/UiNotice.vue";
import UiSelect from "../ui/UiSelect.vue";
import LeaveGuardDialog from "../patients/LeaveGuardDialog.vue";
import { consultationErrorText, outcomeUnknown, practitionerText, sessionEnded } from "./consultationFormat";
import { ApiError } from "../../services/http";
import { getConsultation, getQuestionnaireLinkToken, issueQuestionnaireLink, listAssignees, questionnaireLinkUrl, reassignConsultation } from "../../services/consultations";
import { useUnsavedGuard } from "../../composables/useUnsavedGuard";
import { useSessionStore } from "../../stores/session";
import { useConsultationListStore } from "../../stores/consultationList";

// 접수 상세(S05, T06 실제 API 연결, 구현 제안 P38·P39). 같은 기관 직원은 조회하고, 담당 시술자·관리자만 질문지 링크를 다루며, 관리자만 담당자를 바꿉니다.
// 권한·단계·링크 상태는 서버가 판단한 값(permissions·questionnaireLink)을 그대로 따르고, 화면에서 숨기는 것만으로 막지 않습니다(서버가 다시 확인).
// 유효한 링크 원문은 서버에서 다시 확인할 수 있고, 브라우저 저장소·주소에 넣지 않습니다.

type Message = { tone: "info" | "warning" | "danger" | "success"; title: string; body: string };
const props = defineProps<{ consultationId: string }>();
const emit = defineEmits<{ changed: [] }>();
const consultationList = useConsultationListStore();
const session = useSessionStore();
const consultation = ref<ConsultationDetail | null>(null);
const loadState = ref<"loading" | "ready" | "not-found" | "error">("loading");
const loadError = ref("");
/** STALE: 처리 결과를 확인하려고 다시 읽지 못해 화면 값이 이미 바뀌었을 수 있음(다시 불러온 뒤 작업). */
const currentness = ref<"CURRENT" | "STALE">("CURRENT");
const pageMessage = ref<Message | null>(null);
const linkMessage = ref<Message | null>(null);
const assignMessage = ref<Message | null>(null);
const copyState = ref<"idle" | "copied" | "failed">("idle");
const busy = ref<"issue" | "reassign" | null>(null);
const assignees = ref<ConsultationAssigneesResponse["assignees"]>([]);
const assigneeOptions = computed(() => {
  const practitioner = consultation.value?.practitioner;
  if (!practitioner) return [];
  const options = assignees.value.map((person) => ({
    value: person.id,
    label: person.id === practitioner.id ? `${person.displayName}(현재)` : person.displayName,
  }));
  if (!options.some((option) => option.value === practitioner.id)) {
    options.unshift({ value: practitioner.id, label: `${practitionerText(practitioner)}(현재)` });
  }
  return options;
});
/** 담당자 후보 목록 상태(관리자만 불러옴). 실패를 "지정할 시술자 없음"으로 보이지 않도록 빈 목록(ready)과 구분합니다(2026-10-06 검토 보완). */
const assigneeState = ref<"idle" | "loading" | "ready" | "error">("idle");
const assigneeError = ref("");
let assigneeSequence = 0;
const assigneeChoice = ref("");
let disposed = false;
let loadSequence = 0;
onUnmounted(() => { disposed = true; });
const guard = useUnsavedGuard({ isDirty: () => false, isBusy: () => busy.value !== null });

const link = computed(() => consultation.value?.questionnaireLink ?? null);
const permissions = computed(() => consultation.value?.permissions ?? { canEdit: false, canManageLink: false, canReassign: false });
const afterQuestionnaire = computed(() => !!consultation.value && !["INTAKE", "QUESTIONNAIRE"].includes(consultation.value.status));
const showLinkCard = computed(() => permissions.value.canEdit || (
  consultation.value?.status === "FINALIZED" && (session.isAdmin || session.userId === consultation.value.practitioner.id)
));
const canIssueLink = computed(() => permissions.value.canManageLink && currentness.value === "CURRENT" && busy.value === null &&
  (!link.value || link.value.state === "REVOKED" || link.value.state === "EXPIRED"));
/** 화면이 본 열린 링크(사용 가능·만료). 발급 요청의 확인값으로 보냅니다. */
const openLinkId = computed(() => (link.value && !link.value.submittedAt && (link.value.state === "ACTIVE" || link.value.state === "EXPIRED") ? link.value.id : null));
const recoverableLink = computed(() => showLinkCard.value && (link.value?.state === "SUBMITTED" ||
  (!afterQuestionnaire.value && link.value?.state === "ACTIVE")) ? link.value : null);
const issuedLink = computed(() => {
  const saved = consultationList.getIssuedLink(props.consultationId);
  return currentness.value === "CURRENT" && saved?.linkId === recoverableLink.value?.id ? saved : undefined;
});
const canCopyLink = computed(() => !!issuedLink.value && !afterQuestionnaire.value);
const inactiveLinkText = computed(() => {
  if (link.value?.state === "EXPIRED") return "만료된 링크";
  if (link.value?.state === "REVOKED") return "폐기된 링크";
  return "발급된 링크";
});
watch(consultation, (current, previous) => {
  if (!current) return;
  const saved = consultationList.getIssuedLink(current.id);
  if (saved && saved.linkId !== recoverableLink.value?.id) {
    consultationList.forgetIssuedLink(current.id);
  }
  if (previous) emit("changed");
});

// 1개월은 브라우저 타이머 한도보다 길 수 있습니다. 발급 가능 여부는 만료 시각에 서버에서 다시 확인합니다.
const maxTimeoutMs = 2_147_483_647;
const expiryRetryMs = 60_000;
watch([link, showLinkCard, busy, currentness], ([currentLink, visible, pending, state], _previous, onCleanup) => {
  if (!visible || pending || state !== "CURRENT" || !currentLink || (currentLink.state !== "ACTIVE" && currentLink.state !== "SUBMITTED")) return;
  const expiresAt = Date.parse(currentLink.expiresAt);
  let timer: ReturnType<typeof setTimeout>;
  function checkAfter(delay: number) {
    timer = setTimeout(() => {
      const remaining = expiresAt - Date.now();
      if (remaining > 0) checkAfter(remaining);
      else void load();
    }, Math.min(delay, maxTimeoutMs));
  }
  const remaining = expiresAt - Date.now();
  checkAfter(remaining > 0 ? remaining : expiryRetryMs);
  onCleanup(() => clearTimeout(timer));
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
    if (recoverableLink.value && !issuedLink.value) void restoreIssuedLink(result.consultation.id, recoverableLink.value.id, current);
    return true;
  } catch (error) {
    if (disposed || current !== loadSequence || sessionEnded(error)) return false;
    if (error instanceof ApiError && error.code === "NOT_FOUND") {
      consultationList.forgetIssuedLink(props.consultationId);
      loadState.value = "not-found";
    }
    else if (consultation.value) { currentness.value = "STALE"; loadError.value = consultationErrorText(error); }
    else { loadError.value = consultationErrorText(error); loadState.value = "error"; }
    return false;
  }
}

async function restoreIssuedLink(consultationId: string, linkId: string, sequence: number): Promise<void> {
  const sessionGeneration = consultationList.issuedLinkGeneration;
  const isCurrent = () => !disposed && sequence === loadSequence && currentness.value === "CURRENT" &&
    consultationList.issuedLinkGeneration === sessionGeneration && consultation.value?.id === consultationId && recoverableLink.value?.id === linkId;
  try {
    const { token } = await getQuestionnaireLinkToken(consultationId, linkId);
    if (token && isCurrent()) consultationList.rememberIssuedLink(consultationId, { linkId, url: questionnaireLinkUrl(token) });
  } catch (error) {
    if (!isCurrent() || sessionEnded(error) || (error instanceof ApiError && (error.code === "NOT_FOUND" || error.code === "FORBIDDEN"))) return;
    linkMessage.value ??= { tone: "warning", title: "링크 주소를 불러오지 못했습니다", body: "화면을 새로고침해 다시 시도해 주세요." };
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
  if (!canIssueLink.value) return;
  linkMessage.value = null;
  copyState.value = "idle";
  busy.value = "issue";
  const expected = openLinkId.value;
  const consultationId = props.consultationId;
  const sessionGeneration = consultationList.issuedLinkGeneration;
  try {
    const result = await issueQuestionnaireLink(consultationId, expected);
    if (sessionGeneration !== consultationList.issuedLinkGeneration) return;
    if (result.consultation.questionnaireLink) {
      consultationList.rememberIssuedLink(consultationId, { linkId: result.consultation.questionnaireLink.id, url: questionnaireLinkUrl(result.token) });
    }
    if (!(await guard.settleLeave()) || disposed || sessionGeneration !== consultationList.issuedLinkGeneration) return;
    consultation.value = result.consultation;
    currentness.value = "CURRENT";
  } catch (error) {
    if (disposed || sessionGeneration !== consultationList.issuedLinkGeneration) return;
    if (!(await guard.settleLeave()) || disposed || sessionEnded(error)) return;
    if (error instanceof ApiError && error.code === "VERSION_CONFLICT") {
      await refreshAfter(linkMessage, { tone: "warning", title: "링크를 발급하지 않았습니다", body: "다른 사용자가 먼저 링크를 발급·폐기했거나 앞선 발급 요청이 이미 처리되었습니다. 아래 현재 상태를 확인한 뒤 다시 시도해 주세요." });
    } else if (error instanceof ApiError && (error.code === "INVALID_STATE" || error.code === "FORBIDDEN")) {
      await refreshAfter(linkMessage, { tone: "warning", title: "링크를 발급하지 않았습니다", body: error.code === "FORBIDDEN" ? consultationErrorText(error) : "현재 상담 단계나 링크 상태에서는 발급할 수 없습니다. 아래 현재 상태를 확인해 주세요." });
    } else if (outcomeUnknown(error)) {
      await refreshAfter(linkMessage, { tone: "danger", title: "발급 결과를 확인하지 못했습니다", body: "링크가 이미 생성됐다면 유효기간 만료 후 새로 생성할 수 있습니다." });
    } else {
      linkMessage.value = { tone: "danger", title: "링크를 발급하지 않았습니다", body: consultationErrorText(error) };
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
  if (!canCopyLink.value || !issuedLink.value) return;
  try {
    await navigator.clipboard.writeText(issuedLink.value.url);
    copyState.value = "copied";
  } catch {
    copyState.value = "failed";
  }
}

onMounted(async () => {
  const notice = consultationList.takeNotice(props.consultationId);
  if (notice === "CREATED") pageMessage.value = { tone: "success", title: "상담을 접수했습니다", body: "" };
  if (notice === "REPLAYED") pageMessage.value = { tone: "info", title: "이미 접수된 상담입니다", body: "앞선 접수 요청이 처리되어 있어 새 회차를 만들지 않고 그 상담을 열었습니다." };
  await load();
});
</script>

<template>
  <div class="page-stack">
    <template v-if="loadState === 'loading'">
      <h2>접수 상세</h2>
      <UiNotice live title="불러오는 중">상담 정보를 불러오고 있습니다.</UiNotice>
    </template>
    <template v-else-if="loadState === 'not-found'">
      <h2>상담을 찾을 수 없습니다</h2>
      <div class="empty-panel"><strong>상담을 찾을 수 없습니다</strong><p>삭제되었거나 다른 기관의 상담이거나 주소가 올바르지 않습니다.</p><RouterLink class="secondary-link" to="/consultations">상담 목록으로</RouterLink></div>
    </template>
    <template v-else-if="loadState === 'error'">
      <h2>접수 상세</h2>
      <UiNotice live tone="danger" title="상담 정보를 불러오지 못했습니다">{{ loadError }}</UiNotice>
      <div class="action-row"><button class="secondary-button" type="button" @click="loadState = 'loading'; load()">다시 시도</button><RouterLink class="text-link" to="/consultations">상담 목록으로</RouterLink></div>
    </template>
    <template v-else-if="consultation">
      <UiNotice v-if="pageMessage" live :title="pageMessage.title" :tone="pageMessage.tone">{{ pageMessage.body }}</UiNotice>
      <UiNotice v-if="currentness === 'STALE'" live tone="warning" title="현재 상태를 확인하지 못했습니다">
        아래 값은 마지막으로 불러온 값이며 이미 바뀌었을 수 있습니다. {{ loadError }}
        <button class="secondary-button" type="button" @click="load">다시 불러오기</button>
      </UiNotice>
      <UiNotice v-if="!permissions.canEdit" tone="info" title="조회 전용">담당 시술자와 관리자만 이 상담을 바꿀 수 있습니다(서버가 매 요청 다시 확인).</UiNotice>

      <UiNotice v-if="linkMessage" live :title="linkMessage.title" :tone="linkMessage.tone">{{ linkMessage.body }}</UiNotice>
      <div v-if="showLinkCard || permissions.canReassign" class="intake-cards">
        <section v-if="showLinkCard" class="surface-card form-stack link-card" aria-labelledby="link-title">
          <h2 id="link-title">사전 질문지 생성</h2>
          <p v-if="!link">사전 질문지 링크를 생성 후 고객에게 전달하세요.</p>
          <p class="muted">링크 유효기간은 1달입니다. 유효기간 만료 후 새로 생성 가능합니다.</p>
          <div class="action-row">
            <button class="primary-button" type="button" :disabled="!canIssueLink" @click="issue">질문지 링크 발급</button>
          </div>
          <div v-if="issuedLink || (afterQuestionnaire && link)" class="form-stack issued-link">
            <div class="issued-link-row">
              <input id="issued-link-url" :value="issuedLink?.url" :placeholder="inactiveLinkText" :disabled="!canCopyLink" type="text" readonly aria-label="사전 질문지 링크" @focus="($event.target as HTMLInputElement).select()">
              <button class="primary-button" type="button" :disabled="!canCopyLink" @click="copyLink">복사</button>
            </div>
            <span class="sr-only" role="status">{{ copyState === 'copied' ? '복사했습니다.' : '' }}</span>
            <span v-if="copyState === 'failed'" class="field-error" role="alert">자동으로 복사하지 못했습니다. 주소를 직접 복사해 주세요.</span>
          </div>
        </section>
        <section v-if="permissions.canReassign" class="surface-card form-stack" aria-labelledby="intake-assignee-title">
          <h2 id="intake-assignee-title">담당자 변경</h2>
          <form v-if="permissions.canReassign" class="filter-bar filter-bar--short" @submit.prevent="reassign">
            <UiSelect
              id="intake-reassign"
              v-model="assigneeChoice"
              label="담당자 변경(관리자)"
              :options="assigneeOptions"
              :disabled="busy !== null || currentness !== 'CURRENT' || assigneeState !== 'ready'"
              described-by="intake-reassign-state"
            />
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
      </div>
    </template>

    <LeaveGuardDialog
      v-if="guard.pending.value" :pending="guard.pending.value"
      unsaved-title="처리 중입니다" unsaved-text="요청을 처리하고 있습니다."
      busy-text="이동한 뒤에는 접수 상세에서 현재 상태를 확인할 수 있습니다. 링크를 발급 중이면 이 화면에 남아 링크를 복사해 주세요."
      @stay="guard.stay()" @leave="guard.leave()"
    />
  </div>
</template>

<style scoped>
.intake-cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 20rem), 1fr)); gap: 1rem; align-items: start; }
.issued-link-row { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: var(--space-2); }
.issued-link-row input { min-width: 0; font-family: var(--font-mono, monospace); }
.issued-link-row button { white-space: nowrap; }
</style>
