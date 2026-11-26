<script setup lang="ts">
import type { ConsultationDetail } from "@outfoot/contracts";
import { formatDate, phoneText } from "../patients/patientFormat";

defineProps<{ consultation: ConsultationDetail }>();
</script>

<template>
  <header class="context-bar" data-test="context-bar">
    <div class="context-identity">
      <span class="context-label">고객명</span>
      <h1 class="context-title">{{ consultation.patient.name }}</h1>
    </div>
    <dl class="context-details">
      <div><dt class="context-label">연락처</dt><dd>{{ phoneText(consultation.patient.phone) }}</dd></div>
      <div><dt class="context-label">상담등록일</dt><dd><time :datetime="consultation.createdAt">{{ formatDate(consultation.createdAt) }}</time></dd></div>
      <div><dt class="context-label">회차</dt><dd>{{ consultation.sequence }}회</dd></div>
    </dl>
  </header>
</template>

<style scoped>
.context-bar {
  position: sticky;
  top: 0;
  z-index: 6;
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 2.5fr);
  align-items: center;
  gap: var(--space-4);
  margin-block-end: var(--space-3);
  padding: var(--space-4);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-card);
  background: var(--color-surface);
}
.context-identity {
  padding-inline-start: var(--space-3);
  border-inline-start: 3px solid var(--color-brand);
}
.context-title {
  margin: 2px 0 0;
  font-size: clamp(20px, 2.6vw, 24px);
  overflow-wrap: anywhere;
}
.context-label {
  display: block;
  color: var(--color-muted);
  font-size: var(--text-xs);
  font-weight: 600;
  line-height: 1.35;
}
.context-details {
  display: grid;
  grid-template-columns: minmax(0, 1.3fr) minmax(0, 1.2fr) minmax(0, 0.55fr);
  margin: 0;
}
.context-details > div {
  border-inline-start: 1px solid var(--color-border);
  padding-inline: var(--space-3) var(--space-2);
}
.context-details dd {
  margin: var(--space-1) 0 0;
  font-size: var(--text-base);
  font-variant-numeric: tabular-nums;
  font-weight: 600;
  line-height: 1.4;
  overflow-wrap: anywhere;
}

@media (width < 600px) {
  .context-bar {
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-3);
    padding: var(--space-3);
  }
  .context-details {
    grid-template-columns: minmax(0, 1.25fr) minmax(0, 1.3fr) minmax(0, 0.43fr);
    border-block-start: 1px solid var(--color-border);
    padding-block-start: var(--space-3);
  }
  .context-details > div { padding-inline: var(--space-2) var(--space-1); }
  .context-details > div:first-child {
    border-inline-start: 0;
    padding-inline-start: 0;
  }
  .context-details dd { font-size: var(--text-md); }
}
</style>
