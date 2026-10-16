import type { AiJobError } from "@outfoot/contracts";
import { canonicalAiJson, currentAiConfiguration, prepareAiInput } from "./input.ts";
import { analyzeAi, type AiProvider } from "./providers.ts";
import type { ClaimedAiJob, AiWorkerStore } from "./jobPorts.ts";
import { createFootprintInternalAuth } from "../footprints/worker.ts";
export class AiPreDispatchTransient extends Error { constructor() { super("ai:pre_dispatch_transient"); } }
export async function runAiJob(deps: { store: AiWorkerStore; provider: (job: ClaimedAiJob) => AiProvider | null; now?: () => string }) {
  const job = await deps.store.claim();
  if (!job) return { processed: false, stored: false };
  const fail = async (error: AiJobError) => ({ processed: true, stored: await deps.store.finish(job.id, job.lockToken, null, error) });
  let provider: AiProvider | null;
  try {
    const prepared = await prepareAiInput(job.inputSnapshot);
    if (prepared.inputSnapshotHash !== job.inputSnapshotHash) return fail("PROVIDER_OUTPUT_INVALID");
    provider = deps.provider(job);
    if (!provider || canonicalAiJson(provider.provenance) !== canonicalAiJson(job.provenance)) return fail("CONFIG_BLOCKED");
    // A historical prompt cannot silently execute using a different current prompt body.
    if (provider.provenance.kind === "MOCK" && canonicalAiJson(job.inputSnapshot.configuration) !== canonicalAiJson(await currentAiConfiguration())) return fail("CONFIG_BLOCKED");
  } catch (error) {
    if (error instanceof AiPreDispatchTransient) return { processed: true, stored: await deps.store.retryBeforeDispatch(job.id, job.lockToken) };
    return fail("CONFIG_BLOCKED");
  }
  if (!await deps.store.startDispatch(job.id, job.lockToken)) return { processed: true, stored: false };
  const execution = await analyzeAi(provider, job.inputSnapshot, (deps.now ?? (() => new Date().toISOString()))());
  // Deliberately outside a retry/call catch: a lost save is recovered as OUTCOME_UNKNOWN.
  return { processed: true, stored: await deps.store.finish(job.id, job.lockToken, execution, execution.result.error?.code ?? null) };
}
export function createAiInternalAuth(secret: string | undefined, consume: (nonce: string, issuedAt: number) => Promise<boolean>) {
  return createFootprintInternalAuth(secret, consume, "ai-run-v1");
}
