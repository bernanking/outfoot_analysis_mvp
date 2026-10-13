import { describe, expect, it } from "vitest";
import {
  consultationWorkResponseSchema, visitSaveResponseSchema,
  type ConsultationSubmission, type StaffRole, type VisitPayload, type VisitRecord,
} from "@outfoot/contracts";
import { questionnaireV1, sameVisitValue } from "@outfoot/questionnaire-definitions";
import { RouteError } from "../../errors.ts";
import type {
  AuditEntry, ConsultationView, LockedStaffRecord, PatientPhoneProtector, StaffPrincipal, VisitStore, VisitTransaction,
} from "../../ports.ts";
import { createVisitService } from "./visits.ts";

// 모든 입력은 합성. 잠금 순서·현재 값 재확인·원자성은 직렬 메모리 저장소로 검증하며 실제 Postgres 잠금을 재현한 결과로 부르지 않습니다.
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const org = id(1);
const consultationId = id(2);
const actorId = id(3);
const otherId = id(4);
const adminId = id(5);
const at = "2026-10-08T01:00:00.000Z";
const principal = (appUserId: string, role: StaffRole = "PRACTITIONER", organizationId = org): StaffPrincipal => ({
  appUserId, role, organizationId, authUserId: id(9), organizationName: "합성 기관", loginId: "synthetic", displayName: "합성 직원", passwordChangeRequired: false,
});
const owner = principal(actorId);
const other = principal(otherId);
const admin = principal(adminId, "ADMIN");
const draft = (fields: VisitPayload["fields"] = {}): VisitPayload => ({
  completionState: "DRAFT", confirmedTypes: ["NAIL"], fields, additionalAnswers: {}, confirmations: {},
});
const phone: PatientPhoneProtector = {
  encrypt: async () => new Uint8Array(), decrypt: async () => "01020000001", lookupHash: async () => "synthetic-hash",
};

