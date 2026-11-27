<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from "vue";
import { deleteConsultationSchema, type ConsultationListItem } from "@outfoot/contracts";
import { deleteConsultation } from "../../services/adminRecords";
import { getConsultation } from "../../services/consultations";
import { ApiError } from "../../services/http";
import { useAdminDeleteRequestsStore, type AdminDeleteTarget } from "../../stores/adminDeleteRequests";
import { useSessionStore } from "../../stores/session";
import UiConfirmDialog from "../ui/UiConfirmDialog.vue";
import UiField from "../ui/UiField.vue";
import { consultationErrorText, sessionEnded } from "./consultationFormat";

const props = defineProps<{ row: ConsultationListItem }>();
const emit = defineEmits<{ cancel: []; deleted: [id: string] }>();
const session = useSessionStore();
const requests = useAdminDeleteRequestsStore();
const target = ref<AdminDeleteTarget | null>(null);
const reason = ref("");
const loading = ref(false);
const busy = ref(false);
const error = ref("");
const pending = computed(() => requests.pending[props.row.id]);
const validReason = computed(() => deleteConsultationSchema.shape.reason.safeParse(reason.value).success);
const userId = session.userId;
const role = session.role;
const organizationId = session.me?.organization.id;
let disposed = false;
onUnmounted(() => { disposed = true; });
const active = () => !disposed && session.status === "authenticated" && role !== null &&
  session.role === role && session.userId === userId && session.me?.organization.id === organizationId;

async function loadTarget(): Promise<void> {
  if (!active() || loading.value || pending.value) return;
  loading.value = true;
  target.value = null;
  error.value = "";
  try {
    const { consultation } = await getConsultation(props.row.id);
    if (!active()) return;
    if (consultation.id !== props.row.id || consultation.status === "FINALIZED") {
      error.value = "진행 중인 상담만 이 화면에서 삭제할 수 있습니다.";
      return;
    }
    if (!consultation.permissions.canEdit) {
      error.value = "이 상담을 삭제할 권한이 없습니다.";
      return;
    }
    target.value = {
      id: consultation.id,
      patientName: consultation.patient.name,
      sequence: consultation.sequence,
      createdAt: consultation.createdAt,
      version: consultation.version,
    };
  } catch (cause) {
    if (active() && !sessionEnded(cause)) error.value = consultationErrorText(cause);
  } finally {
    if (active()) loading.value = false;
  }
}

async function remove(): Promise<void> {
  if (!active() || busy.value) return;
  const previous = pending.value;
  const entry = target.value;
  if (!previous && (!entry || !validReason.value)) return;
  if (!previous && entry) {
    requests.set(entry, { idempotencyKey: crypto.randomUUID(), version: entry.version, reason: reason.value.trim() });
  }
  const request = pending.value!.body;
  busy.value = true;
  error.value = "";
  try {
    const { record } = await deleteConsultation(props.row.id, request);
    if (!active()) return;
    if (record.id !== props.row.id || !record.deletedAt) throw new Error("Unexpected deletion response");
    requests.clear(props.row.id);
    emit("deleted", props.row.id);
  } catch (cause) {
    if (!active() || sessionEnded(cause)) return;
    if (cause instanceof ApiError && cause.status >= 400 && cause.status < 500) {
      requests.clear(props.row.id);
      if (cause.code !== "VALIDATION_ERROR") target.value = null;
      error.value = consultationErrorText(cause);
    } else {
      error.value = "삭제 결과를 확인하지 못했습니다. 같은 요청으로 다시 확인해 주세요.";
    }
  } finally {
    if (active()) busy.value = false;
  }
}

onMounted(() => {
  if (pending.value) reason.value = pending.value.body.reason;
  else void loadTarget();
});
</script>

