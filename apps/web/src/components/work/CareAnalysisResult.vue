<script setup lang="ts">
import type { CareAnalysisResult } from "@outfoot/contracts";

defineProps<{ result: CareAnalysisResult }>();
const sections = [
  { key: "procedure", label: "시술 방향" },
  { key: "care", label: "관리 방향" },
  { key: "cautions", label: "주의사항" },
] as const;
</script>

<template>
  <div class="care-result">
    <section><h3>상담 요약</h3><p>{{ result.summary }}</p></section>
    <section v-for="section in sections" :key="section.key">
      <h3>{{ section.label }}</h3>
      <ul v-if="result[section.key].length">
        <li v-for="(item, index) in result[section.key]" :key="index">{{ item }}</li>
      </ul>
      <p v-else class="muted">제시된 내용이 없습니다.</p>
    </section>
  </div>
</template>

<style scoped>
.care-result section + section { border-top: 1px solid var(--color-border); margin-top: var(--space-4); padding-top: var(--space-4); }
h3 { margin: 0 0 .4rem; font-size: var(--text-base); }
p, ul { margin: 0; }
ul { padding-left: 1.3em; }
li + li { margin-top: .3em; }
p, li { white-space: pre-wrap; overflow-wrap: anywhere; }
@media print {
  h3 { break-after: avoid; font-size: 12pt; }
  p, li { orphans: 2; widows: 2; }
  .care-result section + section { margin-top: 4mm; padding-top: 3mm; }
}
</style>
