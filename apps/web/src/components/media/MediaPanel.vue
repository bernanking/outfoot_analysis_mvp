<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, ref, shallowRef, watch } from "vue";
import { mediaAssetSchema, mediaLimits, mediaSlotSchema, type MediaAsset, type MediaLaterality, type MediaListResponse, type MediaQuality, type MediaSlotRequest, type MediaType, type MediaUploadRequest } from "@outfoot/contracts";
import { assessMedia, completeMediaUpload, fetchMediaBlob, listMedia, prepareMediaUpload, putMediaFile, transferMediaFile, removeMedia, requestMediaUpload, saveMediaSlot, type MediaAccess } from "../../services/media";
import { ApiError } from "../../services/http";
import { useSessionStore } from "../../stores/session";
import { useUnsavedGuard } from "../../composables/useUnsavedGuard";
import { formatDateTime } from "../patients/patientFormat";
import UiNotice from "../ui/UiNotice.vue";
import UiConfirmDialog from "../ui/UiConfirmDialog.vue";
import UiDialog from "../ui/UiDialog.vue";
import LeaveGuardDialog from "../patients/LeaveGuardDialog.vue";

const props = withDefaults(defineProps<{ access: MediaAccess; disabled?: boolean; active?: boolean; readonlyIds?: readonly string[]; footprintRequired?: boolean }>(), { disabled: false, active: true, readonlyIds: undefined, footprintRequired: undefined });
const emit = defineEmits<{ state: [state: { readyIds: string[]; busy: boolean; unresolved: boolean; hasAssets: boolean; loaded: boolean }] }>();
const session = useSessionStore();
const data = ref<MediaListResponse | null>(null);
const loading = ref(false);
const busy = ref(false);
let transferAbort: AbortController | undefined;
let viewAbort: AbortController | undefined;
const loadError = ref("");
const message = ref("");
const uncertain = ref(false);
const refreshed = ref(false);
const listNeedsConfirmation = ref(false);
const selection = reactive({ mediaType: "FOOT_PHOTO" as MediaType, laterality: "UNSPECIFIED" as MediaLaterality, toeNumber: null as number | null, replaceAssetId: null as string | null });
const chosenFile = shallowRef<File | null>(null);
const fileInput = ref<HTMLInputElement | null>(null);
const excludedIds = ref<string[]>([]);
const assessments = reactive<Record<string, { version: number; quality: MediaQuality; reason: string }>>({});
const slots = reactive<Record<string, { version: number; state: "NOT_PROVIDED" | "CAPTURE_UNAVAILABLE"; reason: string }>>({});
type UploadJob = { kind: "upload"; file: File; body: MediaUploadRequest; stage: "reserve" | "put" | "complete"; asset?: MediaAsset; url?: string; transport?: "NODE_JSON" };
type ChangeJob = { kind: "change"; run: () => Promise<unknown>; label: string };
const pending = shallowRef<UploadJob | ChangeJob | null>(null);
const viewer = ref<{ url: string; asset: MediaAsset; zoom: number; rotation: number } | null>(null);
const viewing = ref(false);
let disposed = false;
let epoch = 0;
// 삭제 확인 대상(Task 4·재검토 P2): 고른 때의 접근·세대를 함께 둡니다. clearPrivate가 비우므로 그보다 먼저 선언합니다.
type RemoveTarget = { asset: MediaAsset; access: MediaAccess; key: string; owner: number };
const removeTarget = shallowRef<RemoveTarget | null>(null);
const accessKey = () => props.access.kind === "staff" ? `staff:${props.access.consultationId}` : `public:${props.access.token}`;
const isPublic = computed(() => props.access.kind === "public");
const footprintNeedLabel = computed(() => props.footprintRequired === undefined ? "유형 확인 후 결정" : props.footprintRequired ? "기본 필요" : "선택 항목");
const assets = computed(() => (data.value?.assets ?? []).filter(asset => (!props.readonlyIds || props.readonlyIds.includes(asset.id)) && asset.status !== "REMOVED" && String(asset.status) !== "REPLACED"));
const readyIds = computed(() => assets.value.filter(asset => asset.status === "READY" && !excludedIds.value.includes(asset.id)).map(asset => asset.id));
const unresolved = computed(() => uncertain.value || listNeedsConfirmation.value || !!pending.value || !!chosenFile.value || assets.value.some(asset => asset.status === "PENDING"));
const canEdit = computed(() => !!data.value?.canEdit && !props.readonlyIds && !props.disabled && !loading.value && !loadError.value && !busy.value && !uncertain.value && !pending.value);
const dirtyAssessmentIds = computed(() => new Set((data.value?.assets ?? []).filter(asset => {
  const draft = assessments[asset.id]; return draft && (draft.version !== asset.assessment.version || draft.quality !== asset.assessment.quality || draft.reason !== (asset.assessment.reason ?? ""));
}).map(asset => asset.id)));
const dirtySlotSides = computed(() => new Set((data.value?.slots ?? []).filter(slot => {
  const draft = slots[slot.laterality]; return draft && (draft.version !== slot.version || draft.state !== (slot.state === "CAPTURE_UNAVAILABLE" ? "CAPTURE_UNAVAILABLE" : "NOT_PROVIDED") || draft.reason !== (slot.reason ?? ""));
}).map(slot => slot.laterality)));
const metadataDirty = computed(() => !!dirtyAssessmentIds.value.size || !!dirtySlotSides.value.size);
const guard = useUnsavedGuard({ isDirty: () => !isPublic.value && (!!chosenFile.value || !!pending.value || uncertain.value || metadataDirty.value), isBusy: () => !isPublic.value && busy.value });
const typeLabel = (value: MediaType) => ({ FOOT_PHOTO: "전체 발 사진", NAIL_PHOTO: "발톱 사진", FOOTPRINT: "발도장" })[value];
const sideLabel = (value: MediaLaterality) => ({ LEFT: "왼쪽", RIGHT: "오른쪽", UNSPECIFIED: "좌우 미지정" })[value];
const qualityLabel = (value: MediaQuality) => ({ NEEDS_REVIEW: "품질 확인 필요", USABLE: "사용 가능", UNUSABLE: "사용 불가" })[value];
const statusLabel = (asset: MediaAsset) => asset.status === "READY" ? "파일 등록 완료" : asset.status === "PENDING" ? "업로드 완료 확인 전" : "파일 검증 거부";
const canReplaceOrRemove = (asset: MediaAsset) => isPublic.value || asset.source === "STAFF";
const ownerCurrent = (owner: number) => !disposed && owner === epoch && (isPublic.value || session.status === "authenticated");
async function mayApply(owner: number): Promise<boolean> { return ownerCurrent(owner) && (isPublic.value || await guard.settleLeave()) && ownerCurrent(owner); }
function closeViewer(): void { if (viewer.value) URL.revokeObjectURL(viewer.value.url); viewer.value = null; }
function clearPrivate(): void {
  transferAbort?.abort(); transferAbort=undefined;
  viewAbort?.abort(); viewAbort=undefined;
  epoch++; closeViewer(); removeTarget.value = null; data.value = null; chosenFile.value = null; pending.value = null; uncertain.value = false;
  busy.value = false; loading.value = false; viewing.value = false; listNeedsConfirmation.value = false; message.value = ""; loadError.value = ""; excludedIds.value = [];
  for (const key of Object.keys(assessments)) delete assessments[key];
  for (const key of Object.keys(slots)) delete slots[key];
}
function showError(error: unknown): string {
  if (error instanceof ApiError && error.code === "VERSION_CONFLICT") return "다른 사용자가 먼저 변경했습니다. 현재 파일 목록을 확인해 주세요.";
  if (error instanceof ApiError && error.code === "FORBIDDEN") return "파일을 바꿀 권한이 없습니다. 현재 권한과 목록을 다시 확인해 주세요.";
  if (error instanceof ApiError && error.code === "NOT_FOUND") return "파일 또는 상담을 찾을 수 없습니다. 현재 목록을 다시 확인해 주세요.";
  return "처리 결과를 확인하지 못했습니다. 현재 목록을 다시 확인하거나 같은 요청을 다시 확인해 주세요.";
}
async function refresh(): Promise<void> {
  if (busy.value || loading.value || !props.active || (!isPublic.value && session.status !== "authenticated")) return;
  const owner = epoch; const access = { ...props.access };
  const preserveAssessments = new Set(dirtyAssessmentIds.value); const preserveSlots = new Set(dirtySlotSides.value);
  loading.value = true; loadError.value = "";
  try {
    const result = await listMedia(access);
    if (!ownerCurrent(owner)) return;
    data.value = result; refreshed.value = true; listNeedsConfirmation.value = false;
    for (const asset of result.assets) if (!preserveAssessments.has(asset.id)) assessments[asset.id] = { version: asset.assessment.version, quality: asset.assessment.quality, reason: asset.assessment.reason ?? "" };
    for (const slot of result.slots) if (!preserveSlots.has(slot.laterality)) slots[slot.laterality] = { version: slot.version, state: slot.state === "CAPTURE_UNAVAILABLE" ? "CAPTURE_UNAVAILABLE" : "NOT_PROVIDED", reason: slot.reason ?? "" };
  } catch (error) { if (ownerCurrent(owner)) { loadError.value = showError(error); refreshed.value = false; listNeedsConfirmation.value = true; } }
  finally { if (ownerCurrent(owner)) loading.value = false; }
}
function resetMetadata(): void {
  if (busy.value || loading.value || !data.value) return;
  for (const asset of data.value.assets) assessments[asset.id] = { version: asset.assessment.version, quality: asset.assessment.quality, reason: asset.assessment.reason ?? "" };
  for (const slot of data.value.slots) slots[slot.laterality] = { version: slot.version, state: slot.state === "CAPTURE_UNAVAILABLE" ? "CAPTURE_UNAVAILABLE" : "NOT_PROVIDED", reason: slot.reason ?? "" };
}
function applyMutationResult(result: unknown): void {
  if (!data.value) return;
  const asset = mediaAssetSchema.safeParse(result);
  if (asset.success) {
    data.value.assets = [...data.value.assets.filter(item => item.id !== asset.data.id), asset.data];
    assessments[asset.data.id] = { version: asset.data.assessment.version, quality: asset.data.assessment.quality, reason: asset.data.assessment.reason ?? "" };
    return;
  }
  const slot = mediaSlotSchema.safeParse(result);
  if (slot.success) {
    data.value.slots = data.value.slots.map(item => item.laterality === slot.data.laterality ? slot.data : item);
    slots[slot.data.laterality] = { version: slot.data.version, state: slot.data.state === "CAPTURE_UNAVAILABLE" ? "CAPTURE_UNAVAILABLE" : "NOT_PROVIDED", reason: slot.data.reason ?? "" };
  }
}
function fileChanged(event: Event): void {
  if (!canEdit.value) return;
  chosenFile.value = (event.target as HTMLInputElement).files?.[0] ?? null;
  message.value = "";
}
function replace(asset: MediaAsset): void {
  if (!canEdit.value || !canReplaceOrRemove(asset)) return;
  Object.assign(selection, { mediaType: asset.mediaType, laterality: asset.laterality, toeNumber: asset.toeNumber, replaceAssetId: asset.id });
  chosenFile.value = null; if (fileInput.value) fileInput.value.value = "";
  fileInput.value?.focus(); message.value = "교체할 파일을 선택해 주세요. 새 파일의 완료 확인 전에는 현재 파일을 유지합니다.";
}
function clearSelection(): void { chosenFile.value = null; selection.replaceAssetId = null; if (fileInput.value) fileInput.value.value = ""; }
async function upload(): Promise<void> {
  if (!canEdit.value || !chosenFile.value) return;
  const file = chosenFile.value; const owner = epoch; busy.value = true; message.value = "파일 형식과 크기를 확인하고 있습니다.";
  try {
    const body = await prepareMediaUpload(file, { ...selection, toeNumber: selection.mediaType === "NAIL_PHOTO" ? selection.toeNumber : null });
    if (!await mayApply(owner)) return;
    pending.value = { kind: "upload", file, body, stage: "reserve" };
  } catch (error) { if (ownerCurrent(owner)) message.value = error instanceof Error ? error.message : "파일을 읽지 못했습니다."; }
  finally { if (ownerCurrent(owner)) { busy.value = false; guard.clearBusy(); } }
  if (ownerCurrent(owner) && pending.value) await execute();
}
async function execute(reupload = false): Promise<void> {
  const job = pending.value;
  // 이전 목록 조회가 끝나기 전에 재시도하면 그 응답이 완료 결과를 덮을 수 있습니다.
  // 조회와 변경을 직렬화하고, 변경 성공 뒤에는 새 목록 확인까지 제출을 막습니다.
  if (!job || busy.value || loading.value || props.disabled) return;
  const owner = epoch; const access = { ...props.access };
  busy.value = true; uncertain.value = false; refreshed.value = false; message.value = "파일 요청을 처리하고 있습니다.";
  try {
    let result: unknown;
    if (job.kind === "change") result = await job.run();
    else {
      if (reupload) job.stage = "reserve";
      if (job.stage === "reserve") {
        const reserved = await requestMediaUpload(access, job.body);
        if (!await mayApply(owner)) return;
        job.asset = reserved.asset;
        if (reserved.asset.status === "READY") job.stage = "complete";
        else {
          if (!reserved.uploadUrl) throw new ApiError(0, "INVALID_RESPONSE");
          job.url = reserved.uploadUrl; job.transport = reserved.transport; job.stage = "put";
        }
      }
      if (job.stage === "put") {
        // 전송 응답이 유실돼도 완료 확인부터 재시도합니다. 원본 재전송은 별도 버튼으로 명시합니다.
        job.stage = "complete";
        transferAbort = new AbortController();
        if(job.transport === "NODE_JSON") await transferMediaFile(access,job.asset!.id,job.file,transferAbort.signal);
        else await putMediaFile(job.url!, job.file,transferAbort.signal);
        if (!await mayApply(owner)) return;
      }
      result = await completeMediaUpload(access, job.asset!.id);
    }
    if (!await mayApply(owner)) return;
    applyMutationResult(result); listNeedsConfirmation.value = true;
    pending.value = null; uncertain.value = false; clearSelection(); message.value = "파일 처리 결과를 확인했습니다. 등록 완료는 분석 성공을 뜻하지 않습니다.";
  } catch (error) {
    if (!await mayApply(owner)) return;
    uncertain.value = true; message.value = showError(error);
  } finally { if (ownerCurrent(owner)) { busy.value = false; guard.clearBusy(); } }
  if (ownerCurrent(owner) && !pending.value) await refresh();
}
async function change(run: () => Promise<unknown>, label: string): Promise<void> {
  if (!canEdit.value) return;
  pending.value = { kind: "change", run, label }; await execute();
}
// 파일 삭제는 대상 정보가 있는 확인 뒤에만 요청합니다(Task 4). 취소하면 아무것도 보내지 않습니다.
// 확인할 때 고른 때와 같은 접근·세대인지 보고, 고른 때의 접근과 ID·버전만 보냅니다. 최신 버전이나 다른 파일로 바꾸지 않습니다(재검토 P2).
function askRemove(asset: MediaAsset): void { if (canReplaceOrRemove(asset)) removeTarget.value = { asset, access: { ...props.access }, key: accessKey(), owner: epoch }; }
function confirmRemove(): void {
  const target = removeTarget.value; removeTarget.value = null;
  if (!target || !ownerCurrent(target.owner) || target.key !== accessKey()) return;
  const { access } = target; const body = { id: target.asset.id, version: target.asset.version };
  void change(() => removeMedia(access, body), "파일 삭제");
}
function complete(asset: MediaAsset): void { const access = { ...props.access }; void change(() => completeMediaUpload(access, asset.id), "완료 확인"); }
function assess(asset: MediaAsset): void {
  const draft = assessments[asset.id]; if (!draft) return;
  if (draft.quality === "UNUSABLE" && !draft.reason.trim()) { message.value = "사용 불가 사유를 입력해 주세요."; return; }
  const body = { version: draft.version, quality: draft.quality, reason: draft.reason.trim() || null };
  void change(() => assessMedia(asset.id, body), "품질 확인 기록");
}
function saveSlot(side: "LEFT" | "RIGHT"): void {
  if (props.access.kind !== "staff") return;
  const draft = slots[side]; const slot = data.value?.slots.find(item => item.laterality === side); if (!draft || !slot) return;
  if (draft.state === "CAPTURE_UNAVAILABLE" && !draft.reason.trim()) { message.value = "촬영 불가 사유를 입력해 주세요."; return; }
  const id = props.access.consultationId; const body: MediaSlotRequest = { ...draft, reason: draft.reason.trim() || null };
  void change(() => saveMediaSlot(id, side, body), "발도장 상태 기록");
}
function restart(): void {
  if (!refreshed.value || loading.value || busy.value || props.disabled) return;
  pending.value = null; uncertain.value = false; clearSelection(); resetMetadata(); message.value = "현재 목록을 기준으로 새 작업을 시작합니다. 완료 확인 전 파일은 확인하거나 삭제해 주세요.";
}
async function view(asset: MediaAsset, download = false): Promise<void> {
  if (viewing.value) return;
  const owner = epoch; const access = { ...props.access }; viewing.value = true;
  try {
    viewAbort=new AbortController();
    const blob = await fetchMediaBlob(access, asset.id, viewAbort.signal);
    if (!ownerCurrent(owner)) return;
    const url = URL.createObjectURL(blob);
    if (download) {
      const link = document.createElement("a"); link.href = url; link.download = `${typeLabel(asset.mediaType)}-${sideLabel(asset.laterality)}.${asset.mimeType === "image/jpeg" ? "jpg" : asset.mimeType === "image/png" ? "png" : "webp"}`;
      link.click(); setTimeout(() => URL.revokeObjectURL(url), 0);
    } else { closeViewer(); viewer.value = { url, asset, zoom: 1, rotation: 0 }; }
  } catch (error) { if (ownerCurrent(owner)) message.value = showError(error); }
  finally { if (ownerCurrent(owner)) viewing.value = false; }
}
function toggleIncluded(id: string): void { if (props.disabled || busy.value || uncertain.value) return; excludedIds.value = excludedIds.value.includes(id) ? excludedIds.value.filter(item => item !== id) : [...excludedIds.value, id]; }
function beforeUnload(event: BeforeUnloadEvent): void { if ((isPublic.value || session.status === "authenticated") && (busy.value || chosenFile.value || pending.value || metadataDirty.value)) { event.preventDefault(); event.returnValue = ""; } }
watch(() => session.status, status => { if (!isPublic.value && status !== "authenticated") clearPrivate(); }, { flush: "sync" });
watch(() => props.active, active => { if (active && !data.value) void refresh(); }, { immediate: true });
watch(accessKey, () => { clearPrivate(); if (props.active) void refresh(); }, { flush: "sync" });
watch([readyIds, busy, unresolved, assets, data, loading, chosenFile], () => {
  if (!disposed) emit("state", { readyIds: [...readyIds.value], busy: busy.value || loading.value, unresolved: unresolved.value, hasAssets: assets.value.length > 0 || !!chosenFile.value || !!pending.value, loaded: !!data.value });
}, { immediate: true, flush: "sync" });
window.addEventListener("beforeunload", beforeUnload);
onBeforeUnmount(() => { disposed = true; clearPrivate(); window.removeEventListener("beforeunload", beforeUnload); });
</script>

