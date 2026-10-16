import { describe, expect, it, vi } from "vitest";
import { footprintJobRequestSchema } from "@outfoot/contracts";
import type { ConsultationRecord, LockedStaffRecord, StaffPrincipal } from "../../ports.ts";
import { createFootprintJobService } from "./jobs.ts";
import { createFootprintMockFixture } from "./fixtures.ts";
import type { FootprintJobTransaction, StoredFootprintJob } from "./jobPorts.ts";

function setup() {
  const { snapshot, analyzedAt } = createFootprintMockFixture("SUCCESS"), id = crypto.randomUUID();
  const actor: LockedStaffRecord = { id, displayName: "합성", role: "PRACTITIONER", status: "ACTIVE", organizationStatus: "ACTIVE" };
  const principal: StaffPrincipal = { authUserId: id, appUserId: id, organizationId: snapshot.organizationId, organizationName: "합성", role: "ADMIN", loginId: "synthetic", displayName: "합성", passwordChangeRequired: false };
  const consultation: ConsultationRecord = { id: snapshot.consultationId, organizationId: snapshot.organizationId, patientId: crypto.randomUUID(), practitionerId: id, sequence: 1, status: "IN_VISIT", finalDecision: null, version: snapshot.consultationVersion, createRequestKey: null, initialPractitionerId: null, createdAt: analyzedAt, updatedAt: analyzedAt };
  const jobs: StoredFootprintJob[] = [], order: string[] = [];
  const tx: FootprintJobTransaction = {
    lockStaff: async () => { order.push("staff"); return [actor]; }, lockConsultation: async () => { order.push("consultation"); return consultation; },
    readInput: async () => { order.push("input"); return { snapshot, scenario: "SUCCESS" }; },
    jobs: async () => jobs, findKey: async (_org, _id, key) => jobs.find(job => job.idempotencyKey === key) ?? null,
    findJob: async (_org, _id, jobId) => jobs.find(job => job.id === jobId) ?? null,
    insert: vi.fn(async input => {
      const job: StoredFootprintJob = { id: crypto.randomUUID(), organizationId: input.organizationId, consultationId: input.consultationId, requestedBy: input.requestedBy, request: input.request, inputSnapshot: structuredClone(input.snapshot), inputSnapshotHash: input.hash,
        idempotencyKey: input.request.idempotencyKey, inputVersion: input.request.version, provenance: input.provenance, status: "QUEUED", attempt: 0, maxAttempts: 3,
        dispatchState: "NOT_SENT", runAfter: analyzedAt, createdAt: analyzedAt, finishedAt: null, retryOf: input.request.retryOf, retryAcknowledgedAt: input.request.retryOf ? analyzedAt : null, result: null, errorCode: null, events: [] };
      jobs.push(job); return job;
    }),
  };
  const store = { transaction: async <T>(work: (t: FootprintJobTransaction) => Promise<T>) => work(tx) };
  const service = createFootprintJobService(store, { appEnv: "local", mockEnabled: true });
  const body = footprintJobRequestSchema.parse({ idempotencyKey: crypto.randomUUID(), version: snapshot.consultationVersion });
  const request = (raw: unknown = body) => service.request(principal, consultation.id, raw, "synthetic-request");
  return { snapshot, actor, principal, consultation, tx, store, service, jobs, body, request, order };
}
describe("T10A 요청·조회 서비스", () => {
  it("직원→상담 잠금 뒤 서버 입력을 만들고 내부 입력/요청을 응답에서 제거한다", async () => {
    const s = setup(), result = await s.request();
    expect(s.order).toEqual(["staff", "consultation", "input"]); expect(result.created).toBe(true); expect(result.job.provenance.kind).toBe("MOCK");
    expect(result.job).not.toHaveProperty("inputSnapshot"); expect(result.job).not.toHaveProperty("request"); expect(result.job).not.toHaveProperty("organizationId");
    expect(s.jobs[0]!.inputSnapshot.visit!.completionState).toBe("DRAFT"); // 합성 실행 조건이며 COMPLETE 임상 승인 아님
  });
  it("입력이 바뀐 뒤에도 같은 키·같은 내용은 원본 작업과 STALE을 반환한다", async () => {
    const s = setup(), first = await s.request(); s.snapshot.consultationVersion++; s.consultation.version++;
    const replay = await s.request(); expect(replay.created).toBe(false); expect(replay.job.id).toBe(first.job.id); expect(replay.job.currentness).toBe("STALE");
    expect(replay.job.status).toBe("QUEUED"); expect(s.tx.insert).toHaveBeenCalledOnce(); expect(s.jobs[0]!.inputSnapshot.consultationVersion).toBe(s.body.version);
  });
  it("같은 키의 다른 내용과 새 키의 오래된 version을 구분한다", async () => {
    const s = setup(); await s.request();
    await expect(s.request({ ...s.body, version: 99 })).rejects.toMatchObject({ code: "REQUEST_KEY_REUSED" });
    await expect(s.request({ ...s.body, idempotencyKey: crypto.randomUUID(), version: 99 })).rejects.toMatchObject({ code: "VERSION_CONFLICT" });
  });
  it("JWT 역할보다 현재 직원·담당 권한을 우선하며 타 직원 조회는 허용한다", async () => {
    const s = setup(); s.consultation.practitionerId = crypto.randomUUID();
    expect((await s.service.list(s.principal, s.consultation.id)).canRequest).toBe(false);
    await expect(s.request()).rejects.toMatchObject({ code: "FORBIDDEN" }); s.actor.role = "ADMIN";
    expect((await s.request()).created).toBe(true);
  });
  it.each(["staff", "organization"])("%s 사용 중지면 입력도 읽지 않는다", async target => {
    const s = setup(); if (target === "staff") s.actor.status = "INACTIVE"; else s.actor.organizationStatus = "INACTIVE";
    await expect(s.request()).rejects.toMatchObject({ code: "ACCOUNT_DISABLED" }); expect(s.order).toEqual(["staff"]);
  });
  it("삭제/타기관 상담과 종결 상담에서 생성하지 않는다", async () => {
    const s = setup(); s.consultation.status = "FINALIZED";
    expect((await s.service.list(s.principal,s.consultation.id)).canRequest).toBe(false);
    await expect(s.request()).rejects.toMatchObject({ code: "INVALID_STATE" }); s.tx.lockConsultation = async () => null;
    await expect(s.request()).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
  it("수동 재시도는 실패/불명 원본을 보존하고 별도 작업을 만든다", async () => {
    const s = setup(); await s.request(); const first = s.jobs[0]!;
    await expect(s.request({ ...s.body, idempotencyKey: crypto.randomUUID(), retryOf: first.id, acknowledgeDuplicate: true })).rejects.toMatchObject({ code: "INVALID_STATE" });
    first.status = "OUTCOME_UNKNOWN"; first.errorCode = "OUTCOME_UNKNOWN"; first.finishedAt = first.createdAt;
    await expect(s.request({ ...s.body, idempotencyKey: crypto.randomUUID() })).rejects.toMatchObject({ code: "INVALID_STATE" });
    const retried = await s.request({ ...s.body, idempotencyKey: crypto.randomUUID(), retryOf: first.id, acknowledgeDuplicate: true });
    expect(retried.job.retryOf).toBe(first.id); expect(retried.job.id).not.toBe(first.id); expect(s.jobs[0]!.status).toBe("OUTCOME_UNKNOWN");
  });
  it("클라이언트 출처를 거부하고 production에서는 승인된 합성 입력도 NONE을 선택한다", async () => {
    const s = setup(); await expect(s.request({ ...s.body, dataOrigin: "SYNTHETIC" })).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    const prod = createFootprintJobService(s.store, { appEnv: "production", mockEnabled: true });
    expect((await prod.list(s.principal,s.consultation.id)).mockEligible).toBe(false);
    expect((await prod.request(s.principal,s.consultation.id,s.body,"synthetic")).job.provenance.kind).toBe("NONE");
  });
});
