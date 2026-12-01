<script setup lang="ts">
import { inject } from "vue";
import { RouterLink } from "vue-router";
import { workspaceKey } from "../workspace/context";
import { formatDateTime } from "../patients/patientFormat";
import UiNotice from "../ui/UiNotice.vue";
import LeaveGuardDialog from "../patients/LeaveGuardDialog.vue";
import AiJobsPanel from "./AiJobsPanel.vue";
import CareAnalysisResult from "./CareAnalysisResult.vue";
import { useCareAnalysis } from "./useCareAnalysis";

const props = defineProps<{ consultationId: string }>();
const workspace = inject(workspaceKey);
const { view, run, opinion, displaced, pending, action, running, error, message, fresh, dirty, printCopy, guard,
  canAnalyze, canEdit, canSave, canPrint, analyze, save, print, load, restoreOpinion } =
  useCareAnalysis(() => props.consultationId, () => { void workspace?.reloadSteps(); });
</script>

<template>
  <div class="analysis-step form-stack">
    <section class="surface-card form-stack care-panel" aria-labelledby="care-analysis-heading">
      <header class="care-heading">
        <div>
          <h2 id="care-analysis-heading">AI 종합분석</h2>
          <p v-if="run" class="field-help">분석 일시 {{ formatDateTime(run.createdAt) }}</p>
          <p v-else-if="view" class="field-help">저장된 상담 자료로 시술 방향과 관리 방향, 주의사항을 정리합니다.</p>
        </div>
        <button v-if="view" type="button" :class="run ? 'secondary-button' : 'primary-button'" :disabled="!canAnalyze" @click="analyze">{{ running ? '분석 중…' : pending ? '같은 요청 다시 확인' : run ? '재분석' : 'AI 종합분석' }}</button>
      </header>
      <p v-if="!view && action === 'load'" role="status">분석 기록을 불러오는 중입니다.</p>
      <UiNotice v-if="error" live tone="warning" title="요청을 확인해 주세요">
        {{ error }} <button type="button" class="secondary-button" :disabled="!!action" @click="load">상태 다시 확인</button>
      </UiNotice>
      <p v-if="pending && !running && fresh" class="field-help">분석 요청의 처리 여부를 확인해 주세요.</p>
      <template v-if="view">
        <template v-if="view.available">
          <p v-if="!view.canEdit" class="field-help">조회 전용입니다.</p>
          <p v-else-if="!view.ready" class="field-help">사전질문 제출 후 <RouterLink :to="`/consultations/${consultationId}/visit`">방문상담 기록을 저장해 주세요</RouterLink>.</p>
        </template>
        <p v-if="running" role="status">상담 자료를 분석하고 있습니다.</p>
        <UiNotice v-else-if="run?.status === 'OUTCOME_UNKNOWN'" live tone="warning" title="분석 결과를 확인하지 못했습니다">재분석하면 새 요청이 전송되어 비용이 중복될 수 있습니다.</UiNotice>
        <UiNotice v-else-if="run?.status === 'FAILED'" live tone="warning" title="분석을 완료하지 못했습니다">재분석으로 다시 요청할 수 있습니다.</UiNotice>
        <UiNotice v-if="run?.status === 'SUCCEEDED' && !run.current" tone="warning" title="상담 자료가 변경되었습니다">현재 자료를 반영하려면 재분석해 주세요.</UiNotice>
        <template v-if="run?.result">
          <CareAnalysisResult :result="run.result" />
          <div class="care-opinion">
            <label for="care-opinion">시술자 추가 의견</label>
            <textarea id="care-opinion" v-model="opinion" rows="4" maxlength="4000" :disabled="!canEdit" placeholder="상담에서 확인한 내용이나 추가 안내를 입력해 주세요." />
          </div>
        </template>
        <UiNotice v-if="displaced" tone="warning" title="저장된 기록이 변경되었습니다">
          <p>아래 의견은 저장되지 않았습니다.</p>
          <blockquote class="retained-opinion">{{ displaced.opinion }}</blockquote>
          <div class="action-row">
            <button v-if="displaced.runId === run?.id && run?.current && view.canEdit" type="button" class="secondary-button" @click="restoreOpinion">내 의견 다시 편집</button>
            <button type="button" class="secondary-button" @click="displaced = null">현재 저장본 사용</button>
          </div>
        </UiNotice>
        <footer v-if="run?.result" class="care-footer">
          <div class="field-help" aria-live="polite">
            <p v-if="dirty">저장하지 않은 의견이 있습니다.</p>
            <p v-else-if="message">{{ message }}</p>
            <p v-else-if="run.savedAt">마지막 저장 {{ formatDateTime(run.savedAt) }}</p>
            <p v-else>저장 후 PDF로 출력할 수 있습니다.</p>
          </div>
          <div class="action-row">
            <button v-if="view.canEdit" type="button" class="primary-button" :disabled="!canSave" @click="save">{{ action === 'save' ? '저장 중…' : '저장' }}</button>
            <button type="button" class="secondary-button" :disabled="!canPrint" @click="print">PDF 출력</button>
          </div>
        </footer>
      </template>
    </section>
    <AiJobsPanel :consultation-id="consultationId" history-only @changed="workspace?.reloadSteps()" />
    <LeaveGuardDialog v-if="guard.pending.value" :pending="guard.pending.value" unsaved-title="저장하지 않은 의견이 있습니다" unsaved-text="이동하면 작성 중인 의견이 사라집니다." busy-text="같은 상담에서 저장된 의견을 확인할 수 있습니다." @stay="guard.stay" @leave="guard.leave()" />
    <Teleport to="body">
      <article v-if="printCopy?.run?.result && printCopy.run.savedAt" class="care-print-document" lang="ko">
        <header><p>OUTFOOT</p><h1>AI 종합분석 보고서</h1><p>{{ printCopy.patientName }} · {{ printCopy.sequence }}회차 · 저장 {{ formatDateTime(printCopy.run.savedAt) }}</p></header>
        <CareAnalysisResult :result="printCopy.run.result" />
        <section class="printed-opinion"><h3>시술자 추가 의견</h3><p>{{ printCopy.run.opinion || '추가 의견이 없습니다.' }}</p></section>
      </article>
    </Teleport>
  </div>