<template>
  <UiConfirmDialog
    class="consultation-delete-dialog"
    title="상담 삭제"
    confirm-label="삭제"
    :target="[{ label: '고객', value: target?.patientName ?? row.patient.name }, { label: '회차', value: `${target?.sequence ?? row.sequence}회` }]"
    aria-describedby="consultation-delete-warning"
    :busy="busy"
    :confirm-disabled="!target || !validReason || !!pending"
    :cancel-disabled="!!pending"
    @cancel="emit('cancel')"
    @confirm="remove"
  >
    <div id="consultation-delete-warning" class="delete-warning">
      <p class="delete-warning-message">진행 중인 모든 상담 내역이 삭제됩니다. 진행하시겠어요?</p>
      <p class="delete-warning-scope">위에 표시한 상담 회차에만 적용됩니다.</p>
    </div>
    <UiField v-if="target || pending" id="consultation-card-delete-reason" label="삭제 사유" required>
      <template #default="{ id }">
        <textarea :id="id" v-model="reason" class="delete-reason" rows="2" required maxlength="500" :disabled="busy || !!pending" />
      </template>
    </UiField>
    <p v-if="loading" role="status">상담 상태를 확인하고 있습니다.</p>
    <p v-if="error" class="field-error" role="alert">{{ error }}</p>
    <div v-if="pending && !busy" class="action-row">
      <button class="secondary-button" type="button" @click="remove">같은 요청으로 결과 확인</button>
      <button class="text-button" type="button" @click="emit('cancel')">닫고 나중에 확인</button>
    </div>
    <button v-else-if="!target && error" class="text-button" type="button" @click="loadTarget">상담 상태 다시 확인</button>
  </UiConfirmDialog>
</template>

<style scoped>
/* The Teleport panel receives the dialog class through UiConfirmDialog's forwarded attributes. */
:global(.dialog-panel.consultation-delete-dialog) {
  width: min(100%, 30rem);
  max-height: calc(100dvh - 2 * var(--space-4));
  padding: clamp(var(--space-4), 4vw, var(--space-5));
}
:global(.consultation-delete-dialog > h2) {
  font-size: 22px;
}
:global(.consultation-delete-dialog > .dialog-target) {
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: start;
  gap: var(--space-4);
  border: 1px solid var(--color-border);
}
:global(.consultation-delete-dialog > .dialog-target > div + div) {
  min-width: 4rem;
  padding-inline-start: var(--space-4);
  border-inline-start: 1px solid var(--color-border-strong);
}
:global(.consultation-delete-dialog > .dialog-target dd) {
  font-size: var(--text-lg);
  overflow-wrap: anywhere;
}
.delete-warning {
  display: grid;
  gap: var(--space-1);
  padding: var(--space-3) var(--space-4);
  border-inline-start: 3px solid var(--color-danger);
  border-radius: var(--radius-control);
  background: var(--color-danger-bg);
}
.delete-warning-message {
  color: var(--color-danger);
  font-weight: 700;
}
.delete-warning-scope {
  color: var(--color-ink);
  font-size: var(--text-sm);
}
.delete-reason {
  display: block;
  min-height: 76px;
  margin-top: var(--space-2);
}
:global(.consultation-delete-dialog > .action-bar) {
  justify-content: flex-end;
  gap: var(--space-2);
  padding-block: var(--space-3) 0;
  background: transparent;
  border-top-color: var(--color-border);
}
:global(.consultation-delete-dialog > .action-bar > button) {
  min-width: 88px;
}
:global(.consultation-delete-dialog > .action-bar > button:first-child) {
  margin-inline-end: 0;
}
:global(.consultation-delete-dialog > .action-bar > .danger-button:not(:disabled)) {
  background: var(--color-danger);
  color: var(--color-surface);
}
:global(.consultation-delete-dialog > .action-bar > .danger-button:hover:not(:disabled)) {
  filter: brightness(.93);
}
@media (width <= 520px) {
  :global(.consultation-delete-dialog > .action-bar) {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  :global(.consultation-delete-dialog > .action-bar > button) {
    width: 100%;
    min-width: 0;
  }
}
</style>
