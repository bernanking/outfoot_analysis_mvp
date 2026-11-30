<script setup lang="ts">
import { computed } from "vue";
import { effectiveOptions, toggleOption, type AnswerValue, type QuestionnaireAnswers, type QuestionnaireDefinition, type QuestionnaireField } from "@outfoot/questionnaire-definitions";
import UiSelect from "../ui/UiSelect.vue";
import UiScoreSelect from "../ui/UiScoreSelect.vue";
import UiChoiceGroup from "../ui/UiChoiceGroup.vue";
import UiToeSelect from "../ui/UiToeSelect.vue";

const props = defineProps<{ field: QuestionnaireField; definition: QuestionnaireDefinition; answers: QuestionnaireAnswers; value?: AnswerValue; prefix: string; hideTextLabel?: boolean; disabled?: boolean; error?: string }>();
const emit = defineEmits<{ change: [value: AnswerValue | undefined] }>();
const id = computed(() => `${props.prefix}-${props.field.id}`);
const options = computed(() => effectiveOptions(props.definition, props.field, props.answers));
const singleOptions = computed(() => [{ value: "", label: props.field.required ? "하나를 선택해 주세요" : "선택하지 않음" }, ...options.value]);
const toeGroup = computed(() => props.field.kind === "multiple" && !props.field.optionsFrom && options.value.length === 10 && options.value.every(option => /^[LR][1-5]$/.test(option.value)));
const choiceGroup = computed(() => props.field.kind === "single" && !props.field.optionsFrom && options.value.length <= 6);
const selected = (value: string) => Array.isArray(props.value) && props.value.includes(value);
function toggle(value: string): void { emit("change", toggleOption(props.field, Array.isArray(props.value) ? props.value : [], value)); }
function changeNumber(event: Event): void {
  const raw = (event.target as HTMLInputElement).value;
  emit("change", raw === "" ? undefined : Number(raw));
}
</script>

<template>
  <div class="form-stack work-field stacked-label" :data-field="field.id">
    <UiScoreSelect v-if="field.kind === 'score'" :id="id" :model-value="typeof value === 'number' ? value : undefined" :legend="field.label" :required="field.required" :disabled="disabled" :error="error" min-label="불편 없음" max-label="가장 심함" @update:model-value="emit('change', $event)" />
    <UiToeSelect v-else-if="toeGroup" :id="id" :model-value="Array.isArray(value) ? value : []" :legend="field.label" :required="field.required" :disabled="disabled" :error="error" @update:model-value="emit('change', $event)" />
    <UiChoiceGroup v-else-if="choiceGroup" :id="id" :model-value="typeof value === 'string' ? value : undefined" :options="[...options]" :legend="field.label" :required="field.required" :disabled="disabled" :error="error" @update:model-value="emit('change', $event)" />
    <template v-else>
      <span v-if="hideTextLabel && field.required" class="required-mark">필수</span>
      <component :is="field.kind === 'single' ? 'span' : 'label'" v-if="!hideTextLabel" :id="`${id}-label`" :for="field.kind === 'single' || field.kind === 'multiple' || field.kind === 'concernTypes' ? undefined : id">{{ field.label }} <span v-if="field.required" class="required-mark">필수</span></component>
      <textarea v-if="field.kind === 'text'" :id="id" :aria-label="hideTextLabel ? field.label : undefined" :aria-required="field.required || undefined" :value="String(value ?? '')" :maxlength="field.maxLength" :disabled="disabled" :aria-invalid="!!error" :aria-describedby="error ? `${id}-error` : undefined" @input="emit('change', ($event.target as HTMLTextAreaElement).value)" />
      <UiSelect v-else-if="field.kind === 'single'" :id="id" :model-value="typeof value === 'string' ? value : ''" :options="singleOptions" :disabled="disabled" :invalid="!!error" :required="field.required" :labelled-by="`${id}-label`" :described-by="error ? `${id}-error` : undefined" @change="emit('change', $event)" />
      <input v-else-if="field.kind === 'integer'" :id="id" type="number" :min="field.min" :max="field.max" step="1" :value="value ?? ''" :disabled="disabled" :aria-invalid="!!error" :aria-describedby="error ? `${id}-error` : undefined" @input="changeNumber">
      <input v-else-if="field.kind === 'toggle'" :id="id" type="checkbox" :checked="value === true" :disabled="disabled" :aria-invalid="!!error" :aria-describedby="error ? `${id}-error` : undefined" @change="emit('change', ($event.target as HTMLInputElement).checked)">
      <div v-else :id="id" class="choice-grid" role="group" tabindex="-1" :aria-invalid="!!error" :aria-labelledby="`${id}-label`" :aria-describedby="error ? `${id}-error` : undefined">
        <label v-for="option in options" :key="option.value" class="checkbox-row"><input type="checkbox" :value="option.value" :checked="selected(option.value)" :disabled="disabled" @change="toggle(option.value)"> {{ option.label }}</label>
      </div>
      <p v-if="error" :id="`${id}-error`" class="field-error">{{ error }}</p>
    </template>
  </div>
</template>

<style scoped>
.work-field { gap: 0.45rem; min-width: 0; }
.work-field label, .work-field > span { overflow-wrap: anywhere; }
</style>
