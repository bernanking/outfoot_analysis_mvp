import { workQueueSummarySchema, type WorkQueueSummaryRequest } from "@outfoot/contracts";
import { requestData } from "./http";

export const getWorkQueueSummary = (scope: WorkQueueSummaryRequest["scope"]) =>
  requestData("/consultations/queue-summary", workQueueSummarySchema, { method: "POST", body: { scope } });
