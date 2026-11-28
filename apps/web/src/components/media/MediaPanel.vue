<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, ref, shallowRef, watch } from "vue";
import { mediaAssetSchema, mediaLimits, mediaMimeSchema, mediaSlotSchema, type MediaAsset, type MediaLaterality, type MediaListResponse, type MediaQuality, type MediaSlotRequest, type MediaType, type MediaUploadRequest } from "@outfoot/contracts";
import { assessMedia, completeMediaUpload, fetchMediaBlob, listMedia, prepareMediaUpload, putMediaFile, transferMediaFile, removeMedia, requestMediaUpload, saveMediaSlot, type MediaAccess, type MediaSelection } from "../../services/media";
import { ApiError } from "../../services/http";
import { useSessionStore } from "../../stores/session";
import { useUnsavedGuard } from "../../composables/useUnsavedGuard";
import { formatDateTime } from "../patients/patientFormat";
import UiNotice from "../ui/UiNotice.vue";
import UiConfirmDialog from "../ui/UiConfirmDialog.vue";
import UiDialog from "../ui/UiDialog.vue";
import UiSelect from "../ui/UiSelect.vue";
import MediaSlotCard from "./MediaSlotCard.vue";
import MediaInlinePreview from "./MediaInlinePreview.vue";
import CaptureQr from "./CaptureQr.vue";
import { useTouchInput } from "../../app/useTouchInput";
import LeaveGuardDialog from "../patients/LeaveGuardDialog.vue";

const props = withDefaults(defineProps<{ access: MediaAccess; disabled?: boolean; active?: boolean; readonlyIds?: readonly string[]; allowSubmittedAssessment?: boolean; footprintRequired?: boolean; confirmBeforeUpload?: boolean; targetLabel?: string; showQr?: boolean }>(), { disabled: false, active: true, readonlyIds: undefined, allowSubmittedAssessment: false, footprintRequired: undefined, confirmBeforeUpload: false, targetLabel: "현재 상담", showQr: true });
const emit = defineEmits<{ state: [state: { readyIds: string[]; busy: boolean; unresolved: boolean; loaded: boolean }] }>();
const session = useSessionStore();
const touch = useTouchInput();
const qrConsultationId = computed(() => props.access.kind === "staff" && props.showQr && !touch.value ? props.access.consultationId : null);
const staffWork = computed(() => props.access.kind === "staff" && !props.readonlyIds);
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
type SelectedPhoto = { file: File; url: string };
const selectedPhotos = shallowRef<SelectedPhoto[]>([]);
type CaptureCandidate = { file: File; previewUrl: string; epoch: number; consultationId: string; slotKey: string; selection: MediaSelection; targetLabel: string };
const captureCandidate = shallowRef<CaptureCandidate | null>(null);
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
const assets = computed(() => (data.value?.assets ?? []).filter(asset => (!props.readonlyIds || props.readonlyIds.includes(asset.id)) && (!staffWork.value || asset.source !== "QUESTIONNAIRE") && (!isPublic.value || asset.mediaType !== "FOOTPRINT") && asset.status !== "REMOVED" && String(asset.status) !== "REPLACED"));
const availablePhotoSlots = computed(() => selection.replaceAssetId ? 1 : mediaLimits.perQuestionnaire - assets.value.filter(asset => asset.status === "READY" || asset.status === "PENDING").length);
const photoSlots = computed(() => availablePhotoSlots.value - selectedPhotos.value.length);
const readyIds = computed(() => assets.value.filter(asset => asset.status === "READY" && !excludedIds.value.includes(asset.id)).map(asset => asset.id));
const unresolved = computed(() => uncertain.value || listNeedsConfirmation.value || !!pending.value || !!chosenFile.value || selectedPhotos.value.length > 0 || !!captureCandidate.value || assets.value.some(asset => asset.status === "PENDING"));
const mutationUnlocked = computed(() => !!data.value?.canEdit && !props.disabled && !loading.value && !loadError.value && !busy.value && !uncertain.value && !pending.value);
const canEdit = computed(() => !props.readonlyIds && mutationUnlocked.value && !captureCandidate.value);
// readonlyIds는 원본 변경을 허용하지 않습니다. ②에서 명시 연결한 제출 사진의 별도 품질 기록만 엽니다.
function assessmentAllowed(asset: MediaAsset): boolean {
  return !isPublic.value && !!data.value?.canEdit && asset.status === "READY" && assets.value.some(item => item.id === asset.id)
    && (!props.readonlyIds || props.allowSubmittedAssessment && asset.source === "QUESTIONNAIRE" && props.readonlyIds.includes(asset.id));
}
const canAssess = (asset: MediaAsset) => assessmentAllowed(asset) && mutationUnlocked.value && !captureCandidate.value;
const dirtyAssessmentIds = computed(() => new Set((data.value?.assets ?? []).filter(asset => {
  const draft = assessments[asset.id]; return draft && (draft.version !== asset.assessment.version || draft.quality !== asset.assessment.quality || draft.reason !== (asset.assessment.reason ?? ""));
}).map(asset => asset.id)));
const dirtySlotSides = computed(() => new Set((data.value?.slots ?? []).filter(slot => {
  const draft = slots[slot.laterality]; return draft && (draft.version !== slot.version || draft.state !== (slot.state === "CAPTURE_UNAVAILABLE" ? "CAPTURE_UNAVAILABLE" : "NOT_PROVIDED") || draft.reason !== (slot.reason ?? ""));
}).map(slot => slot.laterality)));
const metadataDirty = computed(() => !!dirtyAssessmentIds.value.size || !!dirtySlotSides.value.size);
const guard = useUnsavedGuard({ isDirty: () => !isPublic.value && (!!chosenFile.value || !!pending.value || !!captureCandidate.value || uncertain.value || metadataDirty.value), isBusy: () => !isPublic.value && busy.value });
const typeLabel = (value: MediaType) => ({ FOOT_PHOTO: isPublic.value ? "상담 부위 사진" : "전체 발 사진", NAIL_PHOTO: "발톱 사진", FOOTPRINT: "발도장" })[value];
const sideLabel = (value: MediaLaterality) => ({ LEFT: "왼쪽", RIGHT: "오른쪽", UNSPECIFIED: "좌우 미지정" })[value];
const qualityLabel = (value: MediaQuality) => ({ NEEDS_REVIEW: "품질 확인 필요", USABLE: "사용 가능", UNUSABLE: "사용 불가" })[value];
const mediaTypeOptions = computed(() => (["FOOT_PHOTO", "NAIL_PHOTO", "FOOTPRINT"] as const)
  .filter(value => value !== "FOOTPRINT" || !isPublic.value).map(value => ({ value, label: typeLabel(value) })));
