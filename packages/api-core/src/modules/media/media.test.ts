import { describe, expect, it, vi } from "vitest";
import type { MediaUploadRequest } from "@outfoot/contracts";
import { MediaValidationError, type FootprintSlotRecord, type MediaAuditEntry, type MediaObjectStorage, type MediaRecord, type MediaStore, type MediaTransaction } from "../../mediaPorts.ts";
import type { ConsultationRecord, LockedStaffRecord, PublicQuestionnaireLink, StaffPrincipal } from "../../ports.ts";
import { createMediaService } from "./media.ts";

// 합성 메모리 저장소: API 판단·롤백·Storage/DB 사이 실패를 검증. 실제 DB 잠금 검증이 아닙니다.
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const org = id(1), cid = id(2), ownerId = id(3), otherId = id(4), adminId = id(5), linkId = id(6);
const at = "2026-10-13T00:00:00.000Z";
const token = "a".repeat(43);
const principal = (appUserId = ownerId, role: StaffPrincipal["role"] = "PRACTITIONER"): StaffPrincipal => ({ appUserId, role, organizationId: org, authUserId: id(8), organizationName: "합성 기관", loginId: "synthetic", displayName: "합성 직원", passwordChangeRequired: false });
const owner = principal(), other = principal(otherId), admin = principal(adminId, "ADMIN");
const request = (overrides: Partial<MediaUploadRequest> = {}): MediaUploadRequest => ({ requestKey: id(10), mediaType: "NAIL_PHOTO", laterality: "LEFT", toeNumber: 1, mimeType: "image/png", sizeBytes: 10, checksum: "a".repeat(64), replaceAssetId: null, ...overrides });
function setup() {
  const state = {
    consultation: { id: cid, organizationId: org, patientId: id(7), practitionerId: ownerId, sequence: 1, status: "QUESTIONNAIRE", finalDecision: null, version: 2, createRequestKey: null, initialPractitionerId: null, createdAt: at, updatedAt: at } as ConsultationRecord,
    staff: [ownerId, otherId, adminId].map((user): LockedStaffRecord => ({ id: user, displayName: "합성 직원", role: user === adminId ? "ADMIN" : "PRACTITIONER", status: "ACTIVE", organizationStatus: "ACTIVE" })),
    link: { linkId, organizationId: org, consultationId: cid, expiresAt: "2026-10-14T00:00:00.000Z", expired: false, revokedAt: null, revokeReason: null, submittedAt: null, consultationStatus: "QUESTIONNAIRE", consultationDeleted: false, organizationActive: true } as PublicQuestionnaireLink,
    rows: [] as MediaRecord[], slots: [] as FootprintSlotRecord[], audits: [] as MediaAuditEntry[], deleted: false, failAudit: false,
  };
  const locks: string[] = [];
  let queue = Promise.resolve();
  const store: MediaStore = {
    async findLinkByTokenHash() { return structuredClone(state.link); },
    async findMedia(organizationId, mediaId) { return structuredClone(state.rows.find((r) => r.organizationId === organizationId && r.id === mediaId) ?? null); },
    async transaction(work) {
      const previous = queue; let release!: () => void;
      queue = new Promise<void>((resolve) => { release = resolve; }); await previous;
      const local = structuredClone(state);
      const find = (mediaId: string) => { const row = local.rows.find((r) => r.id === mediaId); if (!row) throw new Error("합성 행 없음"); return row; };
      const tx: MediaTransaction = {
        async lockStaff(organizationId, ids) { locks.push("staff"); return organizationId === org ? local.staff.filter((s) => ids.includes(s.id)) : []; },
        async lockConsultation(organizationId, consultationId) { locks.push("consultation"); return !local.deleted && organizationId === org && consultationId === cid ? structuredClone(local.consultation) : null; },
        async readLink(target) { return target === local.link.linkId ? structuredClone(local.link) : null; },
        async lockOpenLink(target) { locks.push("link"); return target === local.link.linkId && !local.link.revokedAt && !local.link.submittedAt; },
        async listMedia() { return structuredClone(local.rows); },
        async lockMedia(organizationId, consultationId, mediaId) { locks.push("media"); return structuredClone(local.rows.find((r) => r.id === mediaId && r.organizationId === organizationId && r.consultationId === consultationId) ?? null); },
        async insertMedia(input) { const row: MediaRecord = { ...input, state: "PENDING", version: 1, submissionId: null, uploadedByName: input.uploadedBy ? "합성 직원" : null, assessment: { version: 0, quality: "NEEDS_REVIEW", reason: null, recordedAt: null }, width: null, height: null, createdAt: at, expiresAt: "2026-10-13T00:30:00.000Z", expired: false, quotaActive: true, completedAt: null }; local.rows.push(row); return structuredClone(row); },
        async completeMedia(mediaId, dimensions) { const row = find(mediaId); Object.assign(row, dimensions, { state: "READY", version: row.version + 1, completedAt: at }); return structuredClone(row); },
        async setMediaState(mediaId, status) { const row = find(mediaId); row.state = status; row.version++; return structuredClone(row); },
        async insertMediaAssessment(input) { const row = find(input.mediaId); row.assessment = { version: input.version, quality: input.quality, reason: input.reason, recordedAt: at }; return structuredClone(row); },
        async listFootprintSlots() { return structuredClone(local.slots); },
        async insertFootprintSlot(input) { const row = { ...input, recordedAt: at }; local.slots = local.slots.filter((s) => s.laterality !== input.laterality); local.slots.push(row); return structuredClone(row); },
        async bumpConsultationVersion() { return ++local.consultation.version; },
        async appendMediaAudit(entry) { if (local.failAudit) throw new Error("합성 감사 실패"); local.audits.push(structuredClone(entry)); },
      };
      try { const result = await work(tx); Object.assign(state, local); return result; } finally { release(); }
    },
  };
  const storage: MediaObjectStorage = {
    createUploadUrl: vi.fn(async () => ({ url: "https://storage.invalid/upload?token=synthetic", expiresAt: "2026-10-13T02:00:00.000Z" })),
    inspectAndPromote: vi.fn(async () => ({ width: 10, height: 20 })),
    createReadUrl: vi.fn(async () => ({ url: "https://storage.invalid/read?token=synthetic", expiresAt: "2026-10-13T00:01:00.000Z" })),
  };
  let next = 100;
  const service = createMediaService({ store, storage, newId: () => id(next++) });
  const reserve = (input = request(), actor = owner) => service.reserve(actor, cid, input, "synthetic-request");
  const complete = (mediaId: string, actor = owner) => service.complete(actor, cid, { mediaId }, "synthetic-request");
  return { state, locks, storage, service, reserve, complete };
}

