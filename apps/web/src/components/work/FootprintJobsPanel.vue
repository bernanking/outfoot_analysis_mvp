<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from "vue";
import type { FootprintJob, FootprintJobRequest, FootprintJobsResponse } from "@outfoot/contracts";
import { listFootprintJobs, requestFootprintJob } from "../../services/footprintJobs";
import { ApiError } from "../../services/http";
import { useSessionStore } from "../../stores/session";
import { useFootprintRequestsStore } from "../../stores/footprintRequests";
import { consultationErrorText, outcomeUnknown } from "../consultations/consultationFormat";
import UiNotice from "../ui/UiNotice.vue";
import FootprintAnalysisStatus from "./FootprintAnalysisStatus.vue";
import { analysisErrorText } from "./analysisPresentation";

const emit = defineEmits<{ changed: [] }>();
const props = defineProps<{ consultationId: string; readySides: ("LEFT" | "RIGHT")[]; mediaBusy?: boolean }>();
const session = useSessionStore(), requests = useFootprintRequestsStore();
const data = ref<FootprintJobsResponse | null>(null);
const unavailableAttempt = ref(false);
const busy = ref(false), creating = ref(false), fresh = ref(false), error = ref("");
const retryTarget = ref<string | null>(null), acknowledged = ref(false);
const selected = computed(() => data.value?.jobs[0] ?? null);
const pending = computed(() => requests.pending[props.consultationId]);
const active = computed(() => data.value?.jobs.some(job => job.status === "QUEUED" || job.status === "RUNNING"));
const canRequest = computed(() => props.readySides.length > 0 && !props.mediaBusy && fresh.value && data.value?.canRequest && !active.value && !pending.value && !busy.value);
const needsRetry = computed(() => selected.value?.status === "FAILED" || selected.value?.status === "OUTCOME_UNKNOWN");
const canNewRequest = computed(() => canRequest.value && !needsRetry.value);
const unconfigured = computed(() => fresh.value && data.value?.mockEligible === false);
let generation = 0, disposed = false, timer: ReturnType<typeof setTimeout> | undefined;
function stopTimer() { if (timer) clearTimeout(timer); timer = undefined; }
function valid(gen: number, id: string) { return !disposed && generation === gen && props.consultationId === id && session.status === "authenticated"; }
let inputsChanged = false;
function refreshInputs() {
  inputsChanged = true; fresh.value = false; unavailableAttempt.value = false;
  if (!busy.value) void load();
}
const acceptsReviewedImages = computed(() => fresh.value && data.value?.mockEligible === true && data.value.canRequest);
defineExpose({ refreshInputs, acceptsReviewedImages });
function schedule() {
  stopTimer();
  if (inputsChanged) { void load(); return; }
  if (active.value && fresh.value && session.status === "authenticated") timer = setTimeout(() => { void load(); }, 3000);
}
async function load() {
  if (busy.value || session.status !== "authenticated") return;
  inputsChanged = false;
  const gen = generation, id = props.consultationId; busy.value = true; stopTimer(); error.value = "";
  try {
    const next = await listFootprintJobs(id);
    if (!valid(gen, id)) return;
    // 서비스 계약 외에도 현재 요청의 상담에 속한 응답인지 확인합니다.
    if (next.jobs.some(job => job.consultationId !== id)) throw new Error("상담 응답 불일치");
    const priorJob = data.value?.jobs[0];
    if (data.value && (priorJob?.id !== next.jobs[0]?.id || priorJob?.status !== next.jobs[0]?.status)) emit("changed");
    data.value = next; fresh.value = true;
    const recovered = next.jobs.find(job => job.idempotencyKey === pending.value?.idempotencyKey);
    if (recovered) requests.clear(id);
  } catch (cause) {
    if (!valid(gen, id)) return;
    fresh.value = false; error.value = consultationErrorText(cause);
  } finally { if (valid(gen, id)) { busy.value = false; schedule(); } }
}
async function submit(retryOf: string | null = null, recover = false) {
  if (busy.value || !data.value || session.status !== "authenticated" || (!recover && !canRequest.value)) return;
  if (!recover && !retryOf && !canNewRequest.value) return;
  if (!recover && unconfigured.value) {
    unavailableAttempt.value = true;
    return;
  }
  const gen = generation, id = props.consultationId;
  const body: FootprintJobRequest | undefined = recover ? pending.value : data.value ? {
    idempotencyKey: crypto.randomUUID(), version: data.value.version, retryOf, acknowledgeDuplicate: retryOf !== null,
  } : undefined;
  if (!body || (retryOf && (!acknowledged.value || retryTarget.value !== retryOf))) return;
  requests.set(id, body); busy.value = true; creating.value = true; error.value = ""; stopTimer();
  try {
    const next = await requestFootprintJob(id, body);
    if (!valid(gen, id)) return;
    if (next.job.consultationId !== id || next.job.idempotencyKey !== body.idempotencyKey) throw new Error("작업 응답 불일치");
    requests.clear(id);
    if (data.value) data.value.jobs = [next.job, ...data.value.jobs.filter(job => job.id !== next.job.id)].slice(0, 20);
    emit("changed");
    retryTarget.value = null; acknowledged.value = false;
  } catch (cause) {
    if (!valid(gen, id)) return;
    // 재확인의 권한 오류는 이전 접수 여부를 증명하지 않습니다. 키 조회 뒤의 충돌만 구분합니다.
    const definite = cause instanceof ApiError && cause.status >= 400 && cause.status < 500 && !outcomeUnknown(cause)
      && (!recover || cause.code === "VERSION_CONFLICT" || cause.code === "REQUEST_KEY_REUSED");
    if (definite) requests.clear(id);
    fresh.value = false; error.value = consultationErrorText(cause);
  } finally {
    if (valid(gen, id)) { busy.value = false; creating.value = false; schedule(); }
  }
}
function startRetry(job: FootprintJob) {
  if (!canRequest.value) return;
  if (unconfigured.value) { unavailableAttempt.value = true; return; }
  retryTarget.value = job.id;
  acknowledged.value = false;
}
watch(() => [props.consultationId, session.userId, session.status], () => {
  inputsChanged = false; generation++; stopTimer(); data.value = null; unavailableAttempt.value = false; busy.value = false; creating.value = false; fresh.value = false; error.value = ""; retryTarget.value = null; acknowledged.value = false;
  if (session.status === "authenticated") void load();
}, { immediate: true, flush: "sync" });
onUnmounted(() => { disposed = true; generation++; stopTimer(); });
</script>

