<script setup lang="ts">
import { computed } from "vue";
import { effectiveOptions, toggleOption, type AnswerValue, type QuestionnaireAnswers, type QuestionnaireDefinition, type QuestionnaireField } from "@outfoot/questionnaire-definitions";

const props = defineProps<{ field: QuestionnaireField; definition: QuestionnaireDefinition; answers: QuestionnaireAnswers; value?: AnswerValue; prefix: string; disabled?: boolean; error?: string }>();
const emit = defineEmits<{ change: [value: AnswerValue | undefined] }>();
const id = computed(() => `${props.prefix}-${props.field.id}`);
const options = computed(() => effectiveOptions(props.definition, props.field, props.answers));
const selected = (value: string) => Array.isArray(props.value) && props.value.includes(value);
function toggle(value: string): void { emit("change", toggleOption(props.field, Array.isArray(props.value) ? props.value : [], value)); }
function changeNumber(event: Event): void {
  const raw = (event.target as HTMLInputElement).value;
  emit("change", raw === "" ? undefined : Number(raw));
}
</script>

<template>
  <div class="form-stack work-field stacked-label" :data-field="field.id">
    <label :id="`${id}-label`" :for="field.kind === 'multiple' || field.kind === 'concernTypes' ? undefined : id">{{ field.label }} <span class="field-code">{{ field.id }}</span><span v-if="field.required" class="required-mark">필수</span></label>
    <textarea v-if="field.kind === 'text'" :id="id" :value="String(value ?? '')" :maxlength="field.maxLength" :disabled="disabled" :aria-invalid="!!error" :aria-describedby="error ? `${id}-error` : undefined" @input="emit('change', ($event.target as HTMLTextAreaElement).value)" />
    <select v-else-if="field.kind === 'single' || field.kind === 'score'" :id="id" :value="value ?? ''" :disabled="disabled" :aria-invalid="!!error" :aria-describedby="error ? `${id}-error` : undefined" @change="field.kind === 'score' ? changeNumber($event) : emit('change', ($event.target as HTMLSelectElement).value)">
      <option value="">선택하지 않음</option>
      <template v-if="field.kind === 'score'"><option v-for="score in 11" :key="score - 1" :value="score - 1">{{ score - 1 }}</option></template>
      <template v-else><option v-for="option in options" :key="option.value" :value="option.value">{{ option.label }}</option></template>
    </select>
    <input v-else-if="field.kind === 'integer'" :id="id" type="number" :min="field.min" :max="field.max" step="1" :value="value ?? ''" :disabled="disabled" :aria-invalid="!!error" :aria-describedby="error ? `${id}-error` : undefined" @input="changeNumber">
    <input v-else-if="field.kind === 'toggle'" :id="id" type="checkbox" :checked="value === true" :disabled="disabled" @change="emit('change', ($event.target as HTMLInputElement).checked)">
    <div v-else class="choice-grid" role="group" :tabindex="error ? -1 : undefined" :aria-invalid="!!error" :aria-labelledby="`${id}-label`" :aria-describedby="error ? `${id}-error` : undefined">
      <label v-for="option in options" :key="option.value" class="checkbox-row"><input type="checkbox" :value="option.value" :checked="selected(option.value)" :disabled="disabled" @change="toggle(option.value)"> {{ option.label }}</label>
    </div>
    <p v-if="error" :id="`${id}-error`" class="field-error">{{ error }}</p>
  </div>
</template>

<style scoped>
.work-field { gap: 0.45rem; min-width: 0; }
.work-field label { overflow-wrap: anywhere; }
</style>
