<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { RouterLink } from "vue-router";
import type { ConsultationAssigneesResponse, ConsultationListItem, ConsultationStatusFilter } from "@outfoot/contracts";
import DataList from "../lists/DataList.vue";
import FilterBar from "../lists/FilterBar.vue";
import ConsultationCardDeleteDialog from "./ConsultationCardDeleteDialog.vue";
import { consultationProgressLabel, defaultStepFor, progressLabelFor, workSteps } from "../../app/workSteps";
import UiNotice from "../ui/UiNotice.vue";
import UiSelect from "../ui/UiSelect.vue";
import UiStatusBadge from "../ui/UiStatusBadge.vue";
import { concernText, consultationStatusTone, formatDate, phoneText } from "../patients/patientFormat";
import { consultationErrorText, linkBadge, practitionerText, safetyBadge, safetySummary, sessionEnded } from "./consultationFormat";
import { ApiError } from "../../services/http";
import { listAssignees, searchConsultations } from "../../services/consultations";
import { useConsultationListStore, type ConsultationHistoryFilters as Filters } from "../../stores/consultationList";
import { useSessionStore } from "../../stores/session";

// 상담 목록(S02, T06 실제 API 연결). 같은 기관 상담만 서버가 돌려주고, 수정 가능 여부(canEdit)도 서버가 업무 DB로 판단한 값입니다.
// 검색어는 URL에 넣지 않고(환자 이름·전화번호가 주소·방문 기록에 남지 않게) 이 탭의 메모리에만 기억합니다. 검색어는 버튼·Enter로, 진행 상태·담당자는 고르면 바로 보냅니다.
// 유형·주의신호(T08)도 서버에 조건으로 전달합니다. 현재 페이지 결과를 웹에서 다시 거르지 않습니다.

const store = useConsultationListStore();
const session = useSessionStore();
const applied = ref<Filters>({ query: store.query, status: store.status, assignee: session.isAdmin ? store.assignee : "MINE", concernType: store.concernType, safety: store.safety });
const initial = store.historyRequest ?? applied.value;
const input = ref(store.draftQuery ?? initial.query);
const status = ref(initial.status);
const assignee = ref(initial.assignee);
const concernType = ref(initial.concernType);
const safety = ref(initial.safety);
const safetyOptions: Array<{ value: Filters["safety"]; label: string }> = [
  { value: "ALL", label: "전체" }, { value: "NONE", label: "해당 없음" }, { value: "UNREVIEWED", label: "미확인 있음" },
  { value: "REVIEWED", label: "모두 확인" }, { value: "UNAVAILABLE", label: "판정 불가" },
];
const concernOptions: Array<{ value: Filters["concernType"]; label: string }> = [
  { value: "ALL", label: "전체" }, { value: "NAIL", label: "발톱" }, { value: "PAIN_INSOLE", label: "통증·인솔" },
];
const items = ref<ConsultationListItem[]>([]);
const nextCursor = ref<string | null>(null);
const state = ref<"loading" | "ready" | "error">("loading");
const loadingMore = ref(false);
const errorText = ref("");
const queryError = ref("");
const moreError = ref("");
const deleteSelection = ref<ConsultationListItem | null>(null);
const deleteNotice = ref("");
const assignees = ref<ConsultationAssigneesResponse["assignees"]>([]);
const assigneeOptions = computed(() => [
  { value: "ALL", label: "전체" },
  { value: "MINE", label: "내 담당" },
  ...assignees.value.map((person) => ({ value: person.id, label: person.displayName })),
]);
let sequence = 0;
let assigneeSequence = 0;
let disposed = false;
onUnmounted(() => { disposed = true; });
const active = () => !disposed && session.status === "authenticated" && session.userId !== null;
watch(input, value => { store.draftQuery = value; }, { flush: "sync" });

