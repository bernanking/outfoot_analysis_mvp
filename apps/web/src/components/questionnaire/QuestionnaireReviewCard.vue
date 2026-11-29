<script setup lang="ts">
import UiStatusBadge from "../ui/UiStatusBadge.vue";
import type { ReviewSection } from "./questionnaireReview";

defineProps<{ section: ReviewSection }>();
</script>

<template>
  <section class="surface-card review-section" :aria-label="`${section.title} 답변`">
    <div class="surface-heading">
      <h2>{{ section.title }}</h2>
      <UiStatusBadge v-if="section.missing" :label="`필수 미응답 ${section.missing}`" tone="warning" />
      <slot name="actions" />
    </div>
    <dl class="review-list">
      <div v-for="row in section.rows" :key="row.id" :data-question-id="row.id" :data-field-id="row.id" :class="{ 'review-sub': row.supplementary }">
        <dt>{{ row.label }}</dt>
        <dd :class="{ 'review-missing': (row.text === '미응답' && row.required) || row.error }">
          <span :class="{ 'original-value': $slots['after-answer'] }">{{ row.required && row.text === '미응답' ? '필수 · 미응답' : row.text }}</span><span v-if="row.error && row.text !== '미응답'" class="field-error"> · {{ row.error }}</span>
          <slot name="after-answer" :id="row.id" />
        </dd>
      </div>
    </dl>
  </section>
</template>

<style scoped>
.review-list dd { white-space: pre-wrap; overflow-wrap: anywhere; }
</style>
