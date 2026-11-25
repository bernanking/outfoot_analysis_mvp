import { describe, expect, it } from "vitest";
import { patientConsultationsResponseSchema, patientMutationResponseSchema, patientResponseSchema, patientSearchResponseSchema, type AccountStatus } from "@outfoot/contracts";
import { RouteError } from "../../errors.ts";
import type {
  AuditEntry, PatientConsultationRecord, PatientListRow, PatientRecord, PatientSearchFilter, PatientStore, PatientTransaction, StaffPrincipal,
} from "../../ports.ts";
import { createPatientService } from "./patients.ts";
import { createWebCryptoPhoneProtector, parsePhoneKey, PatientPhoneUnreadable } from "./phoneProtection.ts";

// 환자 업무 규칙(T05) 테스트. 저장소는 메모리 가짜(트랜잭션은 성공 시에만 반영), 전화번호 보호는 실제 WebCrypto 구현과 테스트 전용 키를 씁니다.
// 실제 DB 쿼리·권한·잠금은 pgTAP(t05_patients)과 로컬 통합 검사(npm run patients:check-local)에서 따로 확인합니다.

const orgA = "00000000-0000-4000-8000-000000000001";
const orgB = "00000000-0000-4000-8000-0000000000b0";
const kim: StaffPrincipal = {
  authUserId: "00000000-0000-4000-8000-0000000000c1", appUserId: "00000000-0000-4000-8000-000000000011", organizationId: orgA, organizationName: "합성 기관",
  role: "PRACTITIONER", loginId: "practitioner.kim", displayName: "시술자 김", passwordChangeRequired: false,
};
const otherOrgStaff: StaffPrincipal = { ...kim, appUserId: "00000000-0000-4000-8000-0000000000b1", organizationId: orgB, organizationName: "합성 타기관" };
// 테스트 전용 키(실제 키 아님). 두 키는 서로 다릅니다.
const testKeys = { encryptionKey: new Uint8Array(32).fill(7), lookupKey: new Uint8Array(32).fill(9) };

interface FakeState {
  patients: PatientRecord[];
  consultations: Array<PatientConsultationRecord & { organizationId: string; patientId: string; deleted?: boolean }>;
  audits: AuditEntry[];
  actors: Map<string, { organizationId: string; status: AccountStatus }>;
  organizations: Map<string, "ACTIVE" | "INACTIVE">;
  clock: number;
}

function createFakeStore(seed: Partial<FakeState> = {}) {
  const state: FakeState = {
    patients: [], consultations: [], audits: [],
    actors: new Map([[kim.appUserId, { organizationId: orgA, status: "ACTIVE" }], [otherOrgStaff.appUserId, { organizationId: orgB, status: "ACTIVE" }]]),
    organizations: new Map([[orgA, "ACTIVE"], [orgB, "ACTIVE"]]),
    clock: Date.parse("2026-10-05T00:00:00.000Z"),
    ...seed,
  };
  const calls = { lockPhone: [] as string[], transactions: 0, findByPhone: [] as Array<{ limit: number; total: number }> };
  const listRow = (record: PatientRecord, consultations = state.consultations): PatientListRow => {
    const active = consultations.filter((item) => item.patientId === record.id && item.organizationId === record.organizationId && !item.deleted)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return {
      ...record, cursorKey: `${record.createdAt.slice(0, 23)}000Z`, lastConsultationAt: active[0]?.createdAt ?? null, consultationCount: active.length,
      lastPractitionerName: active[0]?.practitionerName ?? null,
    };
  };
  const order = (a: PatientRecord, b: PatientRecord) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id);
  const store: PatientStore = {
    async search(filter: PatientSearchFilter) {
      return state.patients
        .filter((item) => item.organizationId === filter.organizationId)
        .filter((item) => filter.name === undefined || item.name.toLowerCase().includes(filter.name.toLowerCase()))
        .filter((item) => filter.phoneLookupHash === undefined || item.phoneLookupHash === filter.phoneLookupHash)
        .filter((item) => !filter.after || item.createdAt < filter.after.createdAt.replace(/000Z$/, "Z") || (item.createdAt === filter.after.createdAt.replace(/000Z$/, "Z") && item.id < filter.after.id))
        .sort(order).slice(0, filter.limit).map((item) => listRow(item));
    },
    async get(organizationId, id) {
      return state.patients.find((item) => item.organizationId === organizationId && item.id === id) ?? null;
    },
    async listConsultations(organizationId, patientId) {
      if (!state.patients.some((item) => item.organizationId === organizationId && item.id === patientId)) return null;
      const all = state.consultations.filter((item) => item.organizationId === organizationId && item.patientId === patientId);
      // 다음 회차는 삭제된 회차까지 포함한 최대 회차 + 1입니다(실제 DB 쿼리와 같음, T06 P37).
      const nextSequence = Math.max(0, ...all.map((item) => item.sequence)) + 1;
      const rows = all.filter((item) => !item.deleted)
        .sort((a, b) => b.sequence - a.sequence).map((row): PatientConsultationRecord => ({
          id: row.id, sequence: row.sequence, status: row.status, finalDecision: row.finalDecision, createdAt: row.createdAt, practitionerId: row.practitionerId,
          practitionerName: row.practitionerName, patientSelected: row.patientSelected, practitionerConfirmed: row.practitionerConfirmed,
        }));
      return { rows, nextSequence };
    },
    async transaction(work) {
      calls.transactions += 1;
      const draft = { patients: state.patients.map((item) => ({ ...item })), audits: [...state.audits] };
      const tx: PatientTransaction = {
        async actorState(organizationId, appUserId) {
          const actor = state.actors.get(appUserId);
          if (!actor || actor.organizationId !== organizationId) return null;
          return { userStatus: actor.status, organizationStatus: state.organizations.get(organizationId) ?? "INACTIVE" };
        },
        async lockPhone(organizationId, hash) { calls.lockPhone.push(`${organizationId}:${hash}`); },
        async findByPhone(organizationId, hash, { excludeId, limit }) {
          // 실제 DB 쿼리와 같게 보여 줄 행은 최근 등록순 limit명까지, 전체 수는 따로 셉니다.
          const matches = draft.patients.filter((item) => item.organizationId === organizationId && item.phoneLookupHash === hash && item.id !== excludeId).sort(order);
          calls.findByPhone.push({ limit, total: matches.length });
          return { candidates: matches.slice(0, limit).map((item) => listRow(item)), total: matches.length };
        },
        async lockPatient(organizationId, id) {
          return draft.patients.find((item) => item.organizationId === organizationId && item.id === id) ?? null;
        },
        async insert(input) {
          state.clock += 1000;
          const at = new Date(state.clock).toISOString();
          const record: PatientRecord = { ...input, version: 1, createdAt: at, updatedAt: at };
          draft.patients.push(record);
          return { ...record };
        },
        async update(id, changes, expectedVersion) {
          const index = draft.patients.findIndex((item) => item.id === id);
          if (index === -1 || draft.patients[index].version !== expectedVersion) return null;
          state.clock += 1000;
          draft.patients[index] = { ...draft.patients[index], ...changes, version: expectedVersion + 1, updatedAt: new Date(state.clock).toISOString() };
          return { ...draft.patients[index] };
        },
        async appendAudit(entry) { draft.audits.push(entry); },
      };
      const result = await work(tx);
      state.patients = draft.patients;
      state.audits = draft.audits;
      return result;
    },
  };
  return { store, state, calls };
}

