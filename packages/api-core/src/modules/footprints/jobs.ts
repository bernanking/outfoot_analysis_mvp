import { footprintJobRequestSchema, footprintJobSchema, type FootprintJobCreated, type FootprintJobsResponse, type FootprintMockScenario } from "@outfoot/contracts";
import { RouteError } from "../../errors.ts";
import type { StaffPrincipal } from "../../ports.ts";
import { canEditConsultation } from "../consultations/access.ts";
import { parseRequestBody } from "../shared/requestBody.ts";
import { prepareFootprintInput } from "./input.ts";
import { createMockFootprintProvider, createUnconfiguredFootprintProvider } from "./providers.ts";
import type { FootprintJobStore, FootprintJobTransaction, StoredFootprintJob, ClaimedFootprintJob } from "./jobPorts.ts";

export interface FootprintJobConfig { appEnv: "local" | "staging" | "production"; mockEnabled: boolean }
export function footprintProviderFor(config: FootprintJobConfig, scenario: FootprintMockScenario | null) {
  return config.mockEnabled && config.appEnv !== "production" && scenario
    ? createMockFootprintProvider({ appEnv: config.appEnv, syntheticDataOnly: true, scenario }) : createUnconfiguredFootprintProvider();
}
export function footprintWorkerProvider(config: FootprintJobConfig, job: ClaimedFootprintJob) {
  if (job.provenance.kind === "NONE") return createUnconfiguredFootprintProvider();
  if (job.provenance.kind !== "MOCK" || !config.mockEnabled || config.appEnv === "production" || job.inputSnapshot.dataOrigin !== "SYNTHETIC") return null;
  return footprintProviderFor(config, job.provenance.fixtureId);
}
export interface FootprintJobService {
  list(principal: StaffPrincipal, consultationId: string, jobId?: string): Promise<FootprintJobsResponse>;
  request(principal: StaffPrincipal, consultationId: string, raw: unknown, requestId: string): Promise<FootprintJobCreated>;
}
export function createFootprintJobService(store: FootprintJobStore, config: FootprintJobConfig): FootprintJobService {
  async function context(tx: FootprintJobTransaction, principal: StaffPrincipal, id: string) {
    const actor = (await tx.lockStaff(principal.organizationId, [principal.appUserId])).find(row => row.id === principal.appUserId);
    if (!actor || actor.status !== "ACTIVE" || actor.organizationStatus !== "ACTIVE") throw new RouteError(403, "ACCOUNT_DISABLED");
    const consultation = await tx.lockConsultation(principal.organizationId, id);
    if (!consultation) throw new RouteError(404, "NOT_FOUND");
    const canRequest = consultation.status !== "FINALIZED" && canEditConsultation({ appUserId: actor.id, role: actor.role }, consultation.practitionerId);
    return { consultation, canRequest };
  }
  const view = (job: StoredFootprintJob, hash: string) => {
    return footprintJobSchema.strip().parse({ ...job, currentness: job.inputSnapshotHash === hash ? "CURRENT" : "STALE" });
  };
  return {
    async list(principal, id, jobId) {
      return store.transaction(async tx => {
        const { consultation, canRequest } = await context(tx, principal, id);
        const { snapshot, scenario } = await tx.readInput(consultation);
        const { inputSnapshotHash } = await prepareFootprintInput(snapshot);
        const selected = jobId ? await tx.findJob(principal.organizationId, id, jobId) : null;
        if (jobId && !selected) throw new RouteError(404, "NOT_FOUND");
        const jobs = selected ? [selected] : await tx.jobs(principal.organizationId, id);
        return { version: consultation.version, canRequest, mockEligible: footprintProviderFor(config, scenario).provenance.kind === "MOCK", jobs: jobs.map(job => view(job, inputSnapshotHash)) };
      });
    },
    async request(principal, id, raw, requestId) {
      const request = parseRequestBody(footprintJobRequestSchema, raw, {});
      return store.transaction(async tx => {
        const { consultation, canRequest } = await context(tx, principal, id);
        if (!canRequest) throw new RouteError(consultation.status === "FINALIZED" ? 409 : 403, consultation.status === "FINALIZED" ? "INVALID_STATE" : "FORBIDDEN");
        const { snapshot, scenario } = await tx.readInput(consultation);
        const prepared = await prepareFootprintInput(snapshot);
        const existing = await tx.findKey(principal.organizationId, id, request.idempotencyKey);
        if (existing) {
          if (JSON.stringify(existing.request) !== JSON.stringify(request)) throw new RouteError(409, "REQUEST_KEY_REUSED");
          return { created: false, job: view(existing, prepared.inputSnapshotHash) };
        }
        if (request.version !== consultation.version) throw new RouteError(409, "VERSION_CONFLICT");
        const history = await tx.jobs(principal.organizationId, id);
        if (history.some(job => job.status === "QUEUED" || job.status === "RUNNING")) throw new RouteError(409, "INVALID_STATE");
        // 실패·결과 불명 뒤 새 실행은 확인한 재시도로 남깁니다. 일반 요청으로 이력을 끊지 않습니다.
        if (history[0] && ["FAILED", "OUTCOME_UNKNOWN"].includes(history[0].status) && !request.retryOf) throw new RouteError(409, "INVALID_STATE");
        if (request.retryOf) {
          const previous = await tx.findJob(principal.organizationId, id, request.retryOf);
          if (!previous || !["FAILED", "OUTCOME_UNKNOWN"].includes(previous.status)) throw new RouteError(409, "INVALID_STATE");
        }
        const provider = footprintProviderFor(config, scenario);
        const job = await tx.insert({ organizationId: principal.organizationId, consultationId: id, requestedBy: principal.appUserId,
          request, snapshot: prepared.snapshot, hash: prepared.inputSnapshotHash, provenance: provider.provenance, requestId });
        return { created: true, job: view(job, prepared.inputSnapshotHash) };
      });
    },
  };
}
