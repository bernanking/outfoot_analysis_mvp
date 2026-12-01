<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, reactive, ref, shallowRef, triggerRef, watch } from "vue";
import { mediaAssetSchema, mediaLimits, mediaSlotSchema, type MediaAsset, type MediaLaterality, type MediaListResponse, type MediaQuality, type MediaSlotRequest, type MediaType, type MediaUploadRequest } from "@outfoot/contracts";
import { assessMedia, completeMediaUpload, fetchMediaBlob, listMedia, prepareMediaUpload, putMediaFile, transferMediaFile, removeMedia, requestMediaUpload, saveMediaSlot, type MediaAccess, type MediaSelection } from "../../services/media";
import { ApiError } from "../../services/http";
import { prepareQuestionnairePhoto, questionnairePhotoAccept, questionnairePhotoHint, questionnairePhotoType } from "../../services/questionnairePhoto";
import { useSessionStore } from "../../stores/session";
import { useUnsavedGuard } from "../../composables/useUnsavedGuard";
import { formatDateTime } from "../patients/patientFormat";
import UiNotice from "../ui/UiNotice.vue";
import UiConfirmDialog from "../ui/UiConfirmDialog.vue";
import UiDialog from "../ui/UiDialog.vue";
import UiSelect from "../ui/UiSelect.vue";
import FootprintScanDialog from "./FootprintScanDialog.vue";
import FootprintImageCard from "./FootprintImageCard.vue";
import MediaSlotCard from "./MediaSlotCard.vue";
import MediaInlinePreview from "./MediaInlinePreview.vue";
import CaptureQr from "./CaptureQr.vue";
import { useTouchInput } from "../../app/useTouchInput";
import LeaveGuardDialog from "../patients/LeaveGuardDialog.vue";

const props = withDefaults(defineProps<{ access: MediaAccess; staffView?: "all" | "photos" | "footprints"; allowFootprintAssessment?: boolean; disabled?: boolean; active?: boolean; readonlyIds?: readonly string[]; submittedPhotoGallery?: boolean; allowSubmittedAssessment?: boolean; footprintRequired?: boolean; confirmBeforeUpload?: boolean; targetLabel?: string; showQr?: boolean; initialExcludedPhotoIds?: readonly string[]; submittedPhotoIds?: readonly string[] }>(), { staffView: "all", disabled: false, active: true, readonlyIds: undefined, submittedPhotoGallery: false, allowSubmittedAssessment: false, footprintRequired: undefined, confirmBeforeUpload: false, targetLabel: "현재 상담", showQr: true });
const emit = defineEmits<{ changed: []; state: [state: { readyIds: string[]; busy: boolean; unresolved: boolean; loaded: boolean }]; photoExclusions: [ids: string[]] }>();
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
type SelectedPhoto = { file: File; url: string; failed?: boolean; reservedId?: string };
const selectedPhotos = shallowRef<SelectedPhoto[]>([]);
const activePhoto = shallowRef<SelectedPhoto | null>(null);
const checkedPendingPhotos = new Set<string>();
type CaptureCandidate = { scanPaper: boolean; file: File; previewUrl: string; epoch: number; consultationId: string; slotKey: string; selection: MediaSelection; targetLabel: string };
const captureCandidate = shallowRef<CaptureCandidate | null>(null);
const fileInput = ref<HTMLInputElement | null>(null);
const cameraInput = ref<HTMLInputElement | null>(null);
function isHandheldDevice(): boolean {
  const platform = (navigator as Navigator & { userAgentData?: { platform: string } }).userAgentData?.platform;
  return /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || platform === "Android" || platform === "iOS"
    || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}
