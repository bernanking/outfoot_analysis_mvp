<script setup lang="ts">
import { computed, ref, useId, watch } from "vue";
import type { MediaAsset, MediaLaterality, MediaQuality, MediaSlot, MediaType } from "@outfoot/contracts";
import type { MediaSelection } from "../../services/media";
import { formatDateTime } from "../patients/patientFormat";
import UiChoiceGroup from "../ui/UiChoiceGroup.vue";
import UiField from "../ui/UiField.vue";
import UiSelect from "../ui/UiSelect.vue";
import UiEmptyState from "../ui/UiEmptyState.vue";
const props = withDefaults(defineProps<{
  kind: MediaType; laterality?: MediaLaterality; asset?: MediaAsset; footprintSlot?: MediaSlot;
  need?: "REQUIRED" | "OPTIONAL" | "UNDECIDED"; canEdit: boolean; busy?: boolean; touch?: boolean; viewing?: boolean; targetLabel?: string; photoNumber?: number;
  assessment?: { version: number; quality: MediaQuality; reason: string };
  slotDraft?: { version: number; state: "NOT_PROVIDED" | "CAPTURE_UNAVAILABLE"; reason: string };
}>(), { laterality: "UNSPECIFIED", asset: undefined, footprintSlot: undefined, need: "OPTIONAL", assessment: undefined, slotDraft: undefined, targetLabel: undefined, photoNumber: undefined });
const emit = defineEmits<{
  pick: [file: File, selection: MediaSelection]; view: [asset: MediaAsset]; download: [asset: MediaAsset];
  remove: [asset: MediaAsset]; complete: [asset: MediaAsset]; assess: [asset: MediaAsset]; saveSlot: [];
  quality: [value: MediaQuality]; assessmentReason: [value: string]; slotState: [value: "NOT_PROVIDED" | "CAPTURE_UNAVAILABLE"]; slotReason: [value: string];
}>();
const uid = useId();
const side = ref<MediaLaterality>("UNSPECIFIED"); const toe = ref<number | null>(null);
watch(side, value => { if (value === "UNSPECIFIED") toe.value = null; });
const captureInput = ref<HTMLInputElement>(); const uploadInput = ref<HTMLInputElement>(); const replaceInput = ref<HTMLInputElement>();
const sideLabel = (value: MediaLaterality) => ({ LEFT: "왼쪽", RIGHT: "오른쪽", UNSPECIFIED: "좌우 미지정" })[value];
const sideOptions = (["UNSPECIFIED", "LEFT", "RIGHT"] as const).map(value => ({ value, label: sideLabel(value) }));
const toeOptions = computed(() => [
  { value: null, label: "지정하지 않음" },
  ...[1, 2, 3, 4, 5].map(value => ({ value, label: `${side.value === "LEFT" ? "L" : "R"}${value}${value === 1 ? " · 엄지" : ""}` })),
]);
const title = computed(() => props.kind === "FOOTPRINT" ? `${sideLabel(props.laterality)} 발도장` : props.kind === "NAIL_PHOTO" ? "발톱 사진" : "전체 발 사진");
const actionLabel = (action: string) => `${title.value}${props.asset && props.kind !== "FOOTPRINT" ? ` · ${sideLabel(props.asset.laterality)}${props.asset.toeNumber ? ` ${props.asset.toeNumber}번 발가락` : ""}` : ""}${props.photoNumber ? ` · 사진 ${props.photoNumber}` : ""} ${action}`;
const qualityLabel = (value: MediaQuality) => ({ NEEDS_REVIEW: "품질 확인 필요", USABLE: "사용 가능", UNUSABLE: "사용 불가" })[value];
const qualityOptions = ["NEEDS_REVIEW", "USABLE", "UNUSABLE"].map(value => ({ value, label: qualityLabel(value as MediaQuality) }));
const slotOptions = [{ value: "NOT_PROVIDED", label: "미제공" }, { value: "CAPTURE_UNAVAILABLE", label: "촬영 불가" }];
// FILE인데 참조 파일을 찾지 못하면 빈 칸으로 취급해 새 업로드하지 않습니다.
const emptySlot = computed(() => !props.asset && (props.kind !== "FOOTPRINT" || (!!props.footprintSlot && props.footprintSlot.state !== "FILE")));
const editable = () => props.canEdit && !props.busy;
function picked(event: Event, replacing = false): void {
  const input = event.target as HTMLInputElement; const file = input.files?.[0]; input.value = "";
  if (!editable() || !file || (replacing ? props.asset?.status !== "READY" : !emptySlot.value)) return;
  const asset = replacing ? props.asset : undefined;
  emit("pick", file, asset ? { mediaType: asset.mediaType, laterality: asset.laterality, toeNumber: asset.toeNumber, replaceAssetId: asset.id } : {
    mediaType: props.kind, laterality: props.kind === "FOOTPRINT" ? props.laterality : side.value,
    toeNumber: props.kind === "NAIL_PHOTO" && side.value !== "UNSPECIFIED" ? toe.value : null, replaceAssetId: null,
  });
}
function setQuality(value: string | string[] | undefined): void { if (editable() && typeof value === "string" && qualityOptions.some(option => option.value === value)) emit("quality", value as MediaQuality); }
function setSlot(value: string | string[] | undefined): void { if (editable() && (value === "NOT_PROVIDED" || value === "CAPTURE_UNAVAILABLE")) emit("slotState", value); }
</script>
<template>
  <article class="media-slot-card reference-box" :class="{ 'media-card': asset }" :data-slot="kind === 'FOOTPRINT' ? (!asset || footprintSlot ? `FOOTPRINT-${laterality}` : undefined) : !asset ? kind : undefined" :data-media-id="asset?.id">
    <h3>{{ title }} <span v-if="kind === 'FOOTPRINT'" class="badge">{{ need === 'REQUIRED' ? '기본 필요' : need === 'UNDECIDED' ? '유형 확인 후 결정' : '선택 항목' }}</span></h3>
    <p v-if="targetLabel" class="field-help">이 사진을 올릴 곳: {{ targetLabel }} · {{ title }}</p>
    <template v-if="asset">
      <p>{{ sideLabel(asset.laterality) }}{{ asset.toeNumber ? ` · ${asset.toeNumber}번 발가락` : '' }}</p>
      <p>{{ asset.status === 'READY' ? '파일 등록 완료' : asset.status === 'PENDING' ? '업로드 완료 확인 전' : '파일 검증 거부' }} · {{ qualityLabel(asset.assessment.quality) }}</p>
      <p class="field-help">{{ asset.source === 'QUESTIONNAIRE' ? '질문지 사진' : `방문 촬영 · ${asset.uploadedByName ?? '시술자·관리자'}` }} · {{ formatDateTime(asset.createdAt) }} · {{ asset.sizeBytes.toLocaleString() }}바이트<span v-if="asset.width && asset.height"> · {{ asset.width }} × {{ asset.height }}</span></p>
      <p v-if="asset.assessment.reason">{{ asset.assessment.reason }}</p>
      <div class="action-row">
        <template v-if="asset.status === 'READY'"><button class="secondary-button" type="button" :disabled="viewing" :aria-label="actionLabel('사진 보기')" @click="emit('view', asset)">사진 보기</button><button class="text-button" type="button" :disabled="viewing" :aria-label="actionLabel('원본 다운로드')" @click="emit('download', asset)">원본 다운로드</button></template>
        <template v-if="canEdit">
          <button v-if="asset.status === 'PENDING'" class="secondary-button" type="button" :disabled="busy" :aria-label="actionLabel('업로드 완료 확인')" @click="emit('complete', asset)">업로드 완료 확인</button>
          <template v-if="asset.status === 'READY'"><button class="secondary-button" type="button" data-test="replace" :disabled="busy" :aria-label="actionLabel('교체')" @click="replaceInput?.click()">교체</button><input ref="replaceInput" hidden data-test="replace-input" type="file" accept="image/jpeg,image/png,image/webp" :disabled="busy" @change="picked($event, true)"></template>
          <button v-if="asset.status === 'READY' || asset.status === 'PENDING'" class="danger-button" type="button" data-test="remove" :disabled="busy" :aria-label="actionLabel('파일 삭제')" @click="emit('remove', asset)">파일 삭제</button>
          <slot v-if="asset.status === 'READY'" name="capture-qr" />
        </template>
      </div>
      <div v-if="canEdit && asset.status === 'READY' && assessment" class="media-quality">
        <UiChoiceGroup :id="`${uid}-quality`" legend="품질 확인" :model-value="assessment.quality" :options="qualityOptions" :disabled="busy" @update:model-value="setQuality" />
        <UiField :id="`${uid}-quality-reason`" v-slot="field" label="품질 확인 사유" :required="assessment.quality === 'UNUSABLE'"><textarea :id="field.id" :value="assessment.reason" :disabled="busy" maxlength="500" @input="editable() && emit('assessmentReason', ($event.target as HTMLTextAreaElement).value)" /></UiField>
        <button class="secondary-button" type="button" :disabled="busy" :aria-label="actionLabel('품질 확인 기록 저장')" @click="emit('assess', asset)">품질 확인 기록 저장</button>
        <p class="field-help">흐림·잘림·좌우를 확인해 주세요. 등록과 품질 확인은 분석 성공이나 임상 정상 판정이 아닙니다.</p>
      </div>
    </template>
    <template v-else>
      <UiEmptyState :title="kind !== 'FOOTPRINT' ? '새 사진 등록' : emptySlot ? '아직 올리지 않았습니다' : '등록 파일을 확인하지 못했습니다'" />
      <p v-if="footprintSlot">{{ footprintSlot.state === 'CAPTURE_UNAVAILABLE' ? '촬영 불가' : footprintSlot.state === 'NOT_PROVIDED' ? '미제공' : '파일 참조 확인 필요' }}<span v-if="footprintSlot.reason"> · {{ footprintSlot.reason }}</span></p>
      <template v-if="canEdit && emptySlot">
        <div v-if="kind !== 'FOOTPRINT'" class="field-grid">
          <UiSelect v-model="side" data-test="laterality" label="좌우" :options="sideOptions" :disabled="busy" />
          <UiSelect v-if="kind === 'NAIL_PHOTO'" v-model="toe" data-test="toe-number" label="발가락" :options="toeOptions" :disabled="busy || side === 'UNSPECIFIED'" />
        </div>
        <div class="action-row">
          <template v-if="touch"><button :class="kind === 'FOOTPRINT' ? 'primary-button' : 'secondary-button'" type="button" :disabled="busy" :aria-label="actionLabel('사진 촬영')" @click="captureInput?.click()">사진 촬영</button><input ref="captureInput" hidden type="file" data-test="capture-input" accept="image/jpeg,image/png,image/webp" capture="environment" :disabled="busy" @change="picked"></template>
          <button :class="!touch && kind === 'FOOTPRINT' ? 'primary-button' : 'secondary-button'" type="button" :disabled="busy" :aria-label="actionLabel('이미지 업로드')" @click="uploadInput?.click()">이미지 업로드</button><input ref="uploadInput" hidden type="file" data-test="upload-input" accept="image/jpeg,image/png,image/webp" :disabled="busy" @change="picked">
          <slot name="capture-qr" />
        </div>
        <details v-if="kind === 'FOOTPRINT' && slotDraft">
          <summary>촬영 불가·미제공으로 기록</summary>
          <UiChoiceGroup :id="`${uid}-slot`" legend="발도장 제공 상태" :model-value="slotDraft.state" :options="slotOptions" :disabled="busy" @update:model-value="setSlot" />
          <UiField :id="`${uid}-slot-reason`" v-slot="field" label="촬영 사유" :required="slotDraft.state === 'CAPTURE_UNAVAILABLE'"><textarea :id="field.id" :value="slotDraft.reason" :disabled="busy" maxlength="500" @input="editable() && emit('slotReason', ($event.target as HTMLTextAreaElement).value)" /></UiField>
          <button class="secondary-button" type="button" :disabled="busy" @click="emit('saveSlot')">{{ sideLabel(laterality) }} 상태 저장</button>
        </details>
      </template>
    </template>
  </article>
</template>
<style scoped>
.media-slot-card { min-width: 0; display: grid; align-content: start; gap: .65rem; }
.media-slot-card h3, .media-slot-card p { margin: 0; overflow-wrap: anywhere; }
.media-quality { display: grid; gap: .75rem; }
</style>
