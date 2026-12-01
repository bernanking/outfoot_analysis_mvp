<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from "vue";
import type { AiJob, AiJobRequest, AiJobsResponse } from "@outfoot/contracts";
import { listAiJobs, requestAiJob } from "../../services/aiJobs";
import { ApiError } from "../../services/http";
import { useSessionStore } from "../../stores/session";
import { useAiRequestsStore } from "../../stores/aiRequests";
import { consultationErrorText, outcomeUnknown } from "../consultations/consultationFormat";
import { formatDateTime } from "../patients/patientFormat";
import UiNotice from "../ui/UiNotice.vue";
import UiStatusBadge from "../ui/UiStatusBadge.vue";
import AiAnalysisStatus from "./AiAnalysisStatus.vue";
import UiEmptyState from "../ui/UiEmptyState.vue";
import AnalysisJobHistory from "./AnalysisJobHistory.vue";
import { jobStateLabel, analysisErrorText } from "./analysisPresentation";

const emit = defineEmits<{ changed: [] }>();
const props = defineProps<{ consultationId: string; historyOnly?: boolean }>();
const session = useSessionStore(), requests = useAiRequestsStore();
const data = ref<AiJobsResponse | null>(null), selectedId = ref("");
const busy = ref(false), creating = ref(false), fresh = ref(false), error = ref("");
const retryTarget = ref<string | null>(null), acknowledged = ref(false);
const selected = computed(() => data.value?.jobs.find(job => job.id === selectedId.value) ?? null);
const pending = computed(() => requests.pending[props.consultationId]);
const active = computed(() => data.value?.jobs.some(job => job.status === "QUEUED" || job.status === "RUNNING"));
const canRequest = computed(() => fresh.value && data.value?.canRequest && !active.value && !pending.value && !busy.value);
const canNewRequest = computed(() => canRequest.value && !["FAILED", "OUTCOME_UNKNOWN"].includes(data.value?.jobs[0]?.status ?? ""));
const unconfigured = computed(() => fresh.value && data.value?.mockEligible === false);
let generation = 0, disposed = false, timer: ReturnType<typeof setTimeout> | undefined;
function stopTimer() { if (timer) clearTimeout(timer); timer = undefined; }
function valid(gen: number, id: string) { return !disposed && generation === gen && props.consultationId === id && session.status === "authenticated"; }
function schedule() {
  stopTimer();
  if (active.value && fresh.value && session.status === "authenticated") timer = setTimeout(() => { void load(); }, 3000);
}
async function load() {
  if (busy.value || session.status !== "authenticated") return;
  const gen = generation, id = props.consultationId; busy.value = true; stopTimer(); error.value = "";
  try {
    const next = await listAiJobs(id);
    if (!valid(gen, id)) return;
    // 서비스 계약 외에도 현재 요청의 상담에 속한 응답인지 확인합니다.
    if (next.jobs.some(job => job.consultationId !== id)) throw new Error("상담 응답 불일치");
    const priorJob = data.value?.jobs[0];
    if (data.value && (priorJob?.id !== next.jobs[0]?.id || priorJob?.status !== next.jobs[0]?.status)) emit("changed");
    data.value = next; fresh.value = true;
    const recovered = next.jobs.find(job => job.idempotencyKey === pending.value?.idempotencyKey);
    if (recovered) { requests.clear(id); selectedId.value = recovered.id; }
    if (!next.jobs.some(job => job.id === selectedId.value)) selectedId.value = next.jobs[0]?.id ?? "";
  } catch (cause) {
    if (!valid(gen, id)) return;
    fresh.value = false; error.value = consultationErrorText(cause);
  } finally { if (valid(gen, id)) { busy.value = false; schedule(); } }
}
async function submit(retryOf: string | null = null, recover = false) {
  if (busy.value || !data.value || session.status !== "authenticated" || (!recover && !canRequest.value)) return;
  if (!recover && !retryOf && !canNewRequest.value) return;
  const gen = generation, id = props.consultationId;
  const body: AiJobRequest | undefined = recover ? pending.value : data.value ? {
    mode: "SUMMARY_ONLY", idempotencyKey: crypto.randomUUID(), version: data.value.version, retryOf, acknowledgeDuplicate: retryOf !== null,
  } : undefined;
  if (!body || (retryOf && (!acknowledged.value || retryTarget.value !== retryOf))) return;
  requests.set(id, body); busy.value = true; creating.value = true; error.value = ""; stopTimer();
  try {
    const next = await requestAiJob(id, body);
    if (!valid(gen, id)) return;
    if (next.job.consultationId !== id || next.job.idempotencyKey !== body.idempotencyKey) throw new Error("작업 응답 불일치");
    requests.clear(id);
    if (data.value) data.value.jobs = [next.job, ...data.value.jobs.filter(job => job.id !== next.job.id)].slice(0, 20);
    emit("changed");
    selectedId.value = next.job.id; retryTarget.value = null; acknowledged.value = false;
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
function startRetry(job: AiJob) { retryTarget.value = job.id; acknowledged.value = false; }
watch(() => [props.consultationId, session.userId, session.status], () => {
  generation++; stopTimer(); data.value = null; selectedId.value = ""; busy.value = false; creating.value = false; fresh.value = false; error.value = ""; retryTarget.value = null; acknowledged.value = false;
  if (session.status === "authenticated") void load();
}, { immediate: true, flush: "sync" });
onUnmounted(() => { disposed = true; generation++; stopTimer(); });
</script>

<template>
  <component :is="historyOnly ? 'details' : 'section'" v-if="!historyOnly || data?.jobs.length || error" :class="historyOnly ? 'care-history' : 'surface-card form-stack ai-jobs'" aria-label="AI 상담 검토 초안">
    <summary v-if="historyOnly">이전 AI 검토 초안 이력</summary>
    <template v-if="!historyOnly">
      <h2>AI 검토 초안</h2>
      <p class="field-help">서버에 저장된 상담·방문 기록·파일을 기준으로 요청합니다. 방문 확인 완료는 분석 허가나 임상 승인을 뜻하지 않습니다.</p>
      <UiNotice v-if="error" live tone="warning" title="최신 상태 확인 실패">{{ error }} 마지막 조회 기록은 바뀌었을 수 있습니다. 새 작업을 요청하기 전에 다시 확인해 주세요.</UiNotice>
      <UiNotice v-if="pending" live tone="warning" title="요청 접수 여부 확인 필요">새 작업을 만들기 전에 이력을 새로고침하거나 같은 요청으로 접수 여부를 확인해 주세요. 화면을 다시 열어도 이 로그인 동안 요청 키를 유지합니다.</UiNotice>
      <UiNotice v-if="data?.mockEligible" tone="warning" title="합성 검증 승인 상담">이 상담 개정은 서버에서 합성 검증용으로 승인되었습니다. 요청 시 mock을 사용하며 실제 AI 분석을 호출하지 않습니다.</UiNotice>
      <UiEmptyState v-if="unconfigured" title="현재 분석을 사용할 수 없습니다" description="분석 공급자 미구성 상태입니다." />
      <div class="action-row">
        <button type="button" class="secondary-button" :disabled="busy || session.status !== 'authenticated'" @click="load">작업 새로고침</button>
        <button v-if="pending && !creating" type="button" class="secondary-button" :disabled="busy || !data" @click="submit(null, true)">같은 요청으로 접수 확인</button>
        <button v-else type="button" :class="unconfigured || retryTarget ? 'secondary-button' : 'primary-button'" :disabled="!canNewRequest" @click="submit()">{{ creating ? '분석 요청 중…' : unconfigured ? '미구성 기록 남기기' : 'AI 검토 초안 요청' }}</button>
      </div>
      <p v-if="data && !data.canRequest" class="field-help">조회 전용입니다. 담당 시술자·관리자만 종결 전 상담에 요청할 수 있습니다.</p>
      <p v-if="data?.jobs[0] && ['FAILED', 'OUTCOME_UNKNOWN'].includes(data.jobs[0].status)" class="field-help">실패·결과 불명 뒤에는 이력의 수동 재시도로 새 작업을 요청해 주세요.</p>
      <p v-if="busy && !data" role="status">작업을 불러오는 중…</p>
      <p v-else-if="data && !data.jobs.length">저장된 작업 없음</p>
    </template>
    <div v-if="historyOnly && error" role="status">이전 이력을 확인하지 못했습니다. <button type="button" class="secondary-button" :disabled="busy" @click="load">이력 다시 조회</button></div>
    <AnalysisJobHistory v-if="data" :jobs="data.jobs" :selected-id="selectedId" :busy="busy" :fresh="fresh" @select="selectedId = $event; retryTarget = null; acknowledged = false" />
    <template v-if="selected">
      <UiStatusBadge v-bind="jobStateLabel(selected.status, selected.currentness, fresh)" />
      <UiNotice v-if="selected.provenance.kind === 'MOCK' && !selected.result" tone="warning" title="합성 mock 분석 · 실제 AI 분석 아님">이 작업은 합성 검증용입니다.</UiNotice>
      <UiNotice v-if="fresh && selected.currentness === 'STALE' && !selected.result" tone="warning" title="오래된 입력">상담 입력이 바뀌었습니다. 이 작업을 최신 결과로 확정할 수 없습니다.</UiNotice>
      <details data-tech>
        <summary>기술 정보</summary>
        <p>입력 버전 {{ selected.inputVersion }} · 실행 시도 {{ selected.attempt }} / {{ selected.maxAttempts }} · {{ fresh ? '최근 조회 기준' : '최신 여부 확인 필요' }}</p>
        <p>공급자 {{ selected.provenance.provider }} · {{ selected.provenance.providerVersion }}</p>
        <p>입력 해시 {{ selected.inputSnapshotHash }}</p><p v-if="selected.errorCode">오류 코드 {{ selected.errorCode }}</p>
      </details>
      <p v-if="selected.errorCode && !selected.result">{{ analysisErrorText[selected.errorCode] }}</p>
      <p v-if="selected.status === 'QUEUED' || selected.status === 'RUNNING'" class="field-help">화면을 닫아도 서버의 주기 실행과 복구가 계속됩니다. 상태를 주기적으로 확인합니다.</p>
      <p v-if="selected.retryOf" class="field-help">이전 작업을 보존한 수동 재시도입니다. 확인 시각 {{ formatDateTime(selected.retryAcknowledgedAt!) }}</p>
      <AiAnalysisStatus v-if="selected.result" :result="selected.result" :currentness="fresh ? selected.currentness : null" />
      <button v-if="!historyOnly && (selected.status === 'FAILED' || selected.status === 'OUTCOME_UNKNOWN')" type="button" class="secondary-button" :disabled="!canRequest" @click="startRetry(selected)">수동 재시도</button>
      <div v-if="retryTarget === selected.id" class="form-stack" role="group" aria-label="수동 재시도 확인">
        <p>이전 결과를 보존하고 현재 저장된 입력으로 새 작업을 만듭니다. 이전 외부 실행의 성공 여부를 확인할 수 없다면 중복 실행·비용이 발생할 수 있습니다.</p>
        <label><input v-model="acknowledged" type="checkbox"> 중복 실행 가능성을 확인했고 새 작업을 요청합니다.</label>
        <div class="action-row"><button type="button" class="primary-button" :disabled="!canRequest || !acknowledged" @click="submit(retryTarget)">확인하고 새 작업 요청</button><button type="button" class="secondary-button" :disabled="busy" @click="retryTarget = null">취소</button></div>
      </div>
    </template>
  </component>
</template>