const statusOptions: Array<{ value: ConsultationStatusFilter; label: string }> = [
  { value: "ALL", label: "전체" },
  { value: "INTAKE", label: consultationProgressLabel.INTAKE },
  { value: "QUESTIONNAIRE", label: consultationProgressLabel.QUESTIONNAIRE },
  { value: "IN_VISIT", label: consultationProgressLabel.IN_VISIT },
  { value: "ANALYSIS", label: consultationProgressLabel.ANALYSIS },
];
const columns = [
  { key: "date", label: "접수일", class: "num nowrap" }, { key: "patient", label: "고객명" },
  { key: "phone", label: "연락처", class: "num nowrap" }, { key: "concern", label: "상담유형" },
  { key: "status", label: "상태" }, { key: "link", label: "질문지" },
  { key: "safety", label: "주의" },
];
const displayTypes = ({ concernTypes }: ConsultationListItem) => concernTypes.practitionerConfirmed.length ? concernTypes.practitionerConfirmed : concernTypes.patientSelected;
const tableType = (item: ConsultationListItem) => concernText(displayTypes(item)) || "고객 미선택";
function thumbnailType(item: ConsultationListItem): string {
  const types = displayTypes(item);
  return types.length > 1 ? "발톱 + 통증·인솔" : concernText(types) || "미선택";
}
const stepFor = (item: ConsultationListItem) => workSteps.find((step) => step.key === defaultStepFor(item.status, item.questionnaireLink?.state ?? null))!;
const rowTo = (item: ConsultationListItem) => stepFor(item).path(item.id);
let attempted: Filters = { ...initial };
function setStatus(value: string): void {
  const option = statusOptions.find((item) => item.value === value);
  if (option) status.value = option.value;
}

/** 조건으로 목록을 처음부터 다시 받습니다. 늦게 도착한 이전 요청의 결과는 버립니다. */
async function run(next: Filters): Promise<void> {
  if (!active()) return;
  attempted = { ...next };
  store.historyRequest = attempted;
  const current = ++sequence;
  loadingMore.value = false;
  state.value = "loading";
  queryError.value = "";
  moreError.value = "";
  try {
    const result = await searchConsultations({ ...next });
    if (!active() || current !== sequence) return;
    items.value = result.consultations;
    nextCursor.value = result.nextCursor;
    applied.value = { ...next };
    Object.assign(store, next, { assignee: session.isAdmin ? next.assignee : "ALL" });
    state.value = "ready";
  } catch (error) {
    if (!active() || current !== sequence || sessionEnded(error)) return;
    if (error instanceof ApiError && error.code === "VALIDATION_ERROR" && error.fieldErrors.query) {
      queryError.value = error.fieldErrors.query;
      state.value = "ready";
      return;
    }
    errorText.value = consultationErrorText(error);
    state.value = "error";
  }
}

async function loadMore(): Promise<void> {
  if (!active() || !nextCursor.value || loadingMore.value) return;
  const current = sequence;
  loadingMore.value = true;
  moreError.value = "";
  try {
    const result = await searchConsultations({ ...applied.value, cursor: nextCursor.value });
    if (!active() || current !== sequence) return;
    const seen = new Set(items.value.map((item) => item.id));
    items.value = [...items.value, ...result.consultations.filter((item) => !seen.has(item.id))];
    nextCursor.value = result.nextCursor;
  } catch (error) {
    if (!active() || current !== sequence || sessionEnded(error)) return;
    moreError.value = consultationErrorText(error);
  } finally {
    if (!disposed && current === sequence) loadingMore.value = false;
  }
}

const selectedFilters = () => ({ status: status.value, assignee: session.isAdmin ? assignee.value : "MINE", concernType: concernType.value, safety: safety.value });
const submit = () => run({ query: input.value.trim(), ...selectedFilters() });
const changeFilter = () => run({ query: applied.value.query, ...selectedFilters() });
const submitFilter = (source: "search" | "chip") => source === "chip" ? changeFilter() : submit();
const appliedAssigneeLabel = computed(() => {
  const { assignee } = applied.value;
  if (!session.isAdmin || assignee === "ALL") return "";
  return assignee === "MINE" ? "내 담당" : assignees.value.find(person => person.id === assignee)?.displayName ?? "지정 담당자";
});
function resetAll(): void {
  input.value = "";
  status.value = "ALL";
  assignee.value = "ALL";
  concernType.value = "ALL";
  safety.value = "ALL";
  void run({ query: "", ...selectedFilters() });
}
const filtered = computed(() => {
  const { query, status, concernType, safety } = applied.value;
  return query !== "" || status !== "ALL" || concernType !== "ALL" || safety !== "ALL" || appliedAssigneeLabel.value !== "";
});
const summary = computed(() => `최근 한달 상담 ${items.value.length}건${nextCursor.value ? " · 더 있음" : ""}`);

