<script setup lang="ts">
import { RouterLink } from "vue-router";
import ConsultationListPanel from "../components/consultations/ConsultationListPanel.vue";
import AdminAttentionCard from "../components/admin/AdminAttentionCard.vue";
import { useSessionStore } from "../stores/session";

const session = useSessionStore();
</script>

<template>
  <div class="page-stack">
    <section class="surface-card consultation-worklist" aria-labelledby="consultation-title">
      <div class="consultation-heading">
        <h1 id="consultation-title">상담현황</h1>
        <div class="consultation-actions">
          <RouterLink class="secondary-link" to="/patients/new">신규 고객</RouterLink>
          <RouterLink v-if="session.role === 'PRACTITIONER'" class="primary-link" to="/consultations/new">신규 상담</RouterLink>
        </div>
      </div>
      <ConsultationListPanel />
    </section>
    <AdminAttentionCard v-if="session.isAdmin" />
  </div>
</template>

<style scoped>
.consultation-worklist { padding: 24px; min-width: 0; }
.consultation-heading { display: flex; align-items: center; justify-content: space-between; gap: var(--space-2); margin-bottom: var(--space-4); }
#consultation-title { margin: 0; font-size: var(--text-page-title); font-weight: 700; }
.consultation-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: var(--space-2); }
.consultation-actions a { white-space: nowrap; }
@media (width < 768px) {
  .consultation-worklist { padding: 16px; }
  .consultation-actions a { padding-inline: var(--space-2); }
}
</style>
