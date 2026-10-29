<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, watch } from "vue";
import { closeModal, isTopModal, modalHost, modalLayerAttrs, openModal, restoreFocus } from "../../app/modalStack";
defineOptions({ inheritAttrs: false });   // Teleport 루트에는 속성이 상속되지 않으므로 패널(section)에 붙입니다
const props = withDefaults(defineProps<{ open: boolean; title: string; side?: "right" | "bottom" }>(), { side: "right" });
const emit = defineEmits<{ "update:open": [value: boolean] }>();
const panel = ref<HTMLElement | null>(null);
// 2026-10-18 Codex 지적 9 + 재검토 F3 + 최종 검토 R1: Task 4의 공통 모달 층을 그대로 씁니다.
// - #app 밖 #modal-root의 자기 층(.modal-layer)에 렌더 → 패널 안에서 연 패널·확인 창도 형제 층이라 inert를 상속하지 않음
// - 배경(#app) inert는 열린 모달이 하나라도 있으면 유지, 마지막 모달이 닫힐 때만 해제
// - Esc·Tab·배경 클릭은 맨 위 층만 처리, 아래 층은 inert
// - 재검토 N1: 닫힌 패널도 Teleport 위치(앵커)는 마운트 때 정해지므로 DOM 순서가 열린 순서와 다를 수 있습니다. 표시 순서는 z-index = 50 + 모달 순서 깊이로 정합니다.
// - 닫을 때 순서: 모달 순서에서 제거(마지막이면 #app inert 해제) → nextTick(아래 층 inert 해제 반영) → 초점 복귀
const id = Symbol("side-panel");
const host = modalHost();
const isTop = computed(() => isTopModal(id));
const layerAttrs = computed(() => modalLayerAttrs(id));   // 재검토 N1: Teleport 위치(미리 마운트된 패널은 DOM 앞쪽)와 무관하게 모달 순서로 표시
function close(): void { if (isTop.value) emit("update:open", false); }
function onKeydown(event: KeyboardEvent): void {
  if (!isTop.value) return;
  if (event.key === "Escape") { event.preventDefault(); emit("update:open", false); return; }
  if (event.key !== "Tab") return;
  const items = [...(panel.value?.querySelectorAll<HTMLElement>("a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex='-1'])") ?? [])];
  if (!items.length) { event.preventDefault(); return; }
  const first = items[0], last = items[items.length - 1];
  if (event.shiftKey && (document.activeElement === first || document.activeElement === panel.value)) { event.preventDefault(); last.focus(); }
  else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
}
watch(() => props.open, async (open, wasOpen) => {
  if (open) { openModal(id); await nextTick(); panel.value?.focus(); }
  else if (wasOpen) await restoreFocus(closeModal(id));
}, { immediate: true });
onUnmounted(() => { void restoreFocus(closeModal(id)); });   // 열린 채 사라져도 순서·#app inert를 남기지 않음
</script>
<template>
  <Teleport :to="host">
    <div v-if="open" class="modal-layer" v-bind="layerAttrs">
      <div class="side-panel-backdrop" @click.self="close">
        <section ref="panel" class="side-panel" :class="`side-panel--${side}`" role="dialog" aria-modal="true" :aria-label="title" tabindex="-1" v-bind="$attrs" @keydown="onKeydown">
          <header class="side-panel-header"><h2>{{ title }}</h2><button class="secondary-button" type="button" @click="close">닫기</button></header>
          <div class="side-panel-body"><slot /></div>
        </section>
      </div>
    </div>
  </Teleport>
</template>
