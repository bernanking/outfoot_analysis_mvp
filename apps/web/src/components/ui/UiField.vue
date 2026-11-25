<script setup lang="ts">
import { computed } from "vue";
const props = defineProps<{ id: string; label: string; labelHidden?: boolean; required?: boolean; help?: string; error?: string; code?: string }>();
const describedBy = computed(() => [props.help ? `${props.id}-help` : "", props.error ? `${props.id}-error` : ""].filter(Boolean).join(" ") || undefined);
</script>
<template>
  <div class="ui-field" :data-invalid="error ? 'true' : undefined">
    <label :id="`${id}-label`" class="label-row" :class="{ 'sr-only': labelHidden }" :for="id">{{ label }}<span v-if="code" class="field-code">{{ code }}</span><span v-if="required" class="required-mark">필수</span></label>
    <slot :id="id" :described-by="describedBy" :invalid="Boolean(error)" />
    <p v-if="help" :id="`${id}-help`" class="field-help">{{ help }}</p>
    <p v-if="error" :id="`${id}-error`" class="field-error">{{ error }}</p>
  </div>
</template>