function setup() {
  const state = {
    staff: [actorId, otherId, adminId].map((staffId): LockedStaffRecord & { organizationId: string } => ({
      id: staffId, displayName: "합성 직원", role: staffId === adminId ? "ADMIN" : "PRACTITIONER", status: "ACTIVE", organizationStatus: "ACTIVE", organizationId: org,
    })),
    consultation: {
      id: consultationId, organizationId: org, patientId: id(6), practitionerId: actorId, sequence: 1, status: "QUESTIONNAIRE", finalDecision: null,
      version: 2, createRequestKey: null, initialPractitionerId: null, createdAt: at, updatedAt: at,
      patientName: "합성 환자", patientPhoneEncrypted: new Uint8Array([1]), practitionerName: "합성 직원", practitionerRole: "PRACTITIONER", practitionerStatus: "ACTIVE",
      patientSelected: ["NAIL"], practitionerConfirmed: [], latestLink: null,
    } as ConsultationView,
    submission: {
      id: id(7), definitionVersion: questionnaireV1.version, submittedAt: at,
      answers: {
        C01: ["NAIL"], C02: "합성 주호소 원문", C03: "1~3개월", C04: 3, C05: ["출혈"], C06: ["없음"], C07: "아니오", C08: ["없음"], C10: "없음",
        C11: ["운동화"], C13: ["상태 확인"], N01: ["L1"], N02: ["눌림"], N03: ["두꺼움"], N04: "반복", N06: "아니오", N07: "일자", N08: ["없음"], N09: "없음", N10: ["없음"], N13: "적당",
      },
    } as ConsultationSubmission | null,
    visits: [] as VisitRecord[],
    audits: [] as AuditEntry[],
    deleted: false,
    failAudit: false,
    failVersionUpdate: false,
  };
  const calls = { locks: [] as string[], inserts: 0, updates: 0, audits: 0, commits: 0 };
  let queue = Promise.resolve();
  const store: VisitStore = {
    async transaction(work) {
      // 트랜잭션 시작 시점이 아니라 앞 요청이 커밋한 뒤 현재 값을 복사해야 같은 버전 동시 요청을 제대로 판정합니다.
      const previous = queue;
      let release!: () => void;
      queue = new Promise<void>((resolve) => { release = resolve; });
      await previous;
      const local = structuredClone(state);
      const visible = (organizationId: string, targetId: string) => !local.deleted && organizationId === local.consultation.organizationId && targetId === local.consultation.id;
      const tx: VisitTransaction = {
        async lockStaff(organizationId, ids) {
          calls.locks.push("staff");
          return local.staff.filter((row) => row.organizationId === organizationId && ids.includes(row.id)).sort((a, b) => a.id.localeCompare(b.id));
        },
        async lockConsultation(organizationId, targetId) {
          calls.locks.push("consultation");
          return visible(organizationId, targetId) ? structuredClone(local.consultation) : null;
        },
        async readSubmission(organizationId, targetId) { return visible(organizationId, targetId) ? structuredClone(local.submission) : null; },
        async readVisit(organizationId, targetId) { return visible(organizationId, targetId) ? structuredClone(local.visits.at(-1) ?? null) : null; },
        async view(organizationId, targetId) { return visible(organizationId, targetId) ? structuredClone(local.consultation) : null; },
        async insertVisit(input) {
          calls.inserts += 1;
          expect(input).toMatchObject({ organizationId: org, consultationId, submissionId: id(7), definitionVersion: questionnaireV1.version });
          const record: VisitRecord = {
            ...structuredClone(input.payload), version: input.version,
            recordedBy: { id: input.recordedBy, displayName: "합성 직원" }, recordedAt: `2026-10-08T01:00:${String(input.version).padStart(2, "0")}.000Z`,
          };
          // 실제 adapter의 서버 stamp 경계 모형. core가 stamps를 입력으로 넘기지 않고 응답/이력에만 보존하는지 확인합니다.
          for (const [key, confirmation] of Object.entries(record.confirmations)) {
            expect(confirmation).not.toHaveProperty("confirmedBy");
            expect(confirmation).not.toHaveProperty("confirmedAt");
            if (confirmation.status !== "CONFIRMED") continue;
            const previous = local.visits.at(-1)?.confirmations[key];
            const previousInput = previous ? { status: previous.status, value: previous.value, reason: previous.reason, note: previous.note } : undefined;
            const unchanged = previous && sameVisitValue(previousInput, confirmation);
            confirmation.confirmedBy = structuredClone(unchanged ? previous.confirmedBy : record.recordedBy);
            confirmation.confirmedAt = unchanged ? previous.confirmedAt : record.recordedAt;
          }
          local.visits.push(record);
          return structuredClone(record);
        },
        async updateConsultation(targetId, changes, expectedVersion) {
          calls.updates += 1;
          if (local.failVersionUpdate || targetId !== consultationId || local.consultation.version !== expectedVersion) return null;
          Object.assign(local.consultation, changes, { version: expectedVersion + 1 });
          return structuredClone(local.consultation);
        },
        async appendAudit(entry) {
          calls.audits += 1;
          if (local.failAudit) throw new Error("합성 감사 저장 실패");
          local.audits.push(structuredClone(entry));
        },
      };
      try {
        const result = await work(tx);
        Object.assign(state, local);
        calls.commits += 1;
        return result;
      } finally { release(); }
    },
  };
  const service = createVisitService({ store, phone });
  const save = (payload = draft(), version = state.consultation.version, caller = owner) => service.save(caller, consultationId, { version, ...payload }, "synthetic-request");
  return { state, calls, service, save };
}

async function expectError(promise: Promise<unknown>, status: number, code: string) {
  try { await promise; throw new Error("expected rejection"); }
  catch (error) { expect(error).toBeInstanceOf(RouteError); expect(error).toMatchObject({ status, code }); return error as RouteError; }
}

