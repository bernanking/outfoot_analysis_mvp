<script setup lang="ts">
import { computed } from "vue";
import type { QuestionScope } from "@outfoot/questionnaire-definitions";

const props = defineProps<{ rows: ReadonlyArray<{ id: string; anchor?: string; scope: QuestionScope; label: string; text: string }> }>();
const scopes = [
  { key: "common", title: "공통" }, { key: "nail", title: "발톱" }, { key: "pain", title: "통증·인솔" },
] as const;
const groups = computed(() => scopes.map(scope => ({
  ...scope, rows: props.rows.filter(row => row.scope === scope.key),
})).filter(group => group.rows.length));
</script>

<template>
  <div v-for="group in groups" :key="group.key" class="visit-answer-group">
    <h4 v-if="groups.length > 1">{{ group.title }}</h4>
    <dl class="visit-answer-list">
      <div v-for="row in group.rows" :id="row.anchor" :key="row.id">
        <dt>{{ row.label }}</dt>
        <dd class="readonly-answer">{{ row.text }}</dd>
      </div>
    </dl>
  </div>
</template>

<style scoped>
.visit-answer-group {
  min-width: 0;
  padding: var(--space-2) var(--answer-gutter);
  container-type: inline-size;
}
.visit-answer-group + .visit-answer-group { border-top: 1px solid var(--color-border-strong); }
.visit-answer-group h4 {
  margin: 0;
  padding-top: var(--space-2);
  color: var(--color-brand-hover);
  font-size: var(--text-md);
  font-weight: 700;
}
.visit-answer-list {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  column-gap: var(--space-5);
  margin: 0;
}
.visit-answer-list > div {
  min-width: 0;
  padding-block: var(--space-2);
  overflow-wrap: anywhere;
}
.visit-answer-list > div + div { border-top: 1px solid var(--color-border); }
dt {
  color: var(--color-ink-soft);
  font-size: var(--text-sm);
  font-weight: 500;
  line-height: 1.5;
}
dd {
  margin: var(--space-1) 0 0;
  color: var(--color-ink);
  font-size: var(--text-lg);
  font-weight: 600;
  line-height: 1.55;
  white-space: pre-wrap;
}
@container (min-width: 35rem) {
  .visit-answer-list { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .visit-answer-list > div:nth-child(2) { border-top: 0; }
  .visit-answer-list > div:only-child { grid-column: 1 / -1; }
}
</style>
