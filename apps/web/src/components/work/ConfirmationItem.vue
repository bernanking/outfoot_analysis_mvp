<script setup lang="ts">
import { onUnmounted, ref, watch } from "vue";
import { answerText, sameVisitValue, type AnswerValue, type QuestionnaireAnswers, type QuestionnaireDefinition, type QuestionnaireField, type VisitConfirmation } from "@outfoot/questionnaire-definitions";
import WorkFieldInput from "./WorkFieldInput.vue";
import UiField from "../ui/UiField.vue";
import { errorAnchor } from "./visitErrors";

const props = defineProps<{ field: QuestionnaireField; definition: QuestionnaireDefinition; answers: QuestionnaireAnswers; original: AnswerValue | undefined; value?: VisitConfirmation; noteRequired: boolean; cautionSource: boolean; resetKey: number; errors: Readonly<Record<string, string>>; disabled: boolean; sourceLabel: string }>();
const emit = defineEmits<{ update: [value: VisitConfirmation] }>();
type Mode = "UNCONFIRMED" | "AS_ORIGINAL" | "CORRECTED";
const initialMode = (): Mode => props.value?.status !== "CONFIRMED" ? "UNCONFIRMED" : sameVisitValue(props.value.value, props.original) && !props.value.reason ? "AS_ORIGINAL" : "CORRECTED";
const mode = ref<Mode>(initialMode());
// 현재 편집기 인스턴스 안에서만 보관합니다. 저장 payload/dirty에는 현재 모드만 반영합니다.
let correction: Pick<VisitConfirmation, "value" | "reason"> | null = null;
const copyValue = (value: AnswerValue | undefined): AnswerValue | undefined => Array.isArray(value) ? [...value] : value;
watch(() => props.resetKey, () => { correction = null; mode.value = initialMode(); });
onUnmounted(() => { correction = null; });
const current = (): VisitConfirmation => props.value ?? { status: "UNCONFIRMED", reason: "", note: "" };
function update(value: VisitConfirmation): void { if (!props.disabled) emit("update", value); }
function setMode(next: Mode): void {
  if (props.disabled || next === "AS_ORIGINAL" && props.original === undefined) return;
  if (mode.value === "CORRECTED" && next !== "CORRECTED") correction = { value: copyValue(current().value), reason: current().reason };
  mode.value = next;
  const note = current().note;
  if (next === "UNCONFIRMED") update({ status: "UNCONFIRMED", reason: "", note });
  else if (next === "AS_ORIGINAL") update({ status: "CONFIRMED", value: props.original, reason: "", note });
  else {
    const restored = correction ?? { value: current().value ?? props.original, reason: current().reason };
    update({ status: "CONFIRMED", value: copyValue(restored.value), reason: restored.reason, note });
  }
}
const errorFor = (suffix: "" | ".value" | ".reason" | ".note") => props.errors[`confirmations.${props.field.id}${suffix}`]
  ?? (suffix === ".value" ? Object.entries(props.errors).find(([key]) => errorAnchor(key) === `confirmed-${props.field.id}`)?.[1] : undefined);
</script>

<template>
  <details :id="`confirmation-${field.id}`" :data-confirmation="field.id" :open="cautionSource || !!value" class="reference-box confirmation-item">
    <summary>{{ field.label }} <span class="field-code">{{ field.id }}</span> · {{ value?.status === 'CONFIRMED' ? '확인됨(입력값)' : '미확인' }}{{ cautionSource ? ' · 주의신호 출처' : '' }}</summary>
    <div class="confirmation-grid">
      <p class="readonly-answer"><strong>{{ sourceLabel }}</strong><br>{{ original === undefined ? '미응답' : answerText(definition, field, { ...answers, [field.id]: original }) ?? '미응답' }}</p>
      <div class="form-stack">
        <fieldset :id="`confirm-status-${field.id}`" class="choice-fieldset" tabindex="-1" :disabled="disabled" :aria-invalid="!!errorFor('')" :aria-describedby="errorFor('') ? `confirm-status-${field.id}-error` : undefined">
          <legend :id="`confirm-status-${field.id}-label`">확인 상태</legend>
          <div class="choice-grid">
            <label v-for="option in ([{ value: 'UNCONFIRMED', label: '미확인' }, { value: 'AS_ORIGINAL', label: '원답대로 확인' }, { value: 'CORRECTED', label: '값 정정' }] as const)" :key="option.value" class="checkbox-row">
              <input type="radio" :name="`confirm-status-${field.id}`" :value="option.value" :checked="mode === option.value" :disabled="disabled || option.value === 'AS_ORIGINAL' && original === undefined" @change="setMode(option.value)"> {{ option.label }}
            </label>
          </div>
          <p v-if="errorFor('')" :id="`confirm-status-${field.id}-error`" class="field-error">{{ errorFor('') }}</p>
        </fieldset>
        <template v-if="mode === 'CORRECTED'">
          <WorkFieldInput :field="field" :definition="definition" :answers="answers" :value="value?.value" prefix="confirmed" :disabled="disabled" :error="errorFor('.value')" @change="update({ ...current(), value: $event })" />
          <p v-if="sameVisitValue(value?.value, original)" class="field-help">원답과 같으면 ‘원답대로 확인’을 고르세요.</p>
          <UiField :id="`confirm-reason-${field.id}`" v-slot="slot" label="정정 이유" required :error="errorFor('.reason')" data-test="reason">
            <textarea :id="slot.id" :value="value?.reason ?? ''" :disabled="disabled" :aria-describedby="slot.describedBy" :aria-invalid="slot.invalid" maxlength="1000" @input="update({ ...current(), reason: ($event.target as HTMLTextAreaElement).value })" />
          </UiField>
        </template>
        <UiField :id="`confirm-note-${field.id}`" v-slot="slot" label="확인 메모" :required="noteRequired && mode !== 'UNCONFIRMED'" :error="errorFor('.note')" data-test="note">
          <textarea :id="slot.id" :value="value?.note ?? ''" :disabled="disabled" :aria-describedby="slot.describedBy" :aria-invalid="slot.invalid" maxlength="1000" @input="update({ ...current(), note: ($event.target as HTMLTextAreaElement).value })" />
        </UiField>
      </div>
    </div>
  </details>
</template>

<style scoped>
.confirmation-item { container-name: visit-confirmation; container-type: inline-size; }

.confirmation-grid { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 1rem; padding-top: 1rem; }
/* 원답 열을 좁히는 이득이 없는 카드에는 기존 1:1을 유지합니다. */
@container visit-confirmation (min-width: 680px) {
  .confirmation-grid { grid-template-columns: minmax(220px, 1fr) minmax(0, 2fr); }
}
.readonly-answer { white-space: pre-wrap; overflow-wrap: anywhere; }
@media (width < 768px) { .confirmation-grid { grid-template-columns: minmax(0, 1fr); } }
</style>
