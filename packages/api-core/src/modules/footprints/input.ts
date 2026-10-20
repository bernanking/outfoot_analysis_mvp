import { footprintInputSnapshotSchema, footprintOverrideSchema, type FootprintInputSnapshot, type FootprintOverride } from "@outfoot/contracts";
import type { FootprintSlotRecord, MediaRecord } from "../../mediaPorts.ts";

export class FootprintContractError extends Error {
  constructor(readonly code: "INPUT_INVALID" | "MOCK_NOT_ALLOWED" | "PROVIDER_OUTPUT_INVALID" | "OVERRIDE_REFERENCE_MISMATCH") {
    super(`footprint:${code}`); this.name = "FootprintContractError";
  }
}
/** 동결 대상은 검증/복사한 JSON 데이터뿐입니다. 호출자 객체를 동결하거나 바꾸지 않습니다. */
export function freezeFootprintValue<T>(value: T): T {
  if (value !== null && typeof value === "object") {
    for (const child of Object.values(value)) freezeFootprintValue(child);
    Object.freeze(value);
  }
  return value;
}
export interface FootprintSnapshotSource extends Omit<FootprintInputSnapshot, "schemaVersion" | "feet"> {
  media: readonly MediaRecord[];
  /** T09 listFootprintSlots처럼 좌우 각각 최신 개정만 전달합니다. */
  slots: readonly FootprintSlotRecord[];
}
function parseSnapshot(raw: unknown): FootprintInputSnapshot {
  const parsed = footprintInputSnapshotSchema.safeParse(raw);
  if (!parsed.success) throw new FootprintContractError("INPUT_INVALID");
  return parsed.data;
}

/**
 * 권한 확인 후 같은 DB snapshot에서 읽은 값을 투영합니다. 인증/조회 API가 아닙니다.
 * T10A가 직원→상담 잠금 아래 원답·방문·파일·슬롯을 읽고 작업 저장과 연결해야 합니다.
 */
export function buildFootprintSnapshot(source: FootprintSnapshotSource): FootprintInputSnapshot {
  if (source.media.some(row => row.organizationId !== source.organizationId || row.consultationId !== source.consultationId)) throw new FootprintContractError("INPUT_INVALID");
  if (source.media.some(row => row.mediaType === "FOOTPRINT" && row.state === "READY" && row.laterality !== "LEFT" && row.laterality !== "RIGHT")) throw new FootprintContractError("INPUT_INVALID");
  const feet = Object.fromEntries((["LEFT", "RIGHT"] as const).map(laterality => {
    const rows = source.media.filter(row => row.mediaType === "FOOTPRINT" && row.state === "READY" && row.laterality === laterality);
    const slots = source.slots.filter(slot => slot.laterality === laterality);
    if (rows.length > 1 || slots.length > 1) throw new FootprintContractError("INPUT_INVALID");
    const row = rows[0]; const slot = slots[0];
    if (row && (row.source !== "STAFF" || row.toeNumber !== null)) throw new FootprintContractError("INPUT_INVALID");
    const media = row ? {
      id: row.id, status: row.state, mediaType: row.mediaType, laterality: row.laterality, version: row.version,
      object: row.object, checksum: row.checksum, mimeType: row.mimeType, sizeBytes: row.sizeBytes, width: row.width, height: row.height,
      assessment: { version: row.assessment.version, quality: row.assessment.quality, reason: row.assessment.reason },
    } : null;
    return [laterality, { state: row ? "FILE" : slot?.state ?? "NOT_PROVIDED", slotRevision: slot?.version ?? 0, reason: row ? null : slot?.reason ?? null, media }];
  }));
  return parseSnapshot({
    schemaVersion: source.media.some(row => row.state === "READY" && row.mediaType === "FOOTPRINT" && row.object.refVersion === "media-ref-v2") ? "footprint-input-v2" : "footprint-input-v1", dataOrigin: source.dataOrigin, organizationId: source.organizationId,
    consultationId: source.consultationId, consultationVersion: source.consultationVersion, submission: source.submission, visit: source.visit, feet,
  });
}

// 버전된 JSON 정규화: 객체 키 사전순, 배열은 계약 순서 유지(집합인 confirmedTypes만 schema가 정렬).
// timestamp·요청 키·서명 URL은 입력 계약에 없으며, 임의 속성을 버려 같은 hash로 만들지 않고 거부합니다.
function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value !== null && typeof value === "object") return `{${Object.entries(value).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([key, child]) => `${JSON.stringify(key)}:${canonicalJson(child)}`).join(",")}}`;
  return JSON.stringify(value);
}
export interface PreparedFootprintInput { readonly snapshot: FootprintInputSnapshot; readonly inputSnapshotHash: string }
export async function prepareFootprintInput(raw: unknown): Promise<PreparedFootprintInput> {
  const snapshot = parseSnapshot(raw);
  const bytes = new TextEncoder().encode(canonicalJson(snapshot));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const inputSnapshotHash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
  return freezeFootprintValue({ snapshot, inputSnapshotHash });
}

/** 권한/개정 번호/불변 저장은 후속 작업. 여기서는 원본 참조 일치만 검증하고 별도 값을 반환합니다. */
export function validateFootprintOverride(reference: { analysisId: string; inputSnapshotHash: string }, raw: unknown): FootprintOverride {
  const parsed = footprintOverrideSchema.safeParse(raw);
  if (!parsed.success || parsed.data.analysisId !== reference.analysisId.toLowerCase() || parsed.data.inputSnapshotHash !== reference.inputSnapshotHash) throw new FootprintContractError("OVERRIDE_REFERENCE_MISMATCH");
  return freezeFootprintValue(parsed.data);
}
