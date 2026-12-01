<script setup lang="ts">
import { computed, ref, useId } from "vue";
import type { MediaAsset } from "@outfoot/contracts";
import type { MediaAccess, MediaSelection } from "../../services/media";
import MediaInlinePreview from "./MediaInlinePreview.vue";

const props = defineProps<{
  side: "LEFT" | "RIGHT"; access: MediaAccess; asset?: MediaAsset; pendingAsset?: MediaAsset; editable: boolean; busy: boolean; handheld: boolean; allowAssessment?: boolean;
}>();
const emit = defineEmits<{ chooseSource: []; delete: [asset: MediaAsset, event: MouseEvent]; pick: [file: File, selection: MediaSelection]; complete: [asset: MediaAsset]; remove: [asset: MediaAsset]; confirmUsable: [asset: MediaAsset] }>();
const input = ref<HTMLInputElement | null>(null);
const headingId = useId();
const label = computed(() => props.side === "LEFT" ? "왼발" : "오른발");
const ready = computed(() => props.asset?.status === "READY");
function selectFile(event: Event) {
  const field = event.target as HTMLInputElement;
  const file = field.files?.[0];
  field.value = "";
  if (!file || !props.editable || props.busy || props.asset || props.pendingAsset) return;
  emit("pick", file, { mediaType: "FOOTPRINT", laterality: props.side, toeNumber: null, replaceAssetId: null });
}
</script>

<template>
  <article class="footprint-image" :data-slot="`FOOTPRINT-${side}`" :aria-labelledby="headingId">
    <header class="footprint-heading">
      <h3 :id="headingId">{{ label }}</h3>
      <button
        v-if="ready && asset && editable && !pendingAsset" class="footprint-remove" type="button"
        :aria-label="`${label} 이미지 삭제`" :disabled="busy" @click="emit('delete', asset, $event)"
      >
        <span aria-hidden="true">×</span> 삭제
      </button>
    </header>
    <div class="image-area">
      <MediaInlinePreview v-if="ready && asset" :access="access" :asset-id="asset.id" :label="`${label} 발도장`" />
      <p v-else-if="pendingAsset" role="status">등록 확인 중</p>
      <button
        v-else-if="editable" type="button" class="footprint-register" :aria-label="`${label} 등록`"
        :aria-haspopup="handheld ? 'dialog' : undefined" :disabled="busy" @click="handheld ? emit('chooseSource') : input?.click()"
      >
        <span aria-hidden="true">+</span> 이미지 등록
      </button>
      <span v-else>이미지 미등록</span>
    </div>
    <div v-if="editable && pendingAsset" class="action-row">
      <button type="button" class="secondary-button" :disabled="busy" @click="emit('complete', pendingAsset)">등록 확인</button>
      <button type="button" class="text-button" :disabled="busy" @click="emit('remove', pendingAsset)">등록 취소</button>
    </div>
    <button
      v-if="ready && editable && allowAssessment && asset?.assessment.quality === 'NEEDS_REVIEW'" type="button" class="text-button"
      :aria-label="`${label} 이미지 사용 가능 확인`" :disabled="busy" @click="emit('confirmUsable', asset)"
    >
      사용 가능 확인
    </button>
    <input v-if="editable && !handheld && !asset && !pendingAsset" ref="input" hidden type="file" accept="image/jpeg,image/png,image/webp" :aria-label="`${label} 이미지 선택`" :disabled="busy" @change="selectFile">
  </article>
</template>

<style scoped>
.footprint-image {
  display: flex;
  flex-direction: column;
  min-width: 0;
  padding: 0 var(--space-3) var(--space-3);
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-card);
  background: var(--color-surface);
}
.footprint-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-1);
  min-height: calc(var(--control-height) + var(--space-2));
  padding-inline-start: var(--space-1);
}
.footprint-heading h3 { color: var(--color-ink); font-size: var(--text-lg); letter-spacing: -.025em; }
.footprint-remove {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-1);
  min-width: var(--control-height);
  min-height: var(--control-height);
  padding: 0 var(--space-2);
  border: 0;
  border-radius: var(--radius-control);
  background: transparent;
  color: var(--color-ink-soft);
  font-size: var(--text-sm);
  font-weight: 600;
  cursor: pointer;
}
.footprint-remove span { font: 1.125rem/1 system-ui, sans-serif; }
.footprint-remove:focus-visible, .footprint-remove:active { background: var(--color-danger-bg); color: var(--color-danger); }
.image-area {
  position: relative;
  display: grid;
  place-items: center;
  width: 100%;
  min-height: 8rem;
  max-height: 18rem;
  aspect-ratio: 8 / 5;
  border-radius: var(--radius-control);
  background: var(--color-bg);
  color: var(--color-ink-soft);
  font-size: var(--text-sm);
  text-align: center;
}
.image-area p { margin: 0; }
.image-area :deep(img) {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  max-height: none;
  object-fit: contain;
  border-radius: inherit;
}
.footprint-register {
  position: absolute;
  inset: 0;
  display: grid;
  place-content: center;
  justify-items: center;
  gap: var(--space-1);
  border: 1px dashed var(--color-control-border);
  border-radius: inherit;
  background: transparent;
  color: var(--color-brand-hover);
  font-size: var(--text-md);
  font-weight: 600;
  cursor: pointer;
}
.footprint-register span { font: 1.5rem/1 system-ui, sans-serif; }
.footprint-register:focus-visible, .footprint-register:active { background: var(--color-surface-subtle); }
@media (hover: hover) {
  .footprint-remove:hover:enabled { background: var(--color-danger-bg); color: var(--color-danger); }
  .footprint-register:hover:enabled { background: var(--color-surface-subtle); border-color: var(--color-brand); }
}
.footprint-image button:disabled { cursor: default; opacity: .55; }
.footprint-image > .text-button, .footprint-image > .action-row { align-self: start; margin-top: var(--space-2); }
@media (max-width: 480px) {
  .footprint-image { padding-inline: var(--space-2); padding-bottom: var(--space-2); }
  .footprint-heading { padding-inline-start: 0; }
}
</style>
