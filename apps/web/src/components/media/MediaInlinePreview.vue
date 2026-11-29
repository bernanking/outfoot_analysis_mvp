<script setup lang="ts">
import { ref, watch } from "vue";
import { fetchMediaBlob, type MediaAccess } from "../../services/media";

const props = defineProps<{ access: MediaAccess; assetId: string; label: string }>();
const url = ref<string | null>(null);
const failed = ref(false);

watch([
  () => props.access.kind,
  () => props.access.kind === "public" ? props.access.token : props.access.consultationId,
  () => props.assetId,
], async ([, , assetId], _previous, onCleanup) => {
  const access = { ...props.access };
  const abort = new AbortController();
  let previewUrl: string | undefined;
  url.value = null;
  failed.value = false;
  onCleanup(() => {
    abort.abort();
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  });
  try {
    const blob = await fetchMediaBlob(access, assetId, abort.signal);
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
  <span v-else-if="failed" class="field-help">미리보기를 불러오지 못했습니다.</span>
</template>

<style scoped>
.media-inline-preview { display: block; width: 100%; max-height: 224px; object-fit: contain; }
</style>
