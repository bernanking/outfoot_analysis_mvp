<script setup lang="ts">
import { computed, nextTick, onBeforeMount, onMounted, onUnmounted, ref, useId } from "vue";
import { closeModal, isTopModal, modalHost, modalLayerAttrs, openModal, restoreFocus } from "../../app/modalStack";

// 영향이 큰 작업의 대상 확인 화면입니다. 열리면 제목으로 포커스를 옮기고, Tab을 대화상자 안에 가두며,
// Esc·바깥 클릭·닫기로 닫힌 뒤에는 연 버튼으로 포커스를 돌려줍니다.
// persistent: 다시 볼 수 없는 값(임시 비밀번호 등)을 보여 줄 때 바깥 클릭으로는 닫지 않습니다(Esc·닫기 버튼은 그대로).
// 공통 모달 층(R1): #app 밖 #modal-root의 자기 층에 렌더하고, 맨 위 층일 때만 키·바깥 클릭을 처리합니다.
defineOptions({ inheritAttrs: false });
const props = defineProps<{ title: string; persistent?: boolean }>();
const emit = defineEmits<{ close: [] }>();
const titleId = useId();
const panel = ref<HTMLElement | null>(null);
const heading = ref<HTMLElement | null>(null);
const id = Symbol("dialog");
const host = modalHost();
const isTop = computed(() => isTopModal(id));
const layerAttrs = computed(() => modalLayerAttrs(id));   // 재검토 N1: 표시 순서·inert는 모달 순서 기준

const focusable = (): HTMLElement[] => [...(panel.value?.querySelectorAll<HTMLElement>("a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex='-1'])") ?? [])];

function onKeydown(event: KeyboardEvent): void {
  if (!isTop.value) return;
  if (event.key === "Escape") {
    event.preventDefault();
    emit("close");
    return;
  }
  if (event.key !== "Tab") return;
  const items = focusable();
  if (items.length === 0) { event.preventDefault(); return; }
  const first = items[0];
  const last = items[items.length - 1];
  if (event.shiftKey && (document.activeElement === first || document.activeElement === heading.value)) { event.preventDefault(); last.focus(); }
  else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
}
function onBackdrop(): void { if (isTop.value && !props.persistent) emit("close"); }

onBeforeMount(() => openModal(id));   // 첫 렌더 전에 순서에 넣어 처음부터 맨 위 층으로 그리고, 연 버튼을 기억합니다.
onMounted(async () => { await nextTick(); heading.value?.focus(); });
onUnmounted(() => { void restoreFocus(closeModal(id)); });
</script>

<template>
  <Teleport :to="host">
    <div class="modal-layer" v-bind="layerAttrs">
      <div class="dialog-backdrop" @click.self="onBackdrop">
        <div ref="panel" class="dialog-panel" role="dialog" aria-modal="true" :aria-labelledby="titleId" v-bind="$attrs" @keydown="onKeydown">
          <h2 :id="titleId" ref="heading" tabindex="-1">{{ title }}</h2>
          <slot />
        </div>
      </div>
    </div>
  </Teleport>
</template>
