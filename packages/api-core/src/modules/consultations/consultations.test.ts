import { describe, expect, it } from "vitest";
import {
  consultationCreateResponseSchema, consultationMutationResponseSchema, consultationResponseSchema, consultationSearchResponseSchema, questionnaireLinkIssueResponseSchema,
  questionnaireLinkPath, questionnaireLinkRevokeResponseSchema, questionnaireTokenPattern, type AccountStatus, type ConsultationStatus, type StaffRole,
} from "@outfoot/contracts";
import { RouteError } from "../../errors.ts";
import type {
  AuditEntry, ConsultationListRow, ConsultationRecord, ConsultationSearchFilter, ConsultationStore, ConsultationTransaction, ConsultationView, QuestionnaireLinkRecord, StaffPrincipal,
} from "../../ports.ts";
import { createWebCryptoPhoneProtector } from "../patients/phoneProtection.ts";
import { createConsultationService } from "./consultations.ts";
import { createRecoverableQuestionnaireTokens, generateQuestionnaireToken, hashQuestionnaireToken } from "./questionnaireToken.ts";

// 상담 업무 규칙(T06) 테스트. 저장소는 메모리 가짜(트랜잭션은 성공 시에만 반영)이고, 전화번호 보호는 실제 WebCrypto 구현과 테스트 전용 키를 씁니다.
// 실제 DB 쿼리·권한·잠금·동시성은 pgTAP(t06_consultations)과 로컬 통합 검사(npm run consultations:check-local)에서 따로 확인합니다.

const orgA = "00000000-0000-4000-8000-000000000001";
const orgB = "00000000-0000-4000-8000-0000000000b0";
const ids = {
  kim: "00000000-0000-4000-8000-000000000011", lee: "00000000-0000-4000-8000-000000000012", park: "00000000-0000-4000-8000-000000000013",
  choi: "00000000-0000-4000-8000-000000000014", otherOrg: "00000000-0000-4000-8000-0000000000b1",
  patient: "00000000-0000-4000-8000-0000000000a1", patient2: "00000000-0000-4000-8000-0000000000a2", otherPatient: "00000000-0000-4000-8000-0000000000b2",
};
const principal = (appUserId: string, role: StaffRole, organizationId = orgA): StaffPrincipal => ({
  authUserId: `00000000-0000-4000-8000-0000000000c${appUserId.slice(-1)}`, appUserId, organizationId, organizationName: "합성 기관",
  role, loginId: "synthetic.user", displayName: "합성 직원", passwordChangeRequired: false,
});
const kim = principal(ids.kim, "PRACTITIONER");
const lee = principal(ids.lee, "PRACTITIONER");
const park = principal(ids.park, "ADMIN");
const otherOrgStaff = principal(ids.otherOrg, "PRACTITIONER", orgB);
const testKeys = { encryptionKey: new Uint8Array(32).fill(7), lookupKey: new Uint8Array(32).fill(9) };
const phone = createWebCryptoPhoneProtector(testKeys);
const key = (n: number) => `00000000-0000-4000-9000-${String(n).padStart(12, "0")}`;

interface StaffRow { id: string; organizationId: string; displayName: string; role: StaffRole; status: AccountStatus }
interface ConsultationRow extends ConsultationRecord { deleted: boolean }
interface LinkRow extends Omit<QuestionnaireLinkRecord, "expired" | "issuedByName"> { organizationId: string; tokenHash: string; revokedBy: string | null }

