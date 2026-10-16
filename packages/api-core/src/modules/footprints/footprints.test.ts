import { describe, expect, it, vi } from "vitest";
import { footprintAnalysisResultSchema, type FootprintInputSnapshot } from "@outfoot/contracts";
import * as footprints from "./index.ts";
import type { MediaRecord, FootprintSlotRecord } from "../../mediaPorts.ts";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const at = "2026-10-14T00:00:00.000Z";
function source() {
  const row: MediaRecord = {
    id: id(4), organizationId: id(1), consultationId: id(2), source: "STAFF", submissionId: null, questionnaireLinkId: null, uploadedBy: id(9),
    requestKey: id(40), replaceAssetId: null, mediaType: "FOOTPRINT", laterality: "LEFT", toeNumber: null,
    mimeType: "image/png", sizeBytes: 100, checksum: "a".repeat(64), state: "READY", version: 2,
    uploadedByName: "합성 직원", assessment: { version: 1, quality: "USABLE", reason: null, recordedAt: at },
    object: { provider: "SUPABASE_STORAGE", bucket: "outfoot-media", objectPath: `${id(1)}/${id(2)}/${id(4)}/${id(14)}` },
    quarantine: { provider: "SUPABASE_STORAGE", bucket: "outfoot-quarantine", objectPath: `${id(1)}/${id(2)}/${id(4)}` },
    width: 10, height: 20, createdAt: at, expiresAt: at, completedAt: at, expired: true, quotaActive: true,
  };
  return { dataOrigin: "SYNTHETIC" as const, organizationId: id(1), consultationId: id(2), consultationVersion: 5,
    submission: { id: id(3), definitionVersion: "v1-draft-2026-10-07" },
    visit: { version: 2, completionState: "COMPLETE" as const, confirmedTypes: ["PAIN_INSOLE" as const, "NAIL" as const] },
    media: [row], slots: [{ laterality: "RIGHT", state: "CAPTURE_UNAVAILABLE", reason: "합성 촬영 불가", version: 2, recordedBy: id(9), recordedAt: at }] as FootprintSlotRecord[] };
}
const mock = (scenario = "SUCCESS") => footprints.createMockFootprintProvider({ appEnv: "local", syntheticDataOnly: true, scenario });

