<!-- UiSkeleton.vue — 자리 모양 회색 막대와 화면낭독기용 상태 문장 하나(Task 7) -->
<script setup lang="ts">
withDefaults(defineProps<{ lines?: number; label?: string }>(), { lines: 3, label: "불러오는 중" });
</script>
<template>
  <div class="skeleton" aria-busy="true"><span role="status" class="sr-only">{{ label }}</span><span v-for="n in lines" :key="n" class="skeleton-line" /></div>
</template>
