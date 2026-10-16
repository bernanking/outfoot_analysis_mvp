import type { AiInputSnapshot, AiAnalysisResult, FinalReportDraft, FinalReportRevision, FinalReportMutation, FinalPrintIdentity } from "@outfoot/contracts";
import type { ConsultationRecord, LockedStaffRecord, StaffPrincipal } from "../../ports.ts";
export interface FinalAiSource { id: string; inputSnapshotHash: string; result: AiAnalysisResult | null }
export interface FinalContext { actor: LockedStaffRecord; consultation: ConsultationRecord; snapshot: AiInputSnapshot; approved: boolean; identity: FinalPrintIdentity }
export interface FinalReportTransaction {
  lockContext(principal: StaffPrincipal, consultationId: string): Promise<FinalContext | null>;
  draft(organizationId: string, id: string): Promise<FinalReportDraft | null>;
  revisions(organizationId: string, id: string): Promise<FinalReportRevision[]>;
  source(organizationId: string, consultationId: string, id: string): Promise<FinalAiSource | null>;
  request(organizationId: string, consultationId: string, key: string): Promise<{ actorId: string; requestHash: string; response: FinalReportMutation } | null>;
  saveDraft(context: FinalContext, draft: Omit<FinalReportDraft, "savedAt">, snapshot: AiInputSnapshot): Promise<FinalReportDraft>;
  finalize(context: FinalContext, draft: FinalReportDraft, contentHash: string, requestId: string): Promise<FinalReportRevision>;
  remember(context: FinalContext, key: string, requestHash: string, response: FinalReportMutation): Promise<void>;
}
export interface FinalReportStore { transaction<T>(work: (tx: FinalReportTransaction) => Promise<T>): Promise<T> }
