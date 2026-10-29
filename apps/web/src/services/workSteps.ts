// apps/web/src/services/workSteps.ts
import { workStepSummarySchema } from "@outfoot/contracts";
import { requestData } from "./http";
export const getWorkSteps = (consultationId: string) => requestData(`/consultations/${encodeURIComponent(consultationId)}/steps`, workStepSummarySchema);
