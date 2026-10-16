import { finalReportPaths, finalPrintIndexSchema, finalReportsResponseSchema, finalReportMutationSchema, finalReportPrintSchema, type FinalDraftSave, type FinalizeReport } from "@outfoot/contracts";
import { requestData } from "./http";
export const listFinalReports = (id: string) => requestData(finalReportPaths.list(id),finalReportsResponseSchema);
export const saveFinalDraft = (id: string,body: FinalDraftSave) => requestData(finalReportPaths.draft(id),finalReportMutationSchema,{method:"PUT",body});
export const finalizeReport = (id: string,body: FinalizeReport) => requestData(finalReportPaths.list(id),finalReportMutationSchema,{method:"POST",body});
export const getFinalPrint = (id: string,revisionId: string) => requestData(finalReportPaths.print(id,revisionId),finalReportPrintSchema);

export const listFinalPrint = (id: string) => requestData(`/consultations/${encodeURIComponent(id)}/print-view`,finalPrintIndexSchema);