function afterDelete(id: string): void {
  deleteSelection.value = null;
  items.value = items.value.filter(item => item.id !== id);
  deleteNotice.value = "선택한 상담을 삭제했습니다.";
  void run(attempted);
}

function loadAssignees(): void {
  const current = ++assigneeSequence;
  assignees.value = [];
  if (!active() || !session.isAdmin) return;
  listAssignees().then(result => {
    if (active() && current === assigneeSequence) assignees.value = result.assignees;
  }, () => undefined);
}

watch([() => session.status, () => session.userId, () => session.me?.organization.id, () => session.role], () => {
  sequence += 1;
  items.value = [];
  nextCursor.value = null;
  deleteSelection.value = null;
  deleteNotice.value = "";
  state.value = "loading";
  applied.value = { query: "", status: "ALL", assignee: session.isAdmin ? "ALL" : "MINE", concernType: "ALL", safety: "ALL" };
  resetAll();
  loadAssignees();
}, { flush: "sync" });
onMounted(() => {
  void run(attempted);
  loadAssignees();
});
</script>

<template>
    <section class="list-card" aria-labelledby="consultation-list-title">
      <div class="surface-heading"><h2 id="consultation-list-title">상담 목록</h2></div>
      <section class="consultation-filters" aria-labelledby="consultation-filter-title">
        <div class="consultation-filter-heading">
          <h2 id="consultation-filter-title">조건 검색</h2>
          <button v-if="filtered || input !== ''" class="text-button consultation-filter-reset" type="button" @click="resetAll">조건 전체 초기화</button>
        </div>
        <FilterBar
          id="consultation-search" v-model:query="input" :chip="status" :chips="statusOptions" :error="queryError" :busy="state === 'loading'"
          label="고객 이름 또는 전화번호" search-label-hidden placeholder="이름 일부 또는 전화번호(전체·뒤 4자리)" help=""
          @update:chip="setStatus" @submit="submitFilter"
        >
          <template #searchFilters>
            <UiSelect v-if="session.isAdmin" id="consultation-assignee-filter" v-model="assignee" label="담당자" :options="assigneeOptions" @change="changeFilter" />
            <UiSelect id="consultation-concern-filter" v-model="concernType" class="consultation-filter-field" label="상담 유형" :options="concernOptions" @change="changeFilter" />
            <UiSelect id="consultation-safety-filter" v-model="safety" class="consultation-filter-field" label="주의신호" :options="safetyOptions" described-by="consultation-safety-help" @change="changeFilter" />
          </template>
        </FilterBar>
        <p id="consultation-safety-help" class="field-help consultation-safety-help">주의신호는 제출 원답·방문 확인값의 확인 후보 수이며 진단이나 위험 점수가 아닙니다. 해당 없음은 후보 0건, 모두 확인은 후보가 있고 모두 확인한 상태입니다. 판정 불가인 항목의 사유는 이 목록에서 확인할 수 없습니다.</p>
        <ul v-if="appliedAssigneeLabel" class="consultation-active-filters" aria-label="적용한 상세 조건">
          <li>담당자 · {{ appliedAssigneeLabel }}</li>
        </ul>
      </section>
      <div class="result-summary" aria-live="polite">
        <p><strong>{{ state === 'ready' ? summary : state === 'loading' ? '불러오는 중' : '조회 실패' }}</strong></p>
      </div>
      <UiNotice v-if="state === 'loading'" live title="불러오는 중">상담 목록을 불러오고 있습니다.</UiNotice>
      <template v-else-if="state === 'error'">
        <UiNotice live title="목록을 가져오지 못했습니다" tone="danger">{{ errorText }}</UiNotice>
        <button class="secondary-button" type="button" @click="run(attempted)">다시 시도</button>
      </template>
      <div v-else-if="items.length === 0 && !filtered" class="empty-panel">
        <strong>접수된 상담이 없습니다</strong>
        <template v-if="session.role === 'PRACTITIONER'">
          <p>첫 상담을 접수하면 이곳에 표시됩니다.</p>
          <RouterLink class="secondary-link" to="/consultations/new">신규 상담 접수</RouterLink>
        </template>
      </div>
      <div v-else-if="items.length === 0" class="empty-panel"><strong>조건에 맞는 상담이 없습니다</strong><p>검색어나 조건을 바꾸거나 초기화해 주세요.</p></div>
      <template v-else>
        <DataList class="consultation-results" tablet-cards :rows="items" :columns="columns" :row-to="rowTo" primary-column="patient" label="상담 목록">
          <template #cell-date="{ row }">{{ formatDate(row.createdAt) }}</template>
          <template #cell-patient="{ row }"><strong>{{ row.patient.name }}</strong></template>
          <template #cell-phone="{ row }">{{ phoneText(row.patient.phone) }}</template>
          <template #cell-concern="{ row }">{{ tableType(row) }}</template>
          <template #cell-status="{ row }">
            <UiStatusBadge :label="progressLabelFor(row.status)" :tone="consultationStatusTone[row.status]" />
          </template>
          <template #cell-link="{ row }"><UiStatusBadge :label="linkBadge(row.questionnaireLink).label" :tone="linkBadge(row.questionnaireLink).tone" /></template>
          <template #cell-safety="{ row }">{{ safetySummary(row) }}</template>
          <template #card="{ row }">
            <div class="consultation-card-content">
              <div class="consultation-card-heading">
                <div class="consultation-card-labels">
                  <span class="consultation-card-thumbnail" :title="tableType(row)">{{ thumbnailType(row) }}</span>
                  <UiStatusBadge :label="progressLabelFor(row.status)" :tone="consultationStatusTone[row.status]" />
                </div>
                <div class="consultation-card-identity">
                  <strong>{{ row.patient.name }}</strong><span>{{ row.sequence }}회</span>
                </div>
              </div>
              <dl class="consultation-card-details">
                <div><dt>접수일</dt><dd class="num">{{ formatDate(row.createdAt) }}</dd></div>
                <div><dt>연락처</dt><dd>{{ phoneText(row.patient.phone) }}</dd></div>
                <div><dt>질문지</dt><dd>{{ linkBadge(row.questionnaireLink).label }}</dd></div>
                <div>
                  <dt>주의신호</dt>
                  <dd :class="{ 'consultation-card-warning': safetyBadge(row).tone === 'warning' }">{{ safetySummary(row).replace(/^주의 /, '') }}</dd>
                </div>
              </dl>
              <div v-if="session.isAdmin || !row.canEdit" class="consultation-card-footer">
                <span v-if="session.isAdmin">담당 {{ practitionerText(row.practitioner) }}</span>
                <UiStatusBadge v-if="!row.canEdit" label="조회 전용" />
              </div>
            </div>
          </template>
          <template #card-action="{ row }">
            <button
              v-if="row.canEdit && row.status !== 'FINALIZED'"
              class="danger-button consultation-card-delete"
              data-test="consultation-card-delete"
              type="button"
              :aria-label="`${row.patient.name} ${row.sequence}회 상담 삭제`"
              @click="deleteNotice = ''; deleteSelection = row"
            >삭제</button>
          </template>
        </DataList>
        <div v-if="nextCursor || moreError" class="action-row">
          <button v-if="nextCursor" class="secondary-button" type="button" :disabled="loadingMore" @click="loadMore">{{ loadingMore ? '불러오는 중…' : '더 보기' }}</button>
          <span v-if="moreError" class="field-error" role="alert">{{ moreError }}</span>
        </div>
      </template>
      <p v-if="deleteNotice" role="status">{{ deleteNotice }}</p>
      <ConsultationCardDeleteDialog
        v-if="deleteSelection"
        :key="deleteSelection.id"
        :row="deleteSelection"
        @cancel="deleteSelection = null"
        @deleted="afterDelete"
      />
    </section>
