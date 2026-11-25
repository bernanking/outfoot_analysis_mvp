<script setup lang="ts">
import type { PatientSummary } from "@outfoot/contracts";
import { RouterLink } from "vue-router";
import { ageText, formatDate, phoneText, sexLabel } from "./patientFormat";

// 같은 전화번호(정규화 기준) 후보 안내(AT-02). 자동으로 합치거나 기존 환자를 바꾸지 않고, 사용자가 기존 환자를 열거나
// "다른 사람"임을 확인한 뒤에만 저장을 다시 보냅니다. 후보 전화번호는 마스킹만 받습니다.
const props = defineProps<{ candidates: readonly PatientSummary[]; total: number | null; disabled?: boolean; actionLabel: string }>();
/** 후보 전체가 보여 준 후보보다 많으면 모두 확인할 수 없으므로 "다른 사람" 확인을 받지 않습니다(서버도 저장하지 않음). */
const overLimit = () => props.total === null || props.total > props.candidates.length;
const acknowledged = defineModel<boolean>("acknowledged", { required: true });
</script>

<template>
  <section class="surface-card form-stack" aria-labelledby="duplicate-title">
    <h2 id="duplicate-title">같은 전화번호로 등록된 고객이 있습니다</h2>
    <p class="muted">같은 사람이면 새로 {{ actionLabel }}하지 말고 기존 고객을 열어 주세요. 가족이 번호를 함께 쓰는 등 다른 사람이면 확인한 뒤 계속합니다. 기존 고객 정보는 바뀌지 않습니다.</p>
    <p v-if="overLimit()" class="field-error" role="alert">같은 번호로 등록된 고객이 {{ total === null ? `${candidates.length}명을 넘어` : `${total}명이라` }} 이 화면에서 모두 확인할 수 없어 {{ actionLabel }}할 수 없습니다(최근 {{ candidates.length }}명만 표시). 같은 사람이 있는지 아래에서 확인하고, 계속해야 하면 운영 담당자에게 문의해 주세요.</p>
    <ul class="candidate-list" aria-label="중복 후보 고객">
      <li v-for="candidate in candidates" :key="candidate.id" class="candidate-row">
        <div>
          <strong>{{ candidate.name }}</strong>
          <p class="muted">
            {{ phoneText(candidate.phone) }} · {{ sexLabel(candidate.sex) }} · {{ ageText(candidate) }} · 등록 {{ formatDate(candidate.createdAt) }}
            · {{ candidate.consultationCount > 0 ? `상담 ${candidate.consultationCount}회${candidate.lastConsultationAt ? `, 최근 ${formatDate(candidate.lastConsultationAt)}` : ''}` : '상담 이력 없음' }}
          </p>
        </div>
        <RouterLink class="secondary-link" :to="`/patients/${candidate.id}/edit`">기존 고객 열기</RouterLink>
      </li>
    </ul>
    <label v-if="!overLimit()" class="checkbox-row"><input v-model="acknowledged" type="checkbox" :disabled="disabled"> 위 고객 {{ total }}명과 다른 사람이 맞습니다. 중복이 아님을 확인하고 {{ actionLabel }}을 계속합니다.</label>
  </section>
</template>

<style scoped>
.candidate-list { display: grid; gap: var(--space-2); margin: 0; padding: 0; list-style: none; }
</style>
