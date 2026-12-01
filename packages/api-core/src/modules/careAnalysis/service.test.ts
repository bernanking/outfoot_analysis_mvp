import { describe, expect, it, vi } from "vitest";
import { type CareAnalysisResult } from "@outfoot/contracts";
import type { StaffPrincipal } from "../../ports.ts";
import { createAiFixture } from "../ai/fixtures.ts";
import { createCareAnalysisService, type CareAnalysisTransaction, type CareRun } from "./service.ts";

const result: CareAnalysisResult = { summary: "합성 상담 요약", procedure: ["상담 후 발 상태 확인"], care: ["생활 습관 확인"], cautions: [] };
function setup() {
  const snapshot = createAiFixture();
  snapshot.visit!.completionState = "COMPLETE";
  const principal: StaffPrincipal = { appUserId: crypto.randomUUID(), authUserId: crypto.randomUUID(), role: "PRACTITIONER",
    organizationId: snapshot.organizationId, organizationName: "합성", loginId: "test", displayName: "합성", passwordChangeRequired: false };
  const id = snapshot.consultationId;
  const context = { canEdit: true, snapshot, identity: { patientName: "합성 고객", sequence: 1 } };
  let now = Date.now();
  const records: CareRun[] = [];
  const tx: CareAnalysisTransaction = {
    context: async () => context, latest: async () => records.at(-1) ?? null,
    byKey: async (_org, _id, key) => records.find(r => r.key === key) ?? null,
    insert: async (_org, _id, row) => { records.push({ ...row, status: "RUNNING", result: null, opinion: records.at(-1)?.opinion ?? "",
      saveVersion: 0, savedAt: null, createdAt: new Date(now).toISOString() }); },
    finish: async (_org, _id, runId, value, unknownOutcome = false) => { const run = records.find(r => r.id === runId)!;
      if (run.status === "RUNNING") Object.assign(run, { status: value ? "SUCCEEDED" : unknownOutcome ? "OUTCOME_UNKNOWN" : "FAILED", result: value }); },
    save: async (_org, _id, runId, opinion) => { const run = records.find(r => r.id === runId)!; run.opinion = opinion; run.saveVersion++; run.savedAt = new Date(now).toISOString(); },
  };
  const generate = vi.fn(async () => result);
  const store = { transaction: async <T>(fn: (tx: CareAnalysisTransaction) => Promise<T>) => fn(tx) };
  const service = createCareAnalysisService(store, { model: "synthetic-model", generate }, false, () => now);
  const request = (previousRunId: string | null = null) => ({ requestKey: crypto.randomUUID(), previousRunId });
  return { service, principal, id, tx, records, context, snapshot, generate, request, store, advance: () => { now += 4 * 60_000; } };
}
describe("AI 종합분석과 시술자 의견", () => {
  it("분석과 저장을 구분하고 새 실행은 저장 전으로 돌린다", async () => {
    const s = setup(), key = s.request();
    const first = await s.service.analyze(s.principal, s.id, key);
    expect(first.run).toMatchObject({ status: "SUCCEEDED", result, saveVersion: 0, savedAt: null, current: true });
    expect(first.run).not.toHaveProperty("inputHash");
    expect((await s.service.analyze(s.principal, s.id, key)).run?.id).toBe(first.run!.id);
    await expect(s.service.analyze(s.principal,s.id,{ ...key, previousRunId: first.run!.id })).rejects.toMatchObject({ code: "REQUEST_KEY_REUSED" });
    const body = { runId: first.run!.id, saveVersion: 0, opinion: "시술자 의견" };
    const saved = await s.service.save(s.principal, s.id, body);
    expect(saved.run).toMatchObject({ opinion: body.opinion, saveVersion: 1, result }); expect(saved.run?.savedAt).toBeTruthy();
    await expect(s.service.save(s.principal,s.id,{ ...body, opinion: "다른 탭" })).rejects.toMatchObject({ code: "VERSION_CONFLICT" });
    expect((await s.service.save(s.principal, s.id, body)).run?.saveVersion).toBe(1);
    const next = await s.service.analyze(s.principal, s.id, s.request(first.run!.id));
    expect(next.run).toMatchObject({ opinion: body.opinion, saveVersion: 0, savedAt: null });
    expect(s.generate).toHaveBeenCalledTimes(2);
    await expect(s.service.save(s.principal,s.id,body)).rejects.toMatchObject({ code: "VERSION_CONFLICT" });
  });
  it("입력 변경 시 오래된 분석 결과를 저장할 수 없다", async () => {
    const s = setup(); const view = await s.service.analyze(s.principal,s.id,s.request());
    s.snapshot.visit!.version++;
    expect((await s.service.get(s.principal,s.id)).run?.current).toBe(false);
    await expect(s.service.save(s.principal,s.id,{runId:view.run!.id,saveVersion:0,opinion:""})).rejects.toMatchObject({code:"VERSION_CONFLICT"});
  });
  it("설정, 입력, 외부 전송 범위 및 직원 권한을 호출 전에 검사한다", async () => {
    const s=setup(); s.context.canEdit=false;
    await expect(s.service.analyze(s.principal,s.id,s.request())).rejects.toMatchObject({code:"FORBIDDEN"});
    s.context.canEdit=true; s.snapshot.visit!.completionState="DRAFT";
    await expect(s.service.analyze(s.principal,s.id,s.request())).rejects.toMatchObject({code:"INVALID_STATE"});
    s.snapshot.visit!.completionState="COMPLETE"; s.snapshot.dataOrigin="UNVERIFIED";
    expect((await s.service.get(s.principal,s.id)).available).toBe(false);
    await expect(s.service.analyze(s.principal,s.id,s.request())).rejects.toMatchObject({code:"CONFIG_INVALID"});
    expect(s.generate).not.toHaveBeenCalled(); expect(s.records).toHaveLength(0);
    const disabled = createCareAnalysisService(s.store,null,true);
    expect((await disabled.get(s.principal,s.id)).available).toBe(false);
  });
  it("진행 중 같은 키로 재접속해도 중복 호출하지 않고 실패 후에만 새 키로 재분석한다", async () => {
    const s=setup(); let release!: () => void;
    const wait = new Promise<void>(resolve => {release=resolve;});
    s.generate.mockImplementationOnce(async () => { await wait; throw Error("provider failure"); });
    const key=s.request(); const initial=s.service.analyze(s.principal,s.id,key);
    await vi.waitFor(()=>expect(s.generate).toHaveBeenCalledOnce());
    const pending=await s.service.analyze(s.principal,s.id,key); expect(pending.run?.status).toBe("RUNNING");
    await expect(s.service.analyze(s.principal,s.id,s.request(pending.run!.id))).rejects.toMatchObject({code:"INVALID_STATE"});
    release(); expect((await initial).run?.status).toBe("FAILED");
    expect((await s.service.analyze(s.principal,s.id,key)).run?.status).toBe("FAILED");
    expect((await s.service.analyze(s.principal,s.id,s.request(pending.run!.id))).run?.status).toBe("SUCCEEDED");
  });
  it("외부 요청 결과를 모르면 일반 실패와 구분하고 같은 키로 재호출하지 않는다", async () => {
    const s = setup(), key = s.request();
    s.generate.mockRejectedValueOnce(Object.assign(new Error("transport"), { code: "OUTCOME_UNKNOWN" }));
    const unknown = await s.service.analyze(s.principal, s.id, key);
    expect(unknown.run?.status).toBe("OUTCOME_UNKNOWN");
    await s.service.analyze(s.principal, s.id, key);
    expect(s.generate).toHaveBeenCalledOnce();
  });
  it("중단된 실행은 조회 시 결과 불명으로 보이고 명시적 재분석에서만 새 요청을 보낸다", async () => {
    const s=setup(), oldKey=s.request(); await s.service.analyze(s.principal,s.id,oldKey);
    const old=s.records[0]; old.status="RUNNING"; old.result=null; s.advance();
    expect((await s.service.get(s.principal,s.id)).run?.status).toBe("OUTCOME_UNKNOWN");
    expect((await s.service.analyze(s.principal,s.id,oldKey)).run?.status).toBe("OUTCOME_UNKNOWN");
    await s.service.analyze(s.principal,s.id,s.request(old.id)); expect(s.generate).toHaveBeenCalledTimes(2);
    expect(old.status).toBe("OUTCOME_UNKNOWN");
  });
});
