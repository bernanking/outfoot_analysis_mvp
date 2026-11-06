<script setup lang="ts">
import { computed, ref, useId, useSlots, watch } from "vue";
import UiChoiceGroup from "../ui/UiChoiceGroup.vue";
import UiField from "../ui/UiField.vue";
import UiSidePanel from "../ui/UiSidePanel.vue";
import { useMediaQuery } from "../../app/useMediaQuery";

const props = withDefaults(defineProps<{
  query: string; chip?: string; chips?: Array<{ value: string; label: string }>;
  moreCount?: number; moreLayout?: "responsive" | "inline";
  id?: string; label?: string; error?: string; busy?: boolean;
  help?: string; chipLegend?: string; showSearch?: boolean; disabled?: boolean; maxLength?: number;
}>(), { chips: () => [], chip: undefined, id: undefined, error: undefined, moreCount: 0, moreLayout: "responsive", label: "이름 또는 전화번호", help: "이름은 일부만, 전화번호는 전체 번호로 찾습니다(뒤 네 자리 검색 없음).", chipLegend: "진행 상태", showSearch: true, disabled: false, maxLength: 60 });
const emit = defineEmits<{ "update:query": [value: string]; "update:chip": [value: string]; submit: [source: "search" | "chip"] }>();
const slots = useSlots();
const generated = useId();
const inputId = computed(() => props.id ?? `list-search-${generated}`);
const narrow = useMediaQuery("(width < 1024px)");
const panelMode = computed(() => props.moreLayout === "responsive" && narrow.value);
const moreOpen = ref(false);
const details = ref<HTMLDetailsElement | null>(null);
function choose(value: string | string[] | undefined): void {
  if (typeof value !== "string" || value === props.chip) return;
  emit("update:chip", value);
  // 검색 입력 제출과 칩 선택을 구별해 소비자가 아직 제출하지 않은 검색어를 보내지 않게 합니다.
  emit("submit", "chip");
}
function openMore(event: MouseEvent): void {
  if (!panelMode.value) return;
  event.preventDefault();
  moreOpen.value = true;
}
watch(panelMode, () => {
  moreOpen.value = false;
  if (details.value) details.value.open = false;
});
</script>

<template>
  <form class="filter-bar list-filter" role="search" @submit.prevent="emit('submit', 'search')">
    <fieldset class="list-filter-fields" :disabled="disabled">
      <legend class="sr-only">목록 조건</legend>
      <div v-if="showSearch" class="list-filter-search">
        <UiField :id="inputId" :label="label" :error="error" :help="error ? undefined : help">
          <template #default="field"><input :id="field.id" :value="query" type="search" :maxlength="maxLength" autocomplete="off" :aria-invalid="field.invalid" :aria-describedby="field.describedBy" @input="emit('update:query', ($event.target as HTMLInputElement).value)"></template>
        </UiField>
        <button class="secondary-button" type="submit" :disabled="busy">검색</button>
      </div>
      <div v-if="chips.length" class="filter-chips">
        <UiChoiceGroup :id="`${inputId}-status`" :model-value="chip" :options="chips" :legend="chipLegend" @update:model-value="choose" />
      </div>
      <details v-if="slots.more" ref="details" class="filter-more">
        <summary :aria-haspopup="panelMode ? 'dialog' : undefined" :aria-expanded="panelMode ? moreOpen : undefined" :aria-controls="`${inputId}-more`" @click="openMore">필터 더보기 ({{ moreCount }})</summary>
        <div v-if="!panelMode" :id="`${inputId}-more`" class="filter-more-fields"><slot name="more" /></div>
      </details>
    </fieldset>
  </form>
  <UiSidePanel v-if="slots.more && panelMode" :id="`${inputId}-more`" v-model:open="moreOpen" title="필터 더보기" side="bottom">
    <div class="filter-more-fields"><slot name="more" /></div>
  </UiSidePanel>
</template>

<style scoped>
.filter-bar.list-filter { display: flex; flex-direction: column; gap: 16px; }
.list-filter-fields { display: flex; flex-direction: column; gap: 16px; border: 0; padding: 0; margin: 0; min-width: 0; }
.list-filter-search { display: flex; align-items: flex-start; gap: 12px; }
.list-filter-search > .ui-field { flex: 1; min-width: 0; }
.list-filter-search > button { margin-top: 27px; flex-shrink: 0; }
.filter-more summary { width: fit-content; min-height: 44px; padding: 10px 0; color: var(--color-brand); cursor: pointer; font-weight: 600; }
.filter-more-fields { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 160px), 1fr)); gap: 16px; padding-block: 12px; }
.filter-more-fields :deep(label) { display: grid; align-content: start; gap: 6px; font-weight: 600; }
.filter-more-fields :deep(.field-help) { grid-column: 1 / -1; margin: 0; }
.filter-chips :deep(.choice-fieldset) { margin: 0; }
</style>