async function setup(recoverable = false) {
  const state = {
    clock: Date.parse("2026-10-06T00:00:00.000Z"),
    organizations: new Map<string, "ACTIVE" | "INACTIVE">([[orgA, "ACTIVE"], [orgB, "ACTIVE"]]),
    staff: [
      { id: ids.kim, organizationId: orgA, displayName: "시술자 김", role: "PRACTITIONER", status: "ACTIVE" },
      { id: ids.lee, organizationId: orgA, displayName: "시술자 이", role: "PRACTITIONER", status: "ACTIVE" },
      { id: ids.park, organizationId: orgA, displayName: "관리자 박", role: "ADMIN", status: "ACTIVE" },
      { id: ids.choi, organizationId: orgA, displayName: "시술자 최", role: "PRACTITIONER", status: "INACTIVE" },
      { id: ids.otherOrg, organizationId: orgB, displayName: "타기관 시술자", role: "PRACTITIONER", status: "ACTIVE" },
    ] as StaffRow[],
    patients: [
      { id: ids.patient, organizationId: orgA, name: "합성 환자 가", phoneEncrypted: await phone.encrypt({ organizationId: orgA, patientId: ids.patient, phone: "01020000001" }), deleted: false },
      { id: ids.patient2, organizationId: orgA, name: "합성 환자 나", phoneEncrypted: null as Uint8Array | null, deleted: false },
      { id: ids.otherPatient, organizationId: orgB, name: "타기관 환자", phoneEncrypted: null as Uint8Array | null, deleted: false },
    ],
    consultations: [] as ConsultationRow[],
    links: [] as LinkRow[],
    audits: [] as AuditEntry[],
  };
  const now = () => new Date(state.clock).toISOString();
  const tick = () => { state.clock += 1000; return now(); };
  const staffName = (id: string) => state.staff.find((item) => item.id === id)?.displayName ?? "?";
  const toLink = (row: LinkRow): QuestionnaireLinkRecord => ({
    id: row.id, consultationId: row.consultationId, issuedById: row.issuedById, issuedByName: staffName(row.issuedById), issuedAt: row.issuedAt,
    expiresAt: row.expiresAt, revokedAt: row.revokedAt, revokeReason: row.revokeReason, submittedAt: row.submittedAt, expired: Date.parse(row.expiresAt) <= state.clock,
  });
  const viewOf = (snapshot: typeof state, row: ConsultationRow): ConsultationView => {
    const patient = snapshot.patients.find((item) => item.id === row.patientId)!;
    const practitioner = snapshot.staff.find((item) => item.id === row.practitionerId)!;
    const links = snapshot.links.filter((item) => item.consultationId === row.id).sort((a, b) => b.issuedAt.localeCompare(a.issuedAt));
    const { deleted, ...record } = row;
    void deleted; // 화면 값에는 삭제 표시를 담지 않습니다(삭제된 상담은 조회되지 않음).
    return {
      ...record, patientName: patient.name, patientPhoneEncrypted: patient.phoneEncrypted, practitionerName: practitioner.displayName,
      practitionerRole: practitioner.role, practitionerStatus: practitioner.status, patientSelected: [], practitionerConfirmed: [],
      latestLink: links[0] ? toLink(links[0]) : null,
    };
  };
  const calls = { transactions: 0, generated: [] as string[], locks: [] as string[], searches: [] as ConsultationSearchFilter[] };
  const store: ConsultationStore = {
    async queueCounts() { throw new Error("queueCounts is not used by the legacy consultation scenarios"); },
    async search(filter) {
      calls.searches.push(structuredClone(filter));
      return state.consultations.filter((row) => row.organizationId === filter.organizationId && !row.deleted)
        .filter((row) => filter.patientName === undefined || state.patients.find((item) => item.id === row.patientId)!.name.includes(filter.patientName))
        .filter((row) => !filter.status || (filter.status === "OPEN" ? row.status !== "FINALIZED"
          : filter.status === "CLOSED" ? row.status === "FINALIZED"
          : filter.status === "ANALYSIS" ? row.status === "ANALYSIS_REVIEW" || row.status === "FINALIZED"
          : row.status === filter.status))
        .filter((row) => !filter.practitionerId || row.practitionerId === filter.practitionerId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id))
        .filter((row) => !filter.after || row.createdAt < filter.after.createdAt || (row.createdAt === filter.after.createdAt && row.id < filter.after.id))
        .slice(0, filter.limit)
        .map((row): ConsultationListRow => ({ ...viewOf(state, row), cursorKey: row.createdAt }));
    },
    async get(organizationId, id) {
      const row = state.consultations.find((item) => item.organizationId === organizationId && item.id === id && !item.deleted);
      return row ? viewOf(state, row) : null;
    },
    async listAssignees(organizationId) {
      return state.staff.filter((item) => item.organizationId === organizationId && item.role === "PRACTITIONER" && item.status === "ACTIVE")
        .sort((a, b) => a.displayName.localeCompare(b.displayName));
    },
    async transaction(work) {
      calls.transactions += 1;
      const draft = { ...state, consultations: state.consultations.map((item) => ({ ...item })), links: state.links.map((item) => ({ ...item })), audits: [...state.audits] };
      const tx: ConsultationTransaction = {
        async lockStaff(organizationId, staffIds) {
          // 실제 DB처럼 ID 순서로 같은 기관 직원만 돌려줍니다(잠금 순서 자체는 로컬 통합 잠금 검사에서 확인).
          calls.locks.push(`staff:${staffIds.map(staffName).join("+")}`);
          return state.staff.filter((item) => item.organizationId === organizationId && staffIds.includes(item.id))
            .sort((a, b) => a.id.localeCompare(b.id))
            .map(({ id, displayName, role, status }) => ({ id, displayName, role, status, organizationStatus: state.organizations.get(organizationId) ?? "INACTIVE" }));
        },
        async lockPatient(organizationId, patientId) {
          calls.locks.push("patient");
          return state.patients.some((item) => item.id === patientId && item.organizationId === organizationId && !item.deleted);
        },
        async findByRequestKey(organizationId, requestKey) {
          const row = draft.consultations.find((item) => item.organizationId === organizationId && item.createRequestKey === requestKey);
          return row ? { ...row } : null;
        },
        async nextSequence(organizationId, patientId) {
          return Math.max(0, ...draft.consultations.filter((item) => item.organizationId === organizationId && item.patientId === patientId).map((item) => item.sequence)) + 1;
        },
        async insertConsultation(input) {
          if (draft.consultations.some((item) => item.organizationId === input.organizationId && item.createRequestKey === input.createRequestKey)) return null;
          const at = tick();
          const row: ConsultationRow = {
            ...input, initialPractitionerId: input.practitionerId, status: "INTAKE", finalDecision: null, version: 1, createdAt: at, updatedAt: at, deleted: false,
          };
          draft.consultations.push(row);
          return { ...row };
        },
        async lockConsultation(organizationId, id) {
          calls.locks.push("consultation");
          // 실제 DB처럼 행의 복사본을 돌려줍니다(이후 수정이 읽은 값을 바꾸지 않음).
          const row = draft.consultations.find((item) => item.organizationId === organizationId && item.id === id && !item.deleted);
          return row ? { ...row } : null;
        },
        async updateConsultation(id, changes, expectedVersion) {
          const row = draft.consultations.find((item) => item.id === id);
          if (!row || row.version !== expectedVersion) return null;
          Object.assign(row, changes, { version: row.version + 1, updatedAt: tick() });
          return { ...row };
        },
        async lockOpenLink(organizationId, consultationId) {
          const row = draft.links.find((item) => item.organizationId === organizationId && item.consultationId === consultationId && !item.revokedAt && !item.submittedAt);
          return row ? toLink(row) : null;
        },
        async hasUnexpiredSubmittedLink(organizationId, consultationId) {
          return draft.links.some((item) => item.organizationId === organizationId && item.consultationId === consultationId && item.submittedAt && !toLink(item).expired);
        },
        async lockLink(organizationId, consultationId, linkId) {
          const row = draft.links.find((item) => item.organizationId === organizationId && item.consultationId === consultationId && item.id === linkId);
          return row ? toLink(row) : null;
        },
        async matchesCurrentLinkToken(organizationId, consultationId, linkId, tokenHash) {
          const latest = draft.links.filter((row) => row.organizationId === organizationId && row.consultationId === consultationId).at(-1);
          return !!latest && latest.id === linkId && latest.tokenHash === tokenHash && !latest.revokedAt && !toLink(latest).expired;
        },
        async revokeLink(linkId, input) {
          const row = draft.links.find((item) => item.id === linkId)!;
          Object.assign(row, { revokedAt: tick(), revokedBy: input.revokedBy, revokeReason: input.reason });
          return toLink(row);
        },
        async insertLink(input) {
          if (draft.links.some((item) => item.consultationId === input.consultationId && !item.revokedAt && !item.submittedAt)) throw new Error("열린 링크 유일 제약 위반");
          const at = tick();
          const row: LinkRow = {
            id: input.id, organizationId: input.organizationId, consultationId: input.consultationId, tokenHash: input.tokenHash, issuedById: input.issuedBy,
            issuedAt: at, expiresAt: new Date(Date.parse(at) + input.ttlMonths * 31 * 86400_000).toISOString(), revokedAt: null, revokedBy: null, revokeReason: null, submittedAt: null,
          };
          draft.links.push(row);
          return toLink(row);
        },
        async view(organizationId, id) {
          const row = draft.consultations.find((item) => item.organizationId === organizationId && item.id === id && !item.deleted);
          return row ? viewOf(draft, row) : null;
        },
        async appendAudit(entry) { draft.audits.push(entry); },
      };
      const result = await work(tx);
      state.consultations = draft.consultations;
      state.links = draft.links;
      state.audits = draft.audits;
      return result;
    },
  };
  let idCounter = 0;
  const service = createConsultationService({
    store, phone,
    deriveToken: recoverable ? createRecoverableQuestionnaireTokens("synthetic-secret-for-link-recovery") : undefined,
    newId: () => `00000000-0000-4000-a000-${String(++idCounter).padStart(12, "0")}`,
    newToken: async () => { const issued = await generateQuestionnaireToken(); calls.generated.push(issued.token); return issued; },
  });
  return { service, state, calls };
}

