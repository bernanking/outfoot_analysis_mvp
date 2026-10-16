import { aiAnalysisResultSchema, aiDraftSchema, aiRawMaxBytes, type AiAnalysisResult, type AiMockScenario, type AiJobError } from "@outfoot/contracts";
import { mockAiDraft, prepareAiInput, providerInput, validateAiDraft } from "./input.ts";
import { z } from "zod";
const envelope = z.discriminatedUnion("kind", [z.strictObject({ kind: z.literal("RESPONSE"), raw: z.string() }),
  z.strictObject({ kind: z.literal("FAILURE"), code: z.enum(["INPUT_INCOMPLETE", "PROVIDER_NOT_CONFIGURED", "PROVIDER_FAILED", "SAFETY_REFUSAL", "OUTCOME_UNKNOWN"]) })]);

export interface AiProvider { provenance: AiAnalysisResult["provenance"]; generate(input: ReturnType<typeof providerInput>): Promise<{ kind: "RESPONSE"; raw: string } | { kind: "FAILURE"; code: AiJobError }> }
export function createMockAiProvider(scenario: AiMockScenario): AiProvider {
  return { provenance: { kind: "MOCK", provider: "MOCK", providerVersion: "ai-mock-v1", fixtureId: scenario }, async generate(payload) {
    if (payload.data.dataOrigin !== "SYNTHETIC") throw new Error("ai:mock_not_allowed");
    const input = payload.data;
    const codes: Partial<Record<AiMockScenario, AiJobError>> = { INPUT_INCOMPLETE: "INPUT_INCOMPLETE", NOT_CONFIGURED: "PROVIDER_NOT_CONFIGURED", FAILED: "PROVIDER_FAILED", REFUSED: "SAFETY_REFUSAL", OUTCOME_UNKNOWN: "OUTCOME_UNKNOWN" };
    if (codes[scenario]) return { kind: "FAILURE", code: codes[scenario]! };
    if (scenario === "INVALID_STRUCTURE") return { kind: "RESPONSE", raw: '{"careDirectionDraft":["unapproved"]}' };
    const draft = mockAiDraft(input);
    if (scenario === "INVALID_EVIDENCE") draft.evidence[0].sourceRefs = ["another-consultation:ORIGINAL:old:C02"];
    return { kind: "RESPONSE", raw: JSON.stringify(draft) };
  } };
}
export function createUnconfiguredAiProvider(): AiProvider {
  return { provenance: { kind: "NONE", provider: "NOT_CONFIGURED", providerVersion: "none-v1" }, async generate() { return { kind: "FAILURE", code: "PROVIDER_NOT_CONFIGURED" }; } };
}
export interface AiExecution { result: AiAnalysisResult; raw: string | null; parsed: unknown | null }
export async function analyzeAi(provider: AiProvider, rawInput: unknown, now: string): Promise<AiExecution> {
  const { snapshot, inputSnapshotHash } = await prepareAiInput(rawInput);
  let raw: string | null = null; let parsed: unknown = null;
  let draft: AiAnalysisResult["draft"] = null; let error: AiJobError | null = null;
  let validation: AiAnalysisResult["validation"] = { status: "NOT_RUN", reasons: [] };
  if (provider.provenance.kind === "MOCK" && snapshot.dataOrigin !== "SYNTHETIC") throw new Error("ai:mock_not_allowed");
  if (provider.provenance.kind !== "NONE" && (!snapshot.submission || snapshot.submission.definitionStatus === "UNAVAILABLE" || Object.keys(snapshot.submission.answers).length === 0)) error = "INPUT_INCOMPLETE";
  else {
    try {
      const checked = envelope.safeParse(await provider.generate(providerInput(snapshot)));
      const response = checked.data;
      if (!response) { error = "PROVIDER_OUTPUT_INVALID"; validation = { status: "REJECTED", reasons: ["STRUCTURE_INVALID"] }; }
      else if (response.kind === "FAILURE") error = response.code;
      else if (new TextEncoder().encode(response.raw).length > aiRawMaxBytes) {
        error = "PROVIDER_OUTPUT_INVALID"; validation = { status: "REJECTED", reasons: ["RAW_TOO_LARGE"] };
      } else {
        raw = response.raw;
        try { parsed = JSON.parse(raw); } catch { parsed = null; }
        validation = validateAiDraft(snapshot, parsed);
        if (validation.status === "REJECTED") error = "PROVIDER_OUTPUT_INVALID";
        else draft = aiDraftSchema.parse(parsed);
      }
    } catch { error = "OUTCOME_UNKNOWN"; }
  }
  const status = error === "PROVIDER_NOT_CONFIGURED" ? "NOT_CONFIGURED" : error === "OUTCOME_UNKNOWN" ? "OUTCOME_UNKNOWN" : error ? "FAILED" : "SUCCEEDED";
  return { raw, parsed, result: aiAnalysisResultSchema.parse({ schemaVersion: "ai-result-v1", mode: "SUMMARY_ONLY", inputSnapshotHash, status, provenance: provider.provenance,
    configuration: snapshot.configuration, analyzedAt: now, validation, draft, error: error ? { code: error, retryable: false } : null, usage: null, reviewState: "UNREVIEWED_DRAFT" }) };
}
