<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, shallowRef } from "vue";
import { findImagePaper, isValidPaper, scanImagePaper, type Point } from "../../services/footprintScan";
import UiDialog from "../ui/UiDialog.vue";

const props = defineProps<{ src: string; target: string; disabled: boolean }>();
const emit = defineEmits<{ cancel: []; confirm: [file: File] }>();
const stage = ref<HTMLDivElement | null>(null);
const mode = ref<"loading" | "corners" | "processing" | "preview" | "failed">("loading");
const cornerLabels = ["왼쪽 위", "오른쪽 위", "오른쪽 아래", "왼쪽 아래"];
const points = ref<Point[]>([]);
const ratio = ref(1);
const notice = ref("");
const result = shallowRef<File | null>(null);
const preview = ref("");
const valid = computed(() => isValidPaper(points.value));
const polygon = computed(() => points.value.map(p => p.x + "," + p.y).join(" "));
const controller = new AbortController();
let source: HTMLImageElement | undefined;

function clearPreview() {
  if (preview.value) URL.revokeObjectURL(preview.value);
  preview.value = "";
  result.value = null;
}
function editCorners() {
  clearPreview();
  mode.value = "corners";
}
async function rectify() {
  if (!source || !valid.value || mode.value === "processing") return;
  mode.value = "processing";
  notice.value = "";
  try {
    const file = await scanImagePaper(source, points.value, controller.signal);
    if (controller.signal.aborted) return;
    clearPreview();
    preview.value = URL.createObjectURL(file);
    result.value = file;
    mode.value = "preview";
  } catch {
    if (controller.signal.aborted) return;
    notice.value = "사진을 보정하지 못했습니다. 모서리를 다시 맞추거나 재촬영해 주세요.";
    mode.value = "corners";
  }
}
onMounted(async () => {
  const image = new Image();
  source = image;
  image.src = props.src;
  try {
    await image.decode();
    if (controller.signal.aborted) return;
    ratio.value = image.naturalWidth / image.naturalHeight;
    const detected = findImagePaper(image);
    points.value = detected ?? [{ x: .08, y: .08 }, { x: .92, y: .08 }, { x: .92, y: .92 }, { x: .08, y: .92 }];
    mode.value = "corners";
    if (detected) await rectify();
    else notice.value = "테두리를 찾지 못했습니다. 네 점을 용지 모서리에 맞춰 주세요.";
  } catch {
    if (controller.signal.aborted) return;
    mode.value = "failed";
    notice.value = "사진을 열 수 없습니다. JPEG 또는 PNG 사진으로 다시 시도해 주세요.";
  }
});
onUnmounted(() => {
  controller.abort();
  clearPreview();
  source?.removeAttribute("src");
  source = undefined;
});
function setCorner(index: number, x: number, y: number) {
  const clamp = (value: number) => Math.max(0, Math.min(1, value));
  points.value[index] = { x: clamp(x), y: clamp(y) };
}
function startDrag(event: PointerEvent) {
  (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
}
function drag(index: number, event: PointerEvent) {
  if (!(event.currentTarget as HTMLElement).hasPointerCapture(event.pointerId) || !stage.value) return;
  const box = stage.value.getBoundingClientRect();
  setCorner(index, (event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height);
}
function nudge(index: number, event: KeyboardEvent) {
  const step = event.shiftKey ? .02 : .004;
  const offsets: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
  const offset = offsets[event.key];
  if (!offset) return;
  event.preventDefault();
  const p = points.value[index]!;
  setCorner(index, p.x + offset[0], p.y + offset[1]);
}
</script>

<template>
  <UiDialog title="발도장 스캔" @close="emit('cancel')">
    <div class="form-stack scan-body">
      <p class="scan-target">{{ target }}</p>
      <p v-if="mode === 'loading' || mode === 'processing'" role="status">{{ mode === 'loading' ? '용지 테두리를 찾는 중…' : '사진을 보정하는 중…' }}</p>
      <template v-if="mode === 'preview'">
        <img class="scan-preview" :src="preview" alt="용지 테두리에 맞춰 보정한 발도장">
        <p>발도장 전체가 선명하게 보이는지 확인해 주세요.</p>
      </template>
      <template v-if="mode === 'corners'">
        <p>{{ notice || '네 점을 용지 모서리로 옮겨 주세요.' }}</p>
        <div class="scan-editor">
          <div ref="stage" class="scan-source" :style="{ aspectRatio: ratio, width: 'min(100%, ' + (ratio*46) + 'vh)' }">
            <img :src="src" alt="모서리를 조정할 촬영 사진" draggable="false">
            <svg viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true"><polygon :points="polygon" vector-effect="non-scaling-stroke" /></svg>
            <button
              v-for="(p, i) in points" :key="i" class="scan-handle" type="button" :aria-label="cornerLabels[i] + ' 모서리, 방향키로 이동'"
              :style="{ left: p.x*100+'%', top: p.y*100+'%' }" @pointerdown="startDrag" @pointermove="drag(i, $event)" @keydown="nudge(i, $event)"
            >
              <span />
            </button>
          </div>
        </div>
        <p v-if="!valid" role="status">점이 겹치지 않도록 용지의 네 모서리를 지정해 주세요.</p>
      </template>
      <p v-if="mode === 'failed'" role="alert">{{ notice }}</p>
      <div class="action-row">
        <button type="button" class="text-button" @click="emit('cancel')">취소</button>
        <button v-if="mode === 'preview'" type="button" class="secondary-button" @click="editCorners">모서리 조정</button>
        <button v-if="mode === 'corners'" type="button" class="primary-button" :disabled="!valid || disabled" @click="rectify">보정 결과 보기</button>
        <button v-if="mode === 'preview' && result" type="button" class="primary-button" :disabled="disabled" @click="emit('confirm', result)">이 사진 등록</button>
      </div>
    </div>
  </UiDialog>
</template>

<style scoped>
.scan-body { min-width: 0; }
.scan-body p { margin: 0; }
.scan-target { font-weight: 600; color: var(--color-ink-soft); }
.scan-preview { display: block; width: 100%; height: 46vh; object-fit: contain; background: var(--color-bg); border-radius: var(--radius-control); }
.scan-editor { display: grid; place-items: center; padding: 22px; background: var(--color-bg); }
.scan-source { position: relative; }
.scan-source > img, .scan-source > svg { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
.scan-source polygon { fill: rgb(37 99 214 / 10%); stroke: var(--color-brand); stroke-width: 2px; }
.scan-handle { position: absolute; display: grid; place-items: center; width: 44px; height: 44px; transform: translate(-50%, -50%); border: 0; background: transparent; padding: 0; cursor: grab; touch-action: none; }
.scan-handle span { width: 16px; height: 16px; border-radius: 50%; background: var(--color-brand); border: 2px solid white; box-shadow: 0 0 0 1px var(--color-brand); }
</style>
