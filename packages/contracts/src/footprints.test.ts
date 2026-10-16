import { describe, expect, it } from "vitest";
import * as contracts from "./index.ts";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const file = (side: "LEFT" | "RIGHT", n: number) => ({
  id: id(n), status: "READY", mediaType: "FOOTPRINT", laterality: side, version: 2,
  object: { provider: "SUPABASE_STORAGE", bucket: "outfoot-media", objectPath: `${id(1)}/${id(2)}/${id(n)}/${id(n + 10)}` },
  checksum: "a".repeat(64), mimeType: "image/png", sizeBytes: 100, width: 10, height: 20,
  assessment: { version: 1, quality: "USABLE", reason: null },
});
const snapshot = () => ({
  schemaVersion: "footprint-input-v1", dataOrigin: "SYNTHETIC", organizationId: id(1), consultationId: id(2), consultationVersion: 5,
  submission: { id: id(3), definitionVersion: "v1-draft-2026-10-07" },
  visit: { version: 2, completionState: "COMPLETE", confirmedTypes: ["PAIN_INSOLE", "NAIL"] },
  feet: {
    LEFT: { state: "FILE", slotRevision: 0, reason: null, media: file("LEFT", 4) },
    RIGHT: { state: "NOT_PROVIDED", slotRevision: 1, reason: null, media: null },
  },
});
const absent = (unit: "mm" | "mm2") => ({ status: "NOT_MEASURABLE", value: null, unit, method: null, reason: "MOCK_DOES_NOT_MEASURE" });
const result = () => ({
  schemaVersion: "footprint-result-v1", inputSnapshotHash: "b".repeat(64), status: "SUCCEEDED",
  provenance: { kind: "MOCK", provider: "MOCK", providerVersion: "mock-v1", fixtureId: "SUCCESS" },
  analyzedAt: "2026-10-14T00:00:00.000Z", error: null,
  feet: {
    LEFT: { status: "SUCCEEDED", mediaId: id(4), quality: "USABLE", reason: null,
      measurements: { footLengthMm: absent("mm"), footWidthMm: absent("mm"), contactAreaMm2: absent("mm2") }, observations: [] },
    RIGHT: { status: "NOT_PROVIDED", mediaId: null, quality: null, reason: "NOT_PROVIDED",
      measurements: null, observations: [] },
  },
  screening: { status: "NOT_CONFIGURED", labels: [], criteriaVersion: null },
});

