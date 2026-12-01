// packages/api-core/src/modules/workspace/steps.ts
import type { StepJobState, WorkStepSummary } from "@outfoot/contracts";
import { RouteError } from "../../errors.ts";
import type { RouteServices } from "../../app.ts";
import type { StaffPrincipal } from "../../ports.ts";

// 권한·기관·삭제 판단은 각 서비스가 합니다. 401/403/404는 그대로 전달해 이 경로가 권한을 넓히지 않게 합니다.
async function optional<T>(run: (() => Promise<T>) | null): Promise<T | null> {
  if (!run) return null;
  try { return await run(); }
  catch (error) { if (error instanceof RouteError && [401, 403, 404].includes(error.status)) throw error; return null; }
}
function jobState(jobs: Array<{ status: string; currentness?: string | null }> | undefined): StepJobState {
  const latest = jobs?.[0];
  if (!latest) return "NONE";
  if (latest.status === "NOT_CONFIGURED") return "NOT_CONFIGURED";
  if (latest.status === "QUEUED" || latest.status === "RUNNING") return "RUNNING";
  if (latest.status === "SUCCEEDED") return latest.currentness === "CURRENT" ? "SUCCEEDED_CURRENT" : "SUCCEEDED_CHANGED";
  if (latest.status === "FAILED") return "FAILED";
  return "UNKNOWN";
}
export async function summarizeWorkSteps(principal: StaffPrincipal, consultationId: string, services: RouteServices): Promise<WorkStepSummary> {
  const [media, footprint, ai, reports, care] = await Promise.all([
    optional(services.media ? () => services.media!.list(principal, consultationId) : null),
    optional(services.footprintJobs ? () => services.footprintJobs!.list(principal, consultationId) : null),
    optional(services.aiJobs ? () => services.aiJobs!.list(principal, consultationId) : null),
    optional(services.finalReports ? () => services.finalReports!.list(principal, consultationId) : null),
    optional(services.careAnalysis ? () => services.careAnalysis!.get(principal, consultationId) : null),
  ]);
  if (!media && !footprint && !ai && !reports && !care) {
    const configured = services.media || services.footprintJobs || services.aiJobs || services.finalReports || services.careAnalysis;
    throw new RouteError(503, configured ? "INTERNAL_ERROR" : "CONFIG_INVALID", {
      detail: configured ? "workspace:steps_unavailable" : "workspace:steps_unconfigured",
    });
  }
  const revision = reports?.revisions.find((item) => item.id === reports.currentRevisionId);
  const staffReady = media?.assets.filter((asset) => asset.source !== "QUESTIONNAIRE" && asset.status === "READY") ?? [];
  const side = (laterality: "LEFT" | "RIGHT") => media?.slots.find((slot) => slot.laterality === laterality)?.state ?? "NOT_PROVIDED";
  return {
    capture: media ? { left: side("LEFT"), right: side("RIGHT"), photoCount: staffReady.filter((asset) => asset.mediaType !== "FOOTPRINT").length,
      needsQualityCheck: staffReady.filter((asset) => asset.assessment.quality === "NEEDS_REVIEW").length } : null,
    footprint: footprint ? jobState(footprint.jobs) : null,
    ai: care?.run ? jobState([{ status: care.run.status, currentness: care.run.current ? "CURRENT" : "STALE" }]) : ai || care ? jobState(ai?.jobs) : null,
    result: reports ? (reports.currentRevisionId ? (revision ? { state: "FINALIZED", revision: revision.revision,
      inputCurrentness: revision.basis.inputHash === reports.currentInputHash ? "CURRENT" : "STALE" } : null)
      : { state: reports.draft ? "DRAFT" : "NONE", revision: null, inputCurrentness: null }) : null,
  };
}
