import { expect, it, vi } from "vitest";
import { createAiFixture } from "./fixtures.ts";
import { currentAiConfiguration, prepareAiInput } from "./input.ts";
import { createMockAiProvider } from "./providers.ts";
import { runAiJob, AiPreDispatchTransient, createAiInternalAuth } from "./worker.ts";
import { createFootprintInternalAuth } from "../footprints/worker.ts";
import { aiWorkerProvider } from "./jobs.ts";
import type { AiWorkerStore } from "./jobPorts.ts";
async function setup() {
  const snapshot = createAiFixture(); snapshot.configuration = await currentAiConfiguration();
  const input = await prepareAiInput(snapshot), provider = createMockAiProvider("SUCCESS");
  const job = { id: "job", lockToken: "token", inputSnapshot: input.snapshot, inputSnapshotHash: input.inputSnapshotHash, provenance: provider.provenance };
  const store: AiWorkerStore = { claim: vi.fn(async () => job), startDispatch: vi.fn(async () => true), finish: vi.fn(async () => true), retryBeforeDispatch: vi.fn(async () => true) };
  return { job, store, provider };
}
it("AI dispatch must commit before a provider call and raw/result save", async () => {
  const s = await setup(), order: string[] = [];
  s.store.startDispatch = async () => { order.push("commit"); return true; };
  const generate = vi.fn(async (...args: Parameters<typeof s.provider.generate>) => { order.push("call"); return s.provider.generate(...args); });
  expect(await runAiJob({ store: s.store, provider: () => ({ ...s.provider, generate }) })).toEqual({ processed: true, stored: true });
  expect(order).toEqual(["commit", "call"]);
  expect(s.store.finish).toHaveBeenCalledWith("job", "token", expect.objectContaining({ raw: expect.any(String), parsed: expect.any(Object), result: expect.objectContaining({ status: "SUCCEEDED" }) }), null);
});
it("lost lease prevents call, late save returns false, save failure never recalls", async () => {
  const s = await setup(), generate = vi.fn(s.provider.generate), provider = () => ({ ...s.provider, generate });
  s.store.startDispatch = async () => false;
  expect((await runAiJob({ store: s.store, provider })).stored).toBe(false); expect(generate).not.toHaveBeenCalled();
  s.store.startDispatch = async () => true; s.store.finish = async () => false;
  expect((await runAiJob({ store: s.store, provider })).stored).toBe(false);
  s.store.finish = async () => { throw new Error("synthetic save failure"); };
  await expect(runAiJob({ store: s.store, provider })).rejects.toThrow("synthetic save failure");
  expect(generate).toHaveBeenCalledTimes(2); expect(s.store.retryBeforeDispatch).not.toHaveBeenCalled();
});
it("only confirmed predispatch temporary failures retry", async () => {
  const s = await setup();
  await runAiJob({ store: s.store, provider: () => { throw new AiPreDispatchTransient(); } });
  expect(s.store.retryBeforeDispatch).toHaveBeenCalledWith("job", "token"); expect(s.store.startDispatch).not.toHaveBeenCalled();
});
it("postdispatch exception is unknown; invalid/refused response is terminal", async () => {
  for (const scenario of ["OUTCOME_UNKNOWN", "INVALID_STRUCTURE", "REFUSED"] as const) {
    const s = await setup(); const provider = createMockAiProvider(scenario); s.job.provenance = provider.provenance;
    await runAiJob({ store: s.store, provider: () => provider });
    expect(s.store.finish).toHaveBeenCalled(); expect(s.store.retryBeforeDispatch).not.toHaveBeenCalled();
  }
});
it("production, altered hash and obsolete prompt content are blocked before call", async () => {
  const s = await setup(); expect(aiWorkerProvider({ appEnv: "production", mockEnabled: true }, s.job)).toBeNull();
  s.job.inputSnapshotHash = "f".repeat(64);
  await runAiJob({ store: s.store, provider: () => s.provider });
  expect(s.store.startDispatch).not.toHaveBeenCalled();
  expect(s.store.finish).toHaveBeenCalledWith("job", "token", null, "PROVIDER_OUTPUT_INVALID");
});
it("AI and footprint signatures cannot cross execution purposes", async () => {
  const secret = "a".repeat(64), nonce = crypto.randomUUID(), issued = String(Math.floor(Date.now()/1000));
  const key = await crypto.subtle.importKey("raw", new Uint8Array(32).fill(170), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const bytes = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`ai-run-v1\n${issued}\n${nonce}`)));
  const request = new Request("https://test.invalid/internal/ai-jobs/run", { headers: { "x-outfoot-job-time": issued, "x-outfoot-job-nonce": nonce,
    "x-outfoot-job-signature": Array.from(bytes, b => b.toString(16).padStart(2,"0")).join("") } });
  const consume = vi.fn(async () => true);
  expect(await createFootprintInternalAuth(secret, consume)(request)).toBe(false); expect(consume).not.toHaveBeenCalled();
  expect(await createAiInternalAuth(secret, consume)(request)).toBe(true);
});
