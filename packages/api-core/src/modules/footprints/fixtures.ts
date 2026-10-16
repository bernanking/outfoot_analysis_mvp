import { footprintInputSnapshotSchema, footprintMockScenarioSchema, type FootprintInputSnapshot, type FootprintMockScenario } from "@outfoot/contracts";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
/** 재현용 합성 메타데이터입니다. 실제 DB/Storage 객체·환자·측정값이 없습니다. 매번 새 객체를 반환합니다. */
export function createFootprintMockFixture(rawScenario: unknown): { scenario: FootprintMockScenario; snapshot: FootprintInputSnapshot; analyzedAt: string } {
  const scenario = footprintMockScenarioSchema.parse(rawScenario);
  const foot = (laterality: "LEFT" | "RIGHT", n: number) => ({
    state: "FILE", slotRevision: 0, reason: null,
    media: { id: id(n), status: "READY", mediaType: "FOOTPRINT", laterality, version: 2,
      object: { provider: "SUPABASE_STORAGE", bucket: "outfoot-media", objectPath: `${id(1)}/${id(2)}/${id(n)}/${id(n + 10)}` },
      checksum: (laterality === "LEFT" ? "a" : "b").repeat(64), mimeType: "image/png", sizeBytes: 100, width: 10, height: 20,
      assessment: { version: 1, quality: "USABLE", reason: null } },
  });
  const snapshot = footprintInputSnapshotSchema.parse({
    schemaVersion: "footprint-input-v1", dataOrigin: "SYNTHETIC", organizationId: id(1), consultationId: id(2), consultationVersion: 5,
    submission: { id: id(3), definitionVersion: "v1-draft-2026-10-07" }, visit: { version: 1, completionState: "DRAFT", confirmedTypes: ["PAIN_INSOLE"] },
    feet: { LEFT: foot("LEFT", 4), RIGHT: foot("RIGHT", 5) },
  });
  if (scenario === "INPUT_INCOMPLETE") {
    snapshot.feet.LEFT.media!.assessment = { version: 0, quality: "NEEDS_REVIEW", reason: null };
    snapshot.feet.RIGHT = { state: "CAPTURE_UNAVAILABLE", slotRevision: 1, reason: "합성 촬영 불가", media: null };
  }
  return { scenario, snapshot, analyzedAt: "2026-10-14T00:00:00.000Z" };
}
