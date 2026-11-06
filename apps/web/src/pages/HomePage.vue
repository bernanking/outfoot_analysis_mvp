<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { RouterLink, useRouter } from "vue-router";
import type { ConsultationListItem, WorkQueueKey, WorkQueueSummary, WorkQueueSummaryRequest } from "@outfoot/contracts";
import AdminAttentionCard from "../components/admin/AdminAttentionCard.vue";
import UiChoiceGroup from "../components/ui/UiChoiceGroup.vue";
import UiStatusBadge from "../components/ui/UiStatusBadge.vue";
import { consultationTypeText, safetyBadge } from "../components/consultations/consultationFormat";
import { defaultStepFor, workSteps } from "../app/workSteps";
import { getWorkQueueSummary } from "../services/workQueue";
import { searchConsultations } from "../services/consultations";
import { useSessionStore } from "../stores/session";
import { usePatientListStore } from "../stores/patientList";

const router = useRouter();
const session = useSessionStore();
const patientList = usePatientListStore();
const query = ref("");
type Scope = WorkQueueSummaryRequest["scope"];
type LoadState = "idle" | "loading" | "ready" | "error";
const scope = ref<Scope>(session.isAdmin ? "ORGANIZATION" : "MINE");
const scopeOptions = [{ value: "MINE", label: "내 담당" }, { value: "ORGANIZATION", label: "기관 전체" }];
const queues: Array<{ key: WorkQueueKey; label: string }> = [
  { key: "LINK_NEEDED", label: "링크 발급 필요" },
  { key: "AWAITING_QUESTIONNAIRE", label: "질문지 대기" },
  { key: "READY_FOR_VISIT", label: "방문 시작 가능" },
  { key: "IN_VISIT", label: "방문·사진 작성 중" },
  { key: "ANALYSIS_REVIEW", label: "분석·결과 작성" },
];
const selectedQueue = ref<WorkQueueKey>("LINK_NEEDED");
const selectedLabel = computed(() => queues.find(queue => queue.key === selectedQueue.value)!.label);
const summary = ref<WorkQueueSummary | null>(null);
const summaryState = ref<LoadState>("loading");
const items = ref<ConsultationListItem[]>([]);
const listState = ref<LoadState>("idle");
const nextCursor = ref<string | null>(null);
const loadingMore = ref(false);
const moreFailed = ref(false);
let summarySequence = 0;
let listSequence = 0;
let disposed = false;
const active = () => !disposed && session.status === "authenticated" && session.userId !== null;
const currentSummary = (sequence: number) => active() && sequence === summarySequence;
const currentList = (sequence: number) => active() && sequence === listSequence;
const listFilter = () => ({ queue: selectedQueue.value, assignee: scope.value === "MINE" ? "MINE" as const : "ALL" as const, status: "OPEN" as const, limit: 20 });

function clearList(): void {
  listSequence += 1;
  items.value = [];
  nextCursor.value = null;
  listState.value = "idle";
  loadingMore.value = false;
  moreFailed.value = false;
}

async function loadSummary(): Promise<void> {
  const sequence = ++summarySequence;
  summary.value = null;
  clearList();
  if (!active()) { summaryState.value = "idle"; return; }
  summaryState.value = "loading";
  try {
    const result = await getWorkQueueSummary(scope.value);
    if (!currentSummary(sequence)) return;
    summary.value = result;
    summaryState.value = "ready";
    void loadList();
  } catch {
    if (currentSummary(sequence)) summaryState.value = "error";
  }
}

async function loadList(): Promise<void> {
  clearList();
  if (!active() || summaryState.value !== "ready") return;
  const sequence = listSequence;
  listState.value = "loading";
  try {
    const result = await searchConsultations(listFilter());
    if (!currentList(sequence)) return;
    items.value = result.consultations;
    nextCursor.value = result.nextCursor;
    listState.value = "ready";
  } catch {
    if (currentList(sequence)) listState.value = "error";
  }
}

async function loadMore(): Promise<void> {
  if (!active() || !nextCursor.value || loadingMore.value || listState.value !== "ready") return;
  const sequence = listSequence;
  loadingMore.value = true;
  moreFailed.value = false;
  try {
    const result = await searchConsultations({ ...listFilter(), cursor: nextCursor.value });
    if (!currentList(sequence)) return;
    const seen = new Set(items.value.map(item => item.id));
    items.value = [...items.value, ...result.consultations.filter(item => {
      if (seen.has(item.id)) return false;
      seen.add(item.id); return true;
    })];
    nextCursor.value = result.nextCursor;
  } catch {
    if (currentList(sequence)) moreFailed.value = true;
  } finally {
    if (currentList(sequence)) loadingMore.value = false;
  }
}