let idSeq = 0;
function setup(seed: Partial<FakeState> = {}) {
  const fake = createFakeStore(seed);
  const phone = createWebCryptoPhoneProtector(testKeys);
  const service = createPatientService({ store: fake.store, phone, newPatientId: () => `00000000-0000-4000-8000-${String((idSeq += 1)).padStart(12, "0")}` });
  return { ...fake, phone, service };
}

async function expectRouteError(promise: Promise<unknown>, status: number, code: string): Promise<RouteError> {
  const error = await promise.then(() => null, (reason: unknown) => reason);
  expect(error).toBeInstanceOf(RouteError);
  expect((error as RouteError).status).toBe(status);
  expect((error as RouteError).code).toBe(code);
  return error as RouteError;
}

const createBody = (overrides: Record<string, unknown> = {}) => ({ name: " 합성 환자 하 ", phone: "010-1234-5678", sex: "FEMALE", birthYear: 1984, ...overrides });

describe("환자 등록", () => {
  it("stores address ciphertext, returns it only in scoped detail, and preserves it on a basic-info edit", async () => {
    const { service, store, state, phone } = setup();
    store.supportsAddress = true;
    const address = { residence: "OVERSEAS", country: "US", addressLine1: "Synthetic Address", city: "Example City" };
    const created = await service.create(kim, createBody({ phone: "+14155550100", address }), "req-address");
    const record = state.patients[0];
    expect(record.addressEncrypted).toBeInstanceOf(Uint8Array);
    expect(new TextDecoder().decode(record.addressEncrypted!)).not.toContain(address.addressLine1);
    expect(created.patient.address).toEqual(address);
    await expect(phone.decryptAddress!({ organizationId: orgB, patientId: record.id, encrypted: record.addressEncrypted! })).rejects.toThrow("PATIENT_ADDRESS_UNREADABLE");
    await expectRouteError(service.get(otherOrgStaff, record.id), 404, "NOT_FOUND");
    const list = await service.search(kim, { query: "+1 415 555 0100" });
    expect(list.data.patients).toHaveLength(1);
    expect(list.data.patients[0]).toMatchObject({ residence: "OVERSEAS" });
    expect(list.data.patients[0]).not.toHaveProperty("address");
    expect(JSON.stringify(list.data)).not.toContain(address.addressLine1);
    expect((await service.search(kim, { query: "0100" })).data.patients[0]).toMatchObject({ residence: "OVERSEAS" });
    expect((await service.search(otherOrgStaff, { query: "0100" })).data.patients).toHaveLength(0);
    expect(JSON.stringify(state.audits)).not.toContain(address.addressLine1);
    const updated = await service.update(kim, record.id, {
      version: 1, ...createBody({ name: "수정", phone: "+14155550100" }), ageAtRegistration: null,
    }, "req-update");
    expect(updated.patient.address).toEqual(address);
    expect((await service.get(kim, record.id)).data.patient.address).toEqual(address);
    state.patients[0].addressEncrypted = new Uint8Array([1]);
    expect((await service.search(kim, {})).data.patients[0]).not.toHaveProperty("residence");
  });

  it("updates and clears a customer's address with version checks and no address in audit values", async () => {
    const { service, store, state } = setup();
    store.supportsAddress = true;
    store.supportsAddressUpdate = true;
    const created = (await service.create(kim, createBody(), "reg")).patient;
    const address = { residence: "DOMESTIC", addressLine1: "합성 수정 주소", postalCode: "12345" };
    const base = { ...createBody(), ageAtRegistration: null };
    const updated = await service.update(kim, created.id, { ...base, version: 1, address }, "patch");
    expect(updated.patient).toMatchObject({ address, version: 2 });
    expect((await service.search(kim, {})).data.patients[0]).toMatchObject({ residence: "DOMESTIC" });
    expect(JSON.stringify(state.audits)).not.toContain(address.addressLine1);
    expect((await service.update(kim, created.id, { ...base, version: 1, address }, "retry")).changed).toBe(false);
    await expectRouteError(service.update(kim, created.id, { ...base, version: 1, address: null }, "stale"), 409, "VERSION_CONFLICT");
    const cleared = await service.update(kim, created.id, { ...base, version: 2, address: null }, "clear");
    expect(cleared.patient).not.toHaveProperty("address");
    expect(state.patients[0].addressEncrypted).toBeNull();
  });

  it("normalizes input, stores only ciphertext and an org-scoped hash, and audits without names or numbers", async () => {
    const { service, state } = setup();
    const result = patientResponseSchema.parse(await service.create(kim, createBody({ phone: "+82 (0)10.1234.5678" }), "req-1"));
    expect(result.patient).toMatchObject({ name: "합성 환자 하", sex: "FEMALE", birthYear: 1984, ageAtRegistration: null, version: 1 });
    expect(result.patient.phone).toEqual({ status: "AVAILABLE", masked: "010-****-5678", number: "010-1234-5678" });
    const [stored] = state.patients;
    expect(stored.organizationId).toBe(orgA);
    expect(stored.phoneLookupHash).toMatch(/^[0-9a-f]{64}$/);
    expect(stored.phoneEncrypted?.[0]).toBe(1);
    expect(new TextDecoder().decode(stored.phoneEncrypted!)).not.toContain("01012345678");
    expect(state.audits).toEqual([expect.objectContaining({ action: "PATIENT_CREATED", entityType: "PATIENT", entityId: stored.id, organizationId: orgA, actorUserId: kim.appUserId, metadata: { duplicateAcknowledged: false } })]);
    expect(JSON.stringify(state.audits)).not.toMatch(/합성 환자 하|5678|1234/);
  });

  it("rejects organization IDs and other undefined fields in the body (the organization is the caller's)", async () => {
    const { service, state } = setup();
    const error = await expectRouteError(service.create(kim, createBody({ organizationId: orgB }), "req"), 400, "VALIDATION_ERROR");
    expect(error.fieldErrors?._unknown).toContain("기관·권한은 서버가 정합니다");
    expect(state.patients).toHaveLength(0);
  });

  it("explains invalid fields without echoing the input", async () => {
    const { service } = setup();
    const error = await expectRouteError(service.create(kim, createBody({ name: "  ", phone: "9876", sex: "F" }), "req"), 400, "VALIDATION_ERROR");
    expect(Object.keys(error.fieldErrors ?? {}).sort()).toEqual(["name", "phone", "sex"]);
    expect(JSON.stringify(error.fieldErrors)).not.toContain("9876");
    // 항목 형식이 맞을 때 출생연도·나이를 함께 보내면 나이 항목으로 안내
    const both = await expectRouteError(service.create(kim, createBody({ birthYear: 1984, ageAtRegistration: 40 }), "req"), 400, "VALIDATION_ERROR");
    expect(Object.keys(both.fieldErrors ?? {})).toEqual(["ageAtRegistration"]);
    await expectRouteError(service.create(kim, createBody({ birthYear: new Date().getFullYear() + 1 }), "req"), 400, "VALIDATION_ERROR");
    await expectRouteError(service.create(kim, createBody({ phone: "+0 415 555 0100" }), "req"), 400, "VALIDATION_ERROR");
  });

  it("stops on same-number patients in the same organization until the user acknowledges every candidate (AT-02)", async () => {
    const { service, state, calls } = setup();
    const first = (await service.create(kim, createBody({ name: "합성 기존 환자" }), "req-1")).patient;
    await service.create(otherOrgStaff, createBody({ name: "합성 타기관 환자" }), "req-other");
    const error = await expectRouteError(service.create(kim, createBody({ name: "합성 새 환자", phone: "01012345678" }), "req-2"), 409, "PATIENT_DUPLICATE_CANDIDATES");
    expect(error.duplicateCandidates).toEqual([expect.objectContaining({ id: first.id, name: "합성 기존 환자", phone: { status: "AVAILABLE", masked: "010-****-5678" } })]);
    expect(JSON.stringify(error.duplicateCandidates)).not.toContain("1234");
    expect(state.patients.filter((item) => item.organizationId === orgA)).toHaveLength(1);
    expect(calls.lockPhone.at(-1)).toMatch(new RegExp(`^${orgA}:[0-9a-f]{64}$`));

    const created = (await service.create(kim, createBody({ name: "합성 새 환자", acknowledgedDuplicateIds: [first.id] }), "req-3")).patient;
    expect(created.id).not.toBe(first.id);
    expect(state.patients.find((item) => item.id === first.id)?.name).toBe("합성 기존 환자");
    expect(state.audits.at(-1)).toMatchObject({ action: "PATIENT_CREATED", metadata: { duplicateAcknowledged: true, duplicateCandidateCount: "1" } });
  });

  it("asks again when a new same-number patient appeared after the user's acknowledgement", async () => {
    const { service } = setup();
    const first = (await service.create(kim, createBody({ name: "합성 첫째" }), "req-1")).patient;
    const second = (await service.create(kim, createBody({ name: "합성 둘째", acknowledgedDuplicateIds: [first.id] }), "req-2")).patient;
    const error = await expectRouteError(service.create(kim, createBody({ name: "합성 셋째", acknowledgedDuplicateIds: [first.id] }), "req-3"), 409, "PATIENT_DUPLICATE_CANDIDATES");
    expect(error.duplicateCandidates?.map((item) => item.id).sort()).toEqual([first.id, second.id].sort());
  });

  it("refuses writes when the caller was deactivated or the organization disabled inside the transaction", async () => {
    for (const change of ["user", "organization"] as const) {
      const { service, state } = setup();
      if (change === "user") state.actors.set(kim.appUserId, { organizationId: orgA, status: "INACTIVE" });
      else state.organizations.set(orgA, "INACTIVE");
      await expectRouteError(service.create(kim, createBody(), "req"), 403, "ACCOUNT_DISABLED");
      expect(state.patients).toHaveLength(0);
      expect(state.audits).toHaveLength(0);
    }
  });
});

