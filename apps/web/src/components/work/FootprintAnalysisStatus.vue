<script setup lang="ts">
import { computed } from "vue";
import { footprintAnalysisResultSchema } from "@outfoot/contracts";
import UiNotice from "../ui/UiNotice.vue";
import UiStatusBadge from "../ui/UiStatusBadge.vue";
import { jobStateLabel } from "./analysisPresentation";

// T10 결과 계약의 표시를 담당합니다. T10A는 검증된 서버 작업 결과만 전달합니다.
const props = withDefaults(defineProps<{ result?: unknown; currentness?: "CURRENT" | "STALE" | null }>(), { result: undefined, currentness: null });
const parsed = computed(() => props.result == null ? null : footprintAnalysisResultSchema.safeParse(props.result));
const value = computed(() => parsed.value?.success ? parsed.value.data : null);
const footLabels = { SUCCEEDED: "처리 완료", NOT_PROVIDED: "미제공", NOT_MEASURABLE: "측정불가" } as const;
const measurementNames = { footLengthMm: "발길이", footWidthMm: "발너비", contactAreaMm2: "접촉 면적" } as const;
const measurementStates = { NOT_PROVIDED: "미제공", NOT_MEASURABLE: "측정 불가", NOT_APPLICABLE: "해당 없음" } as const;
const reasons: Record<string, string> = { QUALITY_UNUSABLE: "이미지 품질 부족", QUALITY_REVIEW_REQUIRED: "이미지 확인 필요", CAPTURE_UNAVAILABLE: "촬영 불가" };
const messages = {
  INPUT_INCOMPLETE: "분석 입력이 부족합니다. 파일 제공 상태와 품질 확인 내용을 확인해 주세요.",
  PROVIDER_FAILED: "분석을 완료하지 못했습니다. 정상 결과가 생성되지 않았습니다.",
  PROVIDER_OUTPUT_INVALID: "분석 결과의 형식이나 근거를 확인하지 못했습니다.",
  PROVIDER_NOT_CONFIGURED: "분석 공급자가 연결되지 않았습니다. 측정값이 없습니다.",
  OUTCOME_UNKNOWN: "실행 결과를 확인하지 못했습니다. 자동으로 다시 실행하지 않습니다.",
} as const;
</script>

<template>
  <div class="form-stack footprint-analysis-status">
    <UiNotice v-if="parsed && !parsed.success" tone="danger" title="분석 결과를 확인할 수 없습니다">결과 형식이 올바르지 않아 표시하지 않았습니다.</UiNotice>
    <template v-else>
      <UiNotice v-if="value?.provenance.kind === 'MOCK'" tone="warning" title="합성 mock 분석 · 실제 측정 아님" />
      <UiStatusBadge v-bind="jobStateLabel(value?.status ?? 'NOT_CONFIGURED', currentness, true)" />
      <p v-if="!value">분석 공급자가 연결되지 않았습니다. 측정값이 없습니다.</p>
      <p v-else-if="value.error">{{ messages[value.error.code] }}</p>
      <template v-if="value">
        <UiNotice v-if="currentness === 'STALE'" tone="warning" title="오래된 입력">이 결과를 최신 결과로 확정할 수 없습니다.</UiNotice>
        <p v-else-if="currentness === null" class="field-help">최신 입력과 비교하기 전입니다. 확정에 사용할 수 없습니다.</p>
        <dl v-if="value.feet" class="footprint-result-grid">
          <div v-for="side in (['LEFT', 'RIGHT'] as const)" :key="side">
            <dt>{{ side === 'LEFT' ? '왼발' : '오른발' }}</dt>
            <dd>{{ footLabels[value.feet[side].status] }}</dd>
            <dd v-if="value.feet[side].status === 'NOT_MEASURABLE' && value.feet[side].reason">{{ reasons[value.feet[side].reason!] ?? value.feet[side].reason }}</dd>
            <dd v-for="(metric, name) in value.feet[side].measurements" :key="name">
              {{ measurementNames[name] }} · <template v-if="metric.value !== null">{{ metric.value }} {{ metric.unit === 'mm2' ? 'mm²' : 'mm' }}{{ metric.status === 'ESTIMATED' ? ' (추정)' : '' }}</template>
              <template v-else>{{ measurementStates[metric.status] }}</template>
            </dd>
            <dd v-for="(item, i) in value.feet[side].observations" :key="i">{{ item.text }}</dd>
          </div>
        </dl>
      </template>
    </template>
  </div>
</template>
