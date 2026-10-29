<script setup lang="ts">
defineProps<{ title: string; description?: string }>();
</script>
<template>
  <div class="empty-panel"><strong>{{ title }}</strong><p v-if="description">{{ description }}</p><div v-if="$slots.action" class="action-row"><slot name="action" /></div></div>
</template>