function changeScope(value: string | string[] | undefined): void {
  if (value === "MINE" || value === "ORGANIZATION") scope.value = value;
}
function searchPatient(): void {
  if (!active()) return;
  patientList.query = query.value.trim();
  void router.push("/patients");
}
const rows = computed(() => items.value.map(item => ({
  item, badge: safetyBadge(item), step: workSteps.find(step => step.key === defaultStepFor(item.status, item.questionnaireLink?.state ?? null))!,
})));
watch(scope, () => { void loadSummary(); }, { flush: "sync" });
watch(selectedQueue, () => { void loadList(); }, { flush: "sync" });
// 세션 종료/계정·기관 교체를 동기적으로 무효화해 늦은 요청이 환자 정보를 복구하지 못하게 합니다.
watch([() => session.status, () => session.userId, () => session.me?.organization.id], () => {
  query.value = "";
  void loadSummary();
}, { flush: "sync" });
onMounted(() => { void loadSummary(); });
onUnmounted(() => { disposed = true; summarySequence += 1; listSequence += 1; });
</script>

<template>
  <div class="page-stack home-page">
    <header class="home-heading"><h1>홈</h1><p class="home-greeting">{{ session.displayName }}님, 오늘 이어갈 상담을 확인해 주세요.</p></header>
    <div class="home-search-row">
      <form role="search" class="home-search" @submit.prevent="searchPatient">
        <label for="home-patient-search">환자 이름 또는 전화번호</label>
        <div class="home-search-controls"><input id="home-patient-search" v-model="query" type="search" maxlength="60" autocomplete="off" aria-describedby="home-search-help"><button type="submit" class="secondary-button">환자 검색</button></div>
        <p id="home-search-help" class="field-help">이름은 일부만, 전화번호는 전체 번호로 찾습니다(뒤 네 자리 검색 없음).</p>
      </form>
      <RouterLink class="primary-link" to="/consultations/new">+ 신규 접수</RouterLink>
    </div>
    <div class="home-columns" :class="{ 'home-columns--admin': session.isAdmin }">
      <section class="surface-card home-queue" aria-labelledby="home-queue-title">
        <div class="home-queue-heading"><h2 id="home-queue-title">작업함</h2><UiChoiceGroup :model-value="scope" :options="scopeOptions" legend="조회 범위" @update:model-value="changeScope" /></div>
        <p class="home-capture-hint">촬영 화면에서 바로 사진을 찍거나 이미지를 올릴 수 있습니다</p>
        <p v-if="summaryState === 'loading'" role="status">작업함 불러오는 중…</p>
        <div v-else-if="summaryState === 'error'" role="alert"><p>작업함을 불러오지 못했습니다.</p><button class="secondary-button" type="button" data-test="summary-retry" @click="loadSummary">다시 시도</button></div>
        <template v-else-if="summaryState === 'ready' && summary">
          <div class="queue-tabs" role="group" aria-label="다음 작업별 상담">
            <button v-for="queue in queues" :key="queue.key" type="button" class="queue-tab" data-test="queue-tab" :data-queue="queue.key" :aria-pressed="selectedQueue === queue.key" aria-controls="home-queue-list" @click="selectedQueue = queue.key">{{ queue.label }} <strong>{{ summary.counts[queue.key] }}</strong></button>
          </div>
          <div id="home-queue-list" :aria-busy="listState === 'loading' || loadingMore">
            <h3>{{ selectedLabel }}</h3>
            <p v-if="listState === 'loading'" role="status">상담 목록 불러오는 중…</p>
            <div v-else-if="listState === 'error'" role="alert"><p>상담 목록을 불러오지 못했습니다.</p><button class="secondary-button" type="button" data-test="list-retry" @click="loadList">다시 시도</button></div>
            <template v-else-if="listState === 'ready'">
              <p v-if="!rows.length" role="status">이 묶음에 상담이 없습니다.</p>
              <ul v-else class="queue-list">
                <li v-for="row in rows" :key="row.item.id" class="queue-item">
                  <RouterLink class="queue-row" data-test="queue-row" :to="row.step.path(row.item.id)">
                    <span class="queue-patient"><strong>{{ row.item.patient.name }}</strong> · {{ row.item.sequence }}회 <UiStatusBadge :label="row.badge.label" :tone="row.badge.tone === 'unavailable' ? 'neutral' : row.badge.tone" /></span>
                    <span class="queue-detail">{{ consultationTypeText(row.item) }}</span>
                    <span class="queue-next">다음: {{ row.step.shortLabel }} →</span>
                  </RouterLink>
                  <RouterLink v-if="selectedQueue === 'IN_VISIT'" class="queue-capture secondary-link" data-test="capture-link" :to="`/capture/${row.item.id}`">촬영 화면 열기</RouterLink>
                </li>
              </ul>
              <p v-if="moreFailed" role="alert">추가 상담을 불러오지 못했습니다. 다시 시도해 주세요.</p>
              <button v-if="nextCursor" type="button" class="secondary-button" data-test="load-more" :disabled="loadingMore" @click="loadMore">{{ loadingMore ? '불러오는 중…' : moreFailed ? '더 보기 다시 시도' : '더 보기' }}</button>
            </template>
          </div>
        </template>
      </section>
      <AdminAttentionCard v-if="session.isAdmin" />
    </div>
  </div>
