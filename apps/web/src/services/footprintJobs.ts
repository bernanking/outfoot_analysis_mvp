import { footprintJobCreatedSchema, footprintJobsResponseSchema, type FootprintJobRequest } from "@outfoot/contracts";
import { requestData } from "./http";

const path = (id: string) => `/consultations/${encodeURIComponent(id)}/footprint-jobs`;
export const listFootprintJobs = (consultationId: string) => requestData(path(consultationId), footprintJobsResponseSchema);
export const getFootprintJob = (consultationId: string, jobId: string) => requestData(`${path(consultationId)}/${encodeURIComponent(jobId)}`, footprintJobsResponseSchema);
export const requestFootprintJob = (consultationId: string, body: FootprintJobRequest) => requestData(path(consultationId), footprintJobCreatedSchema, { method: "POST", body });
