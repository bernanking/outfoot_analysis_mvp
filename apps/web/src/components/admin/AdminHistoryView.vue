<script setup lang="ts">
import type { AdminHistory } from '@outfoot/contracts';
import { formatDateTime } from '../patients/patientFormat';
defineProps<{items:AdminHistory['items']}>();
const labels={VISIT:'방문 확인 개정',SUBMISSION:'고객 원답 · 제출 당시',FINAL_REPORT:'시술자 확정 개정',MEDIA:'파일 참조',ASSESSMENT:'파일 품질 개정',SLOT:'발도장 제공 상태 개정',AI_JOB:'AI 작업',FOOTPRINT_JOB:'발도장 작업'};
</script>
<template>
  <div class="form-stack">
    <details v-for="item in items" :key="`${item.kind}:${item.id}`" class="surface-card">
      <summary>{{ labels[item.kind] }} · {{ formatDateTime(item.at) }}</summary>
      <p class="muted">기록 {{ item.id }} · 조회 전용</p>
      <template v-if="item.kind==='VISIT'">
        <p>개정 {{ item.record.version }} · {{ item.record.completionState }} · 저장자 {{ item.record.recordedBy.displayName }}</p>
        <h4>방문 확인값</h4><dl><template v-for="(value,key) in item.record.fields" :key="key"><dt>{{ key }}</dt><dd>{{ value }}</dd></template></dl>
        <h4>추가 질문 답변</h4><dl><template v-for="(value,key) in item.record.additionalAnswers" :key="key"><dt>{{ key }}</dt><dd>{{ value }}</dd></template></dl>
        <h4>문항별 확인 이력</h4><dl><template v-for="(value,key) in item.record.confirmations" :key="key"><dt>{{ key }} · {{ value.status }}</dt><dd>{{ value.value }} · {{ value.reason }} · {{ value.note }}<br>확인자 {{ value.confirmedBy?.displayName??'미확인' }} · {{ value.confirmedAt?formatDateTime(value.confirmedAt):'미확인' }}</dd></template></dl>
      </template>
      <template v-else-if="item.kind==='SUBMISSION'"><p>제출 당시 질문지 {{ item.record.definitionVersion }}</p><dl><template v-for="(value,key) in item.record.answers" :key="key"><dt>{{ key }}</dt><dd>{{ value }}</dd></template></dl></template>
      <template v-else-if="item.kind==='FINAL_REPORT'">
        <p>확정 개정 {{ item.record.revision }} · 확정자 {{ item.record.identity.finalizerName }} · {{ item.record.content.decision }}</p>
        <p>{{ item.record.basis.dataOrigin }} / {{ item.record.basis.analysisOrigin }} · 확정 당시 내용입니다. 현재 입력의 최신성을 뜻하지 않습니다.</p>
        <p>이전 개정 {{ item.record.previousRevisionId??'없음' }} · 개정 사유 {{ item.record.content.revisionReason||'없음' }}</p>
        <details><summary>내부 결론 · 고객 안내에 나오지 않음</summary><p class="preserve-lines">{{ item.record.content.internalConclusion }}</p></details>
        <h4>확정 고객 안내</h4><p class="preserve-lines">{{ item.record.content.customer.summary }}</p><p class="preserve-lines">{{ item.record.content.customer.direction }}</p><p class="preserve-lines">{{ item.record.content.customer.precautions }}</p>
        <p>추후 확인 {{ item.record.content.customer.followUpDate??item.record.content.customer.followUpReason }}</p>
      </template>
      <template v-else-if="item.kind==='MEDIA'"><p>{{ item.mediaType }} · {{ item.laterality }} {{ item.toeNumber??'' }} · {{ item.state }} · 버전 {{ item.version }}</p><p>교체 원본 {{ item.replaceAssetId??'없음' }}</p><p class="muted">이력에서 파일 URL을 발급하지 않습니다.</p></template>
      <template v-else-if="item.kind==='ASSESSMENT'"><p>{{ item.laterality }} · {{ item.quality }} · 개정 {{ item.version }}</p><p>파일 {{ item.mediaId }} · 기록자 {{ item.recordedBy }}</p><p>{{ item.reason }}</p></template>
      <template v-else-if="item.kind==='SLOT'"><p>{{ item.laterality }} · {{ item.state }} · 개정 {{ item.version }} · 기록자 {{ item.recordedBy }}</p><p>{{ item.reason }}</p></template>
      <template v-else><p>{{ item.status }} · {{ item.dispatchState }} · {{ item.origin }} · 실행 {{ item.attempt }}회</p><p>실행 오류 {{ item.errorCode??'없음' }} · 재시도 원본 {{ item.retryOf??'없음' }}</p><p class="muted">입력 해시 {{ item.inputHash }}</p><p v-if="item.origin==='MOCK'">합성 mock · 실제 분석 성공이나 임상 승인 결과가 아닙니다.</p></template>
    </details>
  </div>
</template>
<style scoped>.preserve-lines{white-space:pre-wrap;overflow-wrap:anywhere}dd{overflow-wrap:anywhere;margin-bottom:.7rem}</style>