describe("방문 조회: 원답·현재 권한·기관 경계", () => {
  it("returns original versioned submission and a masked patient phone without transitioning the consultation", async () => {
    const { service, state, calls } = setup();
    const result = consultationWorkResponseSchema.parse(await service.get(owner, consultationId));
    expect(result).toMatchObject({
      consultation: { status: "QUESTIONNAIRE", version: 2, patient: { phone: { status: "AVAILABLE", masked: "010-****-0001" } } },
      submission: state.submission, visit: null, permissions: { canSave: true },
    });
    expect(result.safetyFlags).toContainEqual(expect.objectContaining({ questionId: "C05", reviewStatus: "UNCONFIRMED" }));
    expect(calls.locks).toEqual(["staff", "consultation"]);
    expect(calls.inserts + calls.updates + calls.audits).toBe(0);
    expect(state.consultation.status).toBe("QUESTIONNAIRE");
  });

  it("allows other practitioners in the institution to read but not save, and uses current rather than token role", async () => {
    const { service, state, calls } = setup();
    expect((await service.get(other, consultationId)).permissions.canSave).toBe(false);
    await expectError(service.save(other, consultationId, { version: 2, ...draft() }, "r"), 403, "FORBIDDEN");
    state.staff.find((row) => row.id === adminId)!.role = "PRACTITIONER";
    expect((await service.get(admin, consultationId)).permissions.canSave).toBe(false);
    await expectError(service.save(admin, consultationId, { version: 2, ...draft() }, "r"), 403, "FORBIDDEN");
    // 강등 뒤에도 현재 담당 시술자라면 같은 토큰으로 저장 가능합니다.
    state.consultation.practitionerId = adminId;
    expect((await service.save(admin, consultationId, { version: 2, ...draft() }, "r")).changed).toBe(true);
    expect(calls.inserts).toBe(1);
  });

  it("does not disclose another institution or deleted consultation and refuses inactive actors/organizations", async () => {
    const { service, state, save, calls } = setup();
    state.consultation.organizationId = id(50);
    await expectError(service.get(owner, consultationId), 404, "NOT_FOUND");
    await expectError(save(), 404, "NOT_FOUND");
    state.consultation.organizationId = org;
    state.deleted = true;
    await expectError(service.get(owner, consultationId), 404, "NOT_FOUND");
    await expectError(save(), 404, "NOT_FOUND");
    state.deleted = false;
    const actor = state.staff.find((row) => row.id === actorId)!;
    actor.status = "INACTIVE";
    await expectError(service.get(owner, consultationId), 403, "ACCOUNT_DISABLED");
    await expectError(save(), 403, "ACCOUNT_DISABLED");
    actor.status = "ACTIVE";
    actor.organizationStatus = "INACTIVE";
    await expectError(save(), 403, "ACCOUNT_DISABLED");
    expect(calls.inserts + calls.updates + calls.audits).toBe(0);
  });
});