const cameraAvailable = ref(false);
watch(cameraInput, (input, _previous, onCleanup) => {
  cameraAvailable.value = false;
  if (!input || !("capture" in input) || !isHandheldDevice()) return;
  const devices = navigator.mediaDevices;
  if (!devices?.enumerateDevices) return;

  let check = 0;
  async function checkCamera() {
    const current = ++check;
    cameraAvailable.value = false;
    try {
      const inputs = await devices.enumerateDevices();
      if (current === check) cameraAvailable.value = inputs.some(device => device.kind === "videoinput");
    } catch {
      // 장치 목록을 확인할 수 없는 경우에도 보관함은 계속 이용할 수 있다.
    }
  }
  void checkCamera();
  devices.addEventListener?.("devicechange", checkCamera);
  onCleanup(() => {
    check++;
    devices.removeEventListener?.("devicechange", checkCamera);
  });
});
const photoSource = ref<"photos" | "LEFT" | "RIGHT" | null>(null);
const imageUploadButton = ref<HTMLButtonElement | null>(null);
const photoCarousel = ref<HTMLDivElement | null>(null);
const photoIndex = ref(0);
const excludedIds = ref<string[]>([...(props.initialExcludedPhotoIds ?? [])]);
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
const footprintEditor = computed(() => staffWork.value && props.staffView === "footprints");
const staffPhotos = computed(() => staffWork.value && props.staffView === "photos");
const photoEditor = computed(() => isPublic.value || staffPhotos.value);
const photoLimit = computed(() => staffPhotos.value ? mediaLimits.perVisitPhotos : mediaLimits.perQuestionnaire);
const submittedGallery = computed(() => props.access.kind === "staff" && !!props.readonlyIds && props.submittedPhotoGallery);
const footprintNeedLabel = computed(() => props.footprintRequired === undefined ? "유형 확인 후 결정" : props.footprintRequired ? "기본 필요" : "선택 항목");
const assets = computed(() => (data.value?.assets ?? []).filter(asset =>
  (!props.readonlyIds || props.readonlyIds.includes(asset.id))
  && (!staffWork.value || asset.source !== "QUESTIONNAIRE")
  && (!staffWork.value || props.staffView === "all" || (asset.mediaType === "FOOTPRINT") === (props.staffView === "footprints"))
  && (!isPublic.value || asset.mediaType !== "FOOTPRINT")
  && (!submittedGallery.value || asset.source === "QUESTIONNAIRE" && asset.status === "READY" && asset.mediaType !== "FOOTPRINT")
  && asset.status !== "REMOVED" && String(asset.status) !== "REPLACED"
));
const isSubmittedPhoto = (id: string) => isPublic.value && !!props.submittedPhotoIds?.includes(id);
const galleryAssets = computed(() => assets.value.filter(asset => !isSubmittedPhoto(asset.id) || !excludedIds.value.includes(asset.id)));
const availablePhotoSlots = computed(() => photoLimit.value - galleryAssets.value.filter(asset =>
  asset.status === "READY" || asset.status === "PENDING"
).length);
const photoSlots = computed(() => availablePhotoSlots.value - selectedPhotos.value.filter(photo => !photo.failed).length);
const canPickPhoto = computed(() => !!data.value?.canEdit && !props.readonlyIds && !props.disabled && props.active && photoSlots.value > 0);
const readyIds = computed(() => galleryAssets.value.filter(asset => asset.status === "READY").map(asset => asset.id));
const unresolved = computed(() => uncertain.value || listNeedsConfirmation.value || !!pending.value || !!chosenFile.value || selectedPhotos.value.length > 0 || !!captureCandidate.value || assets.value.some(asset => asset.status === "PENDING"));
const mutationUnlocked = computed(() => !!data.value?.canEdit && !props.disabled && !loading.value && !loadError.value && !busy.value && !uncertain.value && !pending.value);
const canEdit = computed(() => !props.readonlyIds && mutationUnlocked.value && !captureCandidate.value);
// readonlyIds는 원본 변경을 허용하지 않습니다. ②에서 명시 연결한 제출 사진의 별도 품질 기록만 엽니다.
function assessmentAllowed(asset: MediaAsset): boolean {
  return !isPublic.value && !submittedGallery.value && !!data.value?.canEdit && asset.status === "READY" && assets.value.some(item => item.id === asset.id)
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
const guard = useUnsavedGuard({ isDirty: () => !isPublic.value && (!!chosenFile.value || selectedPhotos.value.length > 0 || !!pending.value || !!captureCandidate.value || uncertain.value || metadataDirty.value), isBusy: () => !isPublic.value && busy.value });
const typeLabel = (value: MediaType) => ({ FOOT_PHOTO: isPublic.value ? "상담 부위 사진" : "전체 발 사진", NAIL_PHOTO: "발톱 사진", FOOTPRINT: "발도장" })[value];
const sideLabel = (value: MediaLaterality) => ({ LEFT: "왼쪽", RIGHT: "오른쪽", UNSPECIFIED: "좌우 미지정" })[value];
const qualityLabel = (value: MediaQuality) => ({ NEEDS_REVIEW: "품질 확인 필요", USABLE: "사용 가능", UNUSABLE: "사용 불가" })[value];
const qualityOptions = (["NEEDS_REVIEW", "USABLE", "UNUSABLE"] as const).map(value => ({ value, label: qualityLabel(value) }));
const statusLabel = (asset: MediaAsset) => asset.status === "READY" ? "파일 등록 완료" : asset.status === "PENDING" ? "업로드 완료 확인 전" : "파일 검증 거부";
const canReplaceOrRemove = (asset: MediaAsset) => isPublic.value || asset.source === "STAFF";
const ownerCurrent = (owner: number) => !disposed && owner === epoch && (isPublic.value || session.status === "authenticated");
async function mayApply(owner: number): Promise<boolean> { return ownerCurrent(owner) && (isPublic.value || await guard.settleLeave()) && ownerCurrent(owner); }
function closeViewer(): void { if (viewer.value) URL.revokeObjectURL(viewer.value.url); viewer.value = null; }
function clearPrivate(): void {
  transferAbort?.abort(); transferAbort=undefined;
  viewAbort?.abort(); viewAbort=undefined;
  epoch++; closeViewer(); closeSideBySide(); clearCaptureCandidate(); clearSelection(); photoSource.value = null; photoIndex.value = 0; removeTarget.value = null; data.value = null; pending.value = null; uncertain.value = false;
  activePhoto.value = null; checkedPendingPhotos.clear();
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
function temporaryFailure(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 0 || error.status >= 500);
}
async function readMedia(access: MediaAccess, owner: number): Promise<MediaListResponse> {
  try {
    return await listMedia(access);
  } catch (error) {
    if (!photoEditor.value || !ownerCurrent(owner) || !temporaryFailure(error)) throw error;
    return listMedia(access);
  }
}
async function refresh(): Promise<void> {
  if (busy.value || loading.value || !props.active || (!isPublic.value && session.status !== "authenticated")) return;
  const owner = epoch; const access = { ...props.access };
  const preserveAssessments = new Set(dirtyAssessmentIds.value); const preserveSlots = new Set(dirtySlotSides.value);
  loading.value = true; loadError.value = "";
  try {
    const result = await readMedia(access, owner);
    if (!ownerCurrent(owner)) return;
    const listedAssets = [...result.assets];
    if (photoEditor.value && result.canEdit && !props.readonlyIds) {
      for (const [index, asset] of listedAssets.entries()) {
        if (!ownerCurrent(owner)) return;
        if (props.disabled) break;
        if (staffPhotos.value && asset.source !== "STAFF") continue;
        if (asset.status !== "PENDING" || asset.mediaType === "FOOTPRINT" || checkedPendingPhotos.has(asset.id)) continue;
        checkedPendingPhotos.add(asset.id);
        try {
          listedAssets[index] = await completeMediaUpload(access, asset.id);
          if (staffPhotos.value && ownerCurrent(owner)) emit("changed");
        } catch {
          // The bytes may never have reached storage. Keep the reservation visible and removable.
        }
      }
      if (!ownerCurrent(owner)) return;
    }
    data.value = { ...result, assets: listedAssets }; refreshed.value = true; listNeedsConfirmation.value = false;
    if (photoEditor.value) {
      for (const photo of selectedPhotos.value) {
        const asset = photo.reservedId ? assets.value.find(item => item.id === photo.reservedId) : undefined;
        if (!asset) continue;
        removeSelectedPhoto(photo);
        if (asset.status === "READY" && activePhoto.value === photo) {
          message.value = "사진 처리 결과를 확인했습니다.";
        }
      }
    }
    if (!result.canEdit) clearCaptureCandidate();
    for (const asset of listedAssets) if (!preserveAssessments.has(asset.id)) assessments[asset.id] = { version: asset.assessment.version, quality: asset.assessment.quality, reason: asset.assessment.reason ?? "" };
    for (const slot of result.slots) if (!preserveSlots.has(slot.laterality)) slots[slot.laterality] = { version: slot.version, state: slot.state === "CAPTURE_UNAVAILABLE" ? "CAPTURE_UNAVAILABLE" : "NOT_PROVIDED", reason: slot.reason ?? "" };
  } catch (error) { if (ownerCurrent(owner)) { loadError.value = photoEditor.value ? "연결 상태를 확인해 주세요." : showError(error); refreshed.value = false; listNeedsConfirmation.value = true; } }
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
  const scanPaper = target.mediaType === "FOOTPRINT" && isHandheldDevice();
  if (scanPaper && (!file.size || !questionnairePhotoType(file))) {
    message.value = "지원되는 이미지 파일을 선택해 주세요.";
    return;
  }
  if (props.access.kind === "staff" && (scanPaper || props.confirmBeforeUpload || (touch.value && !footprintEditor.value))) {
    const slotKey = target.mediaType === "FOOTPRINT" ? `FOOTPRINT-${target.laterality}` : target.mediaType;
    const destination = target.mediaType === "FOOTPRINT" ? `${sideLabel(target.laterality)} 발도장` : `${typeLabel(target.mediaType)} · ${sideLabel(target.laterality)}${target.toeNumber ? ` ${target.laterality === 'LEFT' ? 'L' : 'R'}${target.toeNumber}` : ''}`;
    try {
      captureCandidate.value = { scanPaper, file, previewUrl: URL.createObjectURL(file), epoch, consultationId: props.access.consultationId, slotKey, selection: { ...target }, targetLabel: `${props.targetLabel} · ${destination}` };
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
function confirmCapture(scanned?: File): void {
  const candidate = captureCandidate.value;
  if (!candidate || candidate.scanPaper !== !!scanned) return;
  if (!ownerCurrent(candidate.epoch) || props.access.kind !== "staff" || props.access.consultationId !== candidate.consultationId || props.readonlyIds) { clearCaptureCandidate(); return; }
  if (!props.active || !mutationUnlocked.value) return;
  clearCaptureCandidate();
  Object.assign(selection, candidate.selection); chosenFile.value = scanned ?? candidate.file; void upload();
}
const footprintCards = computed(() => (["LEFT", "RIGHT"] as const).map(side => {
  const slot = data.value?.slots.find(item => item.laterality === side);
  const asset = slot?.state === "FILE" ? assets.value.find(item => item.id === slot.mediaId && item.mediaType === "FOOTPRINT" && item.laterality === side)
    : assets.value.find(item => item.mediaType === "FOOTPRINT" && item.laterality === side && item.status === "PENDING");
  const pendingAsset = assets.value.find(item => item.mediaType === "FOOTPRINT" && item.laterality === side && item.status === "PENDING");
  return { side, slot, asset, pendingAsset };
}));
const readyFootprintSides = computed(() => footprintCards.value.filter(card => card.asset?.status === "READY").map(card => card.side));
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
  const destination = photoSource.value;
  const input = event.target as HTMLInputElement;
  const files = Array.from(input.files ?? []);
  input.value = "";
  if (!files.length || !destination) return;
  photoSource.value = null;
  if (destination !== "photos") {
    const card = footprintCards.value.find(item => item.side === destination);
    if (footprintEditor.value && props.active && card && !card.asset && !card.pendingAsset) {
      pickFromCard(files[0]!, { mediaType: "FOOTPRINT", laterality: destination, toeNumber: null, replaceAssetId: null });
    }
    return;
  }
  if (!canPickPhoto.value) return;
  if (files.length > photoSlots.value) {
    message.value = `사진은 최대 ${photoLimit.value}장까지 올릴 수 있습니다.`;
    return;
  }
  if (files.some(file => !questionnairePhotoType(file) || !file.size)) {
    message.value = "지원되는 이미지 파일을 선택해 주세요.";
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
  void upload();
}
async function replace(asset: MediaAsset): Promise<void> {
  if (!canEdit.value || !canReplaceOrRemove(asset)) return;
  const owner = epoch;
  closeViewer();
  clearSelection();
  Object.assign(selection, { mediaType: asset.mediaType, laterality: asset.laterality, toeNumber: asset.toeNumber, replaceAssetId: asset.id });
  message.value = "교체할 사진을 선택해 주세요. 새 사진이 등록되면 교체됩니다.";
  await nextTick();
  if (ownerCurrent(owner)) imageUploadButton.value?.focus();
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
  if (photoEditor.value) {
    if (activePhoto.value || !props.active || props.disabled || props.readonlyIds || !data.value?.canEdit) return;
    const owner = epoch;
    for (let photo = selectedPhotos.value.find(item => !item.failed); photo; photo = selectedPhotos.value.find(item => !item.failed)) {
      activePhoto.value = photo;
      if (loadError.value && !busy.value && !loading.value) await refresh();
      if (!ownerCurrent(owner)) return;
      if (!canEdit.value || listNeedsConfirmation.value || removeTarget.value) {
        activePhoto.value = null;
        return;
      }
      if (availablePhotoSlots.value <= 0) {
        message.value = `사진은 최대 ${photoLimit.value}장까지 올릴 수 있습니다.`;
        activePhoto.value = null;
        return;
      }
      const retry = await uploadFile(photo.file, photo);
      if (ownerCurrent(owner) && retry && pending.value?.kind === "upload") await execute();
      if (!ownerCurrent(owner)) return;
      if (pending.value?.kind === "upload") {
        photo.reservedId = pending.value.asset?.id;
        listNeedsConfirmation.value = true;
        pending.value = null;
        uncertain.value = false;
        await refresh();
        if (!ownerCurrent(owner)) return;
      }
      if (selectedPhotos.value.includes(photo)) {
        photo.failed = true;
        triggerRef(selectedPhotos);
      }
      activePhoto.value = null;
    }
    return;
  }
  if (canEdit.value && chosenFile.value) await uploadFile(chosenFile.value);
}
async function uploadFile(file: File, photo?: SelectedPhoto): Promise<boolean | undefined> {
  const owner = epoch; busy.value = true; message.value = "파일 형식과 크기를 확인하고 있습니다.";
  try {
    if (photo) {
      const prepared = await prepareQuestionnairePhoto(file);
      if (!await mayApply(owner)) return;
      if (prepared !== file) {
        const url = URL.createObjectURL(prepared);
        URL.revokeObjectURL(photo.url);
        photo.file = file = prepared;
        photo.url = url;
        triggerRef(selectedPhotos);
      }
    }
    const target: MediaSelection = isPublic.value
      ? { mediaType: "NAIL_PHOTO", laterality: "UNSPECIFIED", toeNumber: null, replaceAssetId: null }
      : { ...selection, toeNumber: selection.mediaType === "NAIL_PHOTO" ? selection.toeNumber : null };
    const body = await prepareMediaUpload(file, target);
    if (!await mayApply(owner)) return;
    pending.value = { kind: "upload", file, body, stage: "reserve" };
  } catch (error) {
    if (ownerCurrent(owner)) {
      message.value = error instanceof Error ? error.message : "파일을 읽지 못했습니다.";
      if (footprintEditor.value) clearSelection();
    }
  }
  finally { if (ownerCurrent(owner)) { busy.value = false; guard.clearBusy(); } }
  if (ownerCurrent(owner) && pending.value) return execute();
}
async function execute(reupload = false): Promise<boolean | undefined> {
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
        // 전송 응답이 유실되면 같은 예약의 완료 여부부터 확인합니다.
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
    if (staffWork.value) emit("changed");
    pending.value = null; uncertain.value = false;
    if (!photoEditor.value) clearSelection();
    else if (job.kind === "upload") {
      const photo = activePhoto.value;
      if (photo) removeSelectedPhoto(photo);
    }
    message.value = footprintEditor.value ? "" : photoEditor.value ? "사진 처리 결과를 확인했습니다." : "파일 처리 결과를 확인했습니다. 등록 완료는 분석 성공을 뜻하지 않습니다.";
  } catch (error) {
    if (!await mayApply(owner)) return;
    uncertain.value = true;
    if (staffPhotos.value && temporaryFailure(error)) emit("changed");
    message.value = error instanceof ApiError && error.code === "MEDIA_LIMIT_REACHED" ? "등록 가능한 사진 수를 초과했습니다." : photoEditor.value
      ? job.kind === "upload" ? "사진 업로드를 완료하지 못했습니다." : "사진 삭제 결과를 확인하지 못했습니다."
      : showError(error);
    return temporaryFailure(error);
  } finally { if (ownerCurrent(owner)) { busy.value = false; guard.clearBusy(); } }
  if (ownerCurrent(owner) && !pending.value) await refresh();
}
async function retryUpload(reupload = false): Promise<void> {
  await execute(reupload);
}
async function resumePhotoUploads(): Promise<void> {
  if (!photoEditor.value || busy.value || loading.value || activePhoto.value || !unresolved.value && data.value) return;
  const owner = epoch;
  checkedPendingPhotos.clear();
  await refresh();
  if (ownerCurrent(owner)) await upload();
}
async function change(run: () => Promise<unknown>, label: string, assessedAsset?: MediaAsset): Promise<void> {
  if (assessedAsset ? !canAssess(assessedAsset) : !canEdit.value) return;
  const owner = epoch;
  pending.value = { kind: "change", run, label }; await execute();
  if (!photoEditor.value || !ownerCurrent(owner)) return;
  if (pending.value) {
    listNeedsConfirmation.value = true;
    pending.value = null;
    uncertain.value = false;
    await refresh();
  }
  if (ownerCurrent(owner)) await upload();
}
async function removePhoto(asset: MediaAsset, event: MouseEvent): Promise<void> {
  if (!canEdit.value || !canReplaceOrRemove(asset) || !galleryAssets.value.some(item => item.id === asset.id)) return;
  const owner = epoch;
  const hadFocus = document.activeElement === event.currentTarget;
  const footprintCard = footprintEditor.value && event.currentTarget instanceof HTMLElement ? event.currentTarget.closest("article") : null;
  if (isSubmittedPhoto(asset.id)) {
    if (!excludedIds.value.includes(asset.id)) {
      excludedIds.value = [...excludedIds.value.filter(isSubmittedPhoto), asset.id];
      emit("photoExclusions", [...excludedIds.value]);
    }
  } else {
    const access = { ...props.access };
    await change(() => removeMedia(access, { id: asset.id, version: asset.version }), "파일 삭제");
  }
  await nextTick();
  if (ownerCurrent(owner) && hadFocus && document.activeElement === document.body
    && !galleryAssets.value.some(item => item.id === asset.id)) {
    const register = footprintCard?.querySelector<HTMLButtonElement>(".footprint-register") ?? imageUploadButton.value;
    register?.focus();
  }
}
// 직원이 확인할 때 고른 때와 같은 접근·세대인지 확인하고 당시 ID·버전으로 삭제합니다.
function askRemove(asset: MediaAsset): void { if (canReplaceOrRemove(asset)) removeTarget.value = { asset, access: { ...props.access }, key: accessKey(), owner: epoch }; }
function confirmRemove(): void {
  const target = removeTarget.value; removeTarget.value = null;
  if (!target || !ownerCurrent(target.owner) || target.key !== accessKey()) return;
  const { access } = target; const body = { id: target.asset.id, version: target.asset.version };
  void change(() => removeMedia(access, body), "파일 삭제");
}
function complete(asset: MediaAsset): void { const access = { ...props.access }; void change(() => completeMediaUpload(access, asset.id), "완료 확인"); }
function confirmFootprintUsable(asset: MediaAsset) {
  if (!props.allowFootprintAssessment || !footprintEditor.value || !canAssess(asset) || asset.assessment.quality !== "NEEDS_REVIEW") return;
  void change(() => assessMedia(asset.id, { version: asset.assessment.version, quality: "USABLE", reason: null }), "품질 확인 기록", asset);
}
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
function updatePhotoIndex(): void {
  const track = photoCarousel.value;
  if (track?.clientWidth) photoIndex.value = Math.max(0, Math.min(galleryAssets.value.length - 1, Math.round(track.scrollLeft / track.clientWidth)));
}
function scrollPhoto(offset: number): void {
  const track = photoCarousel.value;
  if (track) track.scrollTo({ left: (photoIndex.value + offset) * track.clientWidth });
}
watch(() => galleryAssets.value.length, length => {
  const lastIndex = Math.max(0, length - 1);
  if (photoIndex.value <= lastIndex) return;
  photoIndex.value = lastIndex;
  const track = photoCarousel.value;
  if (track) track.scrollTo({ left: lastIndex * track.clientWidth, behavior: "instant" });
}, { flush: "post" });
function beforeUnload(event: BeforeUnloadEvent): void { if ((isPublic.value || session.status === "authenticated") && (busy.value || chosenFile.value || selectedPhotos.value.length || captureCandidate.value || pending.value || metadataDirty.value)) { event.preventDefault(); event.returnValue = ""; } }
watch(() => session.status, status => { if (!isPublic.value && status !== "authenticated") clearPrivate(); }, { flush: "sync" });
watch(() => props.active, active => { if (active && !data.value) void refresh(); }, { immediate: true });
watch(accessKey, () => { clearPrivate(); if (props.active) void refresh(); }, { flush: "sync" });
watch(() => props.disabled || !!props.readonlyIds, blocked => {
  if (blocked) { clearCaptureCandidate(); photoSource.value = null; }
}, { flush: "sync" });
watch([readyIds, busy, unresolved, data, loading, activePhoto], () => {
  if (!disposed) emit("state", { readyIds: [...readyIds.value], busy: busy.value || loading.value || !!activePhoto.value, unresolved: unresolved.value, loaded: !!data.value });
}, { immediate: true, flush: "sync" });
window.addEventListener("beforeunload", beforeUnload);
window.addEventListener("online", resumePhotoUploads);
onBeforeUnmount(() => {
  disposed = true;
  clearPrivate();
  window.removeEventListener("beforeunload", beforeUnload);
  window.removeEventListener("online", resumePhotoUploads);
});
</script>

<template>
  <section v-if="isPublic || session.status === 'authenticated'" class="media-panel form-stack" :class="{ 'media-panel--capture': confirmBeforeUpload }" :aria-label="isPublic ? '상담 부위 사진' : staffPhotos ? '시술자 상담 사진' : submittedGallery ? '첨부 이미지 목록' : '사진과 발도장 파일'">
    <p v-if="photoEditor" class="field-help">{{ questionnairePhotoHint }}</p>
    <h2 v-else-if="footprintEditor">발도장 이미지</h2>
    <p v-else-if="staffWork" class="field-help">JPEG·PNG·WebP, 파일당 10MiB 이하. 좌우를 확인해 주세요. 등록은 분석 성공을 뜻하지 않습니다.</p>
    <UiNotice v-else-if="!submittedGallery" title="사진 안내">JPEG·PNG·WebP, 파일당 10MiB 이하입니다. 전체 발과 문제 부위를 밝고 선명하게 촬영하고 좌우를 확인해 주세요. 파일 등록·수동 품질 확인은 측정이나 분석 성공이 아닙니다.</UiNotice>
    <UiNotice v-if="loadError" live tone="danger" title="파일 목록을 확인하지 못했습니다">{{ loadError }}</UiNotice>
    <UiNotice v-if="message" live :tone="uncertain ? 'warning' : 'info'" :title="busy ? '처리 중' : uncertain ? '파일 처리 결과 확인 필요' : '파일 안내'">{{ message }}</UiNotice>
    <div v-if="!photoEditor && !submittedGallery && (!footprintEditor || loadError || uncertain)" class="action-row"><button class="secondary-button" type="button" :disabled="busy || loading || disabled" @click="refresh">{{ loading ? '파일 목록 불러오는 중…' : '파일 목록 다시 확인' }}</button><button v-if="metadataDirty" class="secondary-button" type="button" :disabled="busy || loading || !!loadError || disabled" @click="resetMetadata">품질·사유 입력 버리고 현재 값 사용</button></div>
    <UiNotice v-if="metadataDirty" title="저장하지 않은 품질·사유 입력이 있습니다">목록을 다시 읽어도 입력과 편집 기준 버전은 유지합니다. 카드에 표시된 저장 상태와 비교하거나 현재 값으로 다시 시작해 주세요.</UiNotice>
    <div v-if="!photoEditor && pending && uncertain" class="surface-card form-stack"><p>앞선 요청과 선택 파일은 이 화면 메모리에만 보관됩니다. 새로고침하면 사라집니다. 현재 목록 확인과 새 작업 시작은 별개입니다.</p><div class="action-row"><button class="primary-button" type="button" :disabled="busy || loading || disabled" @click="retryUpload()">같은 파일 요청 다시 확인</button><button v-if="pending.kind === 'upload' && pending.asset" class="secondary-button" type="button" :disabled="busy || loading || disabled" @click="retryUpload(true)">같은 파일 다시 전송</button><button class="secondary-button" type="button" :disabled="!refreshed || busy || loading || disabled" @click="restart">현재 목록으로 새 작업 시작</button></div></div>
    <p v-if="(staffPhotos || submittedGallery) && !data && loading" class="field-help" role="status">사진을 불러오는 중입니다.</p>
    <p v-if="footprintEditor && !data && loading" role="status">이미지를 불러오는 중…</p>
    <template v-if="data">
      <p v-if="!submittedGallery && readonlyIds && allowSubmittedAssessment && !isPublic && data.canEdit" class="field-help">원본 사진은 조회 전용입니다. 품질 확인은 원본과 별도 기록으로 남깁니다.</p>
      <p v-else-if="!footprintEditor && !staffPhotos && !submittedGallery && (!data.canEdit || readonlyIds)" class="field-help">조회 전용입니다. 허용된 파일만 열거나 내려받을 수 있습니다.</p>
      <div v-if="footprintEditor" class="footprint-images">
        <FootprintImageCard
          v-for="card in footprintCards" :key="card.side"
          :side="card.side" :asset="card.asset" :pending-asset="card.pendingAsset" :access="access"
          :editable="data.canEdit" :busy="!canEdit" :handheld="isHandheldDevice()" :allow-assessment="allowFootprintAssessment"
          @choose-source="photoSource = card.side" @pick="pickFromCard" @delete="removePhoto"
          @confirm-usable="confirmFootprintUsable" @complete="complete" @remove="askRemove"
        />
      </div>
      <template v-else-if="staffWork && !staffPhotos">
        <p v-if="staffView !== 'footprints'" class="field-help">고객 첨부 사진은 ② 사전질문에서 확인</p>
        <section v-if="staffView !== 'photos'" class="form-stack">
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
        <section v-if="staffView !== 'footprints'" class="form-stack">
          <h2>전체 발·발톱 사진</h2><p class="field-help">사진은 최대 {{ mediaLimits.perVisitPhotos }}장입니다. 발도장을 포함해 상담당 최대 {{ mediaLimits.perConsultation }}개이며, 좌우와 발가락을 확인해 주세요.</p>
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
      <section v-else-if="photoEditor || submittedGallery" class="form-stack" :class="{ 'surface-card public-photo-card': photoEditor }" :data-test="isPublic ? 'public-photo-card' : staffPhotos ? 'visit-photo-card' : undefined">
        <div v-if="photoEditor" class="surface-heading">
          <h2>사진 업로드</h2>
          <button v-if="data.canEdit && !readonlyIds" ref="imageUploadButton" class="primary-button" type="button" aria-haspopup="dialog" :disabled="!canPickPhoto" @click="photoSource = 'photos'">이미지 업로드</button>
        </div>
        <div v-if="selectedPhotos.length" class="photo-previews" aria-label="업로드 대기 사진">
          <div v-for="(photo, index) in selectedPhotos" :key="photo.url" data-test="selected-photo" class="form-stack">
            <div class="selected-photo-frame">
              <img :src="photo.url" :alt="`선택한 상담 부위 사진 ${index + 1}`">
              <button class="registered-photo-remove" type="button" :disabled="disabled || activePhoto === photo" :aria-label="`선택한 사진 ${index + 1} 삭제`" @click="removeSelectedPhoto(photo)">
                <span aria-hidden="true">×</span>
              </button>
            </div>
            <p v-if="photo.failed" class="field-help">업로드하지 못했습니다.</p>
          </div>
        </div>
        <p v-if="!galleryAssets.length && !selectedPhotos.length && !loading && !loadError" class="empty-panel photo-empty">{{ submittedGallery ? '표시할 첨부 사진이 없습니다.' : '등록된 파일이 없습니다.' }}</p>
        <div v-if="galleryAssets.length" class="photo-carousel-viewport">
          <div ref="photoCarousel" class="photo-carousel" role="group" :aria-label="submittedGallery ? '제출된 사진' : '등록된 사진'" data-test="registered-photos" @scroll.passive="updatePhotoIndex">
            <article v-for="(asset, index) in galleryAssets" :key="asset.id" class="media-card registered-photo" :data-media-id="asset.id" :inert="index === photoIndex ? undefined : true">
              <div class="registered-photo-frame">
                <MediaInlinePreview v-if="submittedGallery || (photoEditor && asset.status === 'READY')" :access="access" :asset-id="asset.id"
                  :label="`${submittedGallery ? '고객 첨부' : staffPhotos ? '시술자 상담' : '상담 부위'} 사진 ${index + 1}`" />
                <p v-else class="field-help">업로드 완료를 확인하지 못했습니다.</p>
                <button v-if="photoEditor && data.canEdit && !readonlyIds" class="registered-photo-remove" type="button" :disabled="!canEdit" data-test="remove" :aria-label="`사진 ${index + 1} 삭제`" @click="removePhoto(asset, $event)">
                  <span aria-hidden="true">×</span>
                </button>
              </div>
            </article>
          </div>
          <div v-if="galleryAssets.length > 1" class="photo-carousel-arrows" role="group" aria-label="사진 넘기기">
            <button class="secondary-button" type="button" aria-label="이전 사진" :disabled="photoIndex === 0" @click="scrollPhoto(-1)"><span class="photo-carousel-arrow photo-carousel-arrow--previous" aria-hidden="true"></span></button>
            <button class="secondary-button" type="button" aria-label="다음 사진" :disabled="photoIndex >= galleryAssets.length - 1" @click="scrollPhoto(1)"><span class="photo-carousel-arrow" aria-hidden="true"></span></button>
          </div>
        </div>
        <p v-if="galleryAssets.length > 1" class="photo-carousel-position field-help" aria-live="polite" data-test="photo-position">{{ photoIndex + 1 }} / {{ galleryAssets.length }}</p>
      </section>
      <template v-else>
          <p v-if="!assets.length && !loading && !loadError" class="empty-panel">등록된 파일이 없습니다.</p>
          <article v-for="(asset, index) in assets" :key="asset.id" class="surface-card form-stack media-card" :data-media-id="asset.id"><h3>{{ typeLabel(asset.mediaType) + ' · ' + sideLabel(asset.laterality) }}<span v-if="asset.toeNumber"> · {{ asset.laterality === 'LEFT' ? 'L' : 'R' }}{{ asset.toeNumber }}</span></h3><p>{{ statusLabel(asset) }} · {{ qualityLabel(asset.assessment.quality) }}</p><p class="field-help">{{ asset.source === 'QUESTIONNAIRE' ? '질문지 사진' : asset.uploadedByName ?? '시술자·관리자' }} · {{ formatDateTime(asset.createdAt) }} · {{ (asset.sizeBytes / 1024).toFixed(1) }}KiB<span v-if="asset.width && asset.height"> · {{ asset.width }} × {{ asset.height }}px</span></p><p v-if="asset.source === 'QUESTIONNAIRE'" class="field-help">제출 원본 사진은 보존되며 교체하거나 삭제할 수 없습니다.</p><p v-if="asset.assessment.reason">품질 확인 사유: {{ asset.assessment.reason }}</p><div class="action-row"><button v-if="asset.status === 'READY'" class="secondary-button" type="button" :disabled="viewing" :aria-label="`${typeLabel(asset.mediaType)} · ${sideLabel(asset.laterality)}${asset.toeNumber ? ` ${asset.toeNumber}번 발가락` : ''} · 사진 ${index + 1} 사진 보기`" @click="view(asset)">사진 보기</button><button v-if="asset.status === 'READY'" class="secondary-button" type="button" :disabled="viewing" :aria-label="`${typeLabel(asset.mediaType)} · ${sideLabel(asset.laterality)}${asset.toeNumber ? ` ${asset.toeNumber}번 발가락` : ''} · 사진 ${index + 1} 원본 다운로드`" @click="view(asset, true)">원본 다운로드</button><button v-if="asset.status === 'PENDING' && data.canEdit && !readonlyIds" class="secondary-button" type="button" :disabled="!canEdit" :aria-label="`${typeLabel(asset.mediaType)} · ${sideLabel(asset.laterality)}${asset.toeNumber ? ` ${asset.toeNumber}번 발가락` : ''} · 사진 ${index + 1} 업로드 완료 다시 확인`" @click="complete(asset)">업로드 완료 다시 확인</button><button v-if="asset.status === 'READY' && data.canEdit && !readonlyIds && canReplaceOrRemove(asset)" class="secondary-button" type="button" :disabled="!canEdit" :aria-label="`${typeLabel(asset.mediaType)} · ${sideLabel(asset.laterality)}${asset.toeNumber ? ` ${asset.toeNumber}번 발가락` : ''} · 사진 ${index + 1} 다른 파일로 교체`" @click="replace(asset)">다른 파일로 교체</button><button v-if="data.canEdit && !readonlyIds && canReplaceOrRemove(asset)" data-test="remove" class="danger-button" type="button" :disabled="!canEdit" :aria-label="`${typeLabel(asset.mediaType)} · ${sideLabel(asset.laterality)}${asset.toeNumber ? ` ${asset.toeNumber}번 발가락` : ''} · 사진 ${index + 1} 파일 삭제`" @click="askRemove(asset)">파일 삭제</button></div><div v-if="assessmentAllowed(asset) && assessments[asset.id]" class="form-stack"><UiSelect v-model="assessments[asset.id]!.quality" label="수동 품질 확인" :options="qualityOptions" :disabled="!canAssess(asset)" /><label class="stacked-label">품질 확인 사유<textarea v-model="assessments[asset.id]!.reason" :disabled="!canAssess(asset)" maxlength="500" /></label><button class="secondary-button" type="button" :disabled="!canAssess(asset)" :aria-label="`${typeLabel(asset.mediaType)} · ${sideLabel(asset.laterality)}${asset.toeNumber ? ` ${asset.toeNumber}번 발가락` : ''} · 사진 ${index + 1} 품질 확인 기록 저장`" @click="assess(asset)">품질 확인 기록 저장</button><p class="field-help">흐림·잘림·좌우를 확인하고 부족하면 재촬영 후 교체해 주세요. 임상 정상 판정이나 분석 결과가 아닙니다.</p></div></article>
      </template>
    </template>
    <UiDialog v-if="photoSource" title="사진 가져오기" @close="photoSource = null">
      <div class="form-stack">
        <p v-if="photoSource !== 'photos'">용지 네 모서리가 모두 보이도록 위에서 촬영해 주세요.</p>
        <button class="primary-button" type="button" :disabled="!cameraAvailable" @click="cameraInput?.click()">카메라로 촬영</button>
        <button class="secondary-button" type="button" @click="fileInput?.click()">사진 보관함·파일</button>
        <button class="secondary-button secondary-button--filled" type="button" @click="photoSource = null">취소</button>
      </div>
      <input ref="cameraInput" class="photo-source-input" type="file" data-test="public-camera-input" hidden accept="image/*" capture="environment" :disabled="!cameraAvailable" @change="fileChanged">
      <input ref="fileInput" class="photo-source-input" type="file" data-test="public-gallery-input" hidden :multiple="photoSource === 'photos'" :accept="questionnairePhotoAccept" @change="fileChanged">
    </UiDialog>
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
    <UiConfirmDialog v-if="removeTarget" title="파일을 삭제할까요?" confirm-label="파일 삭제"
      :target="[{ label: '파일', value: `${typeLabel(removeTarget.asset.mediaType)} · ${sideLabel(removeTarget.asset.laterality)}` }, { label: '등록', value: formatDateTime(removeTarget.asset.createdAt) }]"
      @confirm="confirmRemove" @cancel="removeTarget = null"><p>목록과 좌우 칸에서 빠집니다. 원본 기록은 보존되며 화면에서 되돌릴 수 없습니다.</p></UiConfirmDialog>
    <FootprintScanDialog
      v-if="captureCandidate?.scanPaper" :key="captureCandidate.previewUrl" :src="captureCandidate.previewUrl" :target="captureCandidate.targetLabel"
      :disabled="!mutationUnlocked || !active" @confirm="confirmCapture" @cancel="clearCaptureCandidate"
    />
    <UiConfirmDialog v-else-if="captureCandidate" data-test="capture-confirm" title="사진을 올릴 대상을 확인해 주세요" tone="primary" confirm-label="이 칸에 올리기" :confirm-disabled="!mutationUnlocked" :target="[{ label: '올릴 곳', value: captureCandidate.targetLabel }]" @confirm="confirmCapture()" @cancel="clearCaptureCandidate">
      <img class="capture-preview" :src="captureCandidate.previewUrl" :alt="`${captureCandidate.targetLabel}에 올리기 전 미리보기`">
      <p>고객과 좌우·발가락이 맞는지 확인해 주세요. 아직 파일을 전송하지 않았습니다.</p>
    </UiConfirmDialog>
    <LeaveGuardDialog v-if="guard.pending.value" :pending="guard.pending.value" unsaved-title="확인하지 않은 파일 작업이 있습니다" unsaved-text="이동하면 선택한 파일과 확인 중인 요청을 화면에서 잃습니다. 서버의 파일은 자동으로 삭제되지 않습니다." busy-text="다시 상담을 열어 파일 목록과 완료 여부를 확인해 주세요." @stay="guard.stay()" @leave="guard.leave()" />
    <slot
      v-if="footprintEditor" name="analysis" :ready-sides="readyFootprintSides"
      :media-busy="!data || loading || busy || !!loadError || listNeedsConfirmation || uncertain || !!pending"
    />
  </section>
</template>

<style scoped>
.footprint-images { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--space-3); }
.media-slots { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1rem; }
.media-slots figure { min-width: 0; margin: 0; }
.media-panel, .media-card, .media-upload { min-width: 0; }
.media-panel p, .media-panel h3 { overflow-wrap: anywhere; }
.media-panel input[type="file"] { max-width: 100%; }
.photo-source-input { display: none; }
.photo-previews { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--space-2); }
.selected-photo-frame { position: relative; }
.photo-previews img { display: block; width: 100%; aspect-ratio: 4 / 3; object-fit: contain; background: var(--color-surface-subtle); border-radius: var(--radius-control); }
.public-photo-card .surface-heading > button { margin-inline-start: auto; }
.photo-empty { margin: 0; }
.photo-carousel { display: grid; grid-auto-flow: column; grid-auto-columns: 100%; min-width: 0; overflow-x: auto; scroll-snap-type: x mandatory; scroll-behavior: smooth; scrollbar-width: none; }
.photo-carousel::-webkit-scrollbar { display: none; }
.photo-carousel-viewport { position: relative; min-width: 0; }
.photo-carousel-arrows { position: absolute; inset: 0 0 auto; width: 100%; aspect-ratio: 4 / 3; max-height: 360px; display: flex; align-items: center; justify-content: space-between; padding-inline: var(--space-2); pointer-events: none; }
.photo-carousel-arrows button { display: grid; place-items: center; width: 44px; min-height: 44px; padding: 0; background: var(--color-surface); pointer-events: auto; }
.photo-carousel-arrows button:disabled { opacity: .65; }
.photo-carousel-arrow {
  width: 10px;
  height: 12px;
  background: currentColor;
  clip-path: polygon(0 0, 42% 0, 100% 50%, 42% 100%, 0 100%, 58% 50%);
}
.photo-carousel-arrow--previous { transform: scaleX(-1); }
.photo-carousel-position { text-align: center; font-variant-numeric: tabular-nums; }
.registered-photo { display: grid; align-content: start; gap: var(--space-2); scroll-snap-align: start; scroll-snap-stop: always; }
.registered-photo-frame { position: relative; width: 100%; aspect-ratio: 4 / 3; max-height: 360px; display: grid; place-items: center; border: 1px solid var(--color-border); border-radius: var(--radius-control); background: var(--color-surface-subtle); }
.registered-photo-frame > :deep(img) { position: absolute; inset: 0; height: 100%; max-height: none; border-radius: inherit; }
.registered-photo-remove { position: absolute; top: var(--space-1); right: var(--space-1); display: grid; place-items: center; width: 44px; height: 44px; padding: 0; border: 1px solid var(--color-border-strong); border-radius: var(--radius-pill); background: var(--color-surface); color: var(--color-ink); font-size: 24px; line-height: 1; cursor: pointer; }
.registered-photo-remove:disabled { cursor: default; opacity: .55; }
.capture-preview { display: block; max-width: 100%; max-height: 40vh; object-fit: contain; margin-inline: auto; }
.media-viewer { overflow: auto; display: grid; place-items: center; min-height: 14rem; max-height: 55vh; padding: 2rem; }
.media-viewer img { max-width: 100%; max-height: 45vh; object-fit: contain; }
@media (width < 768px) { .media-panel:not(.media-panel--capture) .media-slots { grid-template-columns: minmax(0, 1fr); } }
@media (prefers-reduced-motion: reduce) { .photo-carousel { scroll-behavior: auto; } }
</style>
