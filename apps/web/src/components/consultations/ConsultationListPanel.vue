<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from "vue";
import { RouterLink } from "vue-router";
import type { ConsultationAssigneesResponse, ConsultationListItem, ConsultationSearchResponse, ConsultationSearchRequest, ConsultationStatusFilter } from "@outfoot/contracts";
import DataList from "../lists/DataList.vue";
import FilterBar from "../lists/FilterBar.vue";
import { defaultStepFor, workSteps } from "../../app/workSteps";
import UiBreadcrumb from "../ui/UiBreadcrumb.vue";
import UiNotice from "../ui/UiNotice.vue";
import UiStatusBadge from "../ui/UiStatusBadge.vue";
import { consultationStatusLabel, consultationStatusTone, formatDate, phoneText } from "../patients/patientFormat";
import { consultationErrorText, consultationTypeText, linkBadge, practitionerText, safetySummary, sessionEnded } from "./consultationFormat";
import { ApiError } from "../../services/http";
import { listAssignees, searchConsultations } from "../../services/consultations";
import { useConsultationListStore } from "../../stores/consultationList";

// 상담 목록(S02, T06 실제 API 연결). 같은 기관 상담만 서버가 돌려주고, 수정 가능 여부(canEdit)도 서버가 업무 DB로 판단한 값입니다.
// 검색어는 URL에 넣지 않고(환자 이름·전화번호가 주소·방문 기록에 남지 않게) 이 탭의 메모리에만 기억합니다. 검색어는 버튼·Enter로, 진행 상태·담당자는 고르면 바로 보냅니다.
// 유형·주의신호(T08)도 서버에 조건으로 전달합니다. 현재 페이지 결과를 웹에서 다시 거르지 않습니다.

const store = useConsultationListStore();
const input = ref(store.query);
const status = ref<ConsultationStatusFilter>(store.status);
const assignee = ref(store.assignee);
const concernType = ref(store.concernType);
const safety = ref(store.safety);
type Filters = { query: string; status: ConsultationStatusFilter; assignee: string; concernType: NonNullable<ConsultationSearchRequest["concernType"]>; safety: NonNullable<ConsultationSearchRequest["safety"]> };
const applied = ref<Filters>({ query: store.query, status: store.status, assignee: store.assignee, concernType: store.concernType, safety: store.safety });
const safetyOptions: Array<{ value: Filters["safety"]; label: string }> = [
  { value: "ALL", label: "전체" }, { value: "NONE", label: "해당 없음" }, { value: "UNREVIEWED", label: "미확인 있음" },
  { value: "REVIEWED", label: "모두 확인" }, { value: "UNAVAILABLE", label: "판정 불가" },
];
const items = ref<ConsultationListItem[]>([]);
const mode = ref<ConsultationSearchResponse["mode"]>("ALL");
const nextCursor = ref<string | null>(null);
const state = ref<"loading" | "ready" | "error">("loading");
const loadingMore = ref(false);
const errorText = ref("");
const queryError = ref("");
const moreError = ref("");
const assignees = ref<ConsultationAssigneesResponse["assignees"]>([]);
let sequence = 0;
let disposed = false;
onUnmounted(() => { disposed = true; });

const statusOptions: Array<{ value: ConsultationStatusFilter; label: string }> = [
  { value: "ALL", label: "전체" }, { value: "INTAKE", label: "접수" }, { value: "QUESTIONNAIRE", label: "사전질문" },
  { value: "IN_VISIT", label: "방문" }, { value: "ANALYSIS_REVIEW", label: "분석" }, { value: "CLOSED", label: "종결" },
];
const columns = [
  { key: "patient", label: "환자·회차" }, { key: "date", label: "접수일", class: "compact num" },
  { key: "status", label: "상태" }, { key: "link", label: "질문지", class: "compact" },
  { key: "practitioner", label: "담당자", class: "compact" }, { key: "safety", label: "주의" },
];
const stepFor = (item: ConsultationListItem) => workSteps.find((step) => step.key === defaultStepFor(item.status, item.questionnaireLink?.state ?? null))!;
const rowTo = (item: ConsultationListItem) => stepFor(item).path(item.id);
const nextAction = (item: ConsultationListItem) => ({ label: item.status === "FINALIZED" ? "최종결과" : `다음: ${stepFor(item).shortLabel}`, to: rowTo(item) });
let attempted: Filters = { ...applied.value };
function setStatus(value: string): void {
  const option = statusOptions.find((item) => item.value === value);
  if (option) status.value = option.value;
}

