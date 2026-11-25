<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { nodeChangePasswordSchema } from "@outfoot/contracts";
import { isNodeWeb } from "../../services/config";
import { useSessionStore } from "../../stores/session";
import UiDialog from "../ui/UiDialog.vue";
import UiNotice from "../ui/UiNotice.vue";
import UiTextField from "../ui/UiTextField.vue";

const session = useSessionStore();
const eligible = computed(() => session.me?.user.passwordChangeRequired === true && isNodeWeb());
const account = computed(() => eligible.value ? session.userId : null);
const open = ref(false);
const busy = ref(false);
const current = ref("");
const password = ref("");
const confirmation = ref("");
const error = ref("");

function clear(): void {
  current.value = "";
  password.value = "";
  confirmation.value = "";
  error.value = "";
}

watch(account, (value) => {
  clear();
  busy.value = false;
  open.value = value !== null;
}, { immediate: true });

function close(): void {
  if (busy.value) return;
  clear();
  open.value = false;
}

async function save(): Promise<void> {
  if (busy.value || !account.value) return;
  error.value = "";
  if (!current.value) {
    error.value = "현재 임시 비밀번호를 입력해 주세요.";
    return;
  }
  if (password.value.length < 10 || password.value.length > 128) {
    error.value = "새 비밀번호는 10자 이상 128자 이하로 입력해 주세요.";
    return;
  }
  if (password.value !== confirmation.value) {
    error.value = "새 비밀번호와 확인 입력이 일치하지 않습니다.";
    return;
  }
  const input = nodeChangePasswordSchema.safeParse({ currentPassword: current.value, newPassword: password.value });
  if (!input.success) {
    error.value = "현재 비밀번호와 다른 새 비밀번호를 입력해 주세요.";
    return;
  }
  const expectedAccount = account.value;
  busy.value = true;
  try {
    const outcome = await session.changeTemporaryPassword(input.data);
    if (account.value !== expectedAccount) return;
    if (outcome === "CHANGED" || outcome === "AUTH_INVALID" || outcome === "ACCOUNT_DISABLED") {
      clear();
      open.value = false;
      return;
    }
    if (outcome === "INCORRECT_PASSWORD") {
      current.value = "";
      error.value = "현재 임시 비밀번호를 확인해 주세요.";
    } else if (outcome === "INVALID_STATE") {
      clear();
      error.value = "이 계정은 임시 비밀번호 변경 대상이 아닙니다.";
    } else {
      clear();
      error.value = "변경 결과를 확인하지 못했습니다. 이미 변경됐다면 새 비밀번호로 로그인해 주세요.";
    }
  } finally {
    if (account.value === expectedAccount) busy.value = false;
  }
}
</script>

<template>
  <button v-if="eligible" class="text-button" type="button" data-test="change-temporary-password" @click="open = true">비밀번호 변경</button>
  <UiDialog v-if="eligible && open" title="비밀번호 변경" persistent @close="close">
    <p>처음 받은 임시 비밀번호를 새 비밀번호로 바꿔 주세요. 변경하면 새 비밀번호로 다시 로그인합니다.</p>
    <form class="form-stack" @submit.prevent="save">
      <UiTextField id="staff-current-password" v-model="current" label="현재 임시 비밀번호" type="password" autocomplete="current-password" :disabled="busy" />
      <UiTextField id="staff-new-password" v-model="password" label="새 비밀번호" type="password" autocomplete="new-password" :disabled="busy" />
      <UiTextField id="staff-confirm-password" v-model="confirmation" label="새 비밀번호 확인" type="password" autocomplete="new-password" :disabled="busy" />
      <p class="field-help">새 비밀번호는 10자 이상 128자 이하로 입력해 주세요.</p>
      <UiNotice v-if="error" live title="비밀번호를 변경하지 못했습니다" tone="danger">{{ error }}</UiNotice>
      <div class="action-row">
        <button class="secondary-button" type="button" :disabled="busy" @click="close">나중에</button>
        <button class="primary-button" type="submit" :disabled="busy">{{ busy ? "변경 중…" : "비밀번호 변경" }}</button>
      </div>
    </form>
  </UiDialog>
</template>