describe("환자 검색", () => {
  async function seeded() {
    const context = setup();
    const names = ["합성 김가", "합성 이나", "합성 박다", "합성 김라", "100% 합성"];
    const ids: string[] = [];
    for (const [index, name] of names.entries()) {
      ids.push((await context.service.create(kim, createBody({ name, phone: `010-2000-000${index}`, acknowledgedDuplicateIds: [] }), `req-${index}`)).patient.id);
    }
    await context.service.create(otherOrgStaff, createBody({ name: "합성 김타기관", phone: "010-2000-0000" }), "req-other");
    return { ...context, ids };
  }

  it("lists the caller's organization newest first with masked phones only", async () => {
    const { service } = await seeded();
    const { data } = await service.search(kim, {});
    const parsed = patientSearchResponseSchema.parse(data);
    expect(parsed.mode).toBe("ALL");
    expect(parsed.patients.map((item) => item.name)).toEqual(["100% 합성", "합성 김라", "합성 박다", "합성 이나", "합성 김가"]);
    expect(parsed.patients[0].phone).toEqual({ status: "AVAILABLE", masked: "010-****-0004" });
    expect(JSON.stringify(parsed)).not.toContain("2000");
  });

  it("searches names and matches both the full number and the exact phone suffix", async () => {
    const { service } = await seeded();
    expect((await service.search(kim, { query: "김" })).data.patients.map((item) => item.name)).toEqual(["합성 김라", "합성 김가"]);
    expect((await service.search(kim, { query: "김" })).data.mode).toBe("NAME");
    const byPhone = (await service.search(kim, { query: "+82 10 2000 0002" })).data;
    expect(byPhone.mode).toBe("PHONE");
    expect(byPhone.patients.map((item) => item.name)).toEqual(["합성 박다"]);
    const lastFour = (await service.search(kim, { query: " ０００２ " })).data;
    expect(lastFour.mode).toBe("PHONE");
    expect(lastFour.patients.map((item) => item.name)).toEqual(["합성 박다"]);
    expect(lastFour.patients[0].phone).toEqual({ status: "AVAILABLE", masked: "010-****-0002" });
    expect((await service.search(otherOrgStaff, { query: "0002" })).data.patients).toHaveLength(0);
    await expectRouteError(service.search(kim, { query: "002" }), 400, "VALIDATION_ERROR");
    expect((await service.search(otherOrgStaff, { query: "010-2000-0002" })).data.patients).toHaveLength(0);
  });

  it("finds sparse suffix matches across batches and pages both domestic and overseas numbers", async () => {
    const { service, state, ids } = await seeded();
    const older = state.patients.find((item) => item.id === ids[2])!;
    const newer = (await service.create(kim, createBody({ phone: "+12025550002" }), "req-abroad")).patient;
    const [unreadable] = state.patients;
    unreadable.phoneEncrypted = new Uint8Array([1, ...new Uint8Array(40).fill(3)]);
    for (let i = 0; i < 130; i += 1) {
      const createdAt = new Date(Date.parse(older.createdAt) + 1 + i).toISOString();
      state.patients.push({ ...older, id: crypto.randomUUID(), createdAt, phoneEncrypted: null, phoneLookupHash: null });
    }

    const first = (await service.search(kim, { query: "0002", limit: 1 })).data;
    expect(first.patients.map((item) => item.id)).toEqual([newer.id]);
    expect(first.nextCursor).not.toBeNull();
    const { data: second, logDetail } = await service.search(kim, { query: "0002", limit: 1, cursor: first.nextCursor! });
    expect(second.patients.map((item) => item.id)).toEqual([older.id]);
    expect(second.nextCursor).toBeNull();
    expect(logDetail).toBe("phone:unreadable=1");
  });

  it("pages with an opaque cursor and refuses tampered cursors", async () => {
    const { service } = await seeded();
    const first = (await service.search(kim, { limit: 2 })).data;
    expect(first.patients).toHaveLength(2);
    expect(first.nextCursor).toEqual(expect.any(String));
    const second = (await service.search(kim, { limit: 2, cursor: first.nextCursor! })).data;
    const third = (await service.search(kim, { limit: 2, cursor: second.nextCursor! })).data;
    expect([...first.patients, ...second.patients, ...third.patients].map((item) => item.name)).toEqual(["100% 합성", "합성 김라", "합성 박다", "합성 이나", "합성 김가"]);
    expect(third.nextCursor).toBeNull();
    await expectRouteError(service.search(kim, { cursor: "not-a-cursor" }), 400, "VALIDATION_ERROR");
    await expectRouteError(service.search(kim, { query: "김", organizationId: orgB }), 400, "VALIDATION_ERROR");
  });

  it("marks phones it cannot decrypt as UNREADABLE (no value) and reports only a count to the log", async () => {
    const { service, state } = await seeded();
    const target = state.patients.find((item) => item.name === "합성 이나")!;
    target.phoneEncrypted = new Uint8Array([1, ...new Uint8Array(40).fill(3)]);
    const result = await service.search(kim, { query: "이나" });
    expect(result.data.patients[0].phone).toEqual({ status: "UNREADABLE" });
    expect(result.logDetail).toBe("phone:unreadable=1");
  });
});