async function expectRouteError(promise: Promise<unknown>, status: number, code: string): Promise<RouteError> {
  const error = await promise.then(() => null, (caught: unknown) => caught);
  expect(error).toBeInstanceOf(RouteError);
  expect(error).toMatchObject({ status, code });
  return error as RouteError;
}

const createFor = async (service: Awaited<ReturnType<typeof setup>>["service"], who: StaffPrincipal, body: Record<string, unknown>, patientId = ids.patient) =>
  service.create(who, patientId, { expectedSequence: 1, requestKey: key(1), ...body }, "req-create");

describe("상담 접수(T06, P37)", () => {
  it("creates round 1 in INTAKE for the practitioner themself with an audit entry and no personal data", async () => {
    const { service, state } = await setup();
    const result = await createFor(service, kim, {});
    expect(result.status).toBe(201);
    const data = consultationCreateResponseSchema.parse(result.data);
    expect(data.created).toBe(true);
    expect(data.consultation).toMatchObject({ sequence: 1, status: "INTAKE", version: 1, practitioner: { id: ids.kim, status: "ACTIVE" }, questionnaireLink: null });
    expect(data.consultation.patient.phone).toEqual({ status: "AVAILABLE", masked: "010-****-0001" });
    expect(data.consultation.permissions).toEqual({ canEdit: true, canManageLink: true, canReassign: false });
    expect(state.audits).toHaveLength(1);
    expect(state.audits[0]).toMatchObject({ action: "CONSULTATION_CREATED", entityType: "CONSULTATION", actorUserId: ids.kim, metadata: { sequence: "1", assignment: "SELF" } });
    expect(JSON.stringify(state.audits)).not.toMatch(/합성 환자|0100|2000/);
  });

  it("allows only a practitioner to create a consultation for themself", async () => {
    const { service, state } = await setup();
    await expectRouteError(createFor(service, kim, { practitionerId: ids.lee }), 403, "FORBIDDEN");
    await expectRouteError(createFor(service, park, {}), 403, "FORBIDDEN");
    await expectRouteError(createFor(service, park, { practitionerId: ids.lee }), 403, "FORBIDDEN");
    expect(state.consultations).toHaveLength(0);
    expect(state.audits).toHaveLength(0);
    const created = await createFor(service, lee, { practitionerId: ids.lee });
    expect(created.data.consultation.practitioner.id).toBe(ids.lee);
  });

  it("locks the creating practitioner before the patient and both staff before a reassignment", async () => {
    const { service, state, calls } = await setup();
    await createFor(service, lee, {});
    expect(calls.locks).toEqual(["staff:시술자 이", "patient"]);
    calls.locks.length = 0;
    await service.update(park, state.consultations[0].id, { version: 1, practitionerId: ids.kim }, "req-update");
    expect(calls.locks).toEqual(["staff:관리자 박+시술자 김", "consultation"]);
    calls.locks.length = 0;
    await createFor(service, kim, { requestKey: key(9) }, ids.patient2);
    expect(calls.locks).toEqual(["staff:시술자 김", "patient"]);
  });

  it("refuses other organizations' patients and unknown bodies such as an organization ID", async () => {
    const { service } = await setup();
    await expectRouteError(createFor(service, kim, {}, ids.otherPatient), 404, "NOT_FOUND");
    await expectRouteError(createFor(service, otherOrgStaff, {}), 404, "NOT_FOUND");
    const unknown = await expectRouteError(createFor(service, kim, { organizationId: orgB }), 400, "VALIDATION_ERROR");
    expect(unknown.fieldErrors?._unknown).toBeDefined();
  });

  it("numbers rounds per patient without reusing deleted numbers and refuses a stale expected round", async () => {
    const { service, state } = await setup();
    await createFor(service, kim, {});
    state.consultations[0].deleted = true;
    const stale = await expectRouteError(createFor(service, kim, { expectedSequence: 1, requestKey: key(2) }), 409, "SEQUENCE_CONFLICT");
    expect(stale.detail).toContain("next=2");
    const second = await createFor(service, kim, { expectedSequence: 2, requestKey: key(3) });
    expect(second.data.consultation.sequence).toBe(2);
    expect((await createFor(service, kim, { expectedSequence: 1, requestKey: key(4) }, ids.patient2)).data.consultation.sequence).toBe(1);
  });

  it("returns the first consultation for a replayed request key instead of creating another round (lost response, double click)", async () => {
    const { service, state } = await setup();
    const first = await createFor(service, kim, {});
    const replay = await createFor(service, kim, {});
    expect(replay.status).toBe(200);
    expect(replay.data).toMatchObject({ created: false, consultation: { id: first.data.consultation.id, sequence: 1 } });
    expect(state.consultations).toHaveLength(1);
    expect(state.audits).toHaveLength(1);
    await expectRouteError(createFor(service, kim, {}, ids.patient2), 409, "REQUEST_KEY_REUSED");
    await expectRouteError(createFor(service, lee, {}), 409, "REQUEST_KEY_REUSED");
  });

  it("returns the first consultation for the same request even after an admin reassigned it (lost response → reassign → resend, review fix)", async () => {
    const { service, state } = await setup();
    const first = await createFor(service, kim, {});
    await service.update(park, first.data.consultation.id, { version: 1, practitionerId: ids.lee }, "req-move");
    const replay = await createFor(service, kim, {});
    expect(replay.status).toBe(200);
    expect(replay.data).toMatchObject({ created: false, consultation: { id: first.data.consultation.id, sequence: 1, practitioner: { id: ids.lee } } });
    const byLee = await createFor(service, lee, { requestKey: key(5) }, ids.patient2);
    await service.update(park, byLee.data.consultation.id, { version: 1, practitionerId: ids.kim }, "req-move-2");
    expect((await createFor(service, lee, { requestKey: key(5) }, ids.patient2)).data).toMatchObject({ created: false, consultation: { id: byLee.data.consultation.id } });
    // 같은 키라도 최초 요청과 다른 내용(다른 최초 담당자·다른 회차·다른 환자)이면 계속 거부합니다.
    await expectRouteError(createFor(service, kim, { requestKey: key(5) }, ids.patient2), 409, "REQUEST_KEY_REUSED");
    await expectRouteError(createFor(service, lee, { requestKey: key(5), expectedSequence: 2 }, ids.patient2), 409, "REQUEST_KEY_REUSED");
    await expectRouteError(createFor(service, lee, { requestKey: key(5) }, ids.patient), 409, "REQUEST_KEY_REUSED");
    expect(state.consultations).toHaveLength(2);
    expect(state.audits.filter((item) => item.action === "CONSULTATION_CREATED")).toHaveLength(2);
  });

  it("replays even if the reassigned practitioner was deactivated since, refuses keys of deleted consultations without a new round, and keeps keys per organization", async () => {
    const { service, state } = await setup();
    const first = await createFor(service, kim, {});
    await service.update(park, first.data.consultation.id, { version: 1, practitionerId: ids.lee }, "req-move");
    state.staff.find((item) => item.id === ids.lee)!.status = "INACTIVE";
    expect((await createFor(service, kim, {})).data).toMatchObject({ created: false, consultation: { id: first.data.consultation.id } });
    state.consultations[0].deleted = true;
    const gone = await expectRouteError(createFor(service, kim, {}), 409, "REQUEST_KEY_REUSED");
    expect(gone.detail).toBe("consultation:request_key_deleted");
    expect(state.consultations).toHaveLength(1);
    // 다른 기관의 같은 키는 별개입니다(키는 기관 안에서만 유일, 다른 기관 상담을 돌려주지 않음).
    const other = await createFor(service, otherOrgStaff, {}, ids.otherPatient);
    expect(other.status).toBe(201);
    expect(other.data.consultation.id).not.toBe(first.data.consultation.id);
  });

  it("rejects a replay after the practitioner is promoted without invalidating their existing consultation", async () => {
    const { service, state } = await setup();
    const first = await createFor(service, kim, {});
    state.staff.find((item) => item.id === ids.kim)!.role = "ADMIN";
    await expectRouteError(createFor(service, kim, {}), 403, "FORBIDDEN");
    expect(state.consultations.map((item) => item.id)).toEqual([first.data.consultation.id]);
    expect(state.audits.filter((item) => item.action === "CONSULTATION_CREATED")).toHaveLength(1);
  });

  it("re-checks the caller inside the transaction: deactivated callers and inactive organizations write nothing", async () => {
    const { service, state } = await setup();
    state.staff.find((item) => item.id === ids.kim)!.status = "INACTIVE";
    await expectRouteError(createFor(service, kim, {}), 403, "ACCOUNT_DISABLED");
    state.staff.find((item) => item.id === ids.kim)!.status = "ACTIVE";
    state.organizations.set(orgA, "INACTIVE");
    await expectRouteError(createFor(service, kim, {}), 403, "ACCOUNT_DISABLED");
    expect(state.consultations).toHaveLength(0);
    expect(state.audits).toHaveLength(0);
  });
});