describe("T09 권한·예약·객체 경계", () => {
  it("빈 선택 사유는 null로 저장하고 같은 의미의 재전송은 개정·감사를 추가하지 않는다", async () => {
    const t = setup(); const reserved = await t.reserve(); await t.complete(reserved.asset.id);
    const changed = await t.service.assess(owner, reserved.asset.id, { version: 0, quality: "USABLE", reason: "" }, "r");
    expect(changed.assessment).toMatchObject({ version: 1, reason: null });
    const slot = await t.service.updateSlot(owner, cid, "RIGHT", { version: 0, state: "NOT_PROVIDED", reason: " \t " }, "r");
    expect(slot).toMatchObject({ version: 1, reason: null });
    const snapshot = structuredClone(t.state);
    for (const reason of ["", " \n ", null, undefined]) {
      expect(await t.service.assess(owner, reserved.asset.id, { version: 0, quality: "USABLE", reason }, "r")).toEqual(changed);
      expect(await t.service.updateSlot(owner, cid, "RIGHT", { version: 0, state: "NOT_PROVIDED", reason }, "r")).toEqual(slot);
    }
    await expect(t.service.assess(owner, reserved.asset.id, { version: 0, quality: "NEEDS_REVIEW", reason: "" }, "r")).rejects.toMatchObject({ code: "VERSION_CONFLICT" });
    await expect(t.service.updateSlot(owner, cid, "RIGHT", { version: 0, state: "NOT_PROVIDED", reason: "합성 변경" }, "r")).rejects.toMatchObject({ code: "VERSION_CONFLICT" });
    expect(t.state).toEqual(snapshot);
  });
  it("정규화 후 필수 사유 누락은 400이고 쓰기·감사가 없다", async () => {
    const t = setup(); const reserved = await t.reserve(); await t.complete(reserved.asset.id); const snapshot = structuredClone(t.state);
    for (const reason of ["", " \t ", null, undefined]) {
      await expect(t.service.assess(owner, reserved.asset.id, { version: 0, quality: "UNUSABLE", reason }, "r")).rejects.toMatchObject({ status: 400, code: "VALIDATION_ERROR" });
      await expect(t.service.updateSlot(owner, cid, "RIGHT", { version: 0, state: "CAPTURE_UNAVAILABLE", reason }, "r")).rejects.toMatchObject({ status: 400, code: "VALIDATION_ERROR" });
    }
    expect(t.state).toEqual(snapshot);
  });
  it("같은 기관 조회·담당자/관리자 변경 및 현재 역할을 재확인한다", async () => {
    const t = setup(); await t.reserve();
    expect((await t.service.list(other, cid)).canEdit).toBe(false);
    await expect(t.reserve(request({ requestKey: id(11) }), other)).rejects.toMatchObject({ code: "FORBIDDEN" });
    t.state.staff.find((s) => s.id === adminId)!.role = "PRACTITIONER";
    await expect(t.reserve(request({ requestKey: id(11) }), admin)).rejects.toMatchObject({ code: "FORBIDDEN" });
    t.state.staff[0]!.status = "INACTIVE";
    await expect(t.service.list(owner, cid)).rejects.toMatchObject({ code: "ACCOUNT_DISABLED" });
    expect(t.state.rows).toHaveLength(1);
  });
  it("타기관·삭제 상담은 404, 종결은 조회 전용이다", async () => {
    const t = setup(); await expect(t.service.list({ ...owner, organizationId: id(99) }, cid)).rejects.toMatchObject({ code: "ACCOUNT_DISABLED" });
    t.state.deleted = true; await expect(t.service.list(owner, cid)).rejects.toMatchObject({ code: "NOT_FOUND" });
    t.state.deleted = false; t.state.consultation.status = "FINALIZED";
    expect((await t.service.list(owner, cid)).canEdit).toBe(false);
    await expect(t.reserve()).rejects.toMatchObject({ code: "INVALID_STATE" });
  });
  it("파일명·경로·기관 주입과 형식/좌우 오류를 쓰기 전에 거부한다", async () => {
    const t = setup();
    for (const extra of [{ filename: "환자.png" }, { organizationId: id(9) }, { sizeBytes: 10 * 1024 * 1024 + 1 }, { mediaType: "FOOTPRINT", laterality: "UNSPECIFIED" }, { mediaType: "FOOT_PHOTO", toeNumber: 1 }]) {
      await expect(t.service.reserve(owner, cid, { ...request(), ...extra }, "r")).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    }
    expect(t.state.rows).toEqual([]); expect(t.locks).toEqual([]);
  });
  it("같은 requestKey/내용은 같은 현재 행, 다른 내용은 충돌하고 URL은 저장하지 않는다", async () => {
    const t = setup(); const a = await t.reserve(); const b = await t.reserve();
    expect(b.asset.id).toBe(a.asset.id); expect(t.state.rows).toHaveLength(1);
    await expect(t.reserve(request({ sizeBytes: 11 }))).rejects.toMatchObject({ code: "REQUEST_KEY_REUSED" });
    expect(t.state.rows[0]!.quarantine.bucket).toBe("outfoot-quarantine");
    expect(t.state.rows[0]!.object.bucket).toBe("outfoot-media");
    expect(t.state.rows[0]!.object.objectPath).not.toBe(t.state.rows[0]!.quarantine.objectPath);
    expect(JSON.stringify(t.state)).not.toContain("https://");
    expect(t.locks.slice(0, 2)).toEqual(["staff", "consultation"]);
  });
  it("폐기·만료된 미제출 공개 파일은 전체 할당량에서 제외한다", async () => {
    const t = setup(); await t.reserve();
    const abandoned = structuredClone(t.state.rows[0]!);
    t.state.rows = Array.from({ length: 20 }, (_, n) => ({ ...structuredClone(abandoned), id: id(200 + n), requestKey: id(300 + n), source: "QUESTIONNAIRE" as const, questionnaireLinkId: id(500), state: "READY" as const, quotaActive: false }));
    await t.reserve(); expect(t.state.rows).toHaveLength(21);
    expect((await t.service.list(owner, cid)).assets).toHaveLength(1);
  });
  it("고객 사진과 시술자 사진을 합산해 상담 전체 한도를 지킨다", async () => {
    const t = setup();
    await t.reserve();
    const staffPhoto = t.state.rows[0]!;
    t.state.rows.push(...Array.from({ length: 19 }, (_, n) => ({
      ...staffPhoto, id: id(200 + n), requestKey: id(300 + n), source: "QUESTIONNAIRE" as const,
      questionnaireLinkId: id(500), state: "READY" as const,
    })));
    await expect(t.reserve(request({ requestKey: id(21) }))).rejects.toMatchObject({ code: "MEDIA_LIMIT_REACHED" });
  });
  it("만료된 예약 재전송은 새 URL을 만들지 않으며 완료도 거부한다", async () => {
    const t = setup(); const a = await t.reserve(); t.state.rows[0]!.expired = true;
    expect((await t.reserve()).uploadUrl).toBeNull(); expect(t.storage.createUploadUrl).toHaveBeenCalledTimes(1);
    await expect(t.complete(a.asset.id)).rejects.toMatchObject({ code: "MEDIA_UPLOAD_EXPIRED" }); expect(t.storage.inspectAndPromote).not.toHaveBeenCalled();
  });
  it("동시 같은 예약은 하나만 생성하고 만료 PENDING은 할당량에서 빠진다", async () => {
    const t = setup(); const [a, b] = await Promise.all([t.reserve(), t.reserve()]); expect(a.asset.id).toBe(b.asset.id);
    for (let n = 11; n < 15; n++) await t.reserve(request({ requestKey: id(n) }));
    await expect(t.reserve(request({ requestKey: id(15) }))).rejects.toMatchObject({ code: "MEDIA_LIMIT_REACHED" });
    await t.reserve(request({ requestKey: id(31), mediaType: "FOOTPRINT", toeNumber: null }));
    t.state.rows[0]!.expired = true; await t.reserve(request({ requestKey: id(15) })); expect(t.state.rows).toHaveLength(7);
  });
});

