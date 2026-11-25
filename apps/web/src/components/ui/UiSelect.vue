<script setup lang="ts" generic="T extends string | number | null">
import Select from "primevue/select";
import { computed, onMounted, ref, useId, useTemplateRef, watch } from "vue";

type Option = { value: T; label: string; selectedLabel?: string; disabled?: boolean };

const props = defineProps<{
  id?: string;
  label?: string;
  options: readonly Option[];
  ariaLabel?: string;
  labelledBy?: string;
  describedBy?: string;
  disabled?: boolean;
  invalid?: boolean;
  required?: boolean;
  placeholder?: string;
  filterPlaceholder?: string;
}>();
const model = defineModel<T | undefined>({ default: undefined });
const emit = defineEmits<{ change: [value: T] }>();
const generatedId = useId();
const captionId = `${generatedId}-label`;
const selectOptions = computed(() => [...props.options]);
// PrimeVue treats empty model values as unselected. Bind the option so empty strings and null can remain valid choices.
const selectedOption = computed(() => props.options.find((option) => option.value === model.value));
const field = useTemplateRef("field");
const control = useTemplateRef("control");
const appendTarget = ref<"body" | "self">("body");

onMounted(() => {
  if (field.value?.closest('[aria-modal="true"]')) appendTarget.value = "self";
});
watch(() => props.disabled, disabled => {
  if (disabled) control.value?.hide();
});

function choose(option: Option | null | undefined): void {
  if (!option || props.disabled || option.value === model.value) return;
  model.value = option.value;
  emit("change", option.value);
}

function onTab(event: KeyboardEvent): void {
  if (event.key !== "Tab") return;
  const trigger = field.value?.querySelector<HTMLElement>('[role="combobox"]');
  if (trigger?.getAttribute("aria-expanded") !== "true") return;
  // Return to the form's tab order before closing the teleported filter.
  event.stopImmediatePropagation();
  if (event.currentTarget !== trigger) trigger.focus();
  control.value?.hide();
}
</script>

<template>
  <div ref="field" class="ui-select-field">
    <span v-if="label || $slots.label" :id="captionId" class="ui-select-caption">
      <slot name="label">{{ label }}</slot>
    </span>
    <Select
      ref="control"
      :model-value="selectedOption"
      :input-id="id ?? generatedId"
      :aria-label="ariaLabel"
      :aria-labelledby="labelledBy ?? (label || $slots.label ? captionId : undefined)"
      :options="selectOptions"
      option-label="label"
      option-disabled="disabled"
      :disabled="disabled"
      :invalid="invalid"
      :placeholder="placeholder"
      :filter="Boolean(filterPlaceholder)"
      :filter-placeholder="filterPlaceholder"
      :auto-filter-focus="Boolean(filterPlaceholder)"
      reset-filter-on-hide
      empty-filter-message="검색 결과가 없습니다."
      :append-to="appendTarget"
      overlay-class="ui-select-overlay"
      scroll-height="min(16rem, 50vh)"
      :pt="{
        label: { 'aria-describedby': describedBy, 'aria-required': required || undefined, onKeydownCapture: onTab },
        pcFilter: { root: { 'aria-label': filterPlaceholder, onKeydownCapture: onTab } },
        hiddenFirstFocusableEl: { tabindex: -1 },
        hiddenLastFocusableEl: { tabindex: -1 },
      }"
      checkmark
      @update:model-value="choose"
    >
      <template v-if="selectedOption?.selectedLabel" #value>{{ selectedOption.selectedLabel }}</template>
    </Select>
  </div>
</template>

<style scoped>
.ui-select-field { display: grid; min-width: 0; }
.ui-select-caption { min-height: var(--space-5); color: var(--color-ink-soft); font-size: var(--text-xs); }
.ui-select-field > :deep(.p-select) { width: 100%; min-width: 0; min-height: var(--control-height); font-size: var(--text-base); }
.ui-select-field :deep(.p-select-label) {
  display: block;
  align-content: center;
  padding-inline: var(--space-2);
  white-space: normal;
  overflow-wrap: anywhere;
}
.ui-select-field :deep(.p-select-label:focus-visible) { outline: none; }
.ui-select-field > :deep(.p-select:has(.p-select-label:focus-visible)) {
  outline: 2px solid var(--color-focus);
  outline-offset: 2px;
}
:global(.ui-select-overlay) { max-width: calc(100vw - 2 * var(--space-2)); }
.ui-select-field :deep(.ui-select-overlay) { min-width: 100%; }
:global(.ui-select-overlay .p-select-option) { min-height: var(--control-height); white-space: normal; overflow-wrap: anywhere; }
:global(.ui-select-overlay .p-select-option[aria-selected="true"]) {
  background: var(--color-selected);
  color: var(--color-brand-hover);
  font-weight: 600;
}
:global(.ui-select-overlay .p-select-option[aria-selected="true"][data-p-focused="true"]) {
  background: var(--color-selected-hover);
}
</style>