describe("T10 입력 스냅샷과 해시", () => {
  it("실제 T09 형식에서 READY 발도장만 선택하고 식별 이름·예약 URL·시간을 제외한다", () => {
    const input = source();
    input.media.push({ ...input.media[0]!, id: id(7), state: "PENDING", laterality: "RIGHT" });
    const snapshot = footprints.buildFootprintSnapshot(input);
    expect(snapshot.feet.LEFT).toMatchObject({ state: "FILE", slotRevision: 0, media: { id: id(4), status: "READY", checksum: "a".repeat(64) } });
    expect(snapshot.feet.RIGHT).toEqual({ state: "CAPTURE_UNAVAILABLE", slotRevision: 2, reason: "합성 촬영 불가", media: null });
    expect(JSON.stringify(snapshot)).not.toMatch(/합성 직원|quarantine|expiresAt|recordedAt|requestKey/);
  });
  it("교체·제거된 파일은 제외하고 같은 쪽 READY 파일 두 개는 거부한다", () => {
    const input = source(); input.media.push({ ...input.media[0]!, id: id(7), state: "REPLACED" });
    expect(footprints.buildFootprintSnapshot(input).feet.LEFT.media?.id).toBe(id(4));
    input.media[1]!.state = "READY";
    expect(() => footprints.buildFootprintSnapshot(input)).toThrow("footprint:INPUT_INVALID");
  });
  it("기관·상담이 섞인 입력과 중복 슬롯 개정을 거부한다", () => {
    const input = source(); input.media[0]!.organizationId = id(90);
    expect(() => footprints.buildFootprintSnapshot(input)).toThrow("footprint:INPUT_INVALID");
    const other = source(); other.slots.push({ ...other.slots[0]! });
    expect(() => footprints.buildFootprintSnapshot(other)).toThrow("footprint:INPUT_INVALID");
  });
  it("READY 발도장의 좌우가 없으면 미제공으로 숨기지 않고 거부한다", () => {
    const input = source(); input.media[0]!.laterality = "UNSPECIFIED";
    expect(() => footprints.buildFootprintSnapshot(input)).toThrow("footprint:INPUT_INVALID");
  });
  it("FILE이 미제공 기록보다 우선해도 슬롯 개정은 해시에 남는다", () => {
    const input = source(); input.slots.push({ ...input.slots[0]!, laterality: "LEFT", version: 3 });
    expect(footprints.buildFootprintSnapshot(input).feet.LEFT).toMatchObject({ state: "FILE", slotRevision: 3, reason: null });
  });
  it("객체 키·복합 유형 순서에 무관하고 원본과 분리된 동결 스냅샷을 만든다", async () => {
    const snapshot = footprints.buildFootprintSnapshot(source());
    const before = JSON.stringify(snapshot);
    const first = await footprints.prepareFootprintInput(snapshot);
    const reversed = Object.fromEntries(Object.entries(snapshot).reverse());
    const reordered = { ...reversed, visit: { ...snapshot.visit!, confirmedTypes: [...snapshot.visit!.confirmedTypes].reverse() } };
    expect((await footprints.prepareFootprintInput(reordered)).inputSnapshotHash).toBe(first.inputSnapshotHash);
    expect(first.inputSnapshotHash).toMatch(/^[a-f0-9]{64}$/);
    expect(Object.isFrozen(first.snapshot.feet.LEFT.media!.object)).toBe(true);
    expect(JSON.stringify(snapshot)).toBe(before);
    snapshot.feet.LEFT.media!.checksum = "b".repeat(64);
    expect(first.snapshot.feet.LEFT.media!.checksum).toBe("a".repeat(64));
  });
  it.each([
    ["상담 version", (s: FootprintInputSnapshot) => { s.consultationVersion++; }],
    ["방문 개정", (s: FootprintInputSnapshot) => { s.visit!.version++; }],
    ["파일 체크섬", (s: FootprintInputSnapshot) => { s.feet.LEFT.media!.checksum = "b".repeat(64); }],
    ["객체 교체", (s: FootprintInputSnapshot) => { s.feet.LEFT.media!.object.objectPath = `${id(1)}/${id(2)}/${id(4)}/${id(15)}`; }],
    ["품질 개정", (s: FootprintInputSnapshot) => { s.feet.LEFT.media!.assessment.version++; }],
    ["품질 값", (s: FootprintInputSnapshot) => { s.feet.LEFT.media!.assessment.quality = "NEEDS_REVIEW"; }],
    ["슬롯 개정", (s: FootprintInputSnapshot) => { s.feet.RIGHT.slotRevision++; }],
    ["촬영 불가 사유", (s: FootprintInputSnapshot) => { s.feet.RIGHT.reason = "다른 합성 사유"; }],
    ["질문지 정의", (s: FootprintInputSnapshot) => { s.submission!.definitionVersion = "future-v2"; }],
  ])("%s 변경은 오래된 결과로 판정한다", async (_name, change) => {
    const snapshot = footprints.buildFootprintSnapshot(source());
    const result = await footprints.analyzeFootprint(mock(), snapshot, at);
    expect(await footprints.footprintCurrentness(result, snapshot)).toBe("CURRENT");
    change(snapshot);
    expect(await footprints.footprintCurrentness(result, snapshot)).toBe("STALE");
    expect(result.status).toBe("SUCCEEDED");
  });
});