describe("상담 조회·권한 표시", () => {
  it("shows the same organization's consultation to every active staff member with server-side permissions", async () => {
    const { service } = await setup();
    const id = (await createFor(service, kim, {})).data.consultation.id;
    const asLee = consultationResponseSchema.parse((await service.get(lee, id)).data).consultation;
    expect(asLee.permissions).toEqual({ canEdit: false, canManageLink: false, canReassign: false });
    expect((await service.get(park, id)).data.consultation.permissions).toEqual({ canEdit: true, canManageLink: true, canReassign: true });
    await expectRouteError(service.get(otherOrgStaff, id), 404, "NOT_FOUND");
  });

  it("searches by status, assignee and patient name with masked phones and an opaque cursor", async () => {
    const { service } = await setup();
    await createFor(service, kim, {});
    await createFor(service, lee, { requestKey: key(2) }, ids.patient2);
    const all = consultationSearchResponseSchema.parse((await service.search(kim, {})).data);
    expect(all.consultations.map((item) => item.patient.name)).toEqual(["합성 환자 나", "합성 환자 가"]);
    expect(all.consultations.map((item) => item.canEdit)).toEqual([false, true]);
    expect(all.consultations[1].patient.phone).toEqual({ status: "AVAILABLE", masked: "010-****-0001" });
    expect((await service.search(kim, { assignee: "MINE" })).data.consultations.map((item) => item.practitioner.id)).toEqual([ids.kim]);
    expect((await service.search(kim, { assignee: ids.lee })).data.consultations.map((item) => item.practitioner.id)).toEqual([ids.lee]);
    expect((await service.search(kim, { status: "CLOSED" })).data.consultations).toHaveLength(0);
    expect((await service.search(kim, { query: "환자 나" })).data).toMatchObject({ mode: "NAME", consultations: [{ patient: { name: "합성 환자 나" } }] });
    const invalidPhone = await expectRouteError(service.search(kim, { query: "000" }), 400, "VALIDATION_ERROR");
    expect(invalidPhone.fieldErrors?.query).toContain("뒤 네 자리");
    const first = (await service.search(kim, { limit: 1 })).data;
    expect(first.nextCursor).toEqual(expect.any(String));
    expect((await service.search(kim, { limit: 1, cursor: first.nextCursor! })).data.consultations.map((item) => item.patient.name)).toEqual(["합성 환자 가"]);
    await expectRouteError(service.search(kim, { cursor: "tampered" }), 400, "VALIDATION_ERROR");
    expect((await service.search(otherOrgStaff, {})).data.consultations).toHaveLength(0);
  });

  it("lists only active practitioners of the caller's organization as assignees", async () => {
    const { service } = await setup();
    expect((await service.listAssignees(kim)).assignees.map((item) => item.displayName)).toEqual(["시술자 김", "시술자 이"]);
  });

  it("groups analysis-review and finalized consultations while keeping exact status filters", async () => {
    const { service, state, calls } = await setup();
    const analysis = (await createFor(service, kim, {})).data.consultation.id;
    const finalized = (await createFor(service, kim, { expectedSequence: 2, requestKey: key(2) })).data.consultation.id;
    await createFor(service, kim, { expectedSequence: 3, requestKey: key(3) });
    state.consultations[0].status = "ANALYSIS_REVIEW";
    state.consultations[1].status = "FINALIZED";
    const filters = { status: "ANALYSIS", assignee: "MINE", limit: 1 };
    const first = (await service.search(kim, filters)).data;
    expect(calls.searches.at(-1)).toMatchObject({ status: "ANALYSIS", practitionerId: ids.kim });
    expect(first.consultations.map(({ id }) => id)).toEqual([finalized]);
    expect(first.nextCursor).toEqual(expect.any(String));
    const second = (await service.search(kim, { ...filters, cursor: first.nextCursor })).data;
    expect(second.consultations.map(({ id }) => id)).toEqual([analysis]);
    expect(second.nextCursor).toBeNull();
    expect((await service.search(kim, { status: "ANALYSIS_REVIEW" })).data.consultations.map(({ id }) => id)).toEqual([analysis]);
    expect((await service.search(kim, { status: "CLOSED" })).data.consultations.map(({ id }) => id)).toEqual([finalized]);
  });

  it("searches by phone suffix across pages within the organization and active filters", async () => {
    const { service, state } = await setup();
    const first = (await createFor(service, kim, {})).data.consultation.id;
    const second = (await createFor(service, kim, { expectedSequence: 2, requestKey: key(2) })).data.consultation.id;
    await createFor(service, lee, { expectedSequence: 3, requestKey: key(3) });
    const withoutPhone = (await createFor(service, kim, { requestKey: key(4) }, ids.patient2)).data.consultation.id;
    const template = state.consultations.find(({ id }) => id === withoutPhone)!;
    // 빈 번호가 연달아 나와도 다음 묶음에서 일치하는 행을 찾습니다.
    for (let index = 0; index < 128; index += 1) {
      state.consultations.push({ ...template, id: key(index + 10) });
    }
    state.patients[2].phoneEncrypted = await phone.encrypt({ organizationId: orgB, patientId: ids.otherPatient, phone: "01030000001" });
    const other = (await createFor(service, otherOrgStaff, { requestKey: key(5) }, ids.otherPatient)).data.consultation.id;

    const filters = { query: " ０００１ ", assignee: "MINE", status: "INTAKE", limit: 1 };
    const page = (await service.search(kim, filters)).data;
    expect(page.mode).toBe("PHONE");
    expect(page.consultations).toMatchObject([{ id: second, patient: { phone: { status: "AVAILABLE", masked: "010-****-0001" } } }]);
    expect(page.nextCursor).toEqual(expect.any(String));
    const next = (await service.search(kim, { ...filters, cursor: page.nextCursor! })).data;
    expect(next.consultations.map(({ id }) => id)).toEqual([first]);
    expect(next.nextCursor).toBeNull();
    expect((await service.search(kim, { ...filters, status: "CLOSED" })).data.consultations).toHaveLength(0);
    expect((await service.search(otherOrgStaff, filters)).data.consultations.map(({ id }) => id)).toEqual([other]);
  });

  it("combines explicit name matching with the work queue and assignee before pagination", async () => {
    const { service, calls } = await setup();
    const { data } = await service.search(kim, { query: " 0001 ", queryMode: "NAME", queue: "IN_VISIT", assignee: "MINE", status: "OPEN", limit: 20 });
    expect(data.mode).toBe("NAME");
    expect(calls.searches.at(-1)).toMatchObject({ organizationId: orgA, patientName: "0001", queue: "IN_VISIT", practitionerId: ids.kim, status: "OPEN", limit: 21 });
    expect(calls.searches.at(-1)).not.toHaveProperty("phoneLookupHash");
  });

  it("passes type and caution filters to the institution-scoped database query before pagination", async () => {
    const { service, calls } = await setup();
    await createFor(service, kim, {});
    await createFor(service, lee, { requestKey: key(2) }, ids.patient2);
    for (const concernType of ["NAIL", "PAIN_INSOLE"] as const) {
      for (const safety of ["NONE", "UNREVIEWED", "REVIEWED", "UNAVAILABLE"] as const) {
        await service.search(kim, { concernType, safety, limit: 1, status: "OPEN", assignee: "MINE" });
        // 필터 판정은 DB가 limit/cursor 전에 합니다. 이 메모리 저장소는 전달되는 조건 자체만 검사합니다.
        expect(calls.searches.at(-1)).toMatchObject({ organizationId: orgA, concernType, safety, limit: 2, status: "OPEN", practitionerId: ids.kim });
      }
    }
    const first = (await service.search(kim, { concernType: "NAIL", safety: "NONE", limit: 1 })).data;
    await service.search(kim, { concernType: "NAIL", safety: "NONE", limit: 1, cursor: first.nextCursor });
    expect(calls.searches.at(-1)).toMatchObject({ organizationId: orgA, concernType: "NAIL", safety: "NONE", limit: 2, after: { id: first.consultations[0].id } });
    await service.search(otherOrgStaff, { concernType: "ALL", safety: "ALL" });
    expect(calls.searches.at(-1)).toMatchObject({ organizationId: orgB });
    expect(calls.searches.at(-1)).not.toHaveProperty("concernType");
    expect(calls.searches.at(-1)).not.toHaveProperty("safety");
  });

  it("rejects unsupported type/safety filter values before querying the store", async () => {
    const { service, calls } = await setup();
    const invalidType = await expectRouteError(service.search(kim, { concernType: "BOTH" }), 400, "VALIDATION_ERROR");
    const invalidSafety = await expectRouteError(service.search(kim, { safety: "NORMAL" }), 400, "VALIDATION_ERROR");
    expect(invalidType.fieldErrors).toEqual({ concernType: "상담 유형 조건을 확인해 주세요." });
    expect(invalidSafety.fieldErrors).toEqual({ safety: "주의 확인 상태 조건을 확인해 주세요." });
    expect(calls.searches).toEqual([]);
  });
});