describe("T10 입출력 계약", () => {
  it("READY 좌우 파일과 별도 방문·슬롯 개정을 검증한다", () => {
    const parsed = contracts.footprintInputSnapshotSchema.parse(snapshot());
    expect(parsed.feet.LEFT.media?.id).toBe(id(4));
    expect(parsed.visit?.confirmedTypes).toEqual(["NAIL", "PAIN_INSOLE"]);
    expect(parsed.feet.RIGHT.state).toBe("NOT_PROVIDED");
  });
  it.each([
    ["좌우 뒤바뀜", (v: ReturnType<typeof snapshot>) => { v.feet.LEFT.media.laterality = "RIGHT"; }],
    ["READY 아닌 파일", (v: ReturnType<typeof snapshot>) => { v.feet.LEFT.media.status = "PENDING"; }],
    ["다른 기관 객체", (v: ReturnType<typeof snapshot>) => { v.feet.LEFT.media.object.objectPath = `${id(9)}/${id(2)}/${id(4)}/${id(14)}`; }],
    ["서명 URL", (v: ReturnType<typeof snapshot>) => { v.feet.LEFT.media.object.objectPath = "https://storage.invalid/file?token=secret"; }],
    ["촬영 불가 사유 누락", (v: ReturnType<typeof snapshot>) => { v.feet.RIGHT.state = "CAPTURE_UNAVAILABLE"; }],
    ["파일 없는 FILE", (v: ReturnType<typeof snapshot>) => { v.feet.RIGHT.state = "FILE"; }],
    ["품질 확인 누락", (v: ReturnType<typeof snapshot>) => { v.feet.LEFT.media.assessment.quality = "UNKNOWN"; }],
    ["불가능한 화소 수", (v: ReturnType<typeof snapshot>) => { v.feet.LEFT.media.width = 40_000_000; }],
  ])("%s 입력을 거부한다", (_name, mutate) => {
    const input = snapshot(); mutate(input);
    expect(contracts.footprintInputSnapshotSchema.safeParse(input).success).toBe(false);
  });
  it("개인정보·URL을 알 수 없는 필드로 숨겨 넣을 수 없다", () => {
    expect(contracts.footprintInputSnapshotSchema.safeParse({ ...snapshot(), patientName: "합성 이름" }).success).toBe(false);
    const input = snapshot(); Object.assign(input.feet.LEFT.media, { signedUrl: "https://storage.invalid" });
    expect(contracts.footprintInputSnapshotSchema.safeParse(input).success).toBe(false);
  });
  it("완료 구조와 실제 측정 성공을 구분한다", () => {
    const parsed = contracts.footprintAnalysisResultSchema.parse(result());
    expect(parsed.status).toBe("SUCCEEDED");
    expect(parsed.feet?.LEFT.measurements?.footLengthMm.value).toBeNull();
    expect(parsed.provenance.kind).toBe("MOCK");
  });
  it.each([
    ["측정불가 수치", (v: ReturnType<typeof result>) => { Object.assign(v.feet.LEFT.measurements.footLengthMm, { value: 240 }); }],
    ["측정값 없는 측정", (v: ReturnType<typeof result>) => { v.feet.LEFT.measurements.footLengthMm.status = "MEASURED"; }],
    ["단위 불일치", (v: ReturnType<typeof result>) => { v.feet.LEFT.measurements.footLengthMm.unit = "mm2"; }],
    ["mock 출처 위장", (v: ReturnType<typeof result>) => { v.provenance.kind = "REAL"; }],
    ["성공에 오류", (v: ReturnType<typeof result>) => { Object.assign(v, { error: { code: "PROVIDER_FAILED", retryable: false } }); }],
    ["실패에 결과", (v: ReturnType<typeof result>) => { v.status = "FAILED"; }],
    ["미구성 정상 판정", (v: ReturnType<typeof result>) => { Object.assign(v.screening, { labels: ["NORMAL"] }); }],
    ["미제공에 파일", (v: ReturnType<typeof result>) => { Object.assign(v.feet.RIGHT, { mediaId: id(5) }); }],
  ])("%s 출력을 거부한다", (_name, mutate) => {
    const output = result(); mutate(output);
    expect(contracts.footprintAnalysisResultSchema.safeParse(output).success).toBe(false);
  });
  it("실제 공급자의 수치도 유한한 값·방법·단위가 있어야 한다", () => {
    const output = result();
    Object.assign(output, { provenance: { kind: "REAL", provider: "OPENCV", providerVersion: "future-v1" } });
    Object.assign(output.feet.LEFT.measurements.footLengthMm, { status: "MEASURED", value: 240, method: "합성 계약 검사", reason: null });
    expect(contracts.footprintAnalysisResultSchema.safeParse(output).success).toBe(true);
    for (const value of [NaN, Infinity, -1]) {
      Object.assign(output.feet.LEFT.measurements.footLengthMm, { value });
      expect(contracts.footprintAnalysisResultSchema.safeParse(output).success).toBe(false);
    }
  });
  it("mock에 실제 측정처럼 수치를 넣을 수 없다", () => {
    const output = result();
    Object.assign(output.feet.LEFT.measurements.footLengthMm, { status: "MEASURED", value: 240, method: "mock", reason: null });
    expect(contracts.footprintAnalysisResultSchema.safeParse(output).success).toBe(false);
  });
  it("같은 파일을 좌우에 중복 매핑할 수 없다", () => {
    const input = snapshot();
    Object.assign(input.feet.RIGHT, { state: "FILE", media: { ...input.feet.LEFT.media, laterality: "RIGHT" } });
    expect(contracts.footprintInputSnapshotSchema.safeParse(input).success).toBe(false);
  });
  it("작업 상태와 오래됨은 별도 축이다", () => {
    expect(contracts.footprintJobStatusSchema.safeParse("STALE").success).toBe(false);
    expect(contracts.footprintCurrentnessSchema.parse("STALE")).toBe("STALE");
    expect(contracts.footprintJobStatusSchema.parse("OUTCOME_UNKNOWN")).toBe("OUTCOME_UNKNOWN");
  });
  it("시술자 보완은 원본 참조·개정·기록자·이유를 요구하는 별도 계약이다", () => {
    const original = result(); const before = JSON.stringify(original);
    const override = { analysisId: id(8), inputSnapshotHash: original.inputSnapshotHash, revision: 1, laterality: "LEFT",
      recordedBy: id(9), recordedAt: original.analyzedAt, reason: "합성 수동 확인", note: "합성 관찰", measurements: null };
    expect(contracts.footprintOverrideSchema.parse(override).analysisId).toBe(id(8));
    expect(contracts.footprintOverrideSchema.safeParse({ ...override, reason: "  " }).success).toBe(false);
    expect(contracts.footprintOverrideSchema.safeParse({ ...override, original }).success).toBe(false);
    expect(JSON.stringify(original)).toBe(before);
  });
});
