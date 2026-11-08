<script setup lang="ts">
import { computed, useId } from "vue";
type Option = { value: string; label: string; description?: string; exclusive?: boolean };
const props = withDefaults(defineProps<{ modelValue: string | string[] | undefined; options: Option[]; legend: string; multiple?: boolean; required?: boolean; showOptional?: boolean; help?: string; error?: string; variant?: "chip" | "card"; disabled?: boolean; code?: string; id?: string; clearable?: boolean }>(), { variant: "chip", help: undefined, error: undefined, code: undefined, id: undefined });
const emit = defineEmits<{ "update:modelValue": [value: string | string[] | undefined] }>();
// 받은 id(호출 쪽 접두사 포함)로 legend·오류·라디오 이름을 만듭니다. 같은 문항이 여러 영역에 나와도 겹치지 않습니다(R5).
const generated = useId();
const groupId = computed(() => props.id ?? generated);
const selected = (value: string) => Array.isArray(props.modelValue) ? props.modelValue.includes(value) : props.modelValue === value;
function choose(option: Option, checked: boolean): void {
  if (!props.multiple) { emit("update:modelValue", checked ? option.value : undefined); return; }
  const current = Array.isArray(props.modelValue) ? props.modelValue : [];
  if (!checked) { emit("update:modelValue", current.filter((value) => value !== option.value)); return; }
  if (option.exclusive) { emit("update:modelValue", [option.value]); return; }
  const exclusive = new Set(props.options.filter((item) => item.exclusive).map((item) => item.value));
  emit("update:modelValue", [...current.filter((value) => !exclusive.has(value)), option.value]);
}
</script>
<template>
  <fieldset :id="groupId" class="choice-fieldset" tabindex="-1" :aria-describedby="[help ? `${groupId}-help` : '', error ? `${groupId}-error` : ''].filter(Boolean).join(' ') || undefined" :aria-invalid="error ? 'true' : undefined">
    <legend :id="`${groupId}-label`" class="label-row">{{ legend }}<span v-if="code" class="field-code">{{ code }}</span><span v-if="required" class="required-mark">필수</span><span v-else-if="showOptional" class="required-mark required-mark--optional">선택</span></legend>
    <p v-if="help" :id="`${groupId}-help`" class="field-help">{{ help }}</p>
    <div :class="variant === 'card' ? 'choice-cards' : 'choice-grid'">
      <label v-for="option in options" :key="option.value" class="checkbox-row">
        <input :type="multiple ? 'checkbox' : 'radio'" :name="`${groupId}-option`" :value="option.value" :checked="selected(option.value)" :disabled="disabled" @change="choose(option, ($event.target as HTMLInputElement).checked)">
        <span><span class="choice-label">{{ option.label }}</span><span v-if="option.description" class="field-help">{{ option.description }}</span></span>
      </label>
    </div>
    <p v-if="options.some((option) => option.exclusive) && multiple" class="field-help">‘{{ options.find((option) => option.exclusive)?.label }}’을 고르면 다른 선택은 해제됩니다.</p>
    <!-- R6: 라디오는 다시 눌러도 풀리지 않으므로, 현행 select의 ‘선택하지 않음’과 같은 해제 행동을 둡니다. -->
    <button v-if="clearable && !multiple && modelValue !== undefined && !disabled" class="text-button" type="button" data-test="clear-choice" @click="emit('update:modelValue', undefined)">선택 해제</button>
    <p v-if="error" :id="`${groupId}-error`" class="field-error">{{ error }}</p>
  </fieldset>
</template>