describe("환자 상세·수정", () => {
  it("returns the full number only on one patient's detail and hides other organizations as NOT_FOUND", async () => {
    const { service } = setup();
    const created = (await service.create(kim, createBody({ phone: "02-123-4567" }), "req")).patient;
    const { data } = await service.get(kim, created.id);
    expect(patientResponseSchema.parse(data).patient.phone).toEqual({ status: "AVAILABLE", masked: "02-****-4567", number: "02-123-4567" });
    await expectRouteError(service.get(otherOrgStaff, created.id), 404, "NOT_FOUND");
    await expectRouteError(service.update(otherOrgStaff, created.id, { ...createBody(), version: 1, ageAtRegistration: null }, "req"), 404, "NOT_FOUND");
    await expectRouteError(service.listConsultations(otherOrgStaff, created.id), 404, "NOT_FOUND");
  });

  it("updates with the version the user saw, never overwriting newer data with a stale form (AT-19)", async () => {
    const { service, state } = setup();
    const created = (await service.create(kim, createBody(), "req-1")).patient;
    const form = { version: created.version, name: "합성 환자 하", phone: "010-1234-5678", sex: "FEMALE", birthYear: 1984, ageAtRegistration: null };
    const first = patientMutationResponseSchema.parse(await service.update(kim, created.id, { ...form, name: "합성 환자 하(수정)" }, "req-2"));
    expect(first).toMatchObject({ changed: true, patient: { name: "합성 환자 하(수정)", version: 2 } });
    // 같은 화면(버전 1)에서 다른 값으로 저장하면 충돌, 최신 값은 그대로
    await expectRouteError(service.update(kim, created.id, { ...form, sex: "UNDISCLOSED" }, "req-3"), 409, "VERSION_CONFLICT");
    expect(state.patients[0]).toMatchObject({ name: "합성 환자 하(수정)", sex: "FEMALE", version: 2 });
    // 같은 값 재전송(응답 유실 뒤)은 버전과 관계없이 변경 없이 성공
    const replay = await service.update(kim, created.id, { ...form, name: "합성 환자 하(수정)" }, "req-4");
    expect(replay).toMatchObject({ changed: false, patient: { version: 2 } });
    expect(state.audits.filter((item) => item.action === "PATIENT_UPDATED")).toEqual([
      expect.objectContaining({ metadata: { fields: "name" }, entityType: "PATIENT", entityId: created.id }),
    ]);
  });

  it("checks duplicates on phone change (excluding the patient itself) and keeps the old ciphertext when the number is unchanged", async () => {
    const { service, state } = setup();
    const a = (await service.create(kim, createBody({ name: "합성 갑", phone: "010-1111-2222" }), "req-1")).patient;
    const b = (await service.create(kim, createBody({ name: "합성 을", phone: "010-3333-4444" }), "req-2")).patient;
    const before = state.patients.find((item) => item.id === b.id)!.phoneEncrypted;
    const unchanged = await service.update(kim, b.id, { version: 1, name: "합성 을2", phone: "010 3333 4444", sex: "FEMALE", birthYear: null, ageAtRegistration: 41 }, "req-3");
    expect(unchanged.changed).toBe(true);
    expect(state.patients.find((item) => item.id === b.id)!.phoneEncrypted).toBe(before);
    expect(state.audits.at(-1)?.metadata).toEqual({ fields: "name,birthYear,ageAtRegistration" });
    const conflict = await expectRouteError(service.update(kim, b.id, { version: 2, name: "합성 을2", phone: "010-1111-2222", sex: "FEMALE", birthYear: null, ageAtRegistration: 41 }, "req-4"), 409, "PATIENT_DUPLICATE_CANDIDATES");
    expect(conflict.duplicateCandidates?.map((item) => item.id)).toEqual([a.id]);
    const moved = await service.update(kim, b.id, { version: 2, name: "합성 을2", phone: "010-1111-2222", sex: "FEMALE", birthYear: null, ageAtRegistration: 41, acknowledgedDuplicateIds: [a.id] }, "req-5");
    expect(moved.patient.phone).toEqual({ status: "AVAILABLE", masked: "010-****-2222", number: "010-1111-2222" });
    expect(state.audits.at(-1)?.metadata).toEqual({ fields: "phone", duplicateAcknowledged: true, duplicateCandidateCount: "1" });
  });

  it("requires every editable field explicitly (no guessing what an omitted field means)", async () => {
    const { service } = setup();
    const created = (await service.create(kim, createBody(), "req")).patient;
    const error = await expectRouteError(service.update(kim, created.id, { version: 1, name: "합성", phone: "010-1234-5678" }, "req"), 400, "VALIDATION_ERROR");
    expect(Object.keys(error.fieldErrors ?? {}).sort()).toEqual(["ageAtRegistration", "birthYear", "sex"]);
  });

  it("lists non-deleted consultations newest round first with patient-selected and confirmed types kept apart, next round and edit flags", async () => {
    const { service, state } = setup();
    const created = (await service.create(kim, createBody(), "req")).patient;
    const base = { organizationId: orgA, patientId: created.id, practitionerId: kim.appUserId, practitionerName: "시술자 김", finalDecision: null };
    state.consultations.push(
      { ...base, id: "00000000-0000-4000-8000-0000000000d1", sequence: 1, status: "FINALIZED", finalDecision: "ON_HOLD", createdAt: "2026-09-01T00:00:00.000Z", patientSelected: ["NAIL"], practitionerConfirmed: ["NAIL", "PAIN_INSOLE"] },
      { ...base, id: "00000000-0000-4000-8000-0000000000d2", sequence: 2, status: "INTAKE", createdAt: "2026-09-10T00:00:00.000Z", patientSelected: [], practitionerConfirmed: [], deleted: true },
      { ...base, id: "00000000-0000-4000-8000-0000000000d3", sequence: 3, status: "QUESTIONNAIRE", createdAt: "2026-09-20T00:00:00.000Z", patientSelected: ["PAIN_INSOLE"], practitionerConfirmed: [] },
    );
    const result = patientConsultationsResponseSchema.parse(await service.listConsultations(kim, created.id));
    expect(result.consultations.map((item) => item.sequence)).toEqual([3, 1]);
    expect(result.consultations[1].concernTypes).toEqual({ patientSelected: ["NAIL"], practitionerConfirmed: ["NAIL", "PAIN_INSOLE"] });
    // 다음 회차는 삭제된 2회도 다시 쓰지 않고 4회. 종결 회차는 담당자·관리자도 조회 전용입니다(T08).
    expect(result.nextSequence).toBe(4);
    expect(result.consultations.map((item) => item.canEdit)).toEqual([true, false]);
    const lee: StaffPrincipal = { ...kim, appUserId: "00000000-0000-4000-8000-000000000012", displayName: "시술자 이" };
    const admin: StaffPrincipal = { ...kim, appUserId: "00000000-0000-4000-8000-000000000013", role: "ADMIN", displayName: "관리자 박" };
    expect((await service.listConsultations(lee, created.id)).consultations.map((item) => item.canEdit)).toEqual([false, false]);
    expect((await service.listConsultations(admin, created.id)).consultations.map((item) => item.canEdit)).toEqual([true, false]);
    const summary = (await service.search(kim, {})).data.patients[0];
    expect(summary).toMatchObject({ consultationCount: 2, lastConsultationAt: "2026-09-20T00:00:00.000Z", lastPractitionerName: "시술자 김" });
  });
});