</template>

<style scoped>
.home-heading h1, .home-heading p { margin: 0; }
.home-heading .home-greeting { margin-top: 8px; color: var(--color-muted); }
.home-search-row { display: flex; align-items: center; gap: 20px; }
.home-search { flex: 1; min-width: 0; }
.home-search label { display: block; margin-bottom: 8px; font-weight: 600; }
.home-search-controls { display: flex; gap: 8px; }
.home-search-controls input { flex: 1; min-width: 0; }
.home-search .field-help { margin-bottom: 0; }
.home-columns { display: grid; gap: 20px; }
.home-queue { padding: 24px; min-width: 0; }
.home-queue-heading { display: flex; justify-content: space-between; align-items: center; gap: 16px; margin-bottom: 20px; }
.home-queue-heading h2 { margin: 0; }
.queue-tabs { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 8px; }
.queue-tab { min-height: 64px; padding: 12px; border: 1px solid var(--color-control-border); border-radius: var(--radius-control); background: var(--color-surface); color: var(--color-brand); font: inherit; cursor: pointer; }
.queue-tab strong { display: block; font-size: var(--text-lg); }
.queue-tab[aria-pressed="true"] { background: var(--color-brand); border-color: var(--color-brand); color: white; }
.queue-list { list-style: none; padding: 0; margin: 0 0 16px; }
.queue-item { border-top: 1px solid var(--color-control-border); }
.queue-row { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) auto; gap: 16px; align-items: center; padding: 20px 8px; color: inherit; text-decoration: none; }
.queue-row:hover { background: var(--color-surface-subtle); }
.queue-patient, .queue-detail { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; overflow-wrap: anywhere; }
.queue-detail { font-size: var(--text-sm); }
.queue-next { color: var(--color-brand); font-weight: 600; }
.home-capture-hint, .queue-capture { display: none; }
@media (min-width: 1200px) {
  .home-columns--admin { grid-template-columns: minmax(0, 2fr) minmax(280px, 1fr); }
}
@media (768px <= width < 1024px) {
  .queue-tabs { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .queue-row { grid-template-columns: minmax(0, 1fr) auto; }
  .queue-patient { grid-column: 1; }
  .queue-detail { grid-column: 1; }
  .queue-next { grid-column: 2; grid-row: 1 / 3; }
}
@media (max-width: 767px) {
  .home-greeting { display: none; }
  .home-search-row { flex-direction: column; align-items: stretch; gap: 12px; }
  .home-queue { padding: 16px; }
  .home-queue-heading { flex-direction: column; align-items: stretch; gap: 12px; }
  .queue-tabs { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .queue-tab:last-child { grid-column: 1 / -1; }
  .queue-tab { min-height: 56px; padding: 8px; font-size: var(--text-sm); }
  .queue-row { grid-template-columns: minmax(0, 1fr); gap: 12px; padding: 16px 0; }
  .home-capture-hint { display: block; font-size: var(--text-sm); }
  .queue-capture { display: inline-flex; margin-bottom: 16px; }
}
</style>
