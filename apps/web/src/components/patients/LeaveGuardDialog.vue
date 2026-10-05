<script setup lang="ts">
import UiDialog from "../ui/UiDialog.vue";
import type { PendingLeave } from "../../composables/useUnsavedGuard";

// 환자 등록·수정 화면을 떠나기 전 확인(useUnsavedGuard). 처리 중(BUSY)에는 이동이 요청 취소가 아님을 분명히 알립니다.
defineProps<{ pending: PendingLeave; unsavedTitle: string; unsavedText: string; busyText: string }>();
const emit = defineEmits<{ stay: []; leave: [] }>();
</script>

<template>
  <UiDialog v-if="pending.reason === 'BUSY'" title="저장 요청을 처리하는 중입니다" @close="emit('stay')">
    <p>요청은 이미 서버로 보냈습니다. 지금 이동해도 요청은 취소되지 않으며, 저장됐는지는 이 화면에서 확인할 수 없습니다. 기다리면 결과를 이 화면에 표시합니다.</p>
    <p class="muted">{{ busyText }}</p>
    <div class="action-bar">
      <button class="secondary-button" type="button" @click="emit('stay')">기다리기</button>
      <button class="secondary-button" type="button" @click="emit('leave')">결과를 보지 않고 이동</button>
    </div>
  </UiDialog>
  <UiDialog v-else :title="unsavedTitle" @close="emit('stay')">
    <p>{{ unsavedText }}</p>
    <div class="action-bar">
      <button class="secondary-button" type="button" @click="emit('stay')">계속 작성</button>
      <button class="secondary-button" type="button" @click="emit('leave')">저장하지 않고 이동</button>
    </div>
  </UiDialog>
</template>