describe("T09 완료·동시성·부분 실패", () => {
  it("검증 후 완료와 감사/version을 함께 저장하고 READY 재전송은 저장소를 다시 쓰지 않는다", async () => {
    const t = setup(); const reserved = await t.reserve(); const result = await t.complete(reserved.asset.id);
    expect(result).toMatchObject({ status: "READY", width: 10, height: 20 }); expect(t.state.consultation.version).toBe(3);
    await t.complete(result.id); expect(t.storage.inspectAndPromote).toHaveBeenCalledTimes(1); expect(t.state.audits).toHaveLength(2);
  });
  it("동시 같은 완료는 하나만 반영하고 두 호출 모두 같은 최신 자산을 받는다", async () => {
    const t = setup(); const reserved = await t.reserve();
    const [a, b] = await Promise.all([t.complete(reserved.asset.id), t.complete(reserved.asset.id)]);
    expect(a).toEqual(b); expect(t.state.rows[0]!.version).toBe(2);
    expect(t.state.audits.filter((row) => row.action === "MEDIA_COMPLETED")).toHaveLength(1);
    expect(t.state.consultation.version).toBe(3);
  });
  it("파일 복사 뒤 DB 실패는 PENDING을 유지하고 같은 완료 재시도로 복구한다", async () => {
    const t = setup(); const reserved = await t.reserve(); t.state.failAudit = true;
    await expect(t.complete(reserved.asset.id)).rejects.toThrow("합성 감사 실패");
    expect(t.state.rows[0]!.state).toBe("PENDING"); expect(t.state.consultation.version).toBe(2);
    t.state.failAudit = false; await t.complete(reserved.asset.id); expect(t.storage.inspectAndPromote).toHaveBeenCalledTimes(2);
    expect(t.state.rows[0]!.state).toBe("READY"); expect(t.state.audits).toHaveLength(2);
  });
  it("Storage 검증 중 담당자·링크·만료 변경을 최종 트랜잭션에서 재검사한다", async () => {
    const t = setup(); const reserved = await t.reserve(); vi.mocked(t.storage.inspectAndPromote).mockImplementation(async () => { t.state.consultation.practitionerId = otherId; return { width: 10, height: 20 }; });
    await expect(t.complete(reserved.asset.id)).rejects.toMatchObject({ code: "FORBIDDEN" }); expect(t.state.rows[0]!.state).toBe("PENDING");
    const p = setup(); const publicRow = await p.service.publicReserve({ token, ...request() }, "r");
    vi.mocked(p.storage.inspectAndPromote).mockImplementation(async () => { p.state.link.submittedAt = at; p.state.rows[0]!.quotaActive = false; return { width: 10, height: 20 }; });
    await expect(p.service.publicComplete({ token, mediaId: publicRow.asset.id }, "r")).rejects.toMatchObject({ code: "NOT_FOUND" }); expect(p.state.rows[0]!.state).toBe("PENDING");
  });
  it("검증 오류는 안전한400이며 예약·원본·감사에 손대지 않는다", async () => {
    const t = setup(); const reserved = await t.reserve(); vi.mocked(t.storage.inspectAndPromote).mockRejectedValue(new MediaValidationError("HASH"));
    await expect(t.complete(reserved.asset.id)).rejects.toMatchObject({ status: 400, code: "MEDIA_INVALID_FILE" });
    expect(t.state.rows[0]!.state).toBe("PENDING"); expect(t.state.audits).toHaveLength(1);
  });
  it("같은 발도장 칸의 중복 예약을 막고 교체는 최종 성공 때 이전 행을 보존한다", async () => {
    const t = setup(); const input = request({ mediaType: "FOOTPRINT", toeNumber: null }); const first = await t.reserve(input); await t.complete(first.asset.id);
    await expect(t.reserve({ ...input, requestKey: id(11) })).rejects.toMatchObject({ code: "INVALID_STATE" });
    const second = await t.reserve({ ...input, requestKey: id(11), replaceAssetId: first.asset.id }); expect(t.state.rows[0]!.state).toBe("READY");
    await t.complete(second.asset.id); expect(t.state.rows[0]!.state).toBe("REPLACED"); expect(t.state.rows[1]!.state).toBe("READY");
    expect((await t.service.list(owner, cid)).slots[0]).toMatchObject({ state: "FILE", mediaId: second.asset.id });
  });
  it("대상 제거와 완료 경합에서는 교체를 거부하고 이전 객체를 지우지 않는다", async () => {
    const t = setup(); const first = await t.reserve(); const ready = await t.complete(first.asset.id);
    const second = await t.reserve(request({ requestKey: id(11), replaceAssetId: ready.id }));
    vi.mocked(t.storage.inspectAndPromote).mockImplementation(async () => { await t.service.remove(owner, ready.id, { version: ready.version }, "r"); return { width: 10, height: 20 }; });
    await expect(t.complete(second.asset.id)).rejects.toMatchObject({ code: "INVALID_STATE" }); expect(t.state.rows[1]!.state).toBe("PENDING");
  });
  it("다운로드 서명 중 사용 중지되면 생성된 URL을 전달하지 않는다", async () => {
    const t = setup(); const reservation = await t.reserve(); await t.complete(reservation.asset.id);
    vi.mocked(t.storage.createReadUrl).mockImplementation(async () => { t.state.staff[0]!.status = "INACTIVE"; return { url: "https://storage.invalid/never-delivered", expiresAt: at }; });
    await expect(t.service.download(owner, reservation.asset.id)).rejects.toMatchObject({ code: "ACCOUNT_DISABLED" });
    expect(t.storage.createReadUrl).toHaveBeenCalledOnce();
  });
  it("다운로드 서명 중 제거/교체되면 URL을 전달하지 않고 담당 변경만으로 같은 기관 조회를 막지 않는다", async () => {
    for (const nextState of ["REMOVED", "REPLACED"] as const) {
      const t = setup(); const reservation = await t.reserve(); await t.complete(reservation.asset.id);
      vi.mocked(t.storage.createReadUrl).mockImplementation(async () => { t.state.rows[0]!.state = nextState; return { url: "https://storage.invalid/never-delivered", expiresAt: at }; });
      await expect(t.service.download(owner, reservation.asset.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    }
    const t = setup(); const reservation = await t.reserve(); await t.complete(reservation.asset.id);
    vi.mocked(t.storage.createReadUrl).mockImplementation(async () => { t.state.consultation.practitionerId = otherId; return { url: "https://storage.invalid/allowed", expiresAt: at }; });
    await expect(t.service.download(owner, reservation.asset.id)).resolves.toMatchObject({ url: "https://storage.invalid/allowed" });
  });
  it("공개 다운로드 서명 중 링크 폐기되면 이미 만든 URL을 전달하지 않는다", async () => {
    const t = setup(); const reservation = await t.service.publicReserve({ token, ...request() }, "r");
    await t.service.publicComplete({ token, mediaId: reservation.asset.id }, "r");
    vi.mocked(t.storage.createReadUrl).mockImplementation(async () => { t.state.link.revokedAt = at; return { url: "https://storage.invalid/never-delivered", expiresAt: at }; });
    await expect(t.service.publicDownload({ token, mediaId: reservation.asset.id })).rejects.toMatchObject({ code: "QUESTIONNAIRE_REVOKED" });
  });
  it("업로드 서명 중 권한을 잃거나 링크가 폐기되면 URL을 전달하지 않는다", async () => {
    const t = setup();
    vi.mocked(t.storage.createUploadUrl).mockImplementation(async () => { t.state.consultation.practitionerId = otherId; return { url: "https://storage.invalid/never-delivered", expiresAt: at }; });
    await expect(t.reserve()).rejects.toMatchObject({ code: "FORBIDDEN" }); expect(t.state.rows[0]!.state).toBe("PENDING");
    const p = setup();
    vi.mocked(p.storage.createUploadUrl).mockImplementation(async () => { p.state.link.revokedAt = at; return { url: "https://storage.invalid/never-delivered", expiresAt: at }; });
    await expect(p.service.publicReserve({ token, ...request() }, "r")).rejects.toMatchObject({ code: "QUESTIONNAIRE_REVOKED" });
  });
  it("제거는 버전충돌을 검사하고 이후 URL 발급을 막는다", async () => {
    const t = setup(); const reserved = await t.reserve(); const ready = await t.complete(reserved.asset.id);
    await expect(t.service.remove(owner, ready.id, { version: 1 }, "r")).rejects.toMatchObject({ code: "VERSION_CONFLICT" });
    await t.service.download(other, ready.id); expect(t.storage.createReadUrl).toHaveBeenCalledWith(t.state.rows[0]!.object, 60);
    await t.service.remove(owner, ready.id, { version: ready.version }, "r"); await expect(t.service.download(owner, ready.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(t.state.rows[0]!.object).toBeDefined();
  });
});

describe("T09 공개 링크와 사전 제출 원본", () => {
  it("공개 목록은 자기 열린 링크 사진만, 직원은 제출 binding 뒤에만 본다", async () => {
    const t = setup(); await t.reserve(); const publicRow = await t.service.publicReserve({ token, ...request({ requestKey: id(11) }) }, "r"); await t.service.publicComplete({ token, mediaId: publicRow.asset.id }, "r");
    const publicList = await t.service.publicList({ token }); expect(publicList.assets).toHaveLength(1); expect(publicList.slots).toEqual([]);
    expect(JSON.stringify(publicList)).not.toContain(cid); expect((await t.service.list(owner, cid)).assets).toHaveLength(1);
    await expect(t.service.publicDownload({ token, mediaId: t.state.rows[0]!.id })).rejects.toMatchObject({ code: "NOT_FOUND" });
    t.state.link.submittedAt = at; t.state.rows[1]!.submissionId = id(90);
    expect((await t.service.list(owner, cid)).assets).toHaveLength(2); await t.service.download(owner, publicRow.asset.id);
    await expect(t.service.remove(owner, publicRow.asset.id, { version: 2 }, "r")).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect((await t.service.publicList({ token })).assets.map(asset => asset.id)).toEqual([publicRow.asset.id]);
    await expect(t.service.publicRemove({ token, mediaId: publicRow.asset.id, version: 2 }, "r")).rejects.toMatchObject({ code: "FORBIDDEN" });
    const draft = await t.service.publicReserve({ token, ...request({ requestKey: id(12) }) }, "r");
    expect((await t.service.publicComplete({ token, mediaId: draft.asset.id }, "r")).status).toBe("READY");
    expect((await t.service.list(owner, cid)).assets.map(asset => asset.id)).not.toContain(draft.asset.id);
  });
  it("공개 토큰형식·본문추가값·발도장·최대 5개를 검사한다", async () => {
    const t = setup(); await expect(t.service.publicList({ token: "bad" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(t.service.publicList({ token, organizationId: org })).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    await expect(t.service.publicReserve({ token, ...request({ mediaType: "FOOTPRINT", toeNumber: null }) }, "r")).rejects.toMatchObject({ code: "FORBIDDEN" });
    for (let n = 10; n < 15; n++) await t.service.publicReserve({ token, ...request({ requestKey: id(n) }) }, "r");
    await expect(t.service.publicReserve({ token, ...request({ requestKey: id(15) }) }, "r")).rejects.toMatchObject({ code: "MEDIA_LIMIT_REACHED" });
    expect(t.locks).toContain("link");
  });
});

describe("T09 품질 확인·파일 없는 발도장 칸", () => {
  it("품질은 별도 개정/version이며 사유·버전·권한을 검사한다", async () => {
    const t = setup(); const reserved = await t.reserve(); const ready = await t.complete(reserved.asset.id);
    await expect(t.service.assess(owner, ready.id, { version: 0, quality: "UNUSABLE", reason: "" }, "r")).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    const checked = await t.service.assess(owner, ready.id, { version: 0, quality: "UNUSABLE", reason: "합성 흐림" }, "r");
    expect(checked.assessment).toMatchObject({ version: 1, quality: "UNUSABLE" });
    await expect(t.service.assess(owner, ready.id, { version: 0, quality: "USABLE" }, "r")).rejects.toMatchObject({ code: "VERSION_CONFLICT" });
    const replay = await t.service.assess(owner, ready.id, { version: 0, quality: "UNUSABLE", reason: "합성 흐림" }, "r"); expect(replay.assessment.version).toBe(1);
    expect(JSON.stringify(t.state.audits)).not.toContain("합성 흐림");
  });
  it("좌우 칸은 독립 개정이며 실제 파일이 있을 때 누락 상태로 바꿀 수 없다", async () => {
    const t = setup(); await t.service.updateSlot(owner, cid, "RIGHT", { version: 0, state: "CAPTURE_UNAVAILABLE", reason: "합성 촬영 불가" }, "r");
    expect((await t.service.list(owner, cid)).slots).toMatchObject([{ laterality: "LEFT", state: "NOT_PROVIDED", version: 0 }, { laterality: "RIGHT", state: "CAPTURE_UNAVAILABLE", version: 1 }]);
    await expect(t.service.updateSlot(owner, cid, "RIGHT", { version: 0, state: "NOT_PROVIDED" }, "r")).rejects.toMatchObject({ code: "VERSION_CONFLICT" });
    const file = await t.reserve(request({ mediaType: "FOOTPRINT", toeNumber: null })); await t.complete(file.asset.id);
    await expect(t.service.updateSlot(owner, cid, "LEFT", { version: 0, state: "NOT_PROVIDED" }, "r")).rejects.toMatchObject({ code: "INVALID_STATE" });
  });
});