const lateralityOptions = computed(() => (["UNSPECIFIED", "LEFT", "RIGHT"] as const)
  .filter(value => value !== "UNSPECIFIED" || selection.mediaType !== "FOOTPRINT").map(value => ({ value, label: sideLabel(value) })));
const toeOptions = computed(() => [
  { value: null, label: "미지정" },
  ...[1, 2, 3, 4, 5].map(value => ({ value, label: `${selection.laterality === "LEFT" ? "L" : "R"}${value}${value === 1 ? " · 엄지" : ""}` })),
]);
const qualityOptions = (["NEEDS_REVIEW", "USABLE", "UNUSABLE"] as const).map(value => ({ value, label: qualityLabel(value) }));
const statusLabel = (asset: MediaAsset) => asset.status === "READY" ? "파일 등록 완료" : asset.status === "PENDING" ? "업로드 완료 확인 전" : "파일 검증 거부";
const canReplaceOrRemove = (asset: MediaAsset) => isPublic.value || asset.source === "STAFF";
const ownerCurrent = (owner: number) => !disposed && owner === epoch && (isPublic.value || session.status === "authenticated");
async function mayApply(owner: number): Promise<boolean> { return ownerCurrent(owner) && (isPublic.value || await guard.settleLeave()) && ownerCurrent(owner); }
function closeViewer(): void { if (viewer.value) URL.revokeObjectURL(viewer.value.url); viewer.value = null; }
function clearPrivate(): void {
  transferAbort?.abort(); transferAbort=undefined;
  viewAbort?.abort(); viewAbort=undefined;
  epoch++; closeViewer(); closeSideBySide(); clearCaptureCandidate(); clearSelection(); removeTarget.value = null; data.value = null; pending.value = null; uncertain.value = false;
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
    if (!result.canEdit) clearCaptureCandidate();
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

// 카드에는 상태 머신을 복사하지 않습니다. 선택 순간의 대상 네 값을 부모에 고정합니다.
function pickFromCard(file: File, target: MediaSelection): void {
  if (!canEdit.value) return;
  // 확인 여부는 선택 순간에 고정하며, 이후 입력 방식이 바뀌어도 전송하지 않습니다.
  if (props.access.kind === "staff" && (props.confirmBeforeUpload || touch.value)) {
    const slotKey = target.mediaType === "FOOTPRINT" ? `FOOTPRINT-${target.laterality}` : target.mediaType;
    const destination = target.mediaType === "FOOTPRINT" ? `${sideLabel(target.laterality)} 발도장` : `${typeLabel(target.mediaType)} · ${sideLabel(target.laterality)}${target.toeNumber ? ` ${target.laterality === 'LEFT' ? 'L' : 'R'}${target.toeNumber}` : ''}`;
    try {
      captureCandidate.value = { file, previewUrl: URL.createObjectURL(file), epoch, consultationId: props.access.consultationId, slotKey, selection: { ...target }, targetLabel: `${props.targetLabel} · ${destination}` };
      message.value = "";
    } catch { message.value = "선택한 사진의 미리보기를 만들지 못했습니다. 파일을 다시 선택해 주세요."; }
    return;
  }
  Object.assign(selection, target); chosenFile.value = file; void upload();
}
function clearCaptureCandidate(): void {
  if (captureCandidate.value) URL.revokeObjectURL(captureCandidate.value.previewUrl);
  captureCandidate.value = null;
  if (fileInput.value) fileInput.value.value = "";
}
function confirmCapture(): void {
  const candidate = captureCandidate.value;
  if (!candidate) return;
  if (!ownerCurrent(candidate.epoch) || props.access.kind !== "staff" || props.access.consultationId !== candidate.consultationId || props.readonlyIds) { clearCaptureCandidate(); return; }
  if (!mutationUnlocked.value) return;
  clearCaptureCandidate(); // 미리보기만 해제합니다. 같은 File은 기존 pending 상태 머신으로 넘깁니다.
  Object.assign(selection, candidate.selection); chosenFile.value = candidate.file; void upload();
}
const footprintCards = computed(() => (["LEFT", "RIGHT"] as const).map(side => {
  const slot = data.value?.slots.find(item => item.laterality === side);
  const asset = slot?.state === "FILE" ? assets.value.find(item => item.id === slot.mediaId && item.mediaType === "FOOTPRINT" && item.laterality === side)
    : assets.value.find(item => item.mediaType === "FOOTPRINT" && item.laterality === side && item.status === "PENDING");
  return { side, slot, asset };
}));
const otherAssets = computed(() => assets.value.filter(asset => !footprintCards.value.some(card => card.asset?.id === asset.id)));
const pairAssets = computed(() => {
  const left = footprintCards.value[0]!; const right = footprintCards.value[1]!;
  return staffWork.value && left.slot?.state === "FILE" && right.slot?.state === "FILE" && left.asset?.status === "READY" && right.asset?.status === "READY" ? { LEFT: left.asset, RIGHT: right.asset } : null;
});
type PairSide = { asset: MediaAsset; status: "loading" | "ok" | "error"; url: string | null; message: string; zoom: number; rotation: number; abort: AbortController | null };
type PairView = { owner: number; access: MediaAccess; LEFT: PairSide; RIGHT: PairSide };
const sideBySide = shallowRef<PairView | null>(null);
function closeSideBySide(): void {
  const current = sideBySide.value; sideBySide.value = null;
  if (current) for (const side of [current.LEFT, current.RIGHT]) { side.abort?.abort(); if (side.url) URL.revokeObjectURL(side.url); }
}
async function loadPairSide(side: "LEFT" | "RIGHT"): Promise<void> {
  const current = sideBySide.value; if (!current) return;
  const item = current[side]; if (item.abort && item.status === "loading") return;
  const abort = new AbortController(); item.abort = abort; item.status = "loading"; item.message = "";
  const valid = () => sideBySide.value === current && ownerCurrent(current.owner) && !abort.signal.aborted && item.abort === abort;
  try {
    const blob = await fetchMediaBlob(current.access, item.asset.id, abort.signal);
    if (!valid()) return;
    item.url = URL.createObjectURL(blob); item.status = "ok";
  } catch (error) {
    if (valid()) {
      item.status = "error";
      item.message = error instanceof ApiError && error.code === "FORBIDDEN" ? "현재 파일 조회 권한을 확인해 주세요." : error instanceof ApiError && error.code === "NOT_FOUND" ? "파일 또는 상담을 찾을 수 없습니다." : error instanceof ApiError && error.status === 401 ? "로그인 상태를 확인해 주세요." : "조회 요청을 확인하지 못했습니다.";
    }
  } finally { if (valid()) item.abort = null; }
}
function openSideBySide(): void {
  const pair = pairAssets.value; if (!pair || sideBySide.value || loading.value || loadError.value) return;
  const make = (asset: MediaAsset): PairSide => ({ asset, status: "loading", url: null, message: "", zoom: 1, rotation: 0, abort: null });
  sideBySide.value = reactive({ owner: epoch, access: { ...props.access }, LEFT: make(pair.LEFT), RIGHT: make(pair.RIGHT) });
  void loadPairSide("LEFT"); void loadPairSide("RIGHT");
}

function fileChanged(event: Event): void {
  if (!canEdit.value) return;
  const input = event.target as HTMLInputElement;
  const files = Array.from(input.files ?? []);
  input.value = "";
  if (!files.length) return;
  if (files.length > photoSlots.value) {
    message.value = selection.replaceAssetId ? "교체할 사진을 한 장만 선택해 주세요." : `사진은 최대 ${mediaLimits.perQuestionnaire}장까지 올릴 수 있습니다.`;
    return;
  }
  if (files.some(file => !mediaMimeSchema.safeParse(file.type).success || !file.size || file.size > mediaLimits.maxBytes)) {
    message.value = "JPEG·PNG·WebP 사진을 선택해 주세요. 사진 한 장은 10MiB 이하여야 합니다.";
    return;
  }
  const photos: SelectedPhoto[] = [];
  try {
    for (const file of files) photos.push({ file, url: URL.createObjectURL(file) });
  } catch {
    for (const photo of photos) URL.revokeObjectURL(photo.url);
    message.value = "미리보기를 만들지 못했습니다. 사진을 다시 선택해 주세요.";
    return;
  }
  selectedPhotos.value = [...selectedPhotos.value, ...photos];
  message.value = "";
}
function replace(asset: MediaAsset): void {
  if (!canEdit.value || !canReplaceOrRemove(asset)) return;
  clearSelection();
  Object.assign(selection, { mediaType: asset.mediaType, laterality: asset.laterality, toeNumber: asset.toeNumber, replaceAssetId: asset.id });
  fileInput.value?.focus(); message.value = "교체할 파일을 선택해 주세요. 새 파일의 완료 확인 전에는 현재 파일을 유지합니다.";
}
function removeSelectedPhoto(photo: SelectedPhoto): void {
  URL.revokeObjectURL(photo.url);
  selectedPhotos.value = selectedPhotos.value.filter(item => item !== photo);
}
function clearSelection(): void {
  chosenFile.value = null;
  for (const photo of selectedPhotos.value) URL.revokeObjectURL(photo.url);
  selectedPhotos.value = [];
  selection.replaceAssetId = null;
  if (fileInput.value) fileInput.value.value = "";
}
async function upload(): Promise<void> {
  if (!canEdit.value) return;
  if (chosenFile.value) { await uploadFile(chosenFile.value); return; }
  const owner = epoch;
  for (const photo of selectedPhotos.value) {
    if (!ownerCurrent(owner) || !canEdit.value || listNeedsConfirmation.value) return;
    if (availablePhotoSlots.value <= 0) {
      message.value = `사진은 최대 ${mediaLimits.perQuestionnaire}장까지 올릴 수 있습니다.`;
      return;
    }
    await uploadFile(photo.file);
    if (selectedPhotos.value.includes(photo)) return;
  }
}
async function uploadFile(file: File): Promise<void> {
  const owner = epoch; busy.value = true; message.value = "파일 형식과 크기를 확인하고 있습니다.";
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
    pending.value = null; uncertain.value = false;
    if (!isPublic.value) clearSelection();
    else if (job.kind === "upload") {
      const photo = selectedPhotos.value.find(photo => photo.file === job.file);
      if (photo) removeSelectedPhoto(photo);
      selection.replaceAssetId = null;
    } else if (selection.replaceAssetId && !assets.value.some(asset => asset.id === selection.replaceAssetId)) clearSelection();
    message.value = isPublic.value ? "사진 처리 결과를 확인했습니다." : "파일 처리 결과를 확인했습니다. 등록 완료는 분석 성공을 뜻하지 않습니다.";
  } catch (error) {
    if (!await mayApply(owner)) return;
    uncertain.value = true; message.value = showError(error);
  } finally { if (ownerCurrent(owner)) { busy.value = false; guard.clearBusy(); } }
  if (ownerCurrent(owner) && !pending.value) await refresh();
}
async function change(run: () => Promise<unknown>, label: string, assessedAsset?: MediaAsset): Promise<void> {
  if (assessedAsset ? !canAssess(assessedAsset) : !canEdit.value) return;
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
  if (!canAssess(asset)) return;
  const draft = assessments[asset.id]; if (!draft) return;
  if (draft.quality === "UNUSABLE" && !draft.reason.trim()) { message.value = "사용 불가 사유를 입력해 주세요."; return; }
  const body = { version: draft.version, quality: draft.quality, reason: draft.reason.trim() || null };
  void change(() => assessMedia(asset.id, body), "품질 확인 기록", asset);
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
function beforeUnload(event: BeforeUnloadEvent): void { if ((isPublic.value || session.status === "authenticated") && (busy.value || chosenFile.value || selectedPhotos.value.length || captureCandidate.value || pending.value || metadataDirty.value)) { event.preventDefault(); event.returnValue = ""; } }
watch(() => session.status, status => { if (!isPublic.value && status !== "authenticated") clearPrivate(); }, { flush: "sync" });
watch(() => props.active, active => { if (active && !data.value) void refresh(); }, { immediate: true });
watch(accessKey, () => { clearPrivate(); if (props.active) void refresh(); }, { flush: "sync" });
watch(() => props.disabled || !!props.readonlyIds, blocked => { if (blocked) clearCaptureCandidate(); }, { flush: "sync" });
watch([readyIds, busy, unresolved, data, loading], () => {
  if (!disposed) emit("state", { readyIds: [...readyIds.value], busy: busy.value || loading.value, unresolved: unresolved.value, loaded: !!data.value });
}, { immediate: true, flush: "sync" });
window.addEventListener("beforeunload", beforeUnload);
onBeforeUnmount(() => { disposed = true; clearPrivate(); window.removeEventListener("beforeunload", beforeUnload); });
</script>

<template>
  <section v-if="isPublic || session.status === 'authenticated'" class="media-panel form-stack" :class="{ 'media-panel--capture': confirmBeforeUpload }" :aria-label="isPublic ? '상담 부위 사진' : '사진과 발도장 파일'">
    <p v-if="isPublic" class="field-help">JPEG·PNG·WebP · 한 장당 10MB 이하 · 최대 {{ mediaLimits.perQuestionnaire }}장</p>
    <p v-else-if="staffWork" class="field-help">JPEG·PNG·WebP, 파일당 10MiB 이하. 좌우를 확인해 주세요. 등록은 분석 성공을 뜻하지 않습니다.</p>
    <UiNotice v-else title="사진 안내">JPEG·PNG·WebP, 파일당 10MiB 이하입니다. 전체 발과 문제 부위를 밝고 선명하게 촬영하고 좌우를 확인해 주세요. 파일 등록·수동 품질 확인은 측정이나 분석 성공이 아닙니다.</UiNotice>
    <UiNotice v-if="loadError" live tone="danger" title="파일 목록을 확인하지 못했습니다">{{ loadError }}</UiNotice>
    <UiNotice v-if="message" live :tone="uncertain ? 'warning' : 'info'" :title="busy ? '처리 중' : uncertain ? '파일 처리 결과 확인 필요' : '파일 안내'">{{ message }}</UiNotice>
    <div class="action-row"><button class="secondary-button" type="button" :disabled="busy || loading || disabled" @click="refresh">{{ loading ? '파일 목록 불러오는 중…' : '파일 목록 다시 확인' }}</button><button v-if="metadataDirty" class="secondary-button" type="button" :disabled="busy || loading || !!loadError || disabled" @click="resetMetadata">품질·사유 입력 버리고 현재 값 사용</button></div>
    <UiNotice v-if="metadataDirty" title="저장하지 않은 품질·사유 입력이 있습니다">목록을 다시 읽어도 입력과 편집 기준 버전은 유지합니다. 카드에 표시된 저장 상태와 비교하거나 현재 값으로 다시 시작해 주세요.</UiNotice>
    <div v-if="pending && uncertain" class="surface-card form-stack"><p>앞선 요청과 선택 파일은 이 화면 메모리에만 보관됩니다. 새로고침하면 사라집니다. 현재 목록 확인과 새 작업 시작은 별개입니다.</p><div class="action-row"><button class="primary-button" type="button" :disabled="busy || loading || disabled" @click="execute()">같은 파일 요청 다시 확인</button><button v-if="pending.kind === 'upload' && pending.asset" class="secondary-button" type="button" :disabled="busy || loading || disabled" @click="execute(true)">같은 파일 다시 전송</button><button class="secondary-button" type="button" :disabled="!refreshed || busy || loading || disabled" @click="restart">현재 목록으로 새 작업 시작</button></div></div>
    <template v-if="data">
      <p v-if="readonlyIds && allowSubmittedAssessment && !isPublic && data.canEdit" class="field-help">원본 사진은 조회 전용입니다. 품질 확인은 원본과 별도 기록으로 남깁니다.</p>
      <p v-else-if="!data.canEdit || readonlyIds" class="field-help">조회 전용입니다. 허용된 파일만 열거나 내려받을 수 있습니다.</p>
      <template v-if="staffWork">
        <p class="field-help">고객 첨부 사진은 ② 사전답변에서 확인</p>
        <section class="form-stack">
          <h2>좌우 발도장 · {{ footprintNeedLabel }}</h2>
          <button v-if="pairAssets" class="secondary-button" data-test="side-by-side" type="button" :disabled="loading || !!loadError || viewing" @click="openSideBySide">좌우 나란히 보기</button>
          <div class="media-slots">
            <MediaSlotCard
              v-for="card in footprintCards" :key="card.side" kind="FOOTPRINT" :laterality="card.side" :footprint-slot="card.slot" :asset="card.asset"
              :need="footprintRequired === undefined ? 'UNDECIDED' : footprintRequired ? 'REQUIRED' : 'OPTIONAL'" :can-edit="data.canEdit" :busy="!canEdit" :touch="touch" :target-label="targetLabel" :viewing="viewing"
              :assessment="card.asset ? assessments[card.asset.id] : undefined" :slot-draft="slots[card.side]"
              @pick="pickFromCard" @view="view" @download="view($event, true)" @remove="askRemove" @complete="complete" @assess="assess"
              @quality="card.asset && (assessments[card.asset.id]!.quality = $event)" @assessment-reason="card.asset && (assessments[card.asset.id]!.reason = $event)"
              @slot-state="slots[card.side]!.state = $event" @slot-reason="slots[card.side]!.reason = $event" @save-slot="saveSlot(card.side)"
            >
              <template #capture-qr><CaptureQr v-if="qrConsultationId" :consultation-id="qrConsultationId" :disabled="!canEdit" /></template>
            </MediaSlotCard>
          </div>
        </section>
        <section class="form-stack">
          <h2>전체 발·발톱 사진</h2><p class="field-help">여러 장을 등록할 수 있습니다. 발도장을 포함해 상담당 최대 {{ mediaLimits.perConsultation }}개이며, 좌우와 발가락을 확인해 주세요.</p>
          <div class="media-slots"><MediaSlotCard v-for="kind in (['FOOT_PHOTO', 'NAIL_PHOTO'] as const)" :key="kind" :kind="kind" :can-edit="data.canEdit" :busy="!canEdit" :touch="touch" :target-label="targetLabel" @pick="pickFromCard"><template #capture-qr><CaptureQr v-if="qrConsultationId" :consultation-id="qrConsultationId" :disabled="!canEdit" /></template></MediaSlotCard></div>
        </section>
        <MediaSlotCard
          v-for="(asset, index) in otherAssets" :key="asset.id" :photo-number="index + 1" :kind="asset.mediaType" :laterality="asset.laterality" :asset="asset" :can-edit="data.canEdit" :busy="!canEdit" :touch="touch" :target-label="targetLabel" :viewing="viewing" :assessment="assessments[asset.id]"
          :need="footprintRequired === undefined ? 'UNDECIDED' : footprintRequired ? 'REQUIRED' : 'OPTIONAL'"
          @pick="pickFromCard" @view="view" @download="view($event, true)" @remove="askRemove" @complete="complete" @assess="assess"
          @quality="assessments[asset.id]!.quality = $event" @assessment-reason="assessments[asset.id]!.reason = $event"
        >
          <template #capture-qr><CaptureQr v-if="qrConsultationId" :consultation-id="qrConsultationId" :disabled="!canEdit" /></template>
        </MediaSlotCard>
        <div v-if="chosenFile && !pending && !busy" class="action-row"><button class="secondary-button" type="button" :disabled="!canEdit" @click="upload">파일 올리기</button><button class="secondary-button" type="button" :disabled="!canEdit" @click="clearSelection">파일 선택 취소</button></div>
      </template>
      <template v-else>
        <section v-if="data.canEdit && !readonlyIds" class="surface-card form-stack">
          <h2>{{ selection.replaceAssetId ? '사진 교체' : '사진 추가' }}</h2>
          <fieldset class="form-stack media-upload" :disabled="!canEdit">
            <div class="field-grid">
              <UiSelect
                v-model="selection.mediaType"
                data-test="media-type"
                label="파일 유형"
                :options="mediaTypeOptions"
                :disabled="!canEdit || !!selection.replaceAssetId"
                @change="selection.toeNumber = null; selection.laterality = selection.mediaType === 'FOOTPRINT' ? 'LEFT' : 'UNSPECIFIED'"
              />
              <UiSelect
                v-model="selection.laterality"
                data-test="media-laterality"
                label="좌우"
                :options="lateralityOptions"
                :disabled="!canEdit || !!selection.replaceAssetId"
                @change="selection.toeNumber = null"
              />
              <UiSelect
                v-if="selection.mediaType === 'NAIL_PHOTO'"
                v-model="selection.toeNumber"
                data-test="media-toe-number"
                label="발가락 번호"
                :options="toeOptions"
                :disabled="!canEdit || selection.laterality === 'UNSPECIFIED' || !!selection.replaceAssetId"
              />
            </div>
            <label class="stacked-label">사진 선택<input ref="fileInput" type="file" :multiple="!selection.replaceAssetId" :disabled="photoSlots <= 0" accept="image/jpeg,image/png,image/webp" @change="fileChanged"></label>
            <div v-if="selectedPhotos.length" class="photo-previews">
              <div v-for="(photo, index) in selectedPhotos" :key="photo.url" data-test="selected-photo" class="form-stack">
                <img :src="photo.url" :alt="`선택한 상담 부위 사진 ${index + 1}`">
                <button class="text-button" type="button" :aria-label="`선택한 사진 ${index + 1} 빼기`" @click="removeSelectedPhoto(photo)">사진 빼기</button>
              </div>
            </div>
            <div class="action-row">
              <button class="primary-button" type="button" :disabled="!selectedPhotos.length" @click="upload">파일 올리기</button>
              <button v-if="selection.replaceAssetId" class="secondary-button" type="button" @click="clearSelection">교체 취소</button>
            </div>
          </fieldset>
        </section>
        <p v-if="!assets.length && !loading && !loadError" class="empty-panel">등록된 파일이 없습니다.</p>
        <article v-for="(asset, index) in assets" :key="asset.id" class="surface-card form-stack media-card" :data-media-id="asset.id"><h3>{{ typeLabel(asset.mediaType) }} · {{ sideLabel(asset.laterality) }}<span v-if="asset.toeNumber"> · {{ asset.laterality === 'LEFT' ? 'L' : 'R' }}{{ asset.toeNumber }}</span></h3><MediaInlinePreview v-if="access.kind === 'public' && asset.status === 'READY'" :token="access.token" :asset-id="asset.id" :label="`상담 부위 사진 ${index + 1}`" /><p>{{ statusLabel(asset) }} · {{ qualityLabel(asset.assessment.quality) }}</p><p class="field-help">{{ asset.source === 'QUESTIONNAIRE' ? '질문지 사진' : asset.uploadedByName ?? '시술자·관리자' }} · {{ formatDateTime(asset.createdAt) }} · {{ (asset.sizeBytes / 1024).toFixed(1) }}KiB<span v-if="asset.width && asset.height"> · {{ asset.width }} × {{ asset.height }}px</span></p><p v-if="!isPublic && asset.source === 'QUESTIONNAIRE'" class="field-help">제출 원본 사진은 보존되며 교체하거나 삭제할 수 없습니다.</p><p v-if="asset.assessment.reason">품질 확인 사유: {{ asset.assessment.reason }}</p><label v-if="isPublic && asset.status === 'READY'" class="checkbox-row"><input type="checkbox" :checked="!excludedIds.includes(asset.id)" :disabled="disabled || busy || uncertain" @change="toggleIncluded(asset.id)"> 질문지 제출에 첨부</label><div class="action-row"><button v-if="asset.status === 'READY'" class="secondary-button" type="button" :disabled="viewing" :aria-label="`${typeLabel(asset.mediaType)} · ${sideLabel(asset.laterality)}${asset.toeNumber ? ` ${asset.toeNumber}번 발가락` : ''} · 사진 ${index + 1} 사진 보기`" @click="view(asset)">사진 보기</button><button v-if="asset.status === 'READY'" class="secondary-button" type="button" :disabled="viewing" :aria-label="`${typeLabel(asset.mediaType)} · ${sideLabel(asset.laterality)}${asset.toeNumber ? ` ${asset.toeNumber}번 발가락` : ''} · 사진 ${index + 1} 원본 다운로드`" @click="view(asset, true)">원본 다운로드</button><button v-if="asset.status === 'PENDING' && data.canEdit && !readonlyIds" class="secondary-button" type="button" :disabled="!canEdit" :aria-label="`${typeLabel(asset.mediaType)} · ${sideLabel(asset.laterality)}${asset.toeNumber ? ` ${asset.toeNumber}번 발가락` : ''} · 사진 ${index + 1} 업로드 완료 다시 확인`" @click="complete(asset)">업로드 완료 다시 확인</button><button v-if="asset.status === 'READY' && data.canEdit && !readonlyIds && canReplaceOrRemove(asset)" class="secondary-button" type="button" :disabled="!canEdit" :aria-label="`${typeLabel(asset.mediaType)} · ${sideLabel(asset.laterality)}${asset.toeNumber ? ` ${asset.toeNumber}번 발가락` : ''} · 사진 ${index + 1} 다른 파일로 교체`" @click="replace(asset)">다른 파일로 교체</button><button v-if="data.canEdit && !readonlyIds && canReplaceOrRemove(asset)" data-test="remove" class="danger-button" type="button" :disabled="!canEdit" :aria-label="`${typeLabel(asset.mediaType)} · ${sideLabel(asset.laterality)}${asset.toeNumber ? ` ${asset.toeNumber}번 발가락` : ''} · 사진 ${index + 1} 파일 삭제`" @click="askRemove(asset)">파일 삭제</button></div><div v-if="assessmentAllowed(asset) && assessments[asset.id]" class="form-stack"><UiSelect v-model="assessments[asset.id]!.quality" label="수동 품질 확인" :options="qualityOptions" :disabled="!canAssess(asset)" /><label class="stacked-label">품질 확인 사유<textarea v-model="assessments[asset.id]!.reason" :disabled="!canAssess(asset)" maxlength="500" /></label><button class="secondary-button" type="button" :disabled="!canAssess(asset)" :aria-label="`${typeLabel(asset.mediaType)} · ${sideLabel(asset.laterality)}${asset.toeNumber ? ` ${asset.toeNumber}번 발가락` : ''} · 사진 ${index + 1} 품질 확인 기록 저장`" @click="assess(asset)">품질 확인 기록 저장</button><p class="field-help">흐림·잘림·좌우를 확인하고 부족하면 재촬영 후 교체해 주세요. 임상 정상 판정이나 분석 결과가 아닙니다.</p></div></article>
      </template>
    </template>
    <UiDialog v-if="viewer" :title="`${typeLabel(viewer.asset.mediaType)} · ${sideLabel(viewer.asset.laterality)}`" @close="closeViewer"><div class="media-viewer"><img :src="viewer.url" alt="권한 확인 후 불러온 상담 사진" :style="{ transform: `rotate(${viewer.rotation}deg) scale(${viewer.zoom})` }"></div><p class="field-help">확대·회전은 보기 설정이며 저장된 원본을 바꾸지 않습니다.</p><div class="action-row"><button class="secondary-button" type="button" @click="viewer.zoom = Math.min(3, viewer.zoom + 0.25)">확대</button><button class="secondary-button" type="button" @click="viewer.zoom = Math.max(0.5, viewer.zoom - 0.25)">축소</button><button class="secondary-button" type="button" @click="viewer.rotation = (viewer.rotation + 90) % 360">90도 회전</button><button class="secondary-button" type="button" @click="closeViewer">닫기</button></div></UiDialog>
    <UiDialog v-if="sideBySide" title="좌우 발도장 나란히 보기" @close="closeSideBySide">
      <div data-test="side-by-side-viewer" class="media-slots">
        <figure v-for="side in (['LEFT', 'RIGHT'] as const)" :key="side" :data-side="side" :data-media-id="sideBySide[side].asset.id">
          <figcaption>{{ sideLabel(side) }} 발도장</figcaption>
          <p v-if="sideBySide[side].status === 'loading'" role="status">{{ sideLabel(side) }} 발도장 불러오는 중…</p>
          <div v-else-if="sideBySide[side].status === 'error'" role="alert"><p>{{ sideLabel(side) }} 발도장을 불러오지 못했습니다. {{ sideBySide[side].message }}</p><button class="secondary-button" type="button" :aria-label="`${sideLabel(side)} 발도장 다시 시도`" @click="loadPairSide(side)">다시 시도</button></div>
          <template v-else>
            <div class="media-viewer"><img :src="sideBySide[side].url!" :alt="`${sideLabel(side)} 발도장`" :style="{ transform: `rotate(${sideBySide[side].rotation}deg) scale(${sideBySide[side].zoom})` }"></div>
            <div class="action-row"><button class="secondary-button" type="button" :aria-label="`${sideLabel(side)} 발도장 확대`" @click="sideBySide[side].zoom = Math.min(3, sideBySide[side].zoom + .25)">확대</button><button class="secondary-button" type="button" :aria-label="`${sideLabel(side)} 발도장 축소`" @click="sideBySide[side].zoom = Math.max(.5, sideBySide[side].zoom - .25)">축소</button><button class="secondary-button" type="button" :aria-label="`${sideLabel(side)} 발도장 90도 회전`" @click="sideBySide[side].rotation = (sideBySide[side].rotation + 90) % 360">90도 회전</button></div>
          </template>
        </figure>
      </div>
      <p class="field-help">확대·회전은 보기 설정이며 원본은 바뀌지 않습니다.</p><button class="secondary-button" type="button" @click="closeSideBySide">닫기</button>
    </UiDialog>
    <UiConfirmDialog v-if="removeTarget" title="파일을 삭제할까요?" confirm-label="파일 삭제" :target="[{ label: '파일', value: `${typeLabel(removeTarget.asset.mediaType)} · ${sideLabel(removeTarget.asset.laterality)}` }, { label: '등록', value: formatDateTime(removeTarget.asset.createdAt) }]" @confirm="confirmRemove" @cancel="removeTarget = null"><p v-if="isPublic">이 사진은 질문지에 첨부되지 않습니다.</p><p v-else>목록과 좌우 칸에서 빠집니다. 원본 기록은 보존되며 화면에서 되돌릴 수 없습니다.</p></UiConfirmDialog>
    <UiConfirmDialog v-if="captureCandidate" data-test="capture-confirm" title="사진을 올릴 대상을 확인해 주세요" tone="primary" confirm-label="이 칸에 올리기" :confirm-disabled="!mutationUnlocked" :target="[{ label: '올릴 곳', value: captureCandidate.targetLabel }]" @confirm="confirmCapture" @cancel="clearCaptureCandidate">
      <img class="capture-preview" :src="captureCandidate.previewUrl" :alt="`${captureCandidate.targetLabel}에 올리기 전 미리보기`">
      <p>고객과 좌우·발가락이 맞는지 확인해 주세요. 아직 파일을 전송하지 않았습니다.</p>
    </UiConfirmDialog>
    <LeaveGuardDialog v-if="guard.pending.value" :pending="guard.pending.value" unsaved-title="확인하지 않은 파일 작업이 있습니다" unsaved-text="이동하면 선택한 파일과 확인 중인 요청을 화면에서 잃습니다. 서버의 파일은 자동으로 삭제되지 않습니다." busy-text="다시 상담을 열어 파일 목록과 완료 여부를 확인해 주세요." @stay="guard.stay()" @leave="guard.leave()" />
  </section>
</template>

<style scoped>
.media-slots { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1rem; }
.media-slots figure { min-width: 0; margin: 0; }
.media-panel, .media-card, .media-upload { min-width: 0; }
.media-panel p, .media-panel h3 { overflow-wrap: anywhere; }
.media-panel input[type="file"] { max-width: 100%; }
.photo-previews { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--space-2); }
.photo-previews img { display: block; width: 100%; aspect-ratio: 4 / 3; object-fit: contain; background: var(--color-surface-subtle); border-radius: var(--radius-control); }
.capture-preview { display: block; max-width: 100%; max-height: 40vh; object-fit: contain; margin-inline: auto; }
.media-viewer { overflow: auto; display: grid; place-items: center; min-height: 14rem; max-height: 55vh; padding: 2rem; }
.media-viewer img { max-width: 100%; max-height: 45vh; object-fit: contain; }
@media (width < 768px) { .media-panel:not(.media-panel--capture) .media-slots { grid-template-columns: minmax(0, 1fr); } }
</style>