describe("방문 저장: 불변 revision·낙관적 버전·명시적 전이", () => {
  it("appends revisions, changes the stage only on first save and never mutates the original submission", async () => {
    const { state, calls, save } = setup();
    const original = structuredClone(state.submission);
    const first = visitSaveResponseSchema.parse(await save(draft({ V04: 4 })));
    expect(first).toMatchObject({ changed: true, work: { consultation: { status: "IN_VISIT", version: 3 }, visit: { version: 1, recordedBy: { id: actorId } } } });
    const snapshot = structuredClone(state.visits[0]);
    const second = await save(draft({ V04: 5 }));
    expect(second).toMatchObject({ changed: true, work: { consultation: { status: "IN_VISIT", version: 4 }, visit: { version: 2 } } });
    expect(state.submission).toEqual(original);
    expect(state.visits).toHaveLength(2);
    expect(state.visits[0]).toEqual(snapshot);
    expect(calls.locks).toEqual(["staff", "consultation", "staff", "consultation"]);
    expect(state.audits).toHaveLength(2);
    expect(state.audits[1]).toMatchObject({ action: "VISIT_SAVED", entityType: "CONSULTATION", entityId: consultationId, metadata: { revision: "2", completionState: "DRAFT", fieldIds: "V04" } });
  });

  it("replays identical content even with the old version without appending another audit or revision", async () => {
    const { save, state, calls } = setup();
    await save(draft({ V04: 4 }), 2);
    const replay = await save(draft({ V04: 4 }), 2);
    expect(replay).toMatchObject({ changed: false, work: { consultation: { version: 3 }, visit: { version: 1 } } });
    expect(state.visits).toHaveLength(1);
    expect(state.audits).toHaveLength(1);
    expect(calls.updates).toBe(1);
    await expectError(save(draft({ V04: 5 }), 2), 409, "VERSION_CONFLICT");
    expect(state.visits).toHaveLength(1);
  });

  it("checks reassignment, disabled status and finalization before treating an old payload as a harmless retry", async () => {
    const { save, state } = setup();
    await save();
    state.consultation.practitionerId = otherId;
    await expectError(save(draft(), 2), 403, "FORBIDDEN");
    state.consultation.practitionerId = actorId;
    state.staff.find((row) => row.id === actorId)!.status = "INACTIVE";
    await expectError(save(draft(), 2), 403, "ACCOUNT_DISABLED");
    state.staff.find((row) => row.id === actorId)!.status = "ACTIVE";
    state.consultation.status = "FINALIZED";
    await expectError(save(draft(), 2), 409, "INVALID_STATE");
    expect(state.visits).toHaveLength(1);
    expect(state.audits).toHaveLength(1);
  });

  it("treats object key order and multi-select order as the same saved values", async () => {
    const { save, state } = setup();
    await save(draft({ NV01: ["L1", "R2"], V04: 0 }), 2);
    const result = await save(draft({ V04: 0, NV01: ["R2", "L1"] }), 2);
    expect(result.changed).toBe(false);
    expect(state.visits).toHaveLength(1);
    expect(state.audits).toHaveLength(1);
    expect(state.consultation.version).toBe(3);
  });

  it("requires a submitted supported questionnaire, and does not save in intake, analysis review or finalized stages", async () => {
    const { service, state, save, calls } = setup();
    for (const stage of ["INTAKE", "ANALYSIS_REVIEW", "FINALIZED"] as const) {
      state.consultation.status = stage;
      expect((await service.get(owner, consultationId)).permissions.canSave).toBe(false);
      await expectError(save(), 409, "INVALID_STATE");
    }
    state.consultation.status = "QUESTIONNAIRE";
    state.submission!.definitionVersion = "unknown-version";
    expect((await service.get(owner, consultationId)).permissions.canSave).toBe(false);
    await expectError(save(), 409, "INVALID_STATE");
    state.submission = null;
    const read = await service.get(owner, consultationId);
    expect(read).toMatchObject({ submission: null, safetyFlags: [], permissions: { canSave: false } });
    await expectError(save(), 409, "INVALID_STATE");
    expect(calls.inserts + calls.updates + calls.audits).toBe(0);
  });

  it("serializes simultaneous saves: identical retry is unchanged and differing stale content conflicts", async () => {
    const a = setup();
    const identical = await Promise.all([a.save(draft({ V04: 4 }), 2), a.save(draft({ V04: 4 }), 2)]);
    expect(identical.map((item) => item.changed)).toEqual([true, false]);
    expect(a.state.visits).toHaveLength(1);
    const b = setup();
    const different = await Promise.allSettled([b.save(draft({ V04: 4 }), 2), b.save(draft({ V04: 5 }), 2)]);
    expect(different[0].status).toBe("fulfilled");
    expect(different[1]).toMatchObject({ status: "rejected", reason: { status: 409, code: "VERSION_CONFLICT" } });
    expect(b.state.visits).toHaveLength(1);
    expect(b.state.visits[0].fields.V04).toBe(4);
  });

  it("rolls the revision and stage change back if the version update or audit fails", async () => {
    for (const fail of ["failVersionUpdate", "failAudit"] as const) {
      const { save, state } = setup();
      state[fail] = true;
      await expect(save(draft({ V04: 4 }))).rejects.toThrow();
      expect(state.visits).toEqual([]);
      expect(state.audits).toEqual([]);
      expect(state.consultation).toMatchObject({ version: 2, status: "QUESTIONNAIRE" });
    }
  });
});

