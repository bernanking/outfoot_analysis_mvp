<script setup lang="ts">
import type { CountryCode } from "libphonenumber-js/min";
import UiSelect from "../ui/UiSelect.vue";
import { overseasCountryOptions } from "./patientCountry";

defineProps<{ disabled?: boolean; error?: string }>();
const residence = defineModel<"DOMESTIC" | "OVERSEAS">("residence", { required: true });
const domestic = defineModel<{ postalCode: string; addressLine1: string; addressLine2: string }>("domestic", { required: true });
const overseas = defineModel<{ country: CountryCode | ""; postalCode: string; addressLine1: string; addressLine2: string; city: string; region: string }>("overseas", { required: true });
</script>

<template>
  <fieldset class="choice-fieldset" :disabled="disabled" :aria-describedby="error ? 'register-address-error' : undefined">
    <legend class="label-row">주소<span class="required-mark required-mark--optional">선택</span></legend>
    <div class="segmented">
      <label class="checkbox-row"><input v-model="residence" type="radio" name="register-residence" value="DOMESTIC"> 국내</label>
      <label class="checkbox-row"><input v-model="residence" type="radio" name="register-residence" value="OVERSEAS"> 해외</label>
    </div>
    <template v-if="residence === 'DOMESTIC'">
      <label class="stacked-label">우편번호
        <input v-model="domestic.postalCode" type="text" inputmode="numeric" maxlength="5">
      </label>
      <label class="stacked-label">기본주소
        <input v-model="domestic.addressLine1" type="text" maxlength="160">
      </label>
      <label class="stacked-label">상세주소
        <input v-model="domestic.addressLine2" type="text" maxlength="160">
      </label>
    </template>
    <template v-else>
      <UiSelect id="register-address-country" v-model="overseas.country" label="국가" placeholder="국가 선택" :options="overseasCountryOptions" :disabled="disabled" />
      <label class="stacked-label">도로명·번지
        <input v-model="overseas.addressLine1" type="text" maxlength="160">
      </label>
      <label class="stacked-label">건물·호수
        <input v-model="overseas.addressLine2" type="text" maxlength="160">
      </label>
      <label class="stacked-label">도시
        <input v-model="overseas.city" type="text" maxlength="160">
      </label>
      <label class="stacked-label">주·광역지역
        <input v-model="overseas.region" type="text" maxlength="160">
      </label>
      <label class="stacked-label">우편번호
        <input v-model="overseas.postalCode" type="text" maxlength="20">
      </label>
    </template>
    <p v-if="error" id="register-address-error" class="field-error" role="alert">{{ error }}</p>
  </fieldset>
</template>
