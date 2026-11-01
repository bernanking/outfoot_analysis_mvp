<script setup lang="ts">
import type { FinalReportContent } from "@outfoot/contracts";
// 고객 안내 값만 받습니다. 내부 메모/AI/원답을 받거나 인쇄 DTO를 만드는 부품이 아닙니다.
defineProps<{ customer: FinalReportContent["customer"] }>();
</script>
<template>
  <div class="form-stack customer-content">
    <h4>현재 상태 요약</h4><p>{{ customer.summary || '미입력' }}</p>
    <template v-if="customer.direction"><h4>관리 방향</h4><p>{{ customer.direction }}</p></template>
    <h4>고객 주의 안내</h4><p>{{ customer.precautions || '미입력' }}</p>
    <h4>추후 확인</h4><p>{{ customer.followUpDate ?? (customer.followUpReason || '날짜 또는 미정 사유 미입력') }}</p>
  </div>
</template>
<style scoped>
.customer-content p { white-space: pre-wrap; overflow-wrap: anywhere; }
</style>
