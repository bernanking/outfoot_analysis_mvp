<!-- UiToeSelect.vue — 복수 선택만(단일 대표 발톱은 optionsFrom 문항이라 기존 select 유지) -->
<script setup lang="ts">
import { computed, useId } from "vue";
const props = defineProps<{ modelValue: string[]; legend: string; required?: boolean; showOptional?: boolean; help?: string; error?: string; disabled?: boolean; id?: string; code?: string }>();
const emit = defineEmits<{ "update:modelValue": [value: string[]] }>();
const generated = useId();
const groupId = computed(() => props.id ?? generated);
const toes = ["엄지", "둘째", "셋째", "넷째", "새끼"];
const sides = [{ code: "L", label: "왼발" }, { code: "R", label: "오른발" }];
function toggle(value: string, checked: boolean): void {
  emit("update:modelValue", checked ? [...props.modelValue, value] : props.modelValue.filter((item) => item !== value));
}
</script>
<template>
  <fieldset :id="groupId" class="choice-fieldset" tabindex="-1" :aria-invalid="error ? 'true' : undefined" :aria-describedby="[help ? `${groupId}-help` : '', error ? `${groupId}-error` : ''].filter(Boolean).join(' ') || undefined">
    <legend :id="`${groupId}-label`" class="label-row">{{ legend }}<span v-if="code" class="field-code">{{ code }}</span><span v-if="required" class="required-mark">필수</span><span v-else-if="showOptional" class="required-mark required-mark--optional">선택</span></legend>
    <p v-if="help" :id="`${groupId}-help`" class="field-help">{{ help }}</p>
    <div class="toe-select">
      <fieldset v-for="side in sides" :key="side.code" class="toe-side">
        <legend>{{ side.label }}</legend>
        <label v-for="(toe, index) in toes" :key="toe" class="checkbox-row">
          <input type="checkbox" :value="`${side.code}${index + 1}`" :checked="modelValue.includes(`${side.code}${index + 1}`)" :disabled="disabled" @change="toggle(`${side.code}${index + 1}`, ($event.target as HTMLInputElement).checked)">
          {{ toe }}
        </label>
      </fieldset>
    </div>
    <p v-if="error" :id="`${groupId}-error`" class="field-error">{{ error }}</p>
  </fieldset>
</template>