describe("전화번호 보호(WebCrypto)", () => {
  it("binds ciphertext to the organization and patient, randomizes it, and detects tampering", async () => {
    const protector = createWebCryptoPhoneProtector(testKeys);
    const input = { organizationId: orgA, patientId: "00000000-0000-4000-8000-0000000000e1", phone: "01012345678" };
    const one = await protector.encrypt(input);
    const two = await protector.encrypt(input);
    expect(one).not.toEqual(two);
    expect(await protector.decrypt({ ...input, encrypted: one })).toBe("01012345678");
    await expect(protector.decrypt({ ...input, patientId: "00000000-0000-4000-8000-0000000000e2", encrypted: one })).rejects.toBeInstanceOf(PatientPhoneUnreadable);
    await expect(protector.decrypt({ ...input, organizationId: orgB, encrypted: one })).rejects.toBeInstanceOf(PatientPhoneUnreadable);
    const tampered = one.slice();
    tampered[tampered.length - 1] ^= 1;
    await expect(protector.decrypt({ ...input, encrypted: tampered })).rejects.toBeInstanceOf(PatientPhoneUnreadable);
    const otherKey = createWebCryptoPhoneProtector({ encryptionKey: new Uint8Array(32).fill(8), lookupKey: testKeys.lookupKey });
    await expect(otherKey.decrypt({ ...input, encrypted: one })).rejects.toBeInstanceOf(PatientPhoneUnreadable);
    await expect(protector.encrypt({ ...input, phone: "010-1234-5678" })).rejects.toThrow("정규화한");
  });

  it("derives organization-scoped lookup hashes and validates key configuration", async () => {
    const protector = createWebCryptoPhoneProtector(testKeys);
    const a = await protector.lookupHash({ organizationId: orgA, phone: "01012345678" });
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(await protector.lookupHash({ organizationId: orgA, phone: "01012345678" })).toBe(a);
    expect(await protector.lookupHash({ organizationId: orgB, phone: "01012345678" })).not.toBe(a);
    expect(() => createWebCryptoPhoneProtector({ encryptionKey: testKeys.encryptionKey, lookupKey: testKeys.encryptionKey })).toThrow("서로 달라야");
    expect(() => createWebCryptoPhoneProtector({ encryptionKey: new Uint8Array(16), lookupKey: testKeys.lookupKey })).toThrow("32바이트");
    const key = btoa(String.fromCharCode(...new Uint8Array(32).fill(5)));
    expect(parsePhoneKey(key)).toEqual(new Uint8Array(32).fill(5));
    expect(parsePhoneKey(key.replace(/\+/g, "-").replace(/\//g, "_"))).toEqual(new Uint8Array(32).fill(5));
    expect(parsePhoneKey(btoa("short"))).toBeNull();
    expect(parsePhoneKey("not base64 !")).toBeNull();
    expect(parsePhoneKey(undefined)).toBeNull();
  });
});

describe("검토 보완 재현(2026-10-05)", () => {
  it("D1: does not save when more same-number patients exist than were shown, even if every shown candidate is acknowledged", async () => {
    const { service, state } = setup();
    const ids: string[] = [];
    for (let index = 0; index < 51; index += 1) {
      ids.push((await service.create(kim, createBody({ name: `합성 같은번호 ${index}`, acknowledgedDuplicateIds: ids.slice(-50) }), `req-${index}`)).patient.id);
    }
    expect(state.patients).toHaveLength(51);
    const error = await expectRouteError(service.create(kim, createBody({ name: "합성 52번째" }), "req-52"), 409, "PATIENT_DUPLICATE_CANDIDATES");
    const shown = (error.duplicateCandidates ?? []).map((item) => item.id);
    const again = await expectRouteError(service.create(kim, createBody({ name: "합성 52번째", acknowledgedDuplicateIds: shown }), "req-53"), 409, "PATIENT_DUPLICATE_CANDIDATES");
    expect(state.patients).toHaveLength(51);
    // 보여 준 후보는 상한(50)까지, 전체 수는 따로 알려 줌. 51명 모두를 확인 목록에 담을 수는 없음(계약 상한 50)
    expect(shown).toHaveLength(50);
    expect(error.duplicateCandidateTotal).toBe(51);
    expect(again.detail).toBe("duplicate:over_limit=51");
    await expectRouteError(service.create(kim, createBody({ name: "합성 52번째", acknowledgedDuplicateIds: ids }), "req-54"), 400, "VALIDATION_ERROR");
    // 번호 변경도 같은 판정: 다른 번호 환자를 이 번호로 바꾸면 보여 준 50명을 확인해도 저장하지 않음
    const other = (await service.create(kim, createBody({ name: "합성 다른 번호", phone: "010-9999-0001" }), "req-55")).patient;
    const form = { version: 1, name: "합성 다른 번호", phone: "010-1234-5678", sex: "FEMALE", birthYear: 1984, ageAtRegistration: null };
    const moved = await expectRouteError(service.update(kim, other.id, { ...form, acknowledgedDuplicateIds: shown }, "req-56"), 409, "PATIENT_DUPLICATE_CANDIDATES");
    expect(moved.duplicateCandidateTotal).toBe(51);
    expect(state.patients.find((item) => item.id === other.id)?.version).toBe(1);
  });

  it("D1: saves when the full candidate set (at most 50) is acknowledged and reports the total even when it fits", async () => {
    const { service, calls } = setup();
    const ids: string[] = [];
    for (let index = 0; index < 50; index += 1) {
      ids.push((await service.create(kim, createBody({ name: `합성 같은번호 ${index}`, acknowledgedDuplicateIds: ids }), `req-${index}`)).patient.id);
    }
    const error = await expectRouteError(service.create(kim, createBody({ name: "합성 51번째" }), "req-a"), 409, "PATIENT_DUPLICATE_CANDIDATES");
    expect(error.duplicateCandidates).toHaveLength(50);
    expect(error.duplicateCandidateTotal).toBe(50);
    await service.create(kim, createBody({ name: "합성 51번째", acknowledgedDuplicateIds: ids }), "req-b");
    expect(calls.findByPhone.every((call) => call.limit === 50)).toBe(true);
  });

  it("D4: re-entering the same number for an unreadable stored phone is a real change (version check, re-encryption, audit), and the next read is readable", async () => {
    const { service, state } = setup();
    const created = (await service.create(kim, createBody(), "req-1")).patient;
    const stored = state.patients[0];
    const broken = stored.phoneEncrypted!.slice();
    broken[broken.length - 1] ^= 1;
    stored.phoneEncrypted = broken;
    expect((await service.get(kim, created.id)).data.patient.phone).toEqual({ status: "UNREADABLE" });
    const form = { version: 1, name: "합성 환자 하", phone: "010-1234-5678", sex: "FEMALE", birthYear: 1984, ageAtRegistration: null };
    const repaired = await service.update(kim, created.id, form, "req-2");
    expect(repaired).toMatchObject({ changed: true, patient: { version: 2, phone: { status: "AVAILABLE", masked: "010-****-5678" } } });
    expect((await service.get(kim, created.id)).data.patient.phone).toMatchObject({ status: "AVAILABLE", number: "010-1234-5678" });
    expect(state.audits.at(-1)).toMatchObject({ action: "PATIENT_UPDATED", metadata: { fields: "phone", phoneCiphertextRepaired: true } });
    // 정상 암호문의 같은 값 재전송은 여전히 변경 없음
    expect(await service.update(kim, created.id, { ...form, version: 2 }, "req-3")).toMatchObject({ changed: false, patient: { version: 2 } });
  });

  it("D4: refuses the repair with a stale version, and repairs ciphertext written with a different encryption key", async () => {
    const { service, state, store } = setup();
    const created = (await service.create(kim, createBody(), "req-1")).patient;
    const form = { version: 1, name: "합성 환자 하", phone: "010-1234-5678", sex: "FEMALE", birthYear: 1984, ageAtRegistration: null };
    await service.update(kim, created.id, { ...form, name: "합성 환자 하2" }, "req-2");
    const broken = state.patients[0].phoneEncrypted!.slice();
    broken[broken.length - 1] ^= 1;
    state.patients[0].phoneEncrypted = broken;
    await expectRouteError(service.update(kim, created.id, form, "req-3"), 409, "VERSION_CONFLICT");
    expect(state.patients[0].phoneEncrypted).toBe(broken);
    // 다른 암호화 키(조회 키는 같음)로 읽으면 복호화 실패 → 같은 번호 재입력으로 그 키의 암호문을 다시 씀
    const otherKey = createPatientService({ store, phone: createWebCryptoPhoneProtector({ encryptionKey: new Uint8Array(32).fill(8), lookupKey: testKeys.lookupKey }) });
    state.patients[0].phoneEncrypted = (await createWebCryptoPhoneProtector(testKeys).encrypt({ organizationId: orgA, patientId: created.id, phone: "01012345678" }));
    expect((await otherKey.get(kim, created.id)).data.patient.phone).toEqual({ status: "UNREADABLE" });
    const repaired = await otherKey.update(kim, created.id, { ...form, name: "합성 환자 하2", version: 2 }, "req-4");
    expect(repaired).toMatchObject({ changed: true, patient: { version: 3 } });
    expect((await otherKey.get(kim, created.id)).data.patient.phone).toMatchObject({ status: "AVAILABLE", number: "010-1234-5678" });
  });
});
