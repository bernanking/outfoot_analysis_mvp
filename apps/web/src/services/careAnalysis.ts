import { careAnalysisViewSchema, type CareAnalysisView } from "@outfoot/contracts";
import { ApiError, requestData } from "./http";

const path = (id: string) => `/consultations/${encodeURIComponent(id)}/care-analysis`;
export type CareRunRequest = { requestKey: string; previousRunId: string | null };

function forConsultation(id: string, view: CareAnalysisView) {
  if (view.consultationId !== id) throw new ApiError(200, "INVALID_RESPONSE");
  return view;
}

export async function getCareAnalysis(id: string) {
  return forConsultation(id, await requestData(path(id), careAnalysisViewSchema));
}
export async function startCareAnalysis(id: string, request: CareRunRequest) {
  return forConsultation(id, await requestData(path(id), careAnalysisViewSchema, { method: "POST", body: request }));
}
export async function saveCareOpinion(id: string, body: { runId: string; saveVersion: number; opinion: string }) {
  const view = forConsultation(id, await requestData(`${path(id)}/opinion`, careAnalysisViewSchema, { method: "PUT", body }));
  if (view.run?.id !== body.runId || view.run.opinion !== body.opinion || view.run.savedAt === null || view.run.saveVersion <= body.saveVersion) {
    throw new ApiError(200, "INVALID_RESPONSE");
  }
  return view;
}
