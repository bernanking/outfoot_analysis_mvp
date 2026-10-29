<!-- UiEnvironmentBanner.vue — 검수 환경에서만 화면 맨 위에 띠 하나를 둡니다(설계 9절). 운영 환경에는 표시하지 않습니다. -->
<script setup lang="ts">
import { isSyntheticEnvironment } from "../../app/environment";
const shown = isSyntheticEnvironment();
</script>
<template>
  <div v-if="shown" class="environment-banner" role="note">합성 데이터 검수 환경 · 실제 환자 정보를 입력하지 마세요</div>
</template>
