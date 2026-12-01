import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { visitSaveRequestSchema, type ConsultationWorkResponse, type VisitPayload, type VisitSaveRequest } from "@outfoot/contracts";
import { concernTypesOf, definitionByVersion, sameVisitValue, visitFields, visitFieldVisible, validateVisitPayload } from "@outfoot/questionnaire-definitions";
import { consultationErrorText, outcomeUnknown, sessionEnded } from "../consultations/consultationFormat";
import { getConsultationWork, saveConsultationVisit } from "../../services/consultationWork";
import { visitDefaults } from "../work/visitDefaults";
import { ApiError } from "../../services/http";
import { useSessionStore } from "../../stores/session";
import { useUnsavedGuard } from "../../composables/useUnsavedGuard";

// 사진 등록과 삭제도 상담 버전을 올립니다. 방문 입력에 영향을 주는 내용이 같을 때만 편집 버전을 갱신합니다.
function visitBasis(work: ConsultationWorkResponse) {
  const consultation = { ...work.consultation, version: undefined, updatedAt: undefined };
  return { consultation, submission: work.submission, visit: work.visit, permissions: work.permissions };
}

// 조회·편집·결과 불명·이탈 보호를 경로별 인스턴스 하나가 소유합니다.
export function useConsultationWork(consultationId: string) {
  const session = useSessionStore();
  type Hook = () => void | Promise<void>;
  const afterLoad = new Set<Hook>();
  const validationErrors = new Set<Hook>();
  const register = (hooks: Set<Hook>, callback: Hook) => { hooks.add(callback); return () => { hooks.delete(callback); }; };
  const onAfterLoad = (callback: Hook) => register(afterLoad, callback);
  const onValidationErrors = (callback: Hook) => register(validationErrors, callback);
  async function runHooks(hooks: Set<Hook>): Promise<void> {
    for (const hook of [...hooks]) if (!disposed && hooks.has(hook)) await hook();
  }
  const work = ref<ConsultationWorkResponse | null>(null);
  const phase = ref<"loading" | "ready" | "error" | "not-found">("loading");
  const loadError = ref("");
  const currentness = ref<"CURRENT" | "STALE">("CURRENT");
  const draft = ref<VisitPayload | null>(null);
  const resetGeneration = ref(0);
  const baseline = ref("");
  let draftBasis: ReturnType<typeof visitBasis> | null = null;
  let visitPhotosChanged = false;
  function markVisitPhotosChanged() { visitPhotosChanged = true; }
  const editVersion = ref<number | null>(null);
  const errors = ref<Record<string, string>>({});
  const saving = ref(false);
  const reloading = ref(false);
  const latestLoaded = ref(false);
  const loadState = ref<"idle" | "loading" | "success" | "failure">("idle");
  const conflict = ref(false);
  const gone = ref(false);
  const denied = ref(false);
  const frozen = ref<VisitSaveRequest | null>(null);
  const message = ref<{ title: string; body: string; tone: "success" | "warning" | "danger" | "info" } | null>(null);
  let disposed = false;
  let sequence = 0;
  const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
  const definition = computed(() => work.value?.submission ? definitionByVersion(work.value.submission.definitionVersion) : undefined);
  const dirty = computed(() => !!frozen.value || !!draft.value && JSON.stringify(draft.value) !== baseline.value);
  const canSave = computed(() => !!work.value?.permissions.canSave && !!definition.value && !!work.value.submission && currentness.value === "CURRENT" && !gone.value && !denied.value && !conflict.value && !reloading.value);
  const locked = computed(() => !canSave.value || saving.value || !!frozen.value);
  const guard = useUnsavedGuard({ isDirty: () => dirty.value, isBusy: () => saving.value });
  const saveText = computed(() => saving.value ? "저장 중" : frozen.value ? "저장 결과 확인 필요 · 입력 고정" : dirty.value ? "저장하지 않은 변경 있음" : "");
  function inputConfirmations(confirmations: VisitPayload["confirmations"]): VisitPayload["confirmations"] {
    return Object.fromEntries(Object.entries(confirmations).map(([id, item]) => [id, { status: item.status, ...(item.value === undefined ? {} : { value: item.value }), reason: item.reason, note: item.note }]));
  }
  function newDraft(current: ConsultationWorkResponse): VisitPayload {
    const types = current.submission && definitionByVersion(current.submission.definitionVersion)
      ? concernTypesOf(current.submission.answers) : current.consultation.concernTypes.patientSelected;
    return {
      completionState: "DRAFT", confirmedTypes: [...types],
      fields: current.permissions.canSave ? visitDefaults(current.submission) : {},
      additionalAnswers: {}, confirmations: {},
    };
  }
  function startNewVisit(): void {
    if (!work.value || !canSave.value || locked.value || work.value.visit?.completionState !== "DRAFT") return;
    draft.value = newDraft(work.value);
  }
  function resetDraft(): void {
    if (!work.value) return;
    loadState.value = "idle";
    resetGeneration.value++;
    const saved = work.value.visit;
    draft.value = saved ? clone({ completionState: saved.completionState, confirmedTypes: saved.confirmedTypes, fields: saved.fields, additionalAnswers: saved.additionalAnswers, confirmations: inputConfirmations(saved.confirmations) }) : newDraft(work.value);
    baseline.value = JSON.stringify(draft.value);
    editVersion.value = work.value.consultation.version;
    draftBasis = visitBasis(work.value);
    visitPhotosChanged = false;
    errors.value = {};
    conflict.value = false;
    frozen.value = null;
    latestLoaded.value = false;
  }
  function clearPrivateState(): void {
    sequence++;
    draftBasis = null;
    visitPhotosChanged = false;
    loadState.value = "idle";
    work.value = null; draft.value = null; frozen.value = null; baseline.value = ""; editVersion.value = null; errors.value = {}; message.value = null;
  }
  watch(() => session.status, (status) => { if (status !== "authenticated") clearPrivateState(); }, { flush: "sync" });
  function accessError(): boolean {
    if (session.status !== "authenticated") { clearPrivateState(); return true; }
    return false;
  }
  function workErrorText(error: unknown): string {
    return sessionEnded(error) ? "이전 요청의 인증을 확인하지 못했습니다. 현재 로그인 상태로 다시 불러와 주세요." : consultationErrorText(error);
  }
  async function load(initial = false, userInitiated = false, reconcilePhotos = false): Promise<void> {
    if (saving.value || reloading.value || session.status !== "authenticated") return;
    const request = ++sequence;
    const announce = userInitiated && !initial;
    if (initial) phase.value = "loading";
    loadState.value = announce ? "loading" : "idle";
    reloading.value = true;
    try {
      const result = await getConsultationWork(consultationId);
      if (disposed || request !== sequence || session.status !== "authenticated") return;
      if (result.consultation.id !== consultationId) throw new Error("다른 상담의 조회 결과입니다.");
      work.value = result;
      phase.value = "ready";
      currentness.value = "CURRENT";
      gone.value = false;
      denied.value = false;
      if (reconcilePhotos) {
        if (sameVisitValue(draftBasis, visitBasis(result))) {
          editVersion.value = result.consultation.version;
          visitPhotosChanged = false;
          latestLoaded.value = false;
        } else {
          conflict.value = true;
          latestLoaded.value = true;
          message.value = { title: "상담 내용이 변경되었습니다", body: "작성한 내용과 현재 저장값을 비교해 주세요.", tone: "warning" };
        }
      } else if (initial || !draft.value || !dirty.value && !conflict.value) resetDraft();
      else latestLoaded.value = true;
      if (announce) loadState.value = "success";
      await runHooks(afterLoad);
    } catch (error) {
      if (disposed || request !== sequence || accessError()) return;
      if (announce) loadState.value = "failure";
      loadError.value = workErrorText(error);
      if (error instanceof ApiError && (error.status === 401 || error.status === 403)) denied.value = true;
      if (error instanceof ApiError && error.code === "NOT_FOUND") {
        gone.value = true;
        if (!work.value) phase.value = "not-found";
        else message.value = { title: "상담을 찾을 수 없습니다", body: "삭제되었거나 접근할 수 없습니다. 입력은 남겨 두었으며 저장할 수 없습니다.", tone: "danger" };
      } else if (!work.value) phase.value = "error";
      else { currentness.value = "STALE"; latestLoaded.value = false; }
    } finally { if (!disposed && request === sequence) reloading.value = false; }
  }
  function restart(): void {
    if (!work.value || currentness.value !== "CURRENT" || saving.value || gone.value) return;
    resetDraft();
    message.value = { title: "현재 저장값으로 다시 시작했습니다", body: "이전 입력과 결과 불명 요청은 화면에서 버렸습니다. 새 입력은 저장 버튼을 눌러야 기록됩니다.", tone: "info" };
  }
  function checkRequest(completionState: VisitPayload["completionState"]): { body: VisitSaveRequest | null; fieldErrors: Record<string, string> } {
    if (!draft.value || editVersion.value === null || !definition.value || !work.value?.submission) return { body: null, fieldErrors: {} };
    const payload = clone(draft.value);
    payload.completionState = completionState;
    payload.confirmations = inputConfirmations(payload.confirmations);
    for (const field of visitFields) if (!visitFieldVisible(field, payload.confirmedTypes)) delete payload.fields[field.id];
    const parsed = visitSaveRequestSchema.safeParse({ ...payload, version: editVersion.value });
    if (!parsed.success) {
      return { body: null, fieldErrors: Object.fromEntries(parsed.error.issues.map(issue => [issue.path.join("."), "입력 형식을 확인해 주세요."])) };
    }
    const validation = validateVisitPayload(parsed.data, work.value.submission);
    return { body: validation.valid ? parsed.data : null, fieldErrors: validation.fieldErrors };
  }
  const completionCheck = computed(() => checkRequest("COMPLETE"));
  const completionErrors = computed(() => completionCheck.value.fieldErrors);
  const canComplete = computed(() => canSave.value && !saving.value &&
    (frozen.value ? frozen.value.completionState === "COMPLETE" : completionCheck.value.body !== null));

  async function save(completionState: "DRAFT" | "COMPLETE"): Promise<void> {
    if (!canSave.value || saving.value || (frozen.value && frozen.value.completionState !== completionState)) return;
    loadState.value = "idle";
    if (visitPhotosChanged && !frozen.value) {
      await load(false, false, true);
      if (disposed || visitPhotosChanged || !canSave.value) return;
    }
    const retrying = frozen.value !== null;
    const checked = frozen.value ? { body: clone(frozen.value), fieldErrors: {} }
      : completionState === "COMPLETE" ? completionCheck.value : checkRequest("DRAFT");
    const { body, fieldErrors } = checked;
    if (!body) {
      errors.value = fieldErrors;
      message.value = { title: "입력값을 확인해 주세요", body: "표시된 항목을 확인한 뒤 저장해 주세요. 아직 요청을 보내지 않았습니다.", tone: "danger" };
      await runHooks(validationErrors);
      return;
    }
    saving.value = true;
    errors.value = {};
    message.value = null;
    try {
      const result = await saveConsultationVisit(consultationId, body);
      if (disposed || !await guard.settleLeave() || disposed || session.status !== "authenticated") return;
      work.value = result.work;
      currentness.value = "CURRENT";
      resetDraft();
      message.value = { title: result.changed ? "방문 기록을 저장했습니다" : "현재 저장 기록을 확인했습니다", body: "고객 원답은 보존하고 방문 확인값을 별도 개정 기록으로 보관합니다.", tone: "success" };
    } catch (error) {
      if (disposed || !await guard.settleLeave() || disposed || accessError()) return;
      if (outcomeUnknown(error) || retrying) {
        frozen.value = clone(body);
        message.value = { title: "저장 결과를 확인하지 못했습니다", body: `저장됐을 수 있습니다. ‘${body.completionState === "DRAFT" ? "임시저장" : "상담 기록 저장"}’ 버튼을 다시 눌러 결과를 확인해 주세요.`, tone: "warning" };
      }
      if (sessionEnded(error)) {
        currentness.value = "STALE";
        loadError.value = workErrorText(error);
        message.value = { title: "현재 로그인 상태로 다시 확인해 주세요", body: "이 요청의 인증을 확인하지 못했습니다. 화면 입력은 보존했습니다. 현재 저장값을 다시 불러와 주세요.", tone: "warning" };
      } else if (error instanceof ApiError && error.code === "VERSION_CONFLICT") {
        conflict.value = true;
        message.value = { title: "다른 저장 내용과 충돌했습니다", body: retrying ? "이전 요청의 결과는 아직 확정할 수 없습니다. 현재 저장값과 입력을 비교한 뒤 현재 값으로 다시 시작해 주세요." : "내 입력과 편집 버전은 그대로입니다. 현재 저장값을 불러와 비교한 뒤 명시적으로 다시 시작해 주세요.", tone: "warning" };
      } else if (error instanceof ApiError && error.code === "FORBIDDEN") {
        denied.value = true;
        message.value = { title: "저장 권한이 없습니다", body: "담당자나 권한이 변경됐을 수 있습니다. 입력은 보존하고 저장을 막았습니다. 현재 저장값을 다시 확인해 주세요.", tone: "warning" };
      } else if (error instanceof ApiError && error.code === "NOT_FOUND") {
        gone.value = true;
        message.value = { title: "상담을 찾을 수 없습니다", body: "삭제되었거나 접근할 수 없습니다. 저장 결과를 확인할 수 없으며 입력은 화면에 남아 있습니다.", tone: "danger" };
      } else if (error instanceof ApiError && error.code === "VALIDATION_ERROR" && !retrying) {
        errors.value = { ...error.fieldErrors };
        message.value = { title: "입력값을 확인해 주세요", body: "입력은 저장하지 않았습니다. 표시된 항목을 고쳐 다시 저장해 주세요.", tone: "danger" };
      } else if (!outcomeUnknown(error) && !retrying) message.value = { title: "저장하지 못했습니다", body: workErrorText(error), tone: "danger" };
    } finally {
      if (!disposed) { saving.value = false; guard.clearBusy(); if (Object.keys(errors.value).length) await runHooks(validationErrors); }
    }
  }
  function beforeUnload(event: BeforeUnloadEvent): void { if (session.status === "authenticated" && (dirty.value || saving.value)) { event.preventDefault(); event.returnValue = ""; } }
  onMounted(() => { void load(true); window.addEventListener("beforeunload", beforeUnload); });
  onUnmounted(() => { disposed = true; clearPrivateState(); afterLoad.clear(); validationErrors.clear(); window.removeEventListener("beforeunload", beforeUnload); });
  return { work, phase, loadError, currentness, reloading, loadState, latestLoaded, gone, denied,
    draft, editVersion, errors, saving, conflict, frozen, message, resetGeneration,
    dirty, canSave, canComplete, completionErrors, locked, saveText, definition, load, restart, startNewVisit, markVisitPhotosChanged, save, guard, onAfterLoad, onValidationErrors };
}
export type ConsultationWorkController = ReturnType<typeof useConsultationWork>;
