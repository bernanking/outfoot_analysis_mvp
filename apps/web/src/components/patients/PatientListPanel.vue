<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from "vue";
import { RouterLink } from "vue-router";
import type { PatientSearchResponse, PatientSummary } from "@outfoot/contracts";
import DataList from "../lists/DataList.vue";
import FilterBar from "../lists/FilterBar.vue";
import UiBreadcrumb from "../ui/UiBreadcrumb.vue";
import UiNotice from "../ui/UiNotice.vue";
import { ageText, formatDate, phoneText, sexLabel } from "./patientFormat";
import { ApiError } from "../../services/http";
import { searchPatients } from "../../services/patients";
import { usePatientListStore } from "../../stores/patientList";

// 환자 목록·검색(T05, 실제 API 연결). 같은 기관 환자만 서버가 돌려줍니다. 목록의 전화번호는 가운데를 가린 값만 받습니다.
// 검색어는 URL에 넣지 않고(이름·전화번호가 주소·방문 기록에 남지 않게) 이 탭의 메모리에만 기억합니다. 검색은 버튼·Enter로만 보냅니다.

const store = usePatientListStore();
const input = ref(store.query);
const appliedQuery = ref(store.query);
/** 마지막으로 보낸 검색어(실패했어도). "다시 시도"는 이 검색어로 다시 보냅니다. */
const attemptedQuery = ref(store.query);
const patients = ref<PatientSummary[]>([]);
const mode = ref<PatientSearchResponse["mode"]>("ALL");
const nextCursor = ref<string | null>(null);
const state = ref<"loading" | "ready" | "error">("loading");
const loadingMore = ref(false);
const errorText = ref("");
const queryError = ref("");
const moreError = ref("");
let sequence = 0;
let disposed = false;
onUnmounted(() => { disposed = true; });

const describe = (error: unknown) => {
  if (!(error instanceof ApiError)) return "요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.";
  if (error.code === "NETWORK_ERROR") return "서버 응답을 받지 못했습니다. 잠시 후 다시 시도해 주세요.";
  if (error.code === "CONFIG_INVALID") return "환자 기능의 서버 설정이 필요합니다. 운영 담당자에게 확인을 요청해 주세요.";
  if (error.code === "INVALID_RESPONSE") return "서버 응답 형식이 올바르지 않습니다.";
  return error.message;
};
const sessionEnded = (error: unknown) => error instanceof ApiError && (error.code === "AUTH_INVALID" || error.code === "ACCOUNT_DISABLED");

async function run(query: string): Promise<void> {
  const current = ++sequence;
  loadingMore.value = false;
  attemptedQuery.value = query;
  state.value = "loading";
  queryError.value = "";
  moreError.value = "";
  try {
    const result = await searchPatients({ query });
    if (disposed || current !== sequence) return;
    patients.value = result.patients;
    mode.value = result.mode;
    nextCursor.value = result.nextCursor;
    appliedQuery.value = query;
    store.query = query;
    state.value = "ready";
  } catch (error) {
    if (disposed || current !== sequence || sessionEnded(error)) return;
    if (error instanceof ApiError && error.code === "VALIDATION_ERROR" && error.fieldErrors.query) {
      // 검색어 형식 안내(뒤 네 자리만 입력 등). 이전 목록은 그대로 둡니다.
      queryError.value = error.fieldErrors.query;
      state.value = "ready";
      return;
    }
    errorText.value = describe(error);
    state.value = "error";
  }
}

async function loadMore(): Promise<void> {
  if (!nextCursor.value || loadingMore.value) return;
  const current = sequence;
  loadingMore.value = true;
  moreError.value = "";
  try {
    const result = await searchPatients({ query: appliedQuery.value, cursor: nextCursor.value });
    if (disposed || current !== sequence) return;
    const seen = new Set(patients.value.map((item) => item.id));
    patients.value = [...patients.value, ...result.patients.filter((item) => !seen.has(item.id))];
    nextCursor.value = result.nextCursor;
  } catch (error) {
    if (disposed || current !== sequence || sessionEnded(error)) return;
    moreError.value = describe(error);
  } finally {
    if (!disposed && current === sequence) loadingMore.value = false;
  }
}

function submit(): void {
  void run(input.value.trim());
}
function clear(): void {
  input.value = "";
  void run("");
}

