<script setup lang="ts">
import { computed } from "vue";
import { aiAnalysisResultSchema, type AiAnalysisResult } from "@outfoot/contracts";
import UiNotice from "../ui/UiNotice.vue";
import UiStatusBadge from "../ui/UiStatusBadge.vue";
import { jobStateLabel, analysisErrorText } from "./analysisPresentation";
const props = defineProps<{ result: AiAnalysisResult; currentness: "CURRENT" | "STALE" | null }>();
const result = computed(() => { const p = aiAnalysisResultSchema.safeParse(props.result); return p.success ? p.data : null; });
const reasons = { HUMAN_REVIEW_REQUIRED: "시술자 검토 필요", STRUCTURE_INVALID: "출력 구조 위반", REFERENCE_INVALID: "근거 참조 오류", LATERALITY_INVALID: "좌우 근거 불일치", MEASUREMENT_UNAVAILABLE: "없는 측정값 인용", SUMMARY_ONLY_VIOLATION: "요약 전용 범위 위반", RAW_TOO_LARGE: "응답 크기 초과", INPUT_CONFLICT: "원답과 확인값 차이 확인 필요", SOURCE_UNAVAILABLE: "미확인 근거 사용" };
</script>
<template>
  <UiNotice v-if="!result" tone="warning" title="AI 결과 계약 오류">결과를 표시할 수 없습니다.</UiNotice>
  <div v-else class="form-stack ai-draft">
    <UiNotice v-if="result.provenance.kind === 'MOCK'" tone="warning" title="합성 mock 분석 · 실제 AI 분석 아님">합성 검증 결과이며 진단·케어 확정·최종본이 아닙니다.</UiNotice>
    <UiNotice v-if="currentness === 'STALE'" tone="warning" title="오래된 입력">입력이나 분석 기준이 바뀌었습니다. 이 결과를 최신 결과로 확정할 수 없습니다.</UiNotice>
    <UiNotice v-else-if="currentness === null" tone="warning" title="최신 여부 확인 필요">마지막 조회 기록입니다. 현재 입력과의 일치를 확인하지 못했습니다.</UiNotice>
    <UiStatusBadge v-bind="jobStateLabel(result.status, currentness, true)" />
    <p v-if="result.draft">시술자 검토 전 초안 · 진단·케어 확정·최종본이 아닙니다.</p>
    <details data-tech>
      <summary>기술 정보</summary>
      <p>요약 전용 · {{ result.mode }} · {{ result.provenance.providerVersion }} · {{ result.configuration.promptVersion }} · {{ result.configuration.knowledgeVersion }}</p>
      <p v-if="result.error">오류 코드 {{ result.error.code }}</p>
    </details>
    <p v-if="result.error" role="status">{{ analysisErrorText[result.error.code] }} 정상 초안이 생성되지 않았습니다.</p>
    <ul v-if="result.validation.reasons.length"><li v-for="reason in result.validation.reasons" :key="reason">{{ reasons[reason] }}</li></ul>
    <template v-if="result.draft">
      <h3>상담 검토 초안</h3><p>{{ result.draft.caseSummary }}</p>
      <template v-for="(label, side) in { left: '왼쪽', right: '오른쪽', comparison: '좌우 비교' }" :key="side">
        <h4>{{ label }}</h4><p v-if="!result.draft.footFindings[side].length">소견 생성 없음 · 정상 판정 아님</p>
        <ul v-else><li v-for="(item, i) in result.draft.footFindings[side]" :key="i">{{ item.text }}<small>{{ item.sourceRefs.join(' · ') }}</small></li></ul>
      </template>
      <h4>근거</h4><ul><li v-for="(item, i) in result.draft.evidence" :key="i">{{ item.statement }}<small>{{ item.sourceRefs.join(' · ') }}</small></li></ul>
      <h4>부족 정보</h4><ul><li v-for="(item, i) in result.draft.missingInformation" :key="i">{{ item }}</li></ul>
      <h4>추가 질문</h4><ul><li v-for="(item, i) in result.draft.followUpQuestions" :key="i">{{ item }}</li></ul>
      <h4>주의 확인</h4><p v-if="!result.draft.safetyConsiderations.length">추가 문구 없음 · 주의사항 없음으로 판단한 것이 아닙니다.</p>
      <ul v-else><li v-for="(item, i) in result.draft.safetyConsiderations" :key="i">{{ item.text }}<small>{{ item.sourceRefs.join(' · ') }}</small></li></ul>
      <h4>고객 안내 초안 · 시술자 검토용</h4><p>{{ result.draft.patientFriendlyDraft }}</p>
      <h4>한계</h4><ul><li v-for="(item, i) in result.draft.limitations" :key="i">{{ item }}</li></ul>
    </template>
  </div>
</template>
<style scoped>
.ai-draft { overflow-wrap: anywhere; } small { display: block; color: var(--color-text-secondary); }
</style>
