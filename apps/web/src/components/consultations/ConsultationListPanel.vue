<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from "vue";
import { RouterLink } from "vue-router";
import { consultationStatusSchema, type ConsultationAssigneesResponse, type ConsultationListItem, type ConsultationSearchResponse, type ConsultationStatusFilter } from "@outfoot/contracts";
import UiBreadcrumb from "../ui/UiBreadcrumb.vue";
import UiNotice from "../ui/UiNotice.vue";
import UiStatusBadge from "../ui/UiStatusBadge.vue";
import { consultationStatusLabel, consultationStatusTone, formatDate, phoneText } from "../patients/patientFormat";
import { consultationErrorText, consultationTypeText, linkBadge, practitionerText, sessionEnded } from "./consultationFormat";
import { ApiError } from "../../services/http";
import { listAssignees, searchConsultations } from "../../services/consultations";
import { useConsultationListStore } from "../../stores/consultationList";

// 상담 목록(S02, T06 실제 API 연결). 같은 기관 상담만 서버가 돌려주고, 수정 가능 여부(canEdit)도 서버가 업무 DB로 판단한 값입니다.
// 검색어는 URL에 넣지 않고(환자 이름·전화번호가 주소·방문 기록에 남지 않게) 이 탭의 메모리에만 기억합니다. 검색어는 버튼·Enter로, 진행 상태·담당자는 고르면 바로 보냅니다.
// 상담 유형·주의신호 조건은 질문지 제출(T07)·방문 상담(T08) 연결 뒤에 둡니다.

const store = useConsultationListStore();
const input = ref(store.query);
const status = ref<ConsultationStatusFilter>(store.status);
const assignee = ref(store.assignee);
const applied = ref({ query: store.query, status: store.status, assignee: store.assignee });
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
  { value: "ALL", label: "전체" }, { value: "OPEN", label: "진행 중 전체" }, { value: "CLOSED", label: "종결" },
  ...consultationStatusSchema.options.filter((value) => value !== "FINALIZED").map((value) => ({ value, label: consultationStatusLabel[value] })),
];

/** 조건으로 목록을 처음부터 다시 받습니다. 늦게 도착한 이전 요청의 결과는 버립니다. */
async function run(next: { query: string; status: ConsultationStatusFilter; assignee: string }): Promise<void> {
  const current = ++sequence;
  state.value = "loading";
  queryError.value = "";
  moreError.value = "";
  try {
    const result = await searchConsultations({ query: next.query, status: next.status, assignee: next.assignee });
    if (disposed || current !== sequence) return;
    items.value = result.consultations;
    mode.value = result.mode;
    nextCursor.value = result.nextCursor;
    applied.value = { ...next };
    Object.assign(store, { query: next.query, status: next.status, assignee: next.assignee });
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
    if (!disposed) loadingMore.value = false;
  }
}

