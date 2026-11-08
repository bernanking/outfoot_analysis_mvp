<script setup lang="ts">
import { computed, useId } from "vue";
const props = withDefaults(defineProps<{ modelValue: number | undefined; legend: string; min?: number; max?: number; minLabel?: string; maxLabel?: string; required?: boolean; showOptional?: boolean; help?: string; error?: string; disabled?: boolean; id?: string; code?: string; clearable?: boolean }>(), { min: 0, max: 10, minLabel: undefined, maxLabel: undefined, help: undefined, error: undefined, id: undefined, code: undefined });
const emit = defineEmits<{ "update:modelValue": [value: number | undefined] }>();
const generated = useId();
const groupId = computed(() => props.id ?? generated);
const scores = Array.from({ length: props.max - props.min + 1 }, (_, index) => props.min + index);
</script>
<template>
  <fieldset :id="groupId" class="choice-fieldset score-select" tabindex="-1" :aria-invalid="error ? 'true' : undefined" :aria-describedby="[`${groupId}-scale`, help ? `${groupId}-help` : '', error ? `${groupId}-error` : ''].filter(Boolean).join(' ')">
    <legend :id="`${groupId}-label`" class="label-row">{{ legend }}<span v-if="code" class="field-code">{{ code }}</span><span v-if="required" class="required-mark">필수</span><span v-else-if="showOptional" class="required-mark required-mark--optional">선택</span></legend>
    <p v-if="help" :id="`${groupId}-help`" class="field-help">{{ help }}</p>
    <div class="score-buttons">
      <label v-for="score in scores" :key="score" class="score-button"><input type="radio" :name="`${groupId}-score`" :value="score" :checked="modelValue === score" :disabled="disabled" @change="emit('update:modelValue', score)"><span>{{ score }}</span></label>
    </div>
    <p :id="`${groupId}-scale`" class="field-help">{{ min }} {{ minLabel }} · {{ max }} {{ maxLabel }}</p>
    <!-- R6: 0은 유효값이므로 미입력으로 되돌리는 행동을 따로 둡니다(0을 미입력 대용으로 쓰지 않음). -->
    <button v-if="clearable && modelValue !== undefined && !disabled" class="text-button" type="button" data-test="clear-score" @click="emit('update:modelValue', undefined)">선택 해제</button>
    <p v-if="error" :id="`${groupId}-error`" class="field-error">{{ error }}</p>
  </fieldset>
</template>