describe("담당자 변경(관리자, P38)", () => {
  it("reassigns with the screen's version, keeps retries safe and audits only IDs", async () => {
    const { service, state } = await setup();
    const created = (await createFor(service, kim, {})).data.consultation;
    const moved = consultationMutationResponseSchema.parse(await service.update(park, created.id, { version: 1, practitionerId: ids.lee }, "req-move"));
    expect(moved).toMatchObject({ changed: true, consultation: { version: 2, practitioner: { id: ids.lee } } });
    expect((await service.update(park, created.id, { version: 1, practitionerId: ids.lee }, "req-again")).changed).toBe(false);
    await expectRouteError(service.update(park, created.id, { version: 1, practitionerId: ids.kim }, "req-stale"), 409, "VERSION_CONFLICT");
    expect(state.audits.at(-1)).toMatchObject({ action: "CONSULTATION_REASSIGNED", metadata: { fromPractitionerId: ids.kim, toPractitionerId: ids.lee } });
    expect(state.audits.filter((item) => item.action === "CONSULTATION_REASSIGNED")).toHaveLength(1);
  });

  it("refuses inactive or admin assignees, finalized consultations and callers demoted after authentication", async () => {
    const { service, state } = await setup();
    const created = (await createFor(service, kim, {})).data.consultation;
    await expectRouteError(service.update(park, created.id, { version: 1, practitionerId: ids.choi }, "r"), 400, "VALIDATION_ERROR");
    await expectRouteError(service.update(park, created.id, { version: 1, practitionerId: ids.park }, "r"), 400, "VALIDATION_ERROR");
    state.staff.find((item) => item.id === ids.park)!.role = "PRACTITIONER";
    await expectRouteError(service.update(park, created.id, { version: 1, practitionerId: ids.lee }, "r"), 403, "FORBIDDEN");
    state.staff.find((item) => item.id === ids.park)!.role = "ADMIN";
    state.consultations[0].status = "FINALIZED" satisfies ConsultationStatus;
    await expectRouteError(service.update(park, created.id, { version: 1, practitionerId: ids.lee }, "r"), 409, "INVALID_STATE");
    for (const caller of [kim, park]) {
      expect((await service.get(caller, created.id)).data.consultation.permissions).toEqual({ canEdit: false, canManageLink: false, canReassign: false });
      expect((await service.search(caller, {})).data.consultations[0].canEdit).toBe(false);
    }
  });

  it("keeps a deactivated assignee's consultation as is (no automatic reassignment) and shows the assignee status", async () => {
    const { service, state } = await setup();
    const created = (await createFor(service, kim, {})).data.consultation;
    state.staff.find((item) => item.id === ids.kim)!.status = "INACTIVE";
    const seen = (await service.get(park, created.id)).data.consultation;
    expect(seen.practitioner).toMatchObject({ id: ids.kim, status: "INACTIVE" });
    expect(seen.permissions.canReassign).toBe(true);
    expect(state.consultations[0].practitionerId).toBe(ids.kim);
  });
});

