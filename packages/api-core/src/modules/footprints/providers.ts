import { z } from "zod";
import {
  footprintAnalysisResultSchema, footprintMockScenarioSchema, type FootprintAnalysisResult, type FootprintInputSnapshot, type FootprintMeasurements,
} from "@outfoot/contracts";
import { FootprintContractError, freezeFootprintValue, prepareFootprintInput, type PreparedFootprintInput } from "./input.ts";

export interface FootprintProvider {
  readonly provenance: FootprintAnalysisResult["provenance"];
  /** 반환값은 비신뢰 입력입니다. 호출 결과는 반드시 analyzeFootprint에서 검증합니다. */
  analyze(input: PreparedFootprintInput, analyzedAt: string): Promise<unknown>;
}
const screening = () => ({ status: "NOT_CONFIGURED" as const, labels: [], criteriaVersion: null });
function emptyResult(input: PreparedFootprintInput, provenance: FootprintProvider["provenance"], analyzedAt: string,
  status: "FAILED" | "NOT_CONFIGURED" | "OUTCOME_UNKNOWN", code: NonNullable<FootprintAnalysisResult["error"]>["code"]): FootprintAnalysisResult {
  return { schemaVersion: "footprint-result-v1", inputSnapshotHash: input.inputSnapshotHash, provenance, analyzedAt, status,
    error: { code, retryable: false }, feet: null, screening: screening() };
}
function mockMeasurements(): FootprintMeasurements {
  const absent = (unit: "mm" | "mm2") => ({ status: "NOT_MEASURABLE" as const, value: null, unit, method: null, reason: "MOCK_DOES_NOT_MEASURE" });
  return { footLengthMm: absent("mm"), footWidthMm: absent("mm"), contactAreaMm2: absent("mm2") };
}
function mockFoot(foot: FootprintInputSnapshot["feet"]["LEFT"]): NonNullable<FootprintAnalysisResult["feet"]>["LEFT"] {
  const media = foot.media;
  if (foot.state === "NOT_PROVIDED") return { status: "NOT_PROVIDED", mediaId: null, quality: null, reason: "NOT_PROVIDED", measurements: null, observations: [] };
  if (foot.state === "CAPTURE_UNAVAILABLE") return { status: "NOT_MEASURABLE", mediaId: null, quality: null, reason: "CAPTURE_UNAVAILABLE", measurements: null, observations: [] };
  if (!media) throw new FootprintContractError("INPUT_INVALID");
  if (media.assessment.quality !== "USABLE") return { status: "NOT_MEASURABLE", mediaId: media.id, quality: media.assessment.quality,
    reason: media.assessment.quality === "UNUSABLE" ? "QUALITY_UNUSABLE" : "QUALITY_REVIEW_REQUIRED", measurements: null, observations: [] };
  return { status: "SUCCEEDED", mediaId: media.id, quality: "USABLE", reason: null, measurements: mockMeasurements(),
    observations: [{ text: "합성 mock 구조 검증입니다. 이미지 관찰·측정을 수행하지 않았습니다.", sourceMediaId: media.id }] };
}
const mockConfigSchema = z.strictObject({ appEnv: z.enum(["local", "staging"]), syntheticDataOnly: z.literal(true), scenario: footprintMockScenarioSchema });
export function createMockFootprintProvider(config: unknown): FootprintProvider {
  const parsed = mockConfigSchema.safeParse(config);
  if (!parsed.success) throw new FootprintContractError("MOCK_NOT_ALLOWED");
  const scenario = parsed.data.scenario;
  const provenance = freezeFootprintValue({ kind: "MOCK" as const, provider: "MOCK" as const, providerVersion: "mock-v1", fixtureId: scenario });
  return Object.freeze({
    provenance,
    async analyze(input: PreparedFootprintInput, analyzedAt: string): Promise<unknown> {
      const checked = await prepareFootprintInput(input.snapshot);
      if (checked.snapshot.dataOrigin !== "SYNTHETIC") throw new FootprintContractError("MOCK_NOT_ALLOWED");
      if (checked.inputSnapshotHash !== input.inputSnapshotHash) throw new FootprintContractError("INPUT_INVALID");
      if (scenario === "NOT_CONFIGURED") return emptyResult(checked, provenance, analyzedAt, "NOT_CONFIGURED", "PROVIDER_NOT_CONFIGURED");
      if (scenario === "FAILED") return emptyResult(checked, provenance, analyzedAt, "FAILED", "PROVIDER_FAILED");
      if (scenario === "OUTCOME_UNKNOWN") return emptyResult(checked, provenance, analyzedAt, "OUTCOME_UNKNOWN", "OUTCOME_UNKNOWN");
      const feet = { LEFT: mockFoot(checked.snapshot.feet.LEFT), RIGHT: mockFoot(checked.snapshot.feet.RIGHT) };
      if (scenario === "INPUT_INCOMPLETE" || !Object.values(feet).some(foot => foot.status === "SUCCEEDED")) return emptyResult(checked, provenance, analyzedAt, "FAILED", "INPUT_INCOMPLETE");
      return { schemaVersion: "footprint-result-v1", inputSnapshotHash: checked.inputSnapshotHash, provenance, analyzedAt, status: "SUCCEEDED", error: null, feet, screening: screening() };
    },
  });
}
export function createUnconfiguredFootprintProvider(): FootprintProvider {
  const provenance = freezeFootprintValue({ kind: "NONE" as const, provider: "NOT_CONFIGURED" as const, providerVersion: "none-v1" as const });
  return Object.freeze({ provenance, async analyze(input: PreparedFootprintInput, analyzedAt: string) {
    return emptyResult(input, provenance, analyzedAt, "NOT_CONFIGURED", "PROVIDER_NOT_CONFIGURED");
  } });
}

