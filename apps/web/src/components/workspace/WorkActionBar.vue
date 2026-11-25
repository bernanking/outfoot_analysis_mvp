<script setup lang="ts">
import { ref } from "vue";
import { useMediaQuery } from "../../app/useMediaQuery";
withDefaults(defineProps<{ statusText: string; tone?: "info" | "success" | "warning" | "danger" }>(), { tone: undefined });
const narrow = useMediaQuery("(width < 768px)");
const status = ref<HTMLElement | null>(null);
const more = ref<HTMLDetailsElement | null>(null);
// 명시적인 되돌리기 후 사라지거나 비활성화된 버튼 대신 안정적인 상태에 초점을 둡니다.
function focusStatus(): void {
  if (!status.value?.isConnected) return;
  if (more.value) more.value.open = false;
  status.value.focus({ preventScroll: true });
}
defineExpose({ focusStatus });
</script>
<template>
  <div class="work-action-bar" data-test="work-action-bar">
    <p ref="status" tabindex="-1" class="action-status" :class="tone ? `action-status--${tone}` : ''" role="status">{{ statusText }}</p>
    <div class="action-buttons">
      <template v-if="$slots.more && !narrow"><slot name="more" /></template>
      <slot name="secondary" /><slot name="primary" />
      <details v-if="$slots.more && narrow" ref="more" class="more-menu" data-test="more-menu"><summary>더보기</summary><slot name="more" /></details>
    </div>
  </div>
</template>
