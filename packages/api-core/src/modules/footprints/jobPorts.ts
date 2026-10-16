import type { FootprintAnalysisResult, FootprintInputSnapshot, FootprintJob, FootprintJobError, FootprintJobRequest, FootprintMockScenario } from "@outfoot/contracts";
import type { ConsultationRecord, LockedStaffRecord } from "../../ports.ts";

export interface StoredFootprintJob extends Omit<FootprintJob, "currentness"> {
  organizationId: string; inputSnapshot: FootprintInputSnapshot; request: FootprintJobRequest;
}
export interface FootprintJobTransaction {
  lockStaff(organizationId: string, ids: readonly string[]): Promise<LockedStaffRecord[]>;
  lockConsultation(organizationId: string, id: string): Promise<ConsultationRecord | null>;
  readInput(consultation: ConsultationRecord): Promise<{ snapshot: FootprintInputSnapshot; scenario: FootprintMockScenario | null }>;
  jobs(organizationId: string, consultationId: string): Promise<StoredFootprintJob[]>;
  findKey(organizationId: string, consultationId: string, key: string): Promise<StoredFootprintJob | null>;
  findJob(organizationId: string, consultationId: string, id: string): Promise<StoredFootprintJob | null>;
  insert(input: { organizationId: string; consultationId: string; requestedBy: string; request: FootprintJobRequest;
    snapshot: FootprintInputSnapshot; hash: string; provenance: FootprintAnalysisResult["provenance"]; requestId: string }): Promise<StoredFootprintJob>;
}
export interface FootprintJobStore { transaction<T>(work: (tx: FootprintJobTransaction) => Promise<T>): Promise<T> }
export interface ClaimedFootprintJob { id: string; lockToken: string; inputSnapshot: FootprintInputSnapshot; inputSnapshotHash: string; provenance: FootprintAnalysisResult["provenance"] }
export interface FootprintWorkerStore {
  /** 중단 회수도 수행합니다. 반환할 때 짧은 DB 트랜잭션은 이미 커밋되어 있습니다. */
  claim(): Promise<ClaimedFootprintJob | null>;
  startDispatch(id: string, token: string): Promise<boolean>;
  finish(id: string, token: string, result: FootprintAnalysisResult | null, error: FootprintJobError | null): Promise<boolean>;
  retryBeforeDispatch(id: string, token: string): Promise<boolean>;
}
