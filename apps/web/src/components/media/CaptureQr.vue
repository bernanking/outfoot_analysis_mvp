<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from "vue";
import QRCode from "qrcode";
import UiSidePanel from "../ui/UiSidePanel.vue";

const props = defineProps<{ consultationId: string; disabled?: boolean }>();
const address = computed(() => `${window.location.origin}/capture/${encodeURIComponent(props.consultationId)}`);
const open = ref(false), loading = ref(false), failed = ref(false);
const image = ref<string | null>(null);
let generation = 0;
function close(): void { generation++; open.value = false; loading.value = false; failed.value = false; image.value = null; }
async function generate(): Promise<void> {
  if (loading.value || props.disabled) return;
  const current = ++generation, url = address.value;
  open.value = true; loading.value = true; failed.value = false; image.value = null;
  try {
    const result = await QRCode.toDataURL(url, { margin: 4, width: 240 });
    if (current === generation && open.value) image.value = result;
  } catch { if (current === generation && open.value) failed.value = true; }
  finally { if (current === generation) loading.value = false; }
}
watch(() => props.consultationId, close, { flush: "sync" });
onBeforeUnmount(close);
</script>
<template>
  <button class="secondary-button" type="button" :disabled="disabled || loading" @click="generate">휴대폰으로 촬영 (QR)</button>
  <UiSidePanel :open="open" title="휴대폰으로 촬영" @update:open="!$event && close()">
    <p>휴대폰 카메라로 찍어 여세요. QR만으로는 열리지 않고 로그인이 필요합니다.</p>
    <p v-if="loading" role="status">QR 코드를 만드는 중입니다.</p>
    <div v-else-if="failed" role="alert"><p>QR 코드를 만들지 못했습니다.</p><button class="secondary-button" type="button" @click="generate">QR 다시 만들기</button></div>
    <img v-if="image" class="capture-qr" :src="image" alt="상담 촬영 화면 QR 코드" width="240" height="240">
    <p class="capture-address">{{ address }}</p>
  </UiSidePanel>
</template>
<style scoped>
.capture-qr { display: block; max-width: 100%; height: auto; margin-inline: auto; }
.capture-address { overflow-wrap: anywhere; }
</style>