const summary = computed(() => {
  if (appliedQuery.value === "") return `최근 등록순 ${patients.value.length}명${nextCursor.value ? " · 더 있음" : ""}`;
  return `${mode.value === "PHONE" ? "전화번호 일치" : "이름 포함"} ${patients.value.length}명${nextCursor.value ? " · 더 있음" : ""}`;
});
const lastConsultation = (item: PatientSummary) => item.lastConsultationAt ? formatDate(item.lastConsultationAt) : "없음";
/** 회차 수와 최근 담당자(서버가 준 값만, 없으면 표시하지 않음). 데스크톱 행과 모바일 카드가 같은 문구를 씁니다. */
const consultationText = (item: PatientSummary) => `${item.consultationCount}회${item.lastPractitionerName ? ` · 최근 담당 ${item.lastPractitionerName}` : ""}`;

const columns = [
  { key: "patient", label: "환자" }, { key: "profile", label: "성별·나이" },
  { key: "recent", label: "최근 상담" }, { key: "date", label: "등록일", class: "compact num" },
];
const rowTo = (item: PatientSummary) => `/patients/${item.id}`;
const nextAction = (item: PatientSummary) => ({ label: "회차 확인", to: rowTo(item) });
onMounted(() => { void run(store.query); });
</script>

<template>
  <div class="page-stack">
    <div class="page-heading">
      <div><UiBreadcrumb :items="[{ label: '환자 관리' }, { label: '환자 목록' }]" /><h1>환자 관리</h1><p class="muted">이름이나 전화번호로 환자를 찾고 기본정보와 상담 회차를 확인합니다.</p></div>
      <RouterLink class="secondary-link" to="/patients/new">신규 환자 등록</RouterLink>
    </div>
    <section class="surface-card list-card" aria-labelledby="patient-list-title">
      <div class="surface-heading"><h2 id="patient-list-title">환자 목록</h2></div>
      <FilterBar id="patient-search" v-model:query="input" :error="queryError" :busy="state === 'loading'" @submit="submit" />
      <div class="result-summary" aria-live="polite">
        <p><strong>{{ state === 'ready' ? summary : state === 'loading' ? '불러오는 중' : '조회 실패' }}</strong></p>
        <button v-if="appliedQuery !== '' || input !== ''" class="text-button" type="button" @click="clear">검색어 지우기</button>
      </div>
      <UiNotice v-if="state === 'loading'" live title="불러오는 중">환자 목록을 불러오고 있습니다.</UiNotice>
      <template v-else-if="state === 'error'">
        <UiNotice live title="목록을 가져오지 못했습니다" tone="danger">{{ errorText }}</UiNotice>
        <button class="secondary-button" type="button" @click="run(attemptedQuery)">다시 시도</button>
      </template>
      <div v-else-if="patients.length === 0 && appliedQuery === ''" class="empty-panel"><strong>등록된 환자가 없습니다</strong><p>첫 환자를 등록하면 이곳에 표시됩니다.</p><RouterLink class="secondary-link" to="/patients/new">신규 환자 등록</RouterLink></div>
      <div v-else-if="patients.length === 0" class="empty-panel"><strong>조건에 맞는 환자가 없습니다</strong><p>이름 일부나 전화번호 전체를 다시 확인해 주세요.</p><button class="secondary-button" type="button" @click="clear">검색어 지우기</button></div>
      <template v-else>
        <DataList :rows="patients" :columns="columns" :row-to="rowTo" :next-action="nextAction" label="환자 목록">
          <template #cell-patient="{ row }"><strong>{{ row.name }}</strong><small>{{ phoneText(row.phone) }}</small><span class="list-tablet-detail num">등록 {{ formatDate(row.createdAt) }}</span></template>
          <template #cell-profile="{ row }">{{ sexLabel(row.sex) }} · {{ ageText(row) }}</template>
          <template #cell-recent="{ row }"><span class="num">{{ lastConsultation(row) }}</span><small>{{ consultationText(row) }}</small></template>
          <template #cell-date="{ row }">{{ formatDate(row.createdAt) }}</template>
          <template #card="{ row }">
            <div class="record-card-head"><strong>{{ row.name }}</strong><span class="muted">{{ phoneText(row.phone) }}</span></div>
            <p class="muted">{{ sexLabel(row.sex) }} · {{ ageText(row) }} · 등록 <span class="num">{{ formatDate(row.createdAt) }}</span></p>
            <p>최근 상담 {{ lastConsultation(row) }} · {{ consultationText(row) }}</p>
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
