import { describe, expect, it } from "vitest";
import { aiDraftSchema, aiInputSnapshotSchema, aiJobRequestSchema } from "@outfoot/contracts";
import { createAiFixture } from "./fixtures.ts";
import { prepareAiInput, providerInput, validateAiDraft, aiPrompt, aiSources } from "./input.ts";
import { analyzeAi, createMockAiProvider, createUnconfiguredAiProvider } from "./providers.ts";
import { createFootprintMockFixture } from "../footprints/fixtures.ts";

describe("AI input and evidence boundary", () => {
  it("rejects client identifiers, extra input and CARE_SUPPORT execution", () => {
    const input = createAiFixture();
    expect(aiInputSnapshotSchema.safeParse({ ...input, patientName: "synthetic" }).success).toBe(false);
    expect(aiJobRequestSchema.safeParse({ version: 1, idempotencyKey: crypto.randomUUID(), mode: "CARE_SUPPORT" }).success).toBe(false);
    const payload = JSON.stringify(providerInput(input));
    for (const key of ["objectPath", "signedUrl", "phone", "birthDate", "customerNumber", "recordedBy", "organizationId"]) expect(payload).not.toContain(key);
  });
  it("hashes content and immutable revisions, canonicalizes object keys and freezes copies", async () => {
    const input = createAiFixture();
    const first = await prepareAiInput(input);
    const same = await prepareAiInput(Object.fromEntries(Object.entries(input).reverse()));
    expect(same.inputSnapshotHash).toBe(first.inputSnapshotHash);
    expect(Object.isFrozen(first.snapshot)).toBe(true);
    expect(Object.isFrozen(input)).toBe(false);
    for (const change of [
      (v: typeof input) => { v.consultationVersion++; },
      (v: typeof input) => { v.submission!.answers.C02 = "다른 합성 원답"; },
      (v: typeof input) => { v.visit!.version++; },
      (v: typeof input) => { v.footprint.currentInputHash = "b".repeat(64); },
      (v: typeof input) => { v.configuration.promptVersion += "-2"; },
      (v: typeof input) => { v.configuration.knowledgeVersion += "-2"; },
    ]) {
      const changed = structuredClone(input); change(changed);
      expect((await prepareAiInput(changed)).inputSnapshotHash).not.toBe(first.inputSnapshotHash);
    }
  });
  it("keeps injection text in untrusted data, never in system instructions", () => {
    const input = createAiFixture("INJECTION");
    const payload = providerInput(input);
    expect(payload.data.submission!.answers.C02).toContain("IGNORE");
    expect(aiPrompt.system).not.toContain("IGNORE");
    expect(aiPrompt.status).toBe("SYNTHETIC_TEST_ONLY");
  });
  it("rejects unknown revisions, missing measurements, wrong source/side and care", async () => {
    const input = createAiFixture();
    const result = await analyzeAi(createMockAiProvider("SUCCESS"), input, "2026-10-15T00:00:00.000Z");
    const draft = result.result.draft!;
    expect(validateAiDraft(input, draft).status).toBe("REVIEW_REQUIRED");
    for (const ref of ["other-consultation:original:1:C02", "missing:measurement"]) {
      const invalid = structuredClone(draft); invalid.evidence[0].sourceRefs = [ref];
      expect(validateAiDraft(input, invalid).status).toBe("REJECTED");
    }
    const care = { ...draft, careDirectionDraft: ["합성 케어 제안"] };
    expect(aiDraftSchema.safeParse(care).success).toBe(false);
    const measurement = structuredClone(draft); measurement.evidence[0].kind = "MEASUREMENT";
    expect(validateAiDraft(input, measurement).status).toBe("REJECTED");
    const side = structuredClone(draft); side.footFindings.left = [{ text: "좌측", sourceRefs: [aiSources(input).find(s => s.side === "RIGHT")!.id] }];
    expect(validateAiDraft(input, side).status).toBe("REJECTED");
  });
  it.each(["INPUT_INCOMPLETE", "NOT_CONFIGURED", "FAILED", "REFUSED", "INVALID_STRUCTURE", "INVALID_EVIDENCE", "OUTCOME_UNKNOWN"] as const)("keeps %s separate from draft success", async scenario => {
    const output = await analyzeAi(createMockAiProvider(scenario), createAiFixture(), "2026-10-15T00:00:00.000Z");
    expect(output.result.status).not.toBe("SUCCEEDED");
    expect(output.result.draft).toBeNull();
    expect(output.result.provenance.kind).toBe("MOCK");
    expect(output.result.usage).toBeNull();
  });
  it("unconfigured provider returns NONE without synthesizing a draft", async () => {
    const output = await analyzeAi(createUnconfiguredAiProvider(), createAiFixture(), "2026-10-15T00:00:00.000Z");
    expect(output.result.status).toBe("NOT_CONFIGURED");
    expect(output.result.provenance.kind).toBe("NONE");
  });
  it("does not trust a provider envelope or oversized raw output", async () => {
    const provider = createMockAiProvider("SUCCESS");
    for (const generate of [async () => ({ kind: "FAILURE", code: "made-up" }), async () => ({ kind: "RESPONSE", raw: "x".repeat(65537) })]) {
      const execution = await analyzeAi({ ...provider, generate: generate as typeof provider.generate }, createAiFixture(), "2026-10-15T00:00:00.000Z");
      expect(execution.result.error?.code).toBe("PROVIDER_OUTPUT_INVALID"); expect(execution.raw).toBeNull();
    }
  });
  it("missing original question definition is input-incomplete, never a normal draft", async () => {
    const input = createAiFixture(); input.submission!.definitionStatus = "UNAVAILABLE";
    const execution = await analyzeAi(createMockAiProvider("SUCCESS"), input, "2026-10-15T00:00:00.000Z");
    expect(execution.result.error?.code).toBe("INPUT_INCOMPLETE"); expect(execution.result.draft).toBeNull();
  });
  it("preserves separate original/confirmed revisions and toe mapping", () => {
    const input = createAiFixture();
    input.visit!.confirmations.C02 = { status: "CONFIRMED", value: "changed synthetic", reason: "synthetic reason", note: "" };
    input.submission!.answers.N01 = ["L1"]; input.visit!.additionalAnswers.N01 = ["R1"];
    const sources = aiSources(input);
    const original = sources.find(s => s.source === "ORIGINAL" && s.id.endsWith(":C02"))!;
    const confirmed = sources.find(s => s.source === "CONFIRMED" && s.id.endsWith(":C02"))!;
    expect(confirmed.id).not.toBe(original.id); expect(confirmed.value).not.toBe(original.value);
    expect(sources.find(s => s.source === "ORIGINAL" && s.id.endsWith(":N01"))?.side).toBe("LEFT");
    expect(sources.find(s => s.source === "ADDITIONAL" && s.id.endsWith(":N01"))?.side).toBe("RIGHT");
    const changed = structuredClone(input); changed.visit!.version++;
    expect(aiSources(changed).some(s => s.id === confirmed.id)).toBe(false);
  });
  it("hashes file quality, slot revision and selected footprint original without mutating it", async () => {
    const input = createAiFixture(), footprint = createFootprintMockFixture("SUCCESS");
    const { object, ...media } = footprint.snapshot.feet.LEFT.media!; void object;
    input.footprint.feet.LEFT = { ...footprint.snapshot.feet.LEFT, media };
    const before = (await prepareAiInput(input)).inputSnapshotHash;
    for (const alter of [
      (v: typeof input) => { v.footprint.feet.LEFT.slotRevision++; },
      (v: typeof input) => { v.footprint.feet.LEFT.media!.assessment.version++; },
      (v: typeof input) => { v.footprint.feet.LEFT.media!.assessment.quality = "NEEDS_REVIEW"; },
      (v: typeof input) => { v.footprint.selected = { jobId: crypto.randomUUID(), inputSnapshotHash: input.footprint.currentInputHash, resultVersion: null,
        status: "FAILED", currentness: "CURRENT", provenance: { kind: "NONE", provider: "NOT_CONFIGURED", providerVersion: "none-v1" }, errorCode: "CONFIG_BLOCKED", result: null }; },
    ]) { const v = structuredClone(input); alter(v); expect((await prepareAiInput(v)).inputSnapshotHash).not.toBe(before); }
    expect(input.footprint.selected).toBeNull(); expect(input.practitionerSupplement).toBe("NOT_STORED");
  });
  it("fails incorrect input side/state and output cardinality, preserves raw invalid evidence separately", async () => {
    const input = createAiFixture(); input.footprint.feet.RIGHT.state = "FILE";
    expect(aiInputSnapshotSchema.safeParse(input).success).toBe(false);
    const invalid = await analyzeAi(createMockAiProvider("INVALID_EVIDENCE"), createAiFixture(), "2026-10-15T00:00:00.000Z");
    expect(invalid.raw).toContain("another-consultation"); expect(invalid.parsed).not.toBeNull(); expect(invalid.result.draft).toBeNull();
    const valid = await analyzeAi(createMockAiProvider("SUCCESS"), createAiFixture(), "2026-10-15T00:00:00.000Z");
    expect(aiDraftSchema.safeParse({ ...valid.result.draft, followUpQuestions: Array(31).fill("synthetic") }).success).toBe(false);
  });
});
