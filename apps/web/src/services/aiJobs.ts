import { aiJobCreatedSchema, aiJobsResponseSchema, type AiJobRequest } from "@outfoot/contracts";
import { requestData } from "./http";

const path = (id: string) => `/consultations/${encodeURIComponent(id)}/ai-jobs`;
export const listAiJobs = (consultationId: string) => requestData(path(consultationId), aiJobsResponseSchema);
export const getAiJob = (consultationId: string, jobId: string) => requestData(`${path(consultationId)}/${encodeURIComponent(jobId)}`, aiJobsResponseSchema);
export const requestAiJob = (consultationId: string, body: AiJobRequest) => requestData(path(consultationId), aiJobCreatedSchema, { method: "POST", body });
