<script setup lang="ts">
import { useMediaQuery } from "../../app/useMediaQuery";
withDefaults(defineProps<{ statusText: string; tone?: "info" | "success" | "warning" | "danger" }>(), { tone: undefined });
const narrow = useMediaQuery("(width < 768px)");
</script>
<template>
  <div class="work-action-bar" data-test="work-action-bar">
    <p class="action-status" :class="tone ? `action-status--${tone}` : ''" role="status">{{ statusText }}</p>
    <div class="action-buttons">
      <template v-if="$slots.more && !narrow"><slot name="more" /></template>
      <slot name="secondary" /><slot name="primary" />
      <details v-if="$slots.more && narrow" class="more-menu" data-test="more-menu"><summary>더보기</summary><slot name="more" /></details>
    </div>
  </div>
</template>
