<script setup lang="ts">
import UiSelect from "../ui/UiSelect.vue";
import { sexOptions } from "./patientFormat";
import type { PatientDraft } from "./patientDraft";

// 환자 기본정보 입력 칸(등록·수정 공통). 필수·선택 구분과 성별 값은 확정 전 제안입니다(전화번호 필수: P33, 성별: O03 전).
const props = withDefaults(defineProps<{
  idPrefix: string;
  errors: Readonly<Record<string, string>>;
  disabled?: boolean;
  registration?: boolean;
  phonePlaceholder?: string;
  ageLabel?: string;
  ageHelp?: string;
}>(), { ageLabel: "등록 시 나이", ageHelp: "" });
const draft = defineModel<PatientDraft>({ required: true });
const id = (name: string) => `${props.idPrefix}-${name}`;
const describedBy = (name: string) => (props.errors[name] ? id(`${name}-error`) : undefined);
const sexSelectOptions: ReadonlyArray<{ value: PatientDraft["sex"]; label: string }> = [
  { value: "", label: "선택 안 함(미입력)" },
  ...sexOptions,
];
const registrationSexOptions = sexOptions.filter(option => option.value === "FEMALE" || option.value === "MALE");
</script>

<template>
  <div class="form-stack" :class="{ 'patient-form--registration': registration }">
    <div class="field-grid" :class="registration ? 'registration-fields' : 'field-grid--short'">
      <label :for="id('name')"><span class="label-row">이름<span class="required-mark">필수</span></span>
        <input :id="id('name')" v-model="draft.name" required autocomplete="off" maxlength="60" :disabled="disabled" :aria-invalid="Boolean(errors.name)" :aria-describedby="describedBy('name')">
        <span v-if="errors.name" :id="id('name-error')" class="field-error">{{ errors.name }}</span>
      </label>
      <div class="stacked-label">
        <label :for="id('phone')" class="label-row">전화번호<span class="required-mark">필수</span></label>
        <div :class="{ 'registration-phone': registration }">
          <slot name="calling-code" />
          <input :id="id('phone')" v-model="draft.phone" required inputmode="tel" autocomplete="off" maxlength="40" :disabled="disabled" :aria-invalid="Boolean(errors.phone)" :placeholder="phonePlaceholder" :aria-describedby="describedBy('phone') ?? (registration ? undefined : id('phone-help'))">
        </div>
        <span v-if="errors.phone" :id="id('phone-error')" class="field-error">{{ errors.phone }}</span>
        <span v-else-if="!registration" :id="id('phone-help')" class="field-help">해외 번호는 +와 국가번호를 포함해 입력해 주세요.</span>
      </div>
      <slot name="address" />
      <fieldset v-if="registration" :id="id('sex')" class="choice-fieldset" :disabled="disabled" :aria-invalid="Boolean(errors.sex)" :aria-describedby="describedBy('sex')">
        <legend class="label-row">성별<span class="required-mark required-mark--optional">선택</span></legend>
        <div class="segmented">
          <label v-for="option in registrationSexOptions" :key="option.value" class="checkbox-row">
            <input type="checkbox" :value="option.value" :checked="draft.sex === option.value" @change="draft.sex = ($event.target as HTMLInputElement).checked ? option.value : ''">
            {{ option.label }}
          </label>
        </div>
        <p v-if="errors.sex" :id="id('sex-error')" class="field-error">{{ errors.sex }}</p>
      </fieldset>
      <div v-else class="stacked-label">
        <UiSelect
          :id="id('sex')"
          v-model="draft.sex"
          :options="sexSelectOptions"
          :disabled="disabled"
          :invalid="Boolean(errors.sex)"
          :described-by="describedBy('sex')"
        >
          <template #label><span class="label-row">성별<span class="required-mark required-mark--optional">선택</span></span></template>
        </UiSelect>
        <span v-if="errors.sex" :id="id('sex-error')" class="field-error">{{ errors.sex }}</span>
      </div>
    </div>
    <fieldset class="choice-fieldset" :disabled="disabled">
      <legend v-if="!registration">나이 정보 <span class="required-mark required-mark--optional">선택</span></legend>
      <div v-if="!registration" class="segmented">
        <label class="checkbox-row"><input v-model="draft.ageMode" type="radio" :name="id('age-mode')" value="BIRTH_YEAR"> 출생연도로 입력</label>
        <label class="checkbox-row"><input v-model="draft.ageMode" type="radio" :name="id('age-mode')" value="AGE"> {{ ageLabel }}로 입력</label>
      </div>
      <label v-if="registration || draft.ageMode === 'BIRTH_YEAR'" class="stacked-label" :class="{ 'field-short': !registration }" :for="id('birth-year')">
        <span class="label-row">출생연도<span v-if="registration" class="required-mark required-mark--optional">선택</span></span>
        <input :id="id('birth-year')" v-model="draft.birthYear" inputmode="numeric" maxlength="4" placeholder="예: 1984" :aria-invalid="Boolean(errors.birthYear)" :aria-describedby="describedBy('birthYear')">
        <span v-if="errors.birthYear" :id="id('birthYear-error')" class="field-error">{{ errors.birthYear }}</span>
      </label>
      <label v-else class="stacked-label field-short" :for="id('age')">{{ ageLabel }}
        <input :id="id('age')" v-model="draft.age" inputmode="numeric" maxlength="3" placeholder="예: 42" :aria-invalid="Boolean(errors.ageAtRegistration)" :aria-describedby="describedBy('ageAtRegistration') ?? id('age-help')">
        <span v-if="errors.ageAtRegistration" :id="id('ageAtRegistration-error')" class="field-error">{{ errors.ageAtRegistration }}</span>
        <span v-else :id="id('age-help')" class="field-help">{{ ageHelp }}</span>
      </label>
      <p v-if="!registration" class="field-help">출생연도와 나이 중 고른 방식 하나만 저장합니다.</p>
    </fieldset>
  </div>
</template>

<style scoped>
.patient-form--registration { max-width: 32rem; }
.registration-fields { grid-template-columns: minmax(0, 1fr); }
.registration-phone {
  display: grid;
  grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.1fr);
  align-items: end;
  gap: var(--space-2);
}
.registration-phone > input { min-width: 0; }
</style>
