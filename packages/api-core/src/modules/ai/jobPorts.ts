import type { AiAnalysisResult, AiInputSnapshot, AiJob, AiJobError, AiJobRequest, AiMockScenario } from "@outfoot/contracts";
import type { ConsultationRecord, LockedStaffRecord } from "../../ports.ts";
import type { AiExecution } from "./providers.ts";

export interface StoredAiJob extends Omit<AiJob, "currentness"> {
  organizationId: string; inputSnapshot: AiInputSnapshot; request: AiJobRequest;
}
export interface AiJobTransaction {
  lockStaff(organizationId: string, ids: readonly string[]): Promise<LockedStaffRecord[]>;
  lockConsultation(organizationId: string, id: string): Promise<ConsultationRecord | null>;
  readInput(consultation: ConsultationRecord): Promise<{ snapshot: AiInputSnapshot; scenario: AiMockScenario | null }>;
  jobs(organizationId: string, consultationId: string): Promise<StoredAiJob[]>;
  findKey(organizationId: string, consultationId: string, key: string): Promise<StoredAiJob | null>;
  findJob(organizationId: string, consultationId: string, id: string): Promise<StoredAiJob | null>;
  insert(input: { organizationId: string; consultationId: string; requestedBy: string; request: AiJobRequest;
    snapshot: AiInputSnapshot; hash: string; provenance: AiAnalysisResult["provenance"]; requestId: string }): Promise<StoredAiJob>;
}
export interface AiJobStore { transaction<T>(work: (tx: AiJobTransaction) => Promise<T>): Promise<T> }
export interface ClaimedAiJob { id: string; lockToken: string; inputSnapshot: AiInputSnapshot; inputSnapshotHash: string; provenance: AiAnalysisResult["provenance"] }
export interface AiWorkerStore {
  /** 중단 회수도 수행합니다. 반환할 때 짧은 DB 트랜잭션은 이미 커밋되어 있습니다. */
  claim(): Promise<ClaimedAiJob | null>;
  startDispatch(id: string, token: string): Promise<boolean>;
  finish(id: string, token: string, result: AiExecution | null, error: AiJobError | null): Promise<boolean>;
  retryBeforeDispatch(id: string, token: string): Promise<boolean>;
}