<template>
  <section v-if="isPublic || session.status === 'authenticated'" class="media-panel form-stack" aria-label="사진과 발도장 파일">
    <UiNotice title="사진 안내">JPEG·PNG·WebP, 파일당 10MiB 이하입니다. 전체 발과 문제 부위를 밝고 선명하게 촬영하고 좌우를 확인해 주세요. 파일 등록·수동 품질 확인은 측정이나 분석 성공이 아닙니다.</UiNotice>
    <UiNotice v-if="loadError" live tone="danger" title="파일 목록을 확인하지 못했습니다">{{ loadError }}</UiNotice>
    <UiNotice v-if="message" live :tone="uncertain ? 'warning' : 'info'" :title="busy ? '처리 중' : uncertain ? '파일 처리 결과 확인 필요' : '파일 안내'">{{ message }}</UiNotice>
    <div class="action-row"><button class="secondary-button" type="button" :disabled="busy || loading || disabled" @click="refresh">{{ loading ? '파일 목록 불러오는 중…' : '파일 목록 다시 확인' }}</button><button v-if="metadataDirty" class="secondary-button" type="button" :disabled="busy || loading || !!loadError || disabled" @click="resetMetadata">품질·사유 입력 버리고 현재 값 사용</button></div>
    <UiNotice v-if="metadataDirty" title="저장하지 않은 품질·사유 입력이 있습니다">목록을 다시 읽어도 입력과 편집 기준 버전은 유지합니다. 카드에 표시된 저장 상태와 비교하거나 현재 값으로 다시 시작해 주세요.</UiNotice>
    <div v-if="pending && uncertain" class="surface-card form-stack"><p>앞선 요청과 선택 파일은 이 화면 메모리에만 보관됩니다. 새로고침하면 사라집니다. 현재 목록 확인과 새 작업 시작은 별개입니다.</p><div class="action-row"><button class="primary-button" type="button" :disabled="busy || loading || disabled" @click="execute()">같은 파일 요청 다시 확인</button><button v-if="pending.kind === 'upload' && pending.asset" class="secondary-button" type="button" :disabled="busy || loading || disabled" @click="execute(true)">같은 파일 다시 전송</button><button class="secondary-button" type="button" :disabled="!refreshed || busy || loading || disabled" @click="restart">현재 목록으로 새 작업 시작</button></div></div>
    <template v-if="data">
      <p v-if="!data.canEdit || readonlyIds" class="field-help">조회 전용입니다. 허용된 파일만 열거나 내려받을 수 있습니다.</p>
      <section v-if="!isPublic && !readonlyIds" class="surface-card form-stack"><h2>좌우 발도장 · {{ footprintNeedLabel }}</h2><p>일반 발 사진과 접촉 발도장을 구분합니다. 미제공·촬영 불가·품질 확인 필요는 서로 다른 상태입니다.</p><div class="media-slots"><div v-for="slot in data.slots" :key="slot.laterality" class="reference-box"><h3>{{ sideLabel(slot.laterality) }} 발도장</h3><p>{{ slot.state === 'FILE' ? '파일 등록됨' : slot.state === 'CAPTURE_UNAVAILABLE' ? '촬영 불가' : '미제공' }}<span v-if="slot.reason"> · {{ slot.reason }}</span></p><template v-if="data.canEdit && slots[slot.laterality]"><label class="stacked-label">파일 없는 상태<select v-model="slots[slot.laterality]!.state" :disabled="!canEdit || slot.state === 'FILE'"><option value="NOT_PROVIDED">미제공</option><option value="CAPTURE_UNAVAILABLE">촬영 불가</option></select></label><label class="stacked-label">사유<textarea v-model="slots[slot.laterality]!.reason" maxlength="500" :disabled="!canEdit || slot.state === 'FILE'" /></label><button class="secondary-button" type="button" :disabled="!canEdit || slot.state === 'FILE'" @click="saveSlot(slot.laterality)">{{ sideLabel(slot.laterality) }} 상태 저장</button><p v-if="slot.state === 'FILE'" class="field-help">파일 없는 상태로 바꾸려면 해당 파일을 먼저 삭제해 주세요.</p></template></div></div></section>
      <section v-if="data.canEdit && !readonlyIds" class="surface-card form-stack"><h2>{{ selection.replaceAssetId ? '파일 교체' : '사진·발도장 추가' }}</h2><fieldset class="form-stack media-upload" :disabled="!canEdit"><div class="field-grid"><label class="stacked-label">파일 유형<select v-model="selection.mediaType" :disabled="!!selection.replaceAssetId" @change="selection.toeNumber = null; selection.laterality = selection.mediaType === 'FOOTPRINT' ? 'LEFT' : 'UNSPECIFIED'"><option value="FOOT_PHOTO">전체 발 사진</option><option value="NAIL_PHOTO">발톱 사진</option><option v-if="!isPublic" value="FOOTPRINT">발도장</option></select></label><label class="stacked-label">좌우<select v-model="selection.laterality" :disabled="!!selection.replaceAssetId" @change="selection.toeNumber = null"><option v-if="selection.mediaType !== 'FOOTPRINT'" value="UNSPECIFIED">좌우 미지정</option><option value="LEFT">왼쪽</option><option value="RIGHT">오른쪽</option></select></label><label v-if="selection.mediaType === 'NAIL_PHOTO'" class="stacked-label">발가락 번호<select v-model="selection.toeNumber" :disabled="selection.laterality === 'UNSPECIFIED' || !!selection.replaceAssetId"><option :value="null">미지정</option><option v-for="toe in 5" :key="toe" :value="toe">{{ selection.laterality === 'LEFT' ? 'L' : 'R' }}{{ toe }}{{ toe === 1 ? ' · 엄지' : '' }}</option></select></label></div><label class="stacked-label">선택할 파일<input ref="fileInput" type="file" accept="image/jpeg,image/png,image/webp" @change="fileChanged"></label><p v-if="chosenFile">선택 파일 {{ (chosenFile.size / 1024).toFixed(1) }}KiB · 파일명은 서버에 보내지 않습니다.</p><div class="action-row"><button class="primary-button" type="button" :disabled="!chosenFile" @click="upload">파일 올리기</button><button class="secondary-button" type="button" @click="clearSelection">파일 선택 취소</button></div></fieldset><p class="field-help">{{ isPublic ? `이 링크에서 최대 ${mediaLimits.perQuestionnaire}장` : `상담당 최대 ${mediaLimits.perConsultation}개` }}. 파일 검사가 끝나 등록 완료로 표시된 파일만 첨부됩니다.</p></section>
      <p v-if="!assets.length && !loading" class="empty-panel">등록된 파일이 없습니다.</p>
      <article v-for="asset in assets" :key="asset.id" class="surface-card form-stack media-card" :data-media-id="asset.id"><h3>{{ typeLabel(asset.mediaType) }} · {{ sideLabel(asset.laterality) }}<span v-if="asset.toeNumber"> · {{ asset.laterality === 'LEFT' ? 'L' : 'R' }}{{ asset.toeNumber }}</span></h3><p>{{ statusLabel(asset) }} · {{ qualityLabel(asset.assessment.quality) }}</p><p class="field-help">{{ asset.source === 'QUESTIONNAIRE' ? '질문지 사진' : asset.uploadedByName ?? '시술자·관리자' }} · {{ formatDateTime(asset.createdAt) }} · {{ (asset.sizeBytes / 1024).toFixed(1) }}KiB<span v-if="asset.width && asset.height"> · {{ asset.width }} × {{ asset.height }}px</span></p><p v-if="!isPublic && asset.source === 'QUESTIONNAIRE'" class="field-help">제출 원본 사진은 보존되며 교체하거나 삭제할 수 없습니다.</p><p v-if="asset.assessment.reason">품질 확인 사유: {{ asset.assessment.reason }}</p><label v-if="isPublic && asset.status === 'READY'" class="checkbox-row"><input type="checkbox" :checked="!excludedIds.includes(asset.id)" :disabled="disabled || busy || uncertain" @change="toggleIncluded(asset.id)"> 질문지 제출에 첨부</label><div class="action-row"><button v-if="asset.status === 'READY'" class="secondary-button" type="button" :disabled="viewing" @click="view(asset)">사진 보기</button><button v-if="asset.status === 'READY'" class="secondary-button" type="button" :disabled="viewing" @click="view(asset, true)">원본 다운로드</button><button v-if="asset.status === 'PENDING' && data.canEdit && !readonlyIds" class="secondary-button" type="button" :disabled="!canEdit" @click="complete(asset)">업로드 완료 다시 확인</button><button v-if="asset.status === 'READY' && data.canEdit && !readonlyIds && canReplaceOrRemove(asset)" class="secondary-button" type="button" :disabled="!canEdit" @click="replace(asset)">다른 파일로 교체</button><button v-if="data.canEdit && !readonlyIds && canReplaceOrRemove(asset)" data-test="remove" class="danger-button" type="button" :disabled="!canEdit" @click="askRemove(asset)">파일 삭제</button></div><div v-if="!isPublic && data.canEdit && !readonlyIds && asset.status === 'READY' && assessments[asset.id]" class="form-stack"><label class="stacked-label">수동 품질 확인<select v-model="assessments[asset.id]!.quality" :disabled="!canEdit"><option value="NEEDS_REVIEW">품질 확인 필요</option><option value="USABLE">사용 가능</option><option value="UNUSABLE">사용 불가</option></select></label><label class="stacked-label">품질 확인 사유<textarea v-model="assessments[asset.id]!.reason" :disabled="!canEdit" maxlength="500" /></label><button class="secondary-button" type="button" :disabled="!canEdit" @click="assess(asset)">품질 확인 기록 저장</button><p class="field-help">흐림·잘림·좌우를 확인하고 부족하면 재촬영 후 교체해 주세요. 임상 정상 판정이나 분석 결과가 아닙니다.</p></div></article>
    </template>
    <UiDialog v-if="viewer" :title="`${typeLabel(viewer.asset.mediaType)} · ${sideLabel(viewer.asset.laterality)}`" @close="closeViewer"><div class="media-viewer"><img :src="viewer.url" alt="권한 확인 후 불러온 상담 사진" :style="{ transform: `rotate(${viewer.rotation}deg) scale(${viewer.zoom})` }"></div><p class="field-help">확대·회전은 보기 설정이며 저장된 원본을 바꾸지 않습니다.</p><div class="action-row"><button class="secondary-button" type="button" @click="viewer.zoom = Math.min(3, viewer.zoom + 0.25)">확대</button><button class="secondary-button" type="button" @click="viewer.zoom = Math.max(0.5, viewer.zoom - 0.25)">축소</button><button class="secondary-button" type="button" @click="viewer.rotation = (viewer.rotation + 90) % 360">90도 회전</button><button class="secondary-button" type="button" @click="closeViewer">닫기</button></div></UiDialog>
    <UiConfirmDialog v-if="removeTarget" title="파일을 삭제할까요?" confirm-label="파일 삭제" :target="[{ label: '파일', value: `${typeLabel(removeTarget.asset.mediaType)} · ${sideLabel(removeTarget.asset.laterality)}` }, { label: '등록', value: formatDateTime(removeTarget.asset.createdAt) }]" @confirm="confirmRemove" @cancel="removeTarget = null"><p v-if="isPublic">이 사진은 질문지에 첨부되지 않습니다.</p><p v-else>목록과 좌우 칸에서 빠집니다. 원본 기록은 보존되며 화면에서 되돌릴 수 없습니다.</p></UiConfirmDialog>
    <LeaveGuardDialog v-if="guard.pending.value" :pending="guard.pending.value" unsaved-title="확인하지 않은 파일 작업이 있습니다" unsaved-text="이동하면 선택한 파일과 확인 중인 요청을 화면에서 잃습니다. 서버의 파일은 자동으로 삭제되지 않습니다." busy-text="다시 상담을 열어 파일 목록과 완료 여부를 확인해 주세요." @stay="guard.stay()" @leave="guard.leave()" />
  </section>
</template>

<style scoped>
.media-slots { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1rem; }
.media-panel, .media-card, .media-upload { min-width: 0; }
.media-panel p, .media-panel h3 { overflow-wrap: anywhere; }
.media-panel input[type="file"] { max-width: 100%; }
.media-viewer { overflow: auto; display: grid; place-items: center; min-height: 14rem; max-height: 55vh; padding: 2rem; }
.media-viewer img { max-width: 100%; max-height: 45vh; object-fit: contain; }
@media (max-width: 767px) { .media-slots { grid-template-columns: minmax(0, 1fr); } }
</style>