</template>

<style scoped>
.analysis-step { min-width: 0; overflow-wrap: anywhere; }
.care-heading, .care-footer { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-3); }
.care-heading h2, .care-heading p, .care-footer p { margin: 0; }
.care-heading .field-help { margin-top: .4rem; }
.care-panel :deep(.care-result) { padding-top: var(--space-4); border-top: 1px solid var(--color-border); }
.care-opinion { display: grid; gap: var(--space-2); }
.care-opinion label { font-weight: 650; }
.care-opinion textarea { width: 100%; resize: vertical; }
.retained-opinion { margin-inline: 0; white-space: pre-wrap; }
.care-history { color: var(--color-ink); }
.care-history > summary { cursor: pointer; }
.care-print-document { display: none; }
@media print {
  .care-print-document { display: block; page: care-report; color: #151a20; font: 11pt/1.55 -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif; }
  .care-print-document header { border-bottom: 2px solid #254361; padding-bottom: 4mm; margin-bottom: 6mm; }
  .care-print-document header p { margin: 0; }
  .care-print-document h1 { margin: 1mm 0 2mm; font-size: 20pt; }
  .printed-opinion { border-top: 1px solid #aeb8c2; margin-top: 4mm; padding-top: 3mm; }
  .printed-opinion h3 { break-after: avoid; margin: 0 0 2mm; font-size: 12pt; }
  .printed-opinion p { white-space: pre-wrap; overflow-wrap: anywhere; margin: 0; orphans: 2; widows: 2; }
}
</style>

<style>
@media print {
  @page care-report {
    size: A4; margin: 16mm;
    @bottom-right { content: counter(page) " / " counter(pages); font: 9pt sans-serif; color: #516175; }
  }
  html:has(.analysis-step), body:has(.analysis-step) { background: #fff !important; }
  body:has(.analysis-step) > :not(.care-print-document) { display: none !important; }
}
</style>
