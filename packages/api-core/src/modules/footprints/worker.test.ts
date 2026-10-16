import { describe, expect, it, vi } from "vitest";
import * as core from "./index.ts";
import type { FootprintWorkerStore } from "./jobPorts.ts";

async function setup() {
  const f = core.createFootprintMockFixture("SUCCESS"), input = await core.prepareFootprintInput(f.snapshot);
  const provider = core.createMockFootprintProvider({ appEnv: "local", syntheticDataOnly: true, scenario: f.scenario });
  const job = { id: "job", lockToken: "token", inputSnapshot: input.snapshot, inputSnapshotHash: input.inputSnapshotHash, provenance: provider.provenance };
  const store: FootprintWorkerStore = { claim: vi.fn(async () => job), startDispatch: vi.fn(async () => true), finish: vi.fn(async () => true), retryBeforeDispatch: vi.fn(async () => true) };
  return { f, job, provider, store };
}

describe("T10A 실행 경계", () => {
  it("전송 단계 저장이 거부되면 공급자를 호출하지 않는다", async () => {
    const f = core.createFootprintMockFixture("SUCCESS"), input = await core.prepareFootprintInput(f.snapshot);
    const provider = core.createMockFootprintProvider({ appEnv: "local", syntheticDataOnly: true, scenario: f.scenario });
    const analyze = vi.fn(provider.analyze);
    const store: FootprintWorkerStore = {
      claim: async () => ({ id: "job", lockToken: "token", ...input, inputSnapshot: input.snapshot, provenance: provider.provenance }),
      startDispatch: async () => false, finish: vi.fn(), retryBeforeDispatch: vi.fn(),
    };
    expect(await core.runFootprintJob?.({ store, provider: () => ({ ...provider, analyze }) })).toEqual({ processed: true, stored: false });
    expect(analyze).not.toHaveBeenCalled();
  });
  it("전송 커밋 후에만 호출하고 검증 결과를 같은 소유권으로 저장한다", async () => {
    const s = await setup(), order: string[] = [];
    s.store.startDispatch = async () => { order.push("committed"); return true; };
    const provider = { ...s.provider, analyze: async (...args: Parameters<typeof s.provider.analyze>) => { order.push("called"); return s.provider.analyze(...args); } };
    expect(await core.runFootprintJob({ store: s.store, provider: () => provider, now: () => s.f.analyzedAt })).toEqual({ processed: true, stored: true });
    expect(order).toEqual(["committed", "called"]);
    expect(s.store.finish).toHaveBeenCalledWith("job", "token", expect.objectContaining({ status: "SUCCEEDED", provenance: s.provider.provenance }), null);
  });
  it("전송 전 명시적 일시 오류만 대기 재시도로 보낸다", async () => {
    const s = await setup();
    await core.runFootprintJob({ store: s.store, provider: () => { throw new core.FootprintPreDispatchTransient(); } });
    expect(s.store.retryBeforeDispatch).toHaveBeenCalledWith("job", "token");
    expect(s.store.startDispatch).not.toHaveBeenCalled();
  });
  it("공급자 예외는 결과 불명이고 자동으로 다시 부르지 않는다", async () => {
    const s = await setup(), analyze = vi.fn(async () => { throw new Error("synthetic-secret"); });
    await core.runFootprintJob({ store: s.store, provider: () => ({ ...s.provider, analyze }) });
    expect(analyze).toHaveBeenCalledTimes(1);
    expect(s.store.finish).toHaveBeenCalledWith("job", "token", expect.objectContaining({ status: "OUTCOME_UNKNOWN" }), "OUTCOME_UNKNOWN");
    expect(s.store.retryBeforeDispatch).not.toHaveBeenCalled();
  });
  it("저장 실패는 전송 후 상태를 유지하고 공급자를 재호출하지 않는다", async () => {
    const s = await setup(), analyze = vi.fn(s.provider.analyze);
    s.store.finish = vi.fn(async () => { throw new Error("db failure"); });
    await expect(core.runFootprintJob({ store: s.store, provider: () => ({ ...s.provider, analyze }) })).rejects.toThrow("db failure");
    expect(analyze).toHaveBeenCalledTimes(1); expect(s.store.retryBeforeDispatch).not.toHaveBeenCalled();
  });
  it("잘못된 출력은 성공으로 저장하지 않는다", async () => {
    const s = await setup();
    await core.runFootprintJob({ store: s.store, provider: () => ({ ...s.provider, analyze: async () => ({ unsafe: true }) }) });
    expect(s.store.finish).toHaveBeenCalledWith("job", "token", null, "PROVIDER_OUTPUT_INVALID");
  });
  it("변조된 입력 해시와 운영 mock은 전송 전에 거부한다", async () => {
    const s = await setup();
    expect(core.footprintWorkerProvider({ appEnv: "production", mockEnabled: true }, s.job)).toBeNull();
    s.job.inputSnapshotHash = "f".repeat(64);
    await core.runFootprintJob({ store: s.store, provider: () => s.provider });
    expect(s.store.startDispatch).not.toHaveBeenCalled();
    expect(s.store.finish).toHaveBeenCalledWith("job", "token", null, "PROVIDER_OUTPUT_INVALID");
  });
  it("늦은 저장의 거부를 성공으로 보고하지 않는다", async () => {
    const s = await setup(); s.store.finish = async () => false;
    expect((await core.runFootprintJob({ store: s.store, provider: () => s.provider })).stored).toBe(false);
  });
});

describe("T10A 내부 인증", () => {
  const secret = "a".repeat(64), nonce = "00000000-0000-4000-8000-000000000001", issued = "1791980000";
  async function signed() {
    const key = await crypto.subtle.importKey("raw", new Uint8Array(32).fill(170), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const digest = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`footprint-run-v1\n${issued}\n${nonce}`)));
    return new Request("https://test.invalid/internal/footprint-jobs/run", { method: "POST", headers: {
      "x-outfoot-job-time": issued, "x-outfoot-job-nonce": nonce, "x-outfoot-job-signature": Array.from(digest, b => b.toString(16).padStart(2,"0")).join(""),
    } });
  }
  it("서명을 검증한 뒤 DB에서 nonce를 한 번만 소비한다", async () => {
    const consume = vi.fn().mockResolvedValueOnce(true).mockResolvedValue(false), auth = core.createFootprintInternalAuth(secret, consume);
    expect(await auth(await signed())).toBe(true); expect(await auth(await signed())).toBe(false);
    expect(consume).toHaveBeenCalledWith(nonce, Number(issued));
  });
  it.each(["anonymous","staff","wrong-key","changed-nonce","origin"])("%s는 내부 실행 권한이 없다", async mode => {
    const req = await signed(), consume = vi.fn(async () => true);
    if (mode === "anonymous" || mode === "staff") req.headers.delete("x-outfoot-job-signature");
    if (mode === "staff") req.headers.set("authorization", "Bearer synthetic-staff-token");
    if (mode === "wrong-key") req.headers.set("x-outfoot-job-signature", "b".repeat(64));
    if (mode === "changed-nonce") req.headers.set("x-outfoot-job-nonce", "00000000-0000-4000-8000-000000000002");
    if (mode === "origin") req.headers.set("origin", "https://test.invalid");
    expect(await core.createFootprintInternalAuth(secret, consume)(req)).toBe(false); expect(consume).not.toHaveBeenCalled();
  });
});