const submit = () => run({ query: input.value.trim(), status: status.value, assignee: assignee.value });
const changeFilter = () => run({ query: applied.value.query, status: status.value, assignee: assignee.value });
function resetAll(): void {
  input.value = "";
  status.value = "ALL";
  assignee.value = "ALL";
  void run({ query: "", status: "ALL", assignee: "ALL" });
}
const filtered = computed(() => applied.value.query !== "" || applied.value.status !== "ALL" || applied.value.assignee !== "ALL");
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
      <div><UiBreadcrumb :items="[{ label: '상담 관리' }, { label: '상담 목록' }]" /><h1>상담 관리</h1><p class="muted">접수한 상담을 찾아 접수 상세에서 담당자와 질문지 링크를 관리합니다.</p></div>
      <RouterLink class="primary-link" to="/consultations/new">신규 상담 접수</RouterLink>
    </div>
    <UiNotice title="상담 접수·목록은 실제 서버에 연결되어 있습니다">같은 기관 상담만 보이며 수정 가능 여부는 서버가 판단합니다. 사전답변·방문 상담·사진·분석 화면은 아직 합성 시안이라 목록에서 열지 않습니다(T07~). 실제 환자정보 수집 전에는 합성 정보만 입력해 주세요.</UiNotice>
    <section class="surface-card list-card" aria-labelledby="consultation-list-title">
      <div class="surface-heading"><h2 id="consultation-list-title">상담 목록</h2></div>
      <form class="filter-bar" role="search" @submit.prevent="submit">
        <label for="consultation-search">환자 이름 또는 전화번호
          <input id="consultation-search" v-model="input" type="search" maxlength="60" autocomplete="off" placeholder="예: 합성 환자 가 또는 010-0000-0000" :aria-invalid="Boolean(queryError)" :aria-describedby="queryError ? 'consultation-search-error' : 'consultation-search-help'">
          <span v-if="queryError" id="consultation-search-error" class="field-error">{{ queryError }}</span>
          <span v-else id="consultation-search-help" class="field-help">이름은 일부만, 전화번호는 전체 번호로 찾습니다(뒤 네 자리 검색 없음).</span>
        </label>
        <label for="consultation-status-filter">진행 상태
          <select id="consultation-status-filter" v-model="status" @change="changeFilter"><option v-for="option in statusOptions" :key="option.value" :value="option.value">{{ option.label }}</option></select>
        </label>
        <label for="consultation-assignee-filter">담당자
          <select id="consultation-assignee-filter" v-model="assignee" @change="changeFilter">
            <option value="ALL">전체</option><option value="MINE">내 담당</option>
            <option v-for="person in assignees" :key="person.id" :value="person.id">{{ person.displayName }}</option>
          </select>
        </label>
        <div class="action-row"><button class="secondary-button" type="submit" :disabled="state === 'loading'">검색</button></div>
      </form>
      <p class="field-help">상담 유형·주의신호 조건은 질문지·방문 상담 연결 뒤(T07·T08)에 추가합니다.</p>
      <div class="result-summary" aria-live="polite">
        <p><strong>{{ state === 'ready' ? summary : state === 'loading' ? '불러오는 중' : '조회 실패' }}</strong></p>
        <button v-if="filtered || input !== ''" class="text-button" type="button" @click="resetAll">조건 전체 초기화</button>
      </div>
      <UiNotice v-if="state === 'loading'" live title="불러오는 중">상담 목록을 불러오고 있습니다.</UiNotice>
      <template v-else-if="state === 'error'">
        <UiNotice live title="목록을 가져오지 못했습니다" tone="danger">{{ errorText }}</UiNotice>
        <button class="secondary-button" type="button" @click="run({ query: input.trim(), status, assignee })">다시 시도</button>
      </template>
      <div v-else-if="items.length === 0 && !filtered" class="empty-panel"><strong>접수된 상담이 없습니다</strong><p>첫 상담을 접수하면 이곳에 표시됩니다.</p><RouterLink class="secondary-link" to="/consultations/new">신규 상담 접수</RouterLink></div>
      <div v-else-if="items.length === 0" class="empty-panel"><strong>조건에 맞는 상담이 없습니다</strong><p>검색어나 조건을 바꾸거나 초기화해 주세요.</p><button class="secondary-button" type="button" @click="resetAll">조건 전체 초기화</button></div>
      <template v-else>
        <div class="table-scroll desktop-only">
          <table class="data-table">
            <thead><tr><th>환자·회차</th><th>접수일</th><th>진행 상태</th><th>질문지</th><th>담당자</th><th><span class="sr-only">이동</span></th></tr></thead>
            <tbody>
              <tr v-for="item in items" :key="item.id">
                <td class="primary-cell"><RouterLink class="text-link" :to="`/patients/${item.patient.id}`">{{ item.patient.name }}</RouterLink><small>{{ item.sequence }}회 · {{ consultationTypeText(item) }} · {{ phoneText(item.patient.phone) }}</small></td>
                <td class="nowrap num">{{ formatDate(item.createdAt) }}</td>
                <td><UiStatusBadge :label="consultationStatusLabel[item.status]" :tone="consultationStatusTone[item.status]" /></td>
                <td><UiStatusBadge :label="linkBadge(item.questionnaireLink).label" :tone="linkBadge(item.questionnaireLink).tone" /></td>
                <td>{{ practitionerText(item.practitioner) }}<small>{{ item.canEdit ? '수정 가능' : '조회 전용' }}</small></td>
                <td class="nowrap"><RouterLink class="text-link" :to="`/consultations/${item.id}/intake`">접수 상세</RouterLink></td>
              </tr>
            </tbody>
          </table>
        </div>
        <ul class="record-cards mobile-only" aria-label="상담 목록">
          <li v-for="item in items" :key="item.id" class="record-card">
            <div class="record-card-head"><RouterLink class="text-link" :to="`/patients/${item.patient.id}`">{{ item.patient.name }}</RouterLink><UiStatusBadge :label="consultationStatusLabel[item.status]" :tone="consultationStatusTone[item.status]" /></div>
            <p class="muted record-card-detail"><span class="num">{{ formatDate(item.createdAt) }}</span> · {{ item.sequence }}회 · {{ consultationTypeText(item) }}</p>
            <p class="muted record-card-detail">질문지 {{ linkBadge(item.questionnaireLink).label }} · 담당 {{ practitionerText(item.practitioner) }} · {{ item.canEdit ? '수정 가능' : '조회 전용' }}</p>
            <RouterLink class="secondary-link" :to="`/consultations/${item.id}/intake`">접수 상세</RouterLink>
          </li>
        </ul>
        <div v-if="nextCursor || moreError" class="action-row">
          <button v-if="nextCursor" class="secondary-button" type="button" :disabled="loadingMore" @click="loadMore">{{ loadingMore ? '불러오는 중…' : '더 보기' }}</button>
          <span v-if="moreError" class="field-error" role="alert">{{ moreError }}</span>
        </div>
      </template>
    </section>
  </div>
</template>

<style scoped>
/* 좁은 화면에서 공백 없는 긴 이름이 카드 밖으로 넘치지 않게 줄바꿈합니다(환자 목록과 같은 처리). */
.record-card-head { min-width: 0; }
.record-card-head .text-link, .record-card-detail { overflow-wrap: anywhere; }
</style>