function validateResult(raw: unknown, input: PreparedFootprintInput, provenance: FootprintProvider["provenance"], analyzedAt: string): FootprintAnalysisResult {
  const parsed = footprintAnalysisResultSchema.safeParse(raw);
  const invalid = () => { throw new FootprintContractError("PROVIDER_OUTPUT_INVALID"); };
  if (!parsed.success) return invalid();
  const result = parsed.data;
  // 출처는 같은 schema로 키 순서를 정규화한 뒤 비교합니다.
  const expected = footprintAnalysisResultSchema.shape.provenance.safeParse(provenance);
  if (!expected.success || JSON.stringify(result.provenance) !== JSON.stringify(expected.data) || result.inputSnapshotHash !== input.inputSnapshotHash || result.analyzedAt !== analyzedAt) return invalid();
  if (result.provenance.kind === "MOCK" && input.snapshot.dataOrigin !== "SYNTHETIC") return invalid();
  if (result.feet) for (const side of ["LEFT", "RIGHT"] as const) {
    const foot = result.feet[side]; const source = input.snapshot.feet[side];
    if (foot.mediaId !== (source.media?.id ?? null) || foot.quality !== (source.media?.assessment.quality ?? null)) return invalid();
    if (source.state === "NOT_PROVIDED" && foot.status !== "NOT_PROVIDED") return invalid();
    if (source.state === "CAPTURE_UNAVAILABLE" && foot.status !== "NOT_MEASURABLE") return invalid();
    if (source.state === "FILE" && foot.status === "NOT_PROVIDED") return invalid();
    if (foot.status === "SUCCEEDED" && (source.state !== "FILE" || source.media?.assessment.quality !== "USABLE")) return invalid();
  }
  return freezeFootprintValue(result);
}

/** 공급자를 한 번만 부르는 경계. DB 저장·HTTP 공개·선점·재시도·외부 통신 구현은 없습니다. */
export async function analyzeFootprint(provider: FootprintProvider, rawSnapshot: unknown, analyzedAt: string): Promise<FootprintAnalysisResult> {
  const input = await prepareFootprintInput(rawSnapshot);
  if (!z.iso.datetime().safeParse(analyzedAt).success) throw new FootprintContractError("INPUT_INVALID");
  if (provider.provenance.kind === "MOCK" && input.snapshot.dataOrigin !== "SYNTHETIC") throw new FootprintContractError("MOCK_NOT_ALLOWED");
  // 호출 중 공급자가 출처를 바꾸어 검증을 우회하지 못하게 값을 복사합니다.
  const provenance = structuredClone(provider.provenance);
  let raw: unknown;
  try { raw = await provider.analyze(input, analyzedAt); }
  catch (error) {
    if (error instanceof FootprintContractError) throw error;
    // 전송 전/후를 모르는 예외를 안전한 재시도로 간주하지 않습니다. 원문도 반환하지 않습니다.
    raw = emptyResult(input, provenance, analyzedAt, "OUTCOME_UNKNOWN", "OUTCOME_UNKNOWN");
  }
  return validateResult(raw, input, provenance, analyzedAt);
}
export async function footprintCurrentness(rawResult: unknown, currentSnapshot: unknown): Promise<"CURRENT" | "STALE"> {
  const parsed = footprintAnalysisResultSchema.safeParse(rawResult);
  if (!parsed.success) throw new FootprintContractError("PROVIDER_OUTPUT_INVALID");
  const current = await prepareFootprintInput(currentSnapshot);
  return parsed.data.inputSnapshotHash === current.inputSnapshotHash ? "CURRENT" : "STALE";
}