</template>

<style scoped>
.consultation-filters {
  padding: var(--space-4);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-card);
  background: var(--color-surface-subtle);
}
.consultation-filter-heading { display: flex; justify-content: space-between; align-items: center; gap: var(--space-2); min-height: var(--control-height); margin-bottom: var(--space-2); }
.consultation-filter-heading h2 { margin: 0; font-size: var(--text-card-title); font-weight: 700; }
.consultation-filters :deep(.list-filter) { margin: 0; }
.consultation-filters :deep(.list-filter-fields) { gap: var(--space-4); }
.consultation-filters :deep(.list-filter-search-options) {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 8rem), 1fr));
  align-items: start;
  gap: var(--space-4) var(--space-2);
  min-width: 0;
}
.consultation-filter-field :deep(.ui-select-caption) {
  color: inherit;
  font-size: var(--text-md);
  font-weight: 600;
}
.consultation-filter-field :deep(.p-select-label) {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.consultation-filters :deep(.filter-chips .choice-grid) {
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: var(--space-2);
  max-width: 36rem;
}
.consultation-filters :deep(.filter-chips .checkbox-row) {
  position: relative;
  display: flex;
  justify-content: center;
  padding-inline: var(--space-1);
  border: 1px solid var(--color-border-strong);
  background: var(--color-surface);
  color: var(--color-ink);
  text-align: center;
}
.consultation-filters :deep(.filter-chips .choice-label) { font-weight: 500; }
.consultation-filters :deep(.filter-chips .checkbox-row:hover) { background: var(--color-surface-subtle); }
.consultation-filters :deep(.filter-chips input) { position: absolute; width: 1px; height: 1px; opacity: 0; }
.consultation-filters :deep(.filter-chips .checkbox-row:has(input:checked)) {
  border-color: var(--color-brand);
  background: var(--color-selected);
  color: var(--color-brand-hover);
}
.consultation-filters :deep(.filter-chips .checkbox-row:has(input:focus-visible)) {
  outline: 2px solid var(--color-focus);
  outline-offset: 2px;
}
.result-summary { margin-top: var(--space-4); padding-inline: 0; background: transparent; }
.result-summary strong { font-weight: 700; }
.list-card :deep(.table-scroll) { margin-top: 0; }
.consultation-results :deep(.record-cards) { gap: var(--space-3); border: 0; background: transparent; }
.consultation-results :deep(.record-card) {
  align-items: start;
  padding: var(--space-3);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-card);
  background: var(--color-surface);
}
.consultation-results :deep(.record-card:hover) { border-color: var(--color-control-border); }
.consultation-card-delete { position: relative; z-index: 1; justify-self: end; align-self: end; min-height: 32px; padding: 4px 12px; font-size: var(--text-sm); }
.consultation-card-content { display: grid; gap: var(--space-3); }
.consultation-card-heading { display: flex; align-items: center; gap: var(--space-2); }
.consultation-card-labels, .consultation-card-identity { display: flex; min-width: 0; gap: var(--space-1); }
.consultation-card-labels { align-items: center; }
.consultation-card-thumbnail {
  min-width: 0;
  padding: var(--space-1) var(--space-2);
  border-radius: var(--radius-control);
  background: var(--color-selected);
  color: var(--color-brand-hover);
  font-size: var(--text-sm);
  font-weight: 700;
  line-height: 1.25;
  text-align: center;
  word-break: keep-all;
}
.consultation-card-identity { flex: 1 0 4.5rem; justify-content: flex-end; align-items: baseline; text-align: right; }
.consultation-card-identity strong { min-width: 0; font-size: var(--text-lg); overflow-wrap: anywhere; }
.consultation-card-identity span { flex: none; white-space: nowrap; }
.consultation-card-identity span, .consultation-card-footer { color: var(--color-muted); font-size: var(--text-sm); }
.consultation-card-details {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-2) var(--space-3);
  margin: 0;
  padding-top: var(--space-3);
  border-top: 1px solid var(--color-border);
}
.consultation-card-details dt { color: var(--color-muted); font-size: var(--text-xs); }
.consultation-card-details dd { margin: 2px 0 0; font-size: var(--text-md); font-weight: 600; }
.consultation-card-warning { color: var(--color-warning); font-weight: 700; }
.consultation-card-footer { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: var(--space-2); }
.consultation-safety-help { margin: var(--space-3) 0 0; }
.consultation-active-filters { display: flex; flex-wrap: wrap; gap: var(--space-2); margin: var(--space-3) 0 0; padding: 0; list-style: none; }
.consultation-active-filters li { padding: var(--space-1) var(--space-3); border: 1px solid var(--color-border-strong); border-radius: var(--radius-control); background: var(--color-surface); color: var(--color-ink); font-size: var(--text-sm); overflow-wrap: anywhere; }
@media (width < 768px) {
  .consultation-filters :deep(.filter-chips .choice-grid) { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}
</style>
