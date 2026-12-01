import { computed, nextTick, onMounted, onUnmounted, ref, watch } from "vue";
import type { CareAnalysisView } from "@outfoot/contracts";
import { getCareAnalysis, saveCareOpinion, startCareAnalysis } from "../../services/careAnalysis";
import { ApiError } from "../../services/http";
import { useAiRequestsStore } from "../../stores/aiRequests";
import { useSessionStore } from "../../stores/session";
import { consultationErrorText, outcomeUnknown } from "../consultations/consultationFormat";
import { useUnsavedGuard } from "../../composables/useUnsavedGuard";

export function useCareAnalysis(consultationId: () => string, changed: () => void) {
  const session = useSessionStore();
  const requests = useAiRequestsStore();
  const view = ref<CareAnalysisView | null>(null);
  const run = computed(() => view.value?.run);
  const pending = computed(() => requests.care[consultationId()]);
  const opinion = ref("");
  const displaced = ref<{ runId: string; opinion: string } | null>(null);
  const error = ref("");
  const message = ref("");
  const action = ref<"load" | "analyze" | "save" | "print" | null>(null);
  const fresh = ref(false);
  const printCopy = ref<CareAnalysisView | null>(null);
  const dirty = computed(() => !!run.value && opinion.value.trim() !== run.value.opinion);
  const running = computed(() => action.value === "analyze" || run.value?.status === "RUNNING");
  const enabled = computed(() => fresh.value && !action.value && !running.value && !displaced.value);
  const canAnalyze = computed(() => enabled.value && view.value?.canEdit && view.value.available && view.value.ready && !dirty.value);
  const canEdit = computed(() => enabled.value && !pending.value && view.value?.canEdit && run.value?.current && run.value.status === "SUCCEEDED");
  const canSave = computed(() => canEdit.value && (!run.value?.savedAt || dirty.value));
  const canPrint = computed(() => enabled.value && !pending.value && !dirty.value && run.value?.current && run.value.status === "SUCCEEDED" && !!run.value.savedAt);
  const guard = useUnsavedGuard({ isDirty: () => dirty.value || !!displaced.value, isBusy: () => action.value === "save" });

  let generation = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const valid = (g: number) => g === generation && session.status === "authenticated";

  function apply(next: CareAnalysisView) {
    const before = run.value;
    const after = next.run;
    if (pending.value && after && pending.value.previousRunId !== after.id) delete requests.care[next.consultationId];
    const revisionChanged = before?.id !== after?.id || before?.saveVersion !== after?.saveVersion;
    const mustReloadOpinion = revisionChanged || !next.canEdit || !after?.current;
    if (dirty.value && before && mustReloadOpinion && (before.id !== after?.id || opinion.value.trim() !== after?.opinion)) {
      displaced.value = { runId: before.id, opinion: opinion.value };
    }
    if (!dirty.value || mustReloadOpinion) opinion.value = after?.opinion ?? "";
    if (before && (before.id !== after?.id || before.status !== after?.status || before.current !== after?.current)) changed();
    view.value = next;
    fresh.value = true;
  }

  function restoreOpinion() {
    if (displaced.value?.runId !== run.value?.id || !displaced.value || !run.value?.current || !view.value?.canEdit) return;
    opinion.value = displaced.value.opinion;
    displaced.value = null;
    message.value = "";
  }

  function failed(cause: unknown, readDenied = true) {
    fresh.value = false;
    error.value = consultationErrorText(cause);
    if (cause instanceof ApiError && (cause.status === 401 || (readDenied && [403, 404].includes(cause.status)))) {
      view.value = null;
      opinion.value = "";
      displaced.value = null;
    }
  }

  function finish(g: number) {
    if (!valid(g)) return;
    action.value = null;
    guard.clearBusy();
    clearTimeout(timer);
    if (run.value?.status === "RUNNING") timer = setTimeout(load, 3000);
  }

  async function load() {
    if (action.value || session.status !== "authenticated") return;
    const g = generation;
    action.value = "load"; clearTimeout(timer);
    error.value = ""; message.value = "";
    try {
      const next = await getCareAnalysis(consultationId());
      if (valid(g)) apply(next);
    } catch (cause) {
      if (valid(g)) failed(cause);
    } finally { finish(g); }
  }

  async function analyze() {
    if (!canAnalyze.value) return;
    const id = consultationId(), g = generation;
    const body = pending.value ?? { requestKey: crypto.randomUUID(), previousRunId: run.value?.id ?? null };
    requests.care[id] = body;
    clearPrint(); action.value = "analyze"; error.value = ""; message.value = "";
    try {
      const next = await startCareAnalysis(id, body);
      if (!valid(g)) return;
      if (!next.run || next.run.id === body.previousRunId) throw new ApiError(200, "INVALID_RESPONSE");
      delete requests.care[id];
      const first = !run.value;
      apply(next);
      if (first) changed();
    } catch (cause) {
      if (!valid(g)) return;
      failed(cause, false);
      if (cause instanceof ApiError && cause.status >= 400 && !outcomeUnknown(cause)) delete requests.care[id];
      // 요청 응답이 유실됐으면 새 분석을 만들지 않고 서버가 가진 실행을 먼저 찾습니다.
      if (view.value) {
        try {
          const next = await getCareAnalysis(id);
          if (valid(g)) { apply(next); if (next.run && next.run.id !== body.previousRunId) error.value = ""; }
        } catch (readError) { if (valid(g)) failed(readError); }
      }
    } finally { finish(g); }
  }

  async function save() {
    if (!canSave.value || !run.value) return;
    const g = generation, id = consultationId();
    const body = { runId: run.value.id, saveVersion: run.value.saveVersion, opinion: opinion.value.trim() };
    action.value = "save"; error.value = ""; message.value = "";
    try {
      const next = await saveCareOpinion(id, body);
      if (valid(g)) { apply(next); message.value = "저장했습니다."; changed(); }
    } catch (cause) {
      if (!valid(g)) return;
      failed(cause, false);
      if (view.value) {
        try {
          const next = await getCareAnalysis(id);
          if (!valid(g)) return;
          apply(next);
          if (next.run?.id === body.runId && next.run.saveVersion > body.saveVersion && next.run.opinion === body.opinion) {
            error.value = ""; message.value = "저장했습니다.";
          } else if (displaced.value) error.value = "";
        } catch (readError) { if (valid(g)) failed(readError); }
      }
    } finally { finish(g); }
  }

  async function print() {
    if (!canPrint.value || !run.value) return;
    const g = generation, expected = run.value;
    action.value = "print"; error.value = ""; message.value = "";
    try {
      const latest = await getCareAnalysis(consultationId());
      if (!valid(g)) return;
      apply(latest);
      const saved = latest.run;
      if (!saved?.current || saved.status !== "SUCCEEDED" || !saved.savedAt || saved.id !== expected.id || saved.saveVersion !== expected.saveVersion) {
        message.value = "저장된 결과가 변경되었습니다. 내용을 확인한 뒤 다시 출력해 주세요.";
        return;
      }
      printCopy.value = latest;
      await nextTick();
      if (valid(g)) window.print();
    } catch (cause) {
      if (valid(g)) { printCopy.value = null; failed(cause); }
    } finally { finish(g); }
  }
  function clearPrint() { printCopy.value = null; }
  function beforeUnload(event: BeforeUnloadEvent) {
    if (!dirty.value && !displaced.value && action.value !== "save") return;
    event.preventDefault(); event.returnValue = "";
  }
  onMounted(() => {
    window.addEventListener("afterprint", clearPrint);
    window.addEventListener("beforeunload", beforeUnload);
  });
  watch([consultationId, () => session.status, () => session.userId], () => {
    generation++; clearTimeout(timer); clearPrint();
    view.value = null; displaced.value = null; opinion.value = ""; error.value = ""; message.value = "";
    action.value = null; fresh.value = false;
    if (session.status === "authenticated") void load();
  }, { immediate: true, flush: "sync" });
  watch([opinion, () => run.value?.id, () => run.value?.saveVersion, () => run.value?.current], clearPrint, { flush: "sync" });
  onUnmounted(() => {
    generation++; clearTimeout(timer);
    window.removeEventListener("afterprint", clearPrint);
    window.removeEventListener("beforeunload", beforeUnload);
  });
  return { view, run, opinion, displaced, action, running, pending, error, message, fresh, dirty,
    canAnalyze, canEdit, canSave, canPrint, printCopy, guard, load, analyze, save, print, restoreOpinion };
}