/** 조건으로 목록을 처음부터 다시 받습니다. 늦게 도착한 이전 요청의 결과는 버립니다. */
async function run(next: Filters): Promise<void> {
  attempted = { ...next };
  const current = ++sequence;
  loadingMore.value = false;
  state.value = "loading";
  queryError.value = "";
  moreError.value = "";
  try {
    const result = await searchConsultations({ ...next });
    if (disposed || current !== sequence) return;
    items.value = result.consultations;
    mode.value = result.mode;
    nextCursor.value = result.nextCursor;
    applied.value = { ...next };
    Object.assign(store, next);
    state.value = "ready";
  } catch (error) {
    if (disposed || current !== sequence || sessionEnded(error)) return;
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
  if (!nextCursor.value || loadingMore.value) return;
  const current = sequence;
  loadingMore.value = true;
  moreError.value = "";
  try {
    const result = await searchConsultations({ ...applied.value, cursor: nextCursor.value });
    if (disposed || current !== sequence) return;
    const seen = new Set(items.value.map((item) => item.id));
    items.value = [...items.value, ...result.consultations.filter((item) => !seen.has(item.id))];
    nextCursor.value = result.nextCursor;
  } catch (error) {
    if (disposed || current !== sequence || sessionEnded(error)) return;
    moreError.value = consultationErrorText(error);
  } finally {
    if (!disposed && current === sequence) loadingMore.value = false;
  }
}

const selectedFilters = () => ({ status: status.value, assignee: assignee.value, concernType: concernType.value, safety: safety.value });
const submit = () => run({ query: input.value.trim(), ...selectedFilters() });
const changeFilter = () => run({ query: applied.value.query, ...selectedFilters() });
const submitFilter = (source: "search" | "chip") => source === "chip" ? changeFilter() : submit();
const moreCount = computed(() => [applied.value.assignee, applied.value.concernType, applied.value.safety].filter((value) => value !== "ALL").length);
function resetAll(): void {
  input.value = "";
  status.value = "ALL";
  assignee.value = "ALL";
  concernType.value = "ALL";
  safety.value = "ALL";
  void run({ query: "", ...selectedFilters() });
}
const filtered = computed(() => applied.value.query !== "" || applied.value.status !== "ALL" || applied.value.assignee !== "ALL" || applied.value.concernType !== "ALL" || applied.value.safety !== "ALL");
const summary = computed(() => `${applied.value.query === "" ? "최근 접수순" : mode.value === "PHONE" ? "전화번호 일치" : "환자 이름 포함"} ${items.value.length}건${nextCursor.value ? " · 더 있음" : ""}`);

onMounted(() => {
  void run(applied.value);
  // 담당자 조건의 선택지(사용 중 시술자). 받지 못해도 "전체·내 담당"으로 목록은 쓸 수 있습니다.
  listAssignees().then((result) => { if (!disposed) assignees.value = result.assignees; }, () => undefined);
});
</script>

<template>
  <div class="page-stack">
    <div class="page-heading">
      <div><UiBreadcrumb :items="[{ label: '상담 관리' }, { label: '상담 목록' }]" /><h1>상담 관리</h1><p class="muted">진행 상태와 주의를 확인하고 다음 상담 단계로 이동합니다.</p></div>
      <RouterLink class="primary-link" to="/consultations/new">신규 상담 접수</RouterLink>
    </div>
    <section class="surface-card list-card" aria-labelledby="consultation-list-title">
      <div class="surface-heading"><h2 id="consultation-list-title">상담 목록</h2></div>
      <FilterBar id="consultation-search" v-model:query="input" :chip="status" :chips="statusOptions" :more-count="moreCount" :error="queryError" :busy="state === 'loading'" label="환자 이름 또는 전화번호" @update:chip="setStatus" @submit="submitFilter">
        <template #more>
          <label for="consultation-assignee-filter">담당자
            <select id="consultation-assignee-filter" v-model="assignee" @change="changeFilter">
              <option value="ALL">전체</option><option value="MINE">내 담당</option>
              <option v-for="person in assignees" :key="person.id" :value="person.id">{{ person.displayName }}</option>
            </select>
          </label>
          <label for="consultation-concern-filter">상담 유형
            <select id="consultation-concern-filter" v-model="concernType" @change="changeFilter"><option value="ALL">전체</option><option value="NAIL">발톱</option><option value="PAIN_INSOLE">통증·인솔</option></select>
          </label>
          <label for="consultation-safety-filter">주의신호
            <select id="consultation-safety-filter" v-model="safety" aria-describedby="consultation-safety-help" @change="changeFilter"><option v-for="option in safetyOptions" :key="option.value" :value="option.value">{{ option.label }}</option></select>
          </label>
          <p id="consultation-safety-help" class="field-help">주의신호는 제출 원답·방문 확인값의 확인 후보 수이며 진단이나 위험 점수가 아닙니다. 해당 없음은 후보 0건, 모두 확인은 후보가 있고 모두 확인한 상태입니다. 판정 불가인 항목의 사유는 이 목록에서 확인할 수 없습니다.</p>
        </template>
      </FilterBar>
      <div class="result-summary" aria-live="polite">
        <p><strong>{{ state === 'ready' ? summary : state === 'loading' ? '불러오는 중' : '조회 실패' }}</strong></p>
        <button v-if="filtered || input !== ''" class="text-button" type="button" @click="resetAll">조건 전체 초기화</button>
      </div>
      <UiNotice v-if="state === 'loading'" live title="불러오는 중">상담 목록을 불러오고 있습니다.</UiNotice>
      <template v-else-if="state === 'error'">
        <UiNotice live title="목록을 가져오지 못했습니다" tone="danger">{{ errorText }}</UiNotice>
        <button class="secondary-button" type="button" @click="run(attempted)">다시 시도</button>
      </template>
      <div v-else-if="items.length === 0 && !filtered" class="empty-panel"><strong>접수된 상담이 없습니다</strong><p>첫 상담을 접수하면 이곳에 표시됩니다.</p><RouterLink class="secondary-link" to="/consultations/new">신규 상담 접수</RouterLink></div>
      <div v-else-if="items.length === 0" class="empty-panel"><strong>조건에 맞는 상담이 없습니다</strong><p>검색어나 조건을 바꾸거나 초기화해 주세요.</p><button class="secondary-button" type="button" @click="resetAll">조건 전체 초기화</button></div>
      <template v-else>
        <DataList :rows="items" :columns="columns" :row-to="rowTo" :next-action="nextAction" label="상담 목록">
          <template #cell-patient="{ row }">
            <strong>{{ row.patient.name }}</strong><small>{{ row.sequence }}회 · {{ consultationTypeText(row) }} · {{ phoneText(row.patient.phone) }}</small>
            <span class="list-tablet-detail num">{{ formatDate(row.createdAt) }} · 질문지 {{ linkBadge(row.questionnaireLink).label }}</span>
          </template>
          <template #cell-date="{ row }">{{ formatDate(row.createdAt) }}</template>
          <template #cell-status="{ row }">
            <UiStatusBadge :label="consultationStatusLabel[row.status]" :tone="consultationStatusTone[row.status]" />
            <span class="list-tablet-detail">담당 {{ practitionerText(row.practitioner) }} · {{ row.canEdit ? '수정 가능' : '조회 전용' }}</span>
          </template>
          <template #cell-link="{ row }"><UiStatusBadge :label="linkBadge(row.questionnaireLink).label" :tone="linkBadge(row.questionnaireLink).tone" /></template>
          <template #cell-practitioner="{ row }">{{ practitionerText(row.practitioner) }} · {{ row.canEdit ? '수정 가능' : '조회 전용' }}</template>
          <template #cell-safety="{ row }">{{ safetySummary(row) }}</template>
          <template #card="{ row }">
            <div class="record-card-head"><strong>{{ row.patient.name }}</strong><UiStatusBadge :label="consultationStatusLabel[row.status]" :tone="consultationStatusTone[row.status]" /></div>
            <p class="muted"><span class="num">{{ formatDate(row.createdAt) }}</span> · {{ row.sequence }}회 · {{ consultationTypeText(row) }} · {{ phoneText(row.patient.phone) }}</p>
            <p class="muted">질문지 {{ linkBadge(row.questionnaireLink).label }} · 담당 {{ practitionerText(row.practitioner) }} · {{ row.canEdit ? '수정 가능' : '조회 전용' }}</p>
            <p>{{ safetySummary(row) }}</p>
          </template>
        </DataList>
        <div v-if="nextCursor || moreError" class="action-row">
          <button v-if="nextCursor" class="secondary-button" type="button" :disabled="loadingMore" @click="loadMore">{{ loadingMore ? '불러오는 중…' : '더 보기' }}</button>
          <span v-if="moreError" class="field-error" role="alert">{{ moreError }}</span>
        </div>
      </template>
    </section>
  </div>
</template>
