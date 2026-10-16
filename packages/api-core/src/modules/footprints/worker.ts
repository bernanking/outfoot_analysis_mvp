import type { FootprintJobError } from "@outfoot/contracts";
import { FootprintContractError, prepareFootprintInput } from "./input.ts";
import { analyzeFootprint, type FootprintProvider } from "./providers.ts";
import type { ClaimedFootprintJob, FootprintWorkerStore } from "./jobPorts.ts";

/** 공급자 호출 전임을 보장하는 준비 단계에서만 사용합니다. */
export class FootprintPreDispatchTransient extends Error { constructor() { super("footprint:pre_dispatch_transient"); } }
export async function runFootprintJob(deps: {
  store: FootprintWorkerStore; provider: (job: ClaimedFootprintJob) => FootprintProvider | null; now?: () => string;
}): Promise<{ processed: boolean; stored: boolean }> {
  const job = await deps.store.claim();
  if (!job) return { processed: false, stored: false };
  const fail = async (error: FootprintJobError) => ({ processed: true, stored: await deps.store.finish(job.id, job.lockToken, null, error) });
  let provider: FootprintProvider | null;
  try {
    const input = await prepareFootprintInput(job.inputSnapshot);
    if (input.inputSnapshotHash !== job.inputSnapshotHash) return fail("PROVIDER_OUTPUT_INVALID");
    provider = deps.provider(job);
    if (!provider || JSON.stringify(provider.provenance) !== JSON.stringify(job.provenance)) return fail("CONFIG_BLOCKED");
  } catch (error) {
    if (error instanceof FootprintPreDispatchTransient) return { processed: true, stored: await deps.store.retryBeforeDispatch(job.id, job.lockToken) };
    return fail("CONFIG_BLOCKED");
  }
  if (!await deps.store.startDispatch(job.id, job.lockToken)) return { processed: true, stored: false };
  let result;
  try { result = await analyzeFootprint(provider, job.inputSnapshot, (deps.now ?? (() => new Date().toISOString()))()); }
  catch (error) {
    // 전송 후 저장 실패를 잡아서 재호출하지 않도록 finish는 이 catch 밖에서 호출합니다.
    return fail(error instanceof FootprintContractError ? "PROVIDER_OUTPUT_INVALID" : "OUTCOME_UNKNOWN");
  }
  return { processed: true, stored: await deps.store.finish(job.id, job.lockToken, result, result.error?.code ?? null) };
}

/** 서버 전용 키. 값 자체와 비교 실패 사유는 로그로 내보내지 않습니다. */
export function createFootprintInternalAuth(secret: string | undefined, consume: (nonce: string, issuedAt: number) => Promise<boolean>, purpose: "footprint-run-v1" | "ai-run-v1" = "footprint-run-v1"): (request: Request) => Promise<boolean> {
  return async request => {
    if (!secret || !/^[a-f0-9]{64}$/.test(secret) || request.headers.has("origin")) return false;
    const candidate = request.headers.get("x-outfoot-job-signature") ?? "";
    const nonce = request.headers.get("x-outfoot-job-nonce") ?? "";
    const issued = request.headers.get("x-outfoot-job-time") ?? "";
    if (!/^[a-f0-9]{64}$/.test(candidate) || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(nonce) || !/^\d{10}$/.test(issued)) return false;
    const bytes = (hex: string) => Uint8Array.from(hex.match(/../g)!, value => parseInt(value, 16));
    const key = await crypto.subtle.importKey("raw", bytes(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
    if (!await crypto.subtle.verify("HMAC", key, bytes(candidate), new TextEncoder().encode(`${purpose}\n${issued}\n${nonce}`))) return false;
    return consume(nonce, Number(issued));
  };
}