<template>
  <section class="surface-card form-stack footprint-jobs" aria-labelledby="footprint-results">
    <div class="surface-heading">
      <h2 id="footprint-results">분석 결과</h2>
      <button
        v-if="!selected || !needsRetry"
        type="button" class="primary-button" :disabled="!canNewRequest" @click="submit()"
      >
        {{ creating ? '분석 요청 중…' : '족문분석' }}
      </button>
      <button v-else-if="retryTarget !== selected.id" type="button" class="primary-button" :disabled="!canRequest" @click="startRetry(selected)">다시 분석</button>
    </div>
    <p v-if="busy && !data" role="status">불러오는 중…</p>
    <p v-else-if="data && !data.canRequest" class="field-help">조회 전용입니다.</p>
    <p v-else-if="!readySides.length && !mediaBusy" class="field-help">왼발 또는 오른발 이미지를 등록해 주세요.</p>
    <p v-else-if="unconfigured && !unavailableAttempt" class="field-help">현재 분석기가 연결되어 있지 않습니다.</p>
    <p v-else-if="acceptsReviewedImages && !selected" class="field-help">합성 데이터로 분석 흐름을 확인합니다.</p>
    <p v-if="unavailableAttempt" role="status">분석기가 연결되어 있지 않아 분석을 시작할 수 없습니다.</p>
    <UiNotice v-if="error" live tone="warning" title="최신 상태 확인 실패">{{ error }}</UiNotice>
    <p v-if="pending && !creating" role="status">요청 접수 여부 확인 필요</p>
    <div v-if="error || (pending && !creating)" class="action-row">
      <button type="button" class="secondary-button" :disabled="busy" @click="load">다시 불러오기</button>
      <button v-if="pending" type="button" class="secondary-button" :disabled="busy || !data" @click="submit(null, true)">같은 요청으로 접수 확인</button>
    </div>
    <div v-if="selected && retryTarget === selected.id" class="form-stack" role="group" aria-label="재시도 확인">
      <label><input v-model="acknowledged" type="checkbox"> 이전 요청과 중복될 수 있음을 확인했습니다.</label>
      <div class="action-row"><button type="button" class="primary-button" :disabled="!canRequest || !acknowledged" @click="submit(retryTarget)">확인하고 새 작업 요청</button><button type="button" class="secondary-button" @click="retryTarget = null">취소</button></div>
    </div>
    <template v-if="selected && !selected.result">
      <p v-if="selected.provenance.kind === 'MOCK'" class="field-help">합성 mock 분석 · 실제 측정 아님</p>
      <p v-if="selected.currentness === 'STALE'" class="field-help">입력이 변경된 이전 분석입니다.</p>
      <p v-if="selected.status === 'QUEUED' || selected.status === 'RUNNING'" role="status">{{ selected.status === 'QUEUED' ? '실행 대기' : '분석 중…' }}</p>
      <p v-else-if="selected.errorCode" role="status">{{ analysisErrorText[selected.errorCode] }}</p>
    </template>
    <FootprintAnalysisStatus v-if="selected?.result" :result="selected.result" :currentness="fresh ? selected.currentness : null" />
    <dl v-if="data && !selected?.result?.feet" class="footprint-result-grid">
      <div v-for="side in (['LEFT', 'RIGHT'] as const)" :key="side">
        <dt>{{ side === 'LEFT' ? '왼발' : '오른발' }}</dt>
        <dd>{{ readySides.includes(side) ? '분석 결과 없음' : '이미지 미등록' }}</dd>
      </div>
    </dl>
  </section>
</template>