describe("방문 검증·안전 확인·감사 최소화", () => {
  it("rejects unknown fields, hidden branches, removal of patient selection and incomplete completion before any write", async () => {
    const { save, state, service, calls } = setup();
    for (const payload of [draft({ UNKNOWN: "합성 원문" }), draft({ PV01: ["왼쪽 발바닥"] }), { ...draft(), confirmedTypes: ["PAIN_INSOLE"] }, { ...draft(), completionState: "COMPLETE" }] as VisitPayload[]) {
      await expectError(save(payload), 400, "VALIDATION_ERROR");
    }
    const error = await expectError(service.save(owner, consultationId, { ...draft(), version: 2, organizationId: id(50) }, "r"), 400, "VALIDATION_ERROR");
    expect(error.fieldErrors).toHaveProperty("_unknown");
    expect(state.visits).toEqual([]);
    expect(calls.inserts + calls.updates + calls.audits).toBe(0);
  });

  it("preserves original safety answers, records correction evidence separately, and audits IDs without answer text", async () => {
    const { save, state } = setup();
    const payload: VisitPayload = {
      ...draft({ V02: "합성 오늘 주호소", V04: 0 }),
      confirmations: { C05: { status: "CONFIRMED", value: ["없음"], reason: "합성 방문에서 재확인", note: "합성 확인 메모" } },
    };
    const result = await save(payload);
    expect(result.work.submission!.answers.C05).toEqual(["출혈"]);
    expect(result.work.visit!.confirmations.C05).toMatchObject(payload.confirmations.C05);
    expect(result.work.visit!.recordedBy.id).toBe(actorId);
    expect(result.work.safetyFlags).toContainEqual(expect.objectContaining({ questionId: "C05", reviewStatus: "CONFIRMED", note: "합성 확인 메모" }));
    const encoded = JSON.stringify(state.audits);
    for (const forbidden of ["합성 오늘 주호소", "합성 방문에서 재확인", "합성 확인 메모", "합성 주호소 원문", "출혈", "01020000001"]) expect(encoded).not.toContain(forbidden);
    expect(state.audits[0].metadata.fieldIds).toContain("C05");
  });

  it("ignores server confirmation stamps for replay comparison and keeps their attribution on unrelated later saves", async () => {
    const { save, state } = setup();
    const payload: VisitPayload = { ...draft({ V04: 0 }), confirmations: { C05: { status: "CONFIRMED", value: ["없음"], reason: "합성 방문 재확인", note: "합성 확인 메모" } } };
    const first = await save(payload, 2, owner);
    const confirmation = structuredClone(first.work.visit!.confirmations.C05);
    expect(confirmation).toMatchObject({ confirmedBy: { id: actorId }, confirmedAt: first.work.visit!.recordedAt });
    expect((await save(payload, 2, admin)).changed).toBe(false);
    expect(state.visits).toHaveLength(1);
    const next = await save({ ...payload, fields: { V04: 2 } }, 3, admin);
    expect(next.work.visit!.recordedBy.id).toBe(adminId);
    expect(next.work.visit!.confirmations.C05).toEqual(confirmation);
    expect(state.audits.at(-1)!.metadata.fieldIds).toBe("V04");
    expect(state.visits[0].confirmations.C05).toEqual(confirmation);
  });

  it("rejects client-supplied confirmation recorder/time before opening a transaction", async () => {
    const { service, calls, state } = setup();
    await expectError(service.save(owner, consultationId, {
      version: 2, ...draft(), confirmations: { C05: { status: "CONFIRMED", value: ["없음"], reason: "합성 이유", note: "합성 메모", confirmedBy: { id: adminId, displayName: "위조 확인자" }, confirmedAt: at } },
    }, "r"), 400, "VALIDATION_ERROR");
    expect(calls.locks).toEqual([]);
    expect(state.visits).toEqual([]);
    expect(state.audits).toEqual([]);
  });
});
