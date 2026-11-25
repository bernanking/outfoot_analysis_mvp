<script setup lang="ts">
import type { CountryCode } from "libphonenumber-js/min";
import UiSelect from "../ui/UiSelect.vue";
import PatientAddressFields from "./PatientAddressFields.vue";
import { callingCodeOptions } from "./patientCountry";
import type { PatientAddressDraft } from "./patientAddressDraft";
import { sexOptions } from "./patientFormat";
import type { PatientDraft } from "./patientDraft";

// 환자 기본정보 입력 칸(등록·수정 공통). 필수·선택 구분과 성별 값은 확정 전 제안입니다(전화번호 필수: P33, 성별: O03 전).
const props = defineProps<{
  idPrefix: string;
  errors: Readonly<Record<string, string>>;
  disabled?: boolean;
}>();

const draft = defineModel<PatientDraft>({ required: true });
const phoneCountry = defineModel<CountryCode>("phoneCountry", { required: true });
const address = defineModel<PatientAddressDraft>("address", { required: true });
const id = (name: string) => `${props.idPrefix}-${name}`;
const describedBy = (name: string) => (props.errors[name] ? id(`${name}-error`) : undefined);
const profileSexOptions = sexOptions.filter(option => option.value === "FEMALE" || option.value === "MALE");
</script>

<template>
  <div class="form-stack patient-form--registration">
    <div class="field-grid registration-fields">
      <label :for="id('name')"><span class="label-row">이름<span class="required-mark">필수</span></span>
        <input :id="id('name')" v-model="draft.name" required autocomplete="off" maxlength="60" :disabled="disabled" :aria-invalid="Boolean(errors.name)" :aria-describedby="describedBy('name')">
        <span v-if="errors.name" :id="id('name-error')" class="field-error">{{ errors.name }}</span>
      </label>
      <div class="stacked-label">
        <label :for="id('phone')" class="label-row">전화번호<span class="required-mark">필수</span></label>
        <div class="registration-phone" :class="{ 'registration-phone--with-action': $slots.phoneAction }">
          <UiSelect :id="id('calling-code')" v-model="phoneCountry" class="registration-calling-code" aria-label="국가번호" filter-placeholder="국가 검색" :options="callingCodeOptions" :disabled="disabled" />
          <input :id="id('phone')" v-model="draft.phone" required inputmode="tel" autocomplete="off" maxlength="40" placeholder="01012345678" :disabled="disabled" :aria-invalid="Boolean(errors.phone)" :aria-describedby="describedBy('phone')">
          <slot name="phoneAction" />
        </div>
        <span v-if="errors.phone" :id="id('phone-error')" class="field-error">{{ errors.phone }}</span>
        <slot name="phoneCheck" />
      </div>
      <PatientAddressFields v-model:residence="address.residence" v-model:domestic="address.domestic" v-model:overseas="address.overseas" :id-prefix="idPrefix" :disabled="disabled" :error="errors.address" />
      <fieldset :id="id('sex')" class="choice-fieldset" :disabled="disabled" :aria-invalid="Boolean(errors.sex)" :aria-describedby="describedBy('sex')">
        <legend class="label-row">성별<span class="required-mark required-mark--optional">선택</span></legend>
        <div class="segmented">
          <label v-for="option in profileSexOptions" :key="option.value" class="checkbox-row">
            <input type="checkbox" :value="option.value" :checked="draft.sex === option.value" @change="draft.sex = ($event.target as HTMLInputElement).checked ? option.value : ''">
            {{ option.label }}
          </label>
        </div>
        <p v-if="errors.sex" :id="id('sex-error')" class="field-error">{{ errors.sex }}</p>
      </fieldset>
    </div>
    <label class="stacked-label" :for="id('birth-year')">
      <span class="label-row">출생연도<span class="required-mark required-mark--optional">선택</span></span>
      <input :id="id('birth-year')" v-model="draft.birthYear" inputmode="numeric" maxlength="4" placeholder="예: 1984" :disabled="disabled" :aria-invalid="Boolean(errors.birthYear)" :aria-describedby="describedBy('birthYear')">
      <span v-if="errors.birthYear" :id="id('birthYear-error')" class="field-error">{{ errors.birthYear }}</span>
    </label>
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
.registration-calling-code :deep(.p-select-label) { white-space: nowrap; }
.registration-phone--with-action {
  grid-template-columns: clamp(5.5rem, 19%, 6rem) minmax(0, 1fr) max-content;
  gap: clamp(var(--space-1), 1.5vw, var(--space-2));
}
@media (width < 400px) {
  .registration-phone--with-action > input { padding-inline: var(--space-2); }
}
</style>
