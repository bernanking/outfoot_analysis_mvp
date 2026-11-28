<script setup lang="ts">
import { ref, watch } from "vue";
import { fetchMediaBlob } from "../../services/media";

const props = defineProps<{ token: string; assetId: string; label: string }>();
const url = ref<string | null>(null);
const failed = ref(false);

watch([() => props.token, () => props.assetId], async ([token, assetId], _previous, onCleanup) => {
  const abort = new AbortController();
  let previewUrl: string | undefined;
  url.value = null;
  failed.value = false;
  onCleanup(() => {
    abort.abort();
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  });
  try {
    const blob = await fetchMediaBlob({ kind: "public", token }, assetId, abort.signal);
    if (abort.signal.aborted) return;
    previewUrl = URL.createObjectURL(blob);
    url.value = previewUrl;
  } catch {
    if (!abort.signal.aborted) failed.value = true;
  }
}, { immediate: true });
</script>

<template>
  <img v-if="url" class="media-inline-preview" :src="url" :alt="label">
  <p v-else-if="failed" class="field-help">미리보기를 불러오지 못했습니다.</p>
</template>

<style scoped>
.media-inline-preview { display: block; width: 100%; max-height: 224px; object-fit: contain; }
</style>
