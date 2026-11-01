<script setup lang="ts">
import { computed, nextTick, onBeforeMount, onMounted, onUnmounted, ref, useId, watch } from "vue";
import { closeModal, isTopModal, modalHost, modalLayerAttrs, openModal, restoreFocus } from "../../app/modalStack";
defineOptions({ inheritAttrs: false });
// cancelDisabled(재검토 N5): 결과 불명 대기처럼 소비처가 취소를 막아야 할 때(Task 22 상담 삭제). 기본은 false.
const props = withDefaults(defineProps<{ title: string; confirmLabel: string; target: Array<{ label: string; value: string }>; tone?: "danger" | "primary"; busy?: boolean; confirmDisabled?: boolean; cancelDisabled?: boolean }>(), { tone: "danger", busy: false, confirmDisabled: false, cancelDisabled: false });
const emit = defineEmits<{ confirm: []; cancel: [] }>();
const titleId = useId();
const cancelButton = ref<HTMLButtonElement | null>(null);
const panel = ref<HTMLElement | null>(null);
const id = Symbol("confirm-dialog");
const host = modalHost();
const isTop = computed(() => isTopModal(id));
const layerAttrs = computed(() => modalLayerAttrs(id));   // 재검토 N1: 표시 순서·inert는 모달 순서 기준
const focusable = (): HTMLElement[] => [...(panel.value?.querySelectorAll<HTMLElement>("a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), details > summary") ?? [])];
/** 평소 초점 위치: 누를 수 있는 취소 버튼, 없으면 첫 조작 요소, 그것도 없으면 패널. */
const restingTarget = (): HTMLElement | null => cancelButton.value && !cancelButton.value.disabled ? cancelButton.value : focusable()[0] ?? panel.value;
const focusInside = (): boolean => !!panel.value && panel.value.contains(document.activeElement) && document.activeElement !== panel.value;
// 재검토 N3: 처리 중(busy)에는 취소·확인이 모두 비활성이라 누를 요소가 없을 수 있습니다. 이때 Tab·Shift+Tab을 막고 패널(tabindex="-1")에 초점을 둡니다.
function onKeydown(event: KeyboardEvent): void {
  if (!isTop.value) return;
  if (event.key === "Escape") { event.preventDefault(); if (!props.busy && !props.cancelDisabled) emit("cancel"); return; }
  if (event.key !== "Tab") return;
  const items = focusable();
  if (!items.length) { event.preventDefault(); panel.value?.focus(); return; }
  const first = items[0], last = items[items.length - 1];
  if (!focusInside()) { event.preventDefault(); (event.shiftKey ? last : first).focus(); return; }   // 패널 자체에 있던 초점(처리 중 뒤)도 안에서 이어 감
  if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
  else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
}
// 이미 초점이 있던 버튼이 처리 중 전환으로 비활성화되면(브라우저는 초점을 body로 보냄) 패널로 옮기고, 처리가 끝나면 평소 위치(취소 버튼, 막혀 있으면 첫 조작 요소)로 돌려 키보드 조작을 이어 갑니다.
watch(() => props.busy, async (busy) => {
  await nextTick();   // disabled 반영 뒤
  if (!isTop.value || !panel.value) return;
  const active = document.activeElement;
  if (busy && (!focusInside() || (active instanceof HTMLButtonElement && active.disabled))) panel.value.focus();
  else if (!busy && !focusInside()) restingTarget()?.focus();
});
onBeforeMount(() => openModal(id));
onMounted(async () => { await nextTick(); (props.busy ? panel.value : restingTarget())?.focus(); });
onUnmounted(() => { void restoreFocus(closeModal(id)); });
</script>

<template>
  <Teleport :to="host">
    <div class="modal-layer" v-bind="layerAttrs">
      <div class="dialog-backdrop">
        <div ref="panel" class="dialog-panel" role="alertdialog" aria-modal="true" :aria-labelledby="titleId" tabindex="-1" v-bind="$attrs" @keydown="onKeydown">
          <h2 :id="titleId">{{ title }}</h2>
          <dl v-if="target.length" class="detail-grid dialog-target"><div v-for="item in target" :key="item.label"><dt>{{ item.label }}</dt><dd>{{ item.value }}</dd></div></dl>
          <div class="form-stack"><slot /></div>
          <div class="action-bar">
            <button ref="cancelButton" class="secondary-button" type="button" :disabled="busy || cancelDisabled" @click="emit('cancel')">취소</button>
            <button data-test="confirm" :class="tone === 'danger' ? 'danger-button' : 'primary-button'" type="button" :disabled="busy || confirmDisabled" @click="emit('confirm')">{{ busy ? '처리 중…' : confirmLabel }}</button>
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>
