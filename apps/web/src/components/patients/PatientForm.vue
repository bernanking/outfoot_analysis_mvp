<script setup lang="ts">
import { sexOptions } from "./patientFormat";
import type { PatientDraft } from "./patientDraft";

// 환자 기본정보 입력 칸(등록·수정 공통). 필수·선택 구분과 성별 값은 확정 전 제안입니다(전화번호 필수: P33, 성별: O03 전).
const props = defineProps<{
  idPrefix: string;
  errors: Readonly<Record<string, string>>;
  disabled?: boolean;
  /** 나이 입력 문구: 등록은 "현재 나이(등록 시점 나이로 저장)", 수정은 "등록 시 나이". */
  ageLabel: string;
  ageHelp: string;
}>();
const draft = defineModel<PatientDraft>({ required: true });
const id = (name: string) => `${props.idPrefix}-${name}`;
const describedBy = (name: string) => (props.errors[name] ? id(`${name}-error`) : undefined);
</script>

<template>
  <div class="form-stack">
    <div class="field-grid field-grid--short">
      <label :for="id('name')"><span class="label-row">이름<span class="required-mark">필수</span></span>
        <input :id="id('name')" v-model="draft.name" required autocomplete="off" maxlength="60" :disabled="disabled" :aria-invalid="Boolean(errors.name)" :aria-describedby="describedBy('name')" placeholder="합성 이름만 입력">
        <span v-if="errors.name" :id="id('name-error')" class="field-error">{{ errors.name }}</span>
      </label>
      <label :for="id('phone')"><span class="label-row">전화번호<span class="required-mark">필수</span></span>
        <input :id="id('phone')" v-model="draft.phone" required inputmode="tel" autocomplete="off" maxlength="40" :disabled="disabled" :aria-invalid="Boolean(errors.phone)" :aria-describedby="describedBy('phone') ?? id('phone-help')" placeholder="010-0000-0000">
        <span v-if="errors.phone" :id="id('phone-error')" class="field-error">{{ errors.phone }}</span>
        <span v-else :id="id('phone-help')" class="field-help">국내 번호만 받습니다. 같은 번호로 등록된 환자가 있으면 저장 전에 알려 드립니다.</span>
      </label>
      <label :for="id('sex')"><span class="label-row">성별<span class="required-mark required-mark--optional">선택</span></span>
        <select :id="id('sex')" v-model="draft.sex" :disabled="disabled" :aria-invalid="Boolean(errors.sex)" :aria-describedby="describedBy('sex')">
          <option value="">선택 안 함(미입력)</option>
          <option v-for="option in sexOptions" :key="option.value" :value="option.value">{{ option.label }}</option>
        </select>
        <span v-if="errors.sex" :id="id('sex-error')" class="field-error">{{ errors.sex }}</span>
      </label>
    </div>
    <fieldset class="choice-fieldset" :disabled="disabled">
      <legend>나이 정보 <span class="required-mark required-mark--optional">선택</span></legend>
      <div class="segmented">
        <label class="checkbox-row"><input v-model="draft.ageMode" type="radio" :name="id('age-mode')" value="BIRTH_YEAR"> 출생연도로 입력</label>
        <label class="checkbox-row"><input v-model="draft.ageMode" type="radio" :name="id('age-mode')" value="AGE"> {{ ageLabel }}로 입력</label>
      </div>
      <label v-if="draft.ageMode === 'BIRTH_YEAR'" class="stacked-label field-short" :for="id('birth-year')">출생연도
        <input :id="id('birth-year')" v-model="draft.birthYear" inputmode="numeric" maxlength="4" placeholder="예: 1984" :aria-invalid="Boolean(errors.birthYear)" :aria-describedby="describedBy('birthYear')">
        <span v-if="errors.birthYear" :id="id('birthYear-error')" class="field-error">{{ errors.birthYear }}</span>
      </label>
      <label v-else class="stacked-label field-short" :for="id('age')">{{ ageLabel }}
        <input :id="id('age')" v-model="draft.age" inputmode="numeric" maxlength="3" placeholder="예: 42" :aria-invalid="Boolean(errors.ageAtRegistration)" :aria-describedby="describedBy('ageAtRegistration') ?? id('age-help')">
        <span v-if="errors.ageAtRegistration" :id="id('ageAtRegistration-error')" class="field-error">{{ errors.ageAtRegistration }}</span>
        <span v-else :id="id('age-help')" class="field-help">{{ ageHelp }}</span>
      </label>
      <p class="field-help">출생연도와 나이 중 고른 방식 하나만 저장합니다.</p>
    </fieldset>
  </div>
</template>
