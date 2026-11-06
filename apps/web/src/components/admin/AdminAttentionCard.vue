<script setup lang="ts">
import { onUnmounted, ref, watch } from "vue";
import { RouterLink } from "vue-router";
import type { AdminAttention } from "@outfoot/contracts";
import { getAdminAttention } from "../../services/adminAttention";
import { useSessionStore } from "../../stores/session";
const session = useSessionStore();
const state = ref<"idle" | "loading" | "ready" | "error">("idle");
const summary = ref<AdminAttention | null>(null);
let sequence = 0;
async function load(): Promise<void> {
  const request = ++sequence; summary.value = null;
  if (session.status !== "authenticated" || !session.isAdmin) { state.value = "idle"; return; }
  state.value = "loading";
  try {
    const result = await getAdminAttention();
    if (request !== sequence) return;
    summary.value = result; state.value = "ready";
  } catch { if (request === sequence) state.value = "error"; }
}
watch([() => session.status, () => session.role, () => session.userId, () => session.me?.organization.id], load, { immediate: true, flush: "sync" });
onUnmounted(() => { sequence++; });
</script>
<template>
  <section v-if="session.status === 'authenticated' && session.isAdmin" class="surface-card attention-card" data-test="attention" aria-labelledby="attention-title">
    <h2 id="attention-title">관리 확인 필요</h2>
    <p v-if="state === 'loading'" role="status">관리 확인 항목을 불러오는 중…</p>
    <div v-else-if="state === 'error'" role="alert"><p>관리 확인 항목을 불러오지 못했습니다.</p><button class="secondary-button" type="button" data-test="attention-retry" @click="load">다시 시도</button></div>
    <template v-else-if="summary && state === 'ready'">
      <p v-if="!summary.authSyncRequired && !summary.inactiveAssignees.length" role="status">확인이 필요한 항목이 없습니다.</p>
      <template v-else>
        <RouterLink v-if="summary.authSyncRequired" class="text-link" to="/admin/users?filter=ATTENTION">로그인 차단 확인 필요 {{ summary.authSyncRequired }}건</RouterLink>
        <template v-if="summary.inactiveAssignees.length">
          <h3>사용 중지된 담당자의 진행 상담</h3>
          <ul>
            <li v-for="assignee in summary.inactiveAssignees" :key="assignee.userId">
              <RouterLink class="text-link" :to="{ path: '/admin/users', query: { userId: assignee.userId } }">{{ assignee.displayName }} · {{ assignee.openConsultations }}건{{ assignee.atLeast ? ' 이상' : '' }}</RouterLink>
            </li>
          </ul>
          <p class="field-help">계정 패널에서 담당 진행 상담을 확인할 수 있습니다.</p>
        </template>
      </template>
    </template>
  </section>
</template>
<style scoped>
.attention-card { min-width: 0; align-self: start; overflow-wrap: anywhere; }
.attention-card h2 { margin-top: 0; }
.attention-card h3 { margin-top: 20px; font-size: var(--text-md); }
.attention-card ul { list-style: none; padding: 0; }
.attention-card a { display: inline-block; min-height: 44px; align-content: center; }
</style>
