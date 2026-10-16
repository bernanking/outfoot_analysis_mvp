<script setup lang="ts">
import { computed } from "vue";
import { footprintAnalysisResultSchema } from "@outfoot/contracts";
import UiNotice from "../ui/UiNotice.vue";
import UiStatusBadge from "../ui/UiStatusBadge.vue";

// T10 결과 계약의 표시를 담당합니다. T10A는 검증된 서버 작업 결과만 전달합니다.
const props = withDefaults(defineProps<{ result?: unknown; currentness?: "CURRENT" | "STALE" | null }>(), { result: undefined, currentness: null });
const parsed = computed(() => props.result == null ? null : footprintAnalysisResultSchema.safeParse(props.result));
const value = computed(() => parsed.value?.success ? parsed.value.data : null);
const labels = { SUCCEEDED: "분석 처리 완료", FAILED: "분석 실패", NOT_CONFIGURED: "분석 공급자 미구성", OUTCOME_UNKNOWN: "실행 결과 확인 필요" } as const;
const footLabels = { SUCCEEDED: "처리 완료", NOT_PROVIDED: "미제공", NOT_MEASURABLE: "측정불가" } as const;
const messages = {
  INPUT_INCOMPLETE: "분석 입력이 부족합니다. 파일 제공 상태와 품질 확인 내용을 확인해 주세요.",
  PROVIDER_FAILED: "분석을 완료하지 못했습니다. 정상 결과가 생성되지 않았습니다.",
  PROVIDER_OUTPUT_INVALID: "분석 결과의 형식이나 근거를 확인하지 못했습니다.",
  PROVIDER_NOT_CONFIGURED: "분석 공급자가 연결되지 않았습니다. 측정값이 없습니다.",
  OUTCOME_UNKNOWN: "실행 결과를 확인하지 못했습니다. 자동으로 다시 실행하지 않습니다.",
} as const;
</script>

<template>
  <section class="surface-card form-stack footprint-analysis-status" aria-labelledby="footprint-status-title">
    <h2 id="footprint-status-title">발도장 분석 상태</h2>
    <UiNotice v-if="parsed && !parsed.success" tone="danger" title="분석 결과를 확인할 수 없습니다">결과 형식이 올바르지 않아 표시하지 않았습니다.</UiNotice>
    <template v-else>
      <UiNotice v-if="value?.provenance.kind === 'MOCK'" tone="warning" title="합성 mock 분석 · 실제 측정 아님">업무 흐름 확인을 위한 합성 결과입니다. 실제 이미지 관찰·측정이나 임상 판정을 수행하지 않았습니다.</UiNotice>
      <UiStatusBadge :label="labels[value?.status ?? 'NOT_CONFIGURED']" :tone="value?.status === 'FAILED' || value?.status === 'OUTCOME_UNKNOWN' ? 'warning' : 'neutral'" />
      <p v-if="!value">분석 공급자가 연결되지 않았습니다. 측정값이 없습니다. 사진 등록과 품질 확인은 사진·발도장 단계에서 계속할 수 있습니다.</p>
      <p v-else-if="value.error">{{ messages[value.error.code] }}</p>
      <template v-if="value">
        <UiNotice v-if="currentness === 'STALE'" tone="warning" title="오래된 입력">이 결과를 최신 결과로 확정할 수 없습니다.</UiNotice>
        <p v-else-if="currentness === null" class="field-help">최신 입력과 비교하기 전입니다. 확정에 사용할 수 없습니다.</p>
        <dl v-if="value.feet" class="detail-grid"><div v-for="(foot, side) in value.feet" :key="side"><dt>{{ side === 'LEFT' ? '왼쪽' : '오른쪽' }}</dt><dd>{{ footLabels[foot.status] }}</dd></div></dl>
        <p class="field-help">처리 완료는 모든 측정값을 얻었다는 뜻이 아닙니다. 임상 판정 기준은 아직 구성되지 않았습니다.</p>
      </template>
    </template>
  </section>
</template>