describe("질문지 링크(P39)", () => {
  it("restores a new link for authorized staff only while the same link is valid", async () => {
    const { service, state } = await setup(true);
    const created = (await createFor(service, kim, {})).data.consultation;
    const issued = await service.issueLink(kim, created.id, { expectedOpenLinkId: null }, "issue");
    const linkId = issued.consultation.questionnaireLink!.id;
    const restarted = createRecoverableQuestionnaireTokens("synthetic-secret-for-link-recovery");
    expect((await restarted(orgA, created.id, linkId)).token === issued.token).toBe(true);
    expect((await restarted(orgA, created.id, key(3))).token === issued.token).toBe(false);
    expect((await service.recoverLink(kim, created.id, linkId)).token === issued.token).toBe(true);
    expect((await service.recoverLink(park, created.id, linkId)).token === issued.token).toBe(true);
    await expectRouteError(service.recoverLink(lee, created.id, linkId), 403, "FORBIDDEN");
    await expectRouteError(service.recoverLink(otherOrgStaff, created.id, linkId), 404, "NOT_FOUND");
    expect(await service.recoverLink(kim, created.id, key(3))).toEqual({ token: null });
    expect(JSON.stringify((await service.get(kim, created.id)).data)).not.toContain(issued.token);
    state.consultations[0].status = "IN_VISIT";
    expect(await service.recoverLink(kim, created.id, linkId)).toEqual({ token: null });
    state.consultations[0].status = "QUESTIONNAIRE";
    const savedHash = state.links[0].tokenHash;
    state.links[0].tokenHash = (await generateQuestionnaireToken()).tokenHash;
    expect(await service.recoverLink(kim, created.id, linkId)).toEqual({ token: null });
    state.links[0].tokenHash = savedHash;
    state.links[0].revokedAt = state.links[0].issuedAt;
    expect(await service.recoverLink(kim, created.id, linkId)).toEqual({ token: null });
    state.links[0].revokedAt = null;
    state.links[0].submittedAt = state.links[0].issuedAt;
    expect((await service.recoverLink(kim, created.id, linkId)).token === issued.token).toBe(true);
    state.clock = Date.parse(state.links[0].expiresAt);
    expect(await service.recoverLink(kim, created.id, linkId)).toEqual({ token: null });
  });

  it.each(["IN_VISIT", "ANALYSIS_REVIEW", "FINALIZED"] as const)("restores the same submitted link for display after entering %s", async status => {
    const { service, state } = await setup(true);
    const { consultation } = (await createFor(service, kim, {})).data;
    const issued = await service.issueLink(kim, consultation.id, { expectedOpenLinkId: null }, "issue");
    const link = state.links[0];
    link.submittedAt = link.issuedAt;
    state.consultations[0].status = status;

    expect((await service.recoverLink(kim, consultation.id, link.id)).token === issued.token).toBe(true);
    expect((await service.recoverLink(park, consultation.id, link.id)).token === issued.token).toBe(true);
    await expectRouteError(service.recoverLink(lee, consultation.id, link.id), 403, "FORBIDDEN");
    await expectRouteError(service.recoverLink(otherOrgStaff, consultation.id, link.id), 404, "NOT_FOUND");
    await expectRouteError(service.issueLink(kim, consultation.id, { expectedOpenLinkId: null }, "again"), 409, "INVALID_STATE");
    state.clock = Date.parse(link.expiresAt);
    expect(await service.recoverLink(kim, consultation.id, link.id)).toEqual({ token: null });
  });

  it("issues a 43-character token once, stores only its hash, moves INTAKE to QUESTIONNAIRE and audits without the token", async () => {
    const { service, state, calls } = await setup();
    const created = (await createFor(service, kim, {})).data.consultation;
    const issued = questionnaireLinkIssueResponseSchema.parse(await service.issueLink(kim, created.id, { expectedOpenLinkId: null }, "req-link"));
    expect(issued.token).toMatch(questionnaireTokenPattern);
    expect(questionnaireLinkPath(issued.token)).toBe(`/q#${issued.token}`);
    expect(issued.consultation).toMatchObject({ status: "QUESTIONNAIRE", version: 2, questionnaireLink: { state: "ACTIVE", revokedAt: null, issuedBy: { id: ids.kim } } });
    expect(Date.parse(issued.consultation.questionnaireLink!.expiresAt) - Date.parse(issued.consultation.questionnaireLink!.issuedAt)).toBe(31 * 86400_000);
    expect(state.links[0].tokenHash).toBe(await hashQuestionnaireToken(issued.token));
    expect(state.links[0].tokenHash).not.toContain(issued.token);
    const audit = state.audits.find((item) => item.action === "QUESTIONNAIRE_LINK_ISSUED")!;
    expect(audit).toMatchObject({ entityType: "QUESTIONNAIRE_LINK", metadata: { consultationId: created.id, statusChange: "INTAKE>QUESTIONNAIRE", ttlMonths: "1" } });
    expect(JSON.stringify(state.audits)).not.toContain(calls.generated[0]);
    expect(JSON.stringify(state.audits)).not.toContain(state.links[0].tokenHash);
    expect(JSON.stringify((await service.get(kim, created.id)).data)).not.toContain(issued.token);
  });

  it("reissues atomically: revokes the open link the screen saw, issues a new one, and keeps the stage", async () => {
    const { service, state } = await setup();
    const created = (await createFor(service, kim, {})).data.consultation;
    const first = await service.issueLink(kim, created.id, { expectedOpenLinkId: null }, "r1");
    const firstLinkId = first.consultation.questionnaireLink!.id;
    const second = await service.issueLink(kim, created.id, { expectedOpenLinkId: firstLinkId }, "r2");
    expect(second.token).not.toBe(first.token);
    expect(second.consultation).toMatchObject({ status: "QUESTIONNAIRE", version: 2, questionnaireLink: { state: "ACTIVE" } });
    expect(state.links.find((item) => item.id === firstLinkId)).toMatchObject({ revokeReason: "REISSUED", revokedBy: ids.kim });
    expect(state.links.filter((item) => !item.revokedAt)).toHaveLength(1);
    expect(state.audits.at(-1)?.metadata).toMatchObject({ replacedLinkId: firstLinkId });
  });

  it("refuses to issue when the open link changed since the screen loaded (other staff, or a lost response)", async () => {
    const { service, state } = await setup();
    const created = (await createFor(service, kim, {})).data.consultation;
    await service.issueLink(kim, created.id, { expectedOpenLinkId: null }, "lost");
    await expectRouteError(service.issueLink(kim, created.id, { expectedOpenLinkId: null }, "retry"), 409, "VERSION_CONFLICT");
    await expectRouteError(service.issueLink(kim, created.id, { expectedOpenLinkId: key(9) }, "wrong"), 409, "VERSION_CONFLICT");
    expect(state.links).toHaveLength(1);
  });

  it("treats an expired open link as replaceable and reports it as EXPIRED", async () => {
    const { service, state } = await setup();
    const created = (await createFor(service, kim, {})).data.consultation;
    const first = await service.issueLink(kim, created.id, { expectedOpenLinkId: null }, "r1");
    state.clock += 32 * 86400_000;
    const seen = (await service.get(kim, created.id)).data.consultation;
    expect(seen.questionnaireLink).toMatchObject({ id: first.consultation.questionnaireLink!.id, state: "EXPIRED" });
    const next = await service.issueLink(kim, created.id, { expectedOpenLinkId: seen.questionnaireLink!.id }, "r2");
    expect(next.consultation.questionnaireLink?.state).toBe("ACTIVE");
  });

  it("issues a new link after a previously submitted link expires", async () => {
    const { service, state } = await setup();
    const created = (await createFor(service, kim, {})).data.consultation;
    await service.issueLink(kim, created.id, { expectedOpenLinkId: null }, "first");
    state.links[0]!.submittedAt = state.links[0]!.issuedAt;
    await expectRouteError(service.issueLink(kim, created.id, { expectedOpenLinkId: null }, "early"), 409, "INVALID_STATE");
    state.clock = Date.parse(state.links[0]!.expiresAt);
    expect((await service.get(kim, created.id)).data.consultation).toMatchObject({
      questionnaireLink: { state: "EXPIRED" }, permissions: { canManageLink: true },
    });
    const fresh = await service.issueLink(kim, created.id, { expectedOpenLinkId: null }, "fresh");
    expect(fresh.consultation.questionnaireLink?.state).toBe("ACTIVE");
    expect(state.links).toHaveLength(2);
  });

  it("revokes by staff without issuing a new link and answers repeats with changed=false", async () => {
    const { service, state } = await setup();
    const created = (await createFor(service, kim, {})).data.consultation;
    const issued = await service.issueLink(kim, created.id, { expectedOpenLinkId: null }, "r1");
    const linkId = issued.consultation.questionnaireLink!.id;
    const revoked = questionnaireLinkRevokeResponseSchema.parse(await service.revokeLink(kim, created.id, linkId, {}, "r2"));
    expect(revoked).toMatchObject({ changed: true, consultation: { status: "QUESTIONNAIRE", questionnaireLink: { state: "REVOKED", revokeReason: "REVOKED_BY_STAFF" } } });
    expect((await service.revokeLink(kim, created.id, linkId, {}, "r3")).changed).toBe(false);
    expect(state.audits.filter((item) => item.action === "QUESTIONNAIRE_LINK_REVOKED")).toHaveLength(1);
    await expectRouteError(service.revokeLink(kim, created.id, key(8), {}, "r4"), 404, "NOT_FOUND");
    const fresh = await service.issueLink(kim, created.id, { expectedOpenLinkId: null }, "r5");
    expect(fresh.consultation.questionnaireLink?.state).toBe("ACTIVE");
  });

  it("lets only the assignee or an admin manage links, evaluated with the current DB role (AT-24 on the same token)", async () => {
    const { service, state } = await setup();
    const created = (await createFor(service, kim, {})).data.consultation;
    await expectRouteError(service.issueLink(lee, created.id, { expectedOpenLinkId: null }, "r"), 403, "FORBIDDEN");
    const byAdmin = await service.issueLink(park, created.id, { expectedOpenLinkId: null }, "r");
    expect(byAdmin.consultation.questionnaireLink?.issuedBy.id).toBe(ids.park);
    state.staff.find((item) => item.id === ids.park)!.role = "PRACTITIONER";
    await expectRouteError(service.revokeLink(park, created.id, byAdmin.consultation.questionnaireLink!.id, {}, "r"), 403, "FORBIDDEN");
    await expectRouteError(service.issueLink(otherOrgStaff, created.id, { expectedOpenLinkId: null }, "r"), 404, "NOT_FOUND");
  });

  it("does not issue links outside intake and questionnaire stages, or after submission, so no stage can be skipped", async () => {
    const { service, state } = await setup();
    const created = (await createFor(service, kim, {})).data.consultation;
    for (const status of ["IN_VISIT", "ANALYSIS_REVIEW", "FINALIZED"] as const) {
      state.consultations[0].status = status;
      await expectRouteError(service.issueLink(kim, created.id, { expectedOpenLinkId: null }, "r"), 409, "INVALID_STATE");
      expect((await service.get(kim, created.id)).data.consultation.permissions.canManageLink).toBe(false);
    }
    state.consultations[0].status = "QUESTIONNAIRE";
    const issued = await service.issueLink(kim, created.id, { expectedOpenLinkId: null }, "r");
    state.links[0].submittedAt = new Date(state.clock).toISOString();
    expect((await service.get(kim, created.id)).data.consultation.questionnaireLink?.state).toBe("SUBMITTED");
    await expectRouteError(service.issueLink(kim, created.id, { expectedOpenLinkId: null }, "r"), 409, "INVALID_STATE");
    await expectRouteError(service.revokeLink(kim, created.id, issued.consultation.questionnaireLink!.id, {}, "r"), 409, "INVALID_STATE");
  });
});

describe("질문지 토큰", () => {
  it("generates distinct 43-character base64url tokens and refuses malformed tokens when hashing", async () => {
    const tokens = new Set<string>();
    for (let index = 0; index < 50; index += 1) tokens.add((await generateQuestionnaireToken()).token);
    expect(tokens.size).toBe(50);
    for (const token of tokens) expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(await hashQuestionnaireToken("A".repeat(43))).toMatch(/^[0-9a-f]{64}$/);
    await expect(hashQuestionnaireToken("short")).rejects.toThrow("형식");
    expect(() => questionnaireLinkPath("../../etc")).toThrow("형식");
  });
});