describe("T10 공급자·mock 경계", () => {
  it.each([
    ["SUCCESS", "SUCCEEDED", null], ["INPUT_INCOMPLETE", "FAILED", "INPUT_INCOMPLETE"],
    ["NOT_CONFIGURED", "NOT_CONFIGURED", "PROVIDER_NOT_CONFIGURED"], ["FAILED", "FAILED", "PROVIDER_FAILED"],
    ["OUTCOME_UNKNOWN", "OUTCOME_UNKNOWN", "OUTCOME_UNKNOWN"],
  ])("%s fixture는 출처를 보존하고 %s를 재현한다", async (scenario, status, code) => {
    const fixture = footprints.createFootprintMockFixture(scenario);
    const result = await footprints.analyzeFootprint(mock(scenario), fixture.snapshot, fixture.analyzedAt);
    expect(result.status).toBe(status); expect(result.error?.code ?? null).toBe(code);
    expect(result.provenance).toMatchObject({ kind: "MOCK", provider: "MOCK", fixtureId: scenario });
    expect(footprintAnalysisResultSchema.safeParse(result).success).toBe(true);
    expect(result).toEqual(await footprints.analyzeFootprint(mock(scenario), fixture.snapshot, fixture.analyzedAt));
    expect(result.screening.labels).toEqual([]);
    if (result.feet) for (const foot of Object.values(result.feet)) {
      if (foot.measurements) for (const measurement of Object.values(foot.measurements)) expect(measurement.value).toBeNull();
    }
  });
  it("미구성 공급자는 mock 표시나 수치를 만들지 않는다", async () => {
    const snapshot = footprints.buildFootprintSnapshot(source()); snapshot.dataOrigin = "UNVERIFIED";
    const result = await footprints.analyzeFootprint(footprints.createUnconfiguredFootprintProvider(), snapshot, at);
    expect(result).toMatchObject({ status: "NOT_CONFIGURED", provenance: { kind: "NONE" }, feet: null });
  });
  it.each([
    { appEnv: "production", syntheticDataOnly: true, scenario: "SUCCESS" },
    { appEnv: "local", syntheticDataOnly: false, scenario: "SUCCESS" },
    { appEnv: "unknown", syntheticDataOnly: true, scenario: "SUCCESS" },
  ])("mock 금지 설정 %j를 거부한다", config => {
    expect(() => footprints.createMockFootprintProvider(config)).toThrow("footprint:MOCK_NOT_ALLOWED");
  });
  it("미확인 출처는 mock 공급자를 직접 불러도 거부한다", async () => {
    const snapshot = footprints.buildFootprintSnapshot(source()); snapshot.dataOrigin = "UNVERIFIED";
    await expect(footprints.analyzeFootprint(mock(), snapshot, at)).rejects.toThrow("footprint:MOCK_NOT_ALLOWED");
    await expect(mock().analyze(await footprints.prepareFootprintInput(snapshot), at)).rejects.toThrow("footprint:MOCK_NOT_ALLOWED");
  });
  it("전부 미제공·품질 미확인이면 SUCCESS 사례도 정상 결과를 만들지 않는다", async () => {
    const snapshot = footprints.buildFootprintSnapshot(source());
    snapshot.feet.LEFT.media!.assessment.quality = "NEEDS_REVIEW";
    const result = await footprints.analyzeFootprint(mock(), snapshot, at);
    expect(result).toMatchObject({ status: "FAILED", error: { code: "INPUT_INCOMPLETE", retryable: false }, feet: null });
  });
  it("한쪽 미제공·촬영 불가를 반대쪽 성공과 구분한다", async () => {
    const snapshot = footprints.buildFootprintSnapshot(source());
    const result = await footprints.analyzeFootprint(mock(), snapshot, at);
    expect(result.feet?.RIGHT).toMatchObject({ status: "NOT_MEASURABLE", reason: "CAPTURE_UNAVAILABLE", measurements: null });
    snapshot.feet.RIGHT = { state: "NOT_PROVIDED", slotRevision: 0, reason: null, media: null };
    expect((await footprints.analyzeFootprint(mock(), snapshot, at)).feet?.RIGHT.status).toBe("NOT_PROVIDED");
  });
  it.each(["hash", "media", "provenance", "quality", "extra"])("공급자 출력의 %s 위조를 거부한다", async field => {
    const provider = mock(); const snapshot = footprints.buildFootprintSnapshot(source());
    const result = await footprints.analyzeFootprint(provider, snapshot, at);
    const poisoned = structuredClone(result);
    if (field === "hash") poisoned.inputSnapshotHash = "c".repeat(64);
    if (field === "media") poisoned.feet!.LEFT.mediaId = id(99);
    if (field === "provenance") Object.assign(poisoned, { provenance: { kind: "REAL", provider: "OPENCV", providerVersion: "fake" } });
    if (field === "quality") poisoned.feet!.RIGHT.quality = "USABLE";
    if (field === "extra") Object.assign(poisoned, { raw: "synthetic-provider-secret" });
    await expect(footprints.analyzeFootprint({ ...provider, analyze: async () => poisoned }, snapshot, at)).rejects.toThrow("footprint:PROVIDER_OUTPUT_INVALID");
  });
  it("분류되지 않은 공급자 예외는 원문 노출·재호출 없이 결과 불명으로 남긴다", async () => {
    const provider = mock(); const analyze = vi.fn(async () => { throw new Error("synthetic-provider-secret"); });
    const result = await footprints.analyzeFootprint({ ...provider, analyze }, footprints.buildFootprintSnapshot(source()), at);
    expect(result).toMatchObject({ status: "OUTCOME_UNKNOWN", error: { code: "OUTCOME_UNKNOWN", retryable: false }, feet: null });
    expect(analyze).toHaveBeenCalledTimes(1); expect(JSON.stringify(result)).not.toContain("synthetic-provider-secret");
  });
  it("보완은 원본 ID·해시에 묶고 원본을 변경하지 않는다", async () => {
    const result = await footprints.analyzeFootprint(mock(), footprints.buildFootprintSnapshot(source()), at);
    const before = JSON.stringify(result); const reference = { analysisId: id(20), inputSnapshotHash: result.inputSnapshotHash };
    const candidate = { ...reference, revision: 1, laterality: "LEFT", recordedBy: id(9), recordedAt: at, reason: "합성 확인", note: "합성 관찰", measurements: null };
    const override = footprints.validateFootprintOverride(reference, candidate);
    expect(override.note).toBe("합성 관찰"); expect(Object.isFrozen(override)).toBe(true);
    expect(() => footprints.validateFootprintOverride(reference, { ...candidate, analysisId: id(21) })).toThrow("footprint:OVERRIDE_REFERENCE_MISMATCH");
    expect(() => footprints.validateFootprintOverride(reference, { ...candidate, inputSnapshotHash: "f".repeat(64) })).toThrow("footprint:OVERRIDE_REFERENCE_MISMATCH");
    expect(JSON.stringify(result)).toBe(before);
  });
});
