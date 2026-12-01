import { describe, expect, it } from "vitest";
import { publicQuestionnaireOpenResponseSchema, publicQuestionnaireSubmitResponseSchema, type ConcernType, type ConsultationStatus } from "@outfoot/contracts";
import { questionnaireV1 } from "@outfoot/questionnaire-definitions";
import { RouteError } from "../../errors.ts";
import type { PublicQuestionnaireLink, PublicQuestionnaireStore, PublicQuestionnaireTransaction, QuestionnaireSubmissionRecord } from "../../ports.ts";
import { generateQuestionnaireToken } from "../consultations/questionnaireToken.ts";
import { createPublicQuestionnaireService, publicQuestionnaireStateOf } from "./publicQuestionnaire.ts";

// 공개 질문지 업무 규칙(T07) 테스트. 저장소는 메모리 가짜(트랜잭션은 성공 시에만 반영)이고 토큰 해시는 실제 SHA-256입니다.
// 실제 DB 잠금·RLS·트리거·동시성은 pgTAP(t07)과 로컬 통합 검사(npm run questionnaires:check-local)에서 따로 확인합니다.

const org = "00000000-0000-4000-8000-000000000001";
const patientId = "00000000-0000-4000-8000-0000000000a1";
const consultationId = "00000000-0000-4000-8000-0000000000c1";
const linkId = "00000000-0000-4000-8000-0000000000d1";
const key = (n: number) => `00000000-0000-4000-9000-${String(n).padStart(12, "0")}`;
const answers = {
  C01: ["NAIL"], C02: "합성 불편", C03: "1~3개월", C04: 2, C05: ["없음"], C06: ["없음"], C07: "아니오", C08: ["없음"], C10: "없음", C11: ["운동화"], C13: ["상태 확인"],
  N01: ["L1"], N02: ["눌림"], N03: ["두꺼움"], N04: "반복", N06: "아니오", N07: "일자", N08: ["없음"], N09: "없음", N10: ["없음"], N13: "적당",
};
const painAnswers = { P01: ["왼쪽 발바닥"], P02: "왼쪽 발바닥", P03: "서서히", P04: ["찌름"], P05: 6, P06: ["첫발"], P08: ["없음"], P09: ["없음"], P10: ["없음"], P13: ["없음"], P14: "없음" };
function answersFor(types: readonly ConcernType[]) {
  return {
    ...Object.fromEntries(Object.entries(answers).filter(([id]) => id.startsWith("C") || types.includes("NAIL"))),
    ...(types.includes("PAIN_INSOLE") ? painAnswers : {}), C01: [...types],
  };
}
const typeSets: ConcernType[][] = [["NAIL"], ["PAIN_INSOLE"], ["NAIL", "PAIN_INSOLE"]];

type StoredSubmission = QuestionnaireSubmissionRecord & { answers: Record<string, unknown>; consultationId: string };
interface Row {
  link: { id: string; tokenHash: string; expiresAt: number; revokedAt: string | null; revokeReason: "REISSUED" | "REVOKED_BY_STAFF" | null; submittedAt: string | null };
  consultation: { patientId: string; sequence: number; status: ConsultationStatus; deleted: boolean };
  organizationActive: boolean;
}

async function setup(options: { status?: ConsultationStatus; existingTypes?: ConcernType[]; mediaReady?: boolean; mediaFailure?: boolean; sequence?: number; prior?: { definitionVersion: string; answers: Record<string, unknown> } } = {}) {
  const issued = await generateQuestionnaireToken();
  const state = {
    clock: Date.parse("2026-10-07T00:00:00.000Z"),
    row: {
      link: { id: linkId, tokenHash: issued.tokenHash, expiresAt: Date.parse("2026-10-10T00:00:00.000Z"), revokedAt: null, revokeReason: null, submittedAt: null },
      consultation: { patientId, sequence: options.sequence ?? 1, status: options.status ?? "QUESTIONNAIRE", deleted: false },
      organizationActive: true,
    } as Row,
    submissions: [] as StoredSubmission[],
    receipts: [] as StoredSubmission[],
    concernTypes: (options.existingTypes ?? []).map((type) => ({ consultationId, type, createdAt: "2026-10-01T00:00:00.000Z" })) as Array<{ consultationId: string; type: ConcernType; createdAt?: string }>,
    audits: [] as Array<{ submissionId: string; requestId: string; metadata: Record<string, string> }>,
    calls: [] as string[],
    /** lockOpenLink 직전에 실행할 끼어들기(다른 요청의 제출·폐기 흉내). */
    beforeLock: null as null | ((row: Row, submissions: StoredSubmission[]) => void),
  };
  const now = () => new Date(state.clock).toISOString();
  const viewOf = (row: Row): PublicQuestionnaireLink => ({
    linkId: row.link.id, organizationId: org, consultationId, expiresAt: new Date(row.link.expiresAt).toISOString(), expired: row.link.expiresAt <= state.clock,
    revokedAt: row.link.revokedAt, revokeReason: row.link.revokeReason, submittedAt: row.link.submittedAt,
    consultationStatus: row.consultation.status, consultationDeleted: row.consultation.deleted, organizationActive: row.organizationActive,
  });
  const store: PublicQuestionnaireStore = {
    async findLinkByTokenHash(hash) {
      state.calls.push("find");
      return hash === state.row.link.tokenHash ? viewOf(state.row) : null;
    },
    async transaction(work) {
      const draft = { row: structuredClone(state.row), submissions: [...state.submissions], receipts: [...state.receipts], concernTypes: [...state.concernTypes], audits: [...state.audits] };
      const tx: PublicQuestionnaireTransaction = {
        async lockConsultation(organizationId, id) {
          state.calls.push("lockConsultation");
          return organizationId === org && id === consultationId ? { ...draft.row.consultation } : null;
        },
        async readLink(id) { state.calls.push("readLink"); return id === linkId ? viewOf(draft.row) : null; },
        async lockOpenLink(id) {
          state.calls.push("lockOpenLink");
          if (state.beforeLock) { state.beforeLock(draft.row, draft.submissions); state.beforeLock = null; }
          return id === linkId && !draft.row.link.revokedAt && !draft.row.link.submittedAt;
        },
        async findSubmission(id, replay) {
          const pool = replay ? [...draft.receipts, ...draft.submissions] : draft.submissions;
          return pool.find(item => item.consultationId === id && (!replay || item.linkId === replay.linkId && item.submissionKey === replay.submissionKey)) ?? null;
        },
        async findLatestEarlierSubmission(organizationId, customerId, beforeSequence) {
          state.calls.push("findLatestEarlierSubmission");
          expect([organizationId, customerId, beforeSequence]).toEqual([org, patientId, draft.row.consultation.sequence]);
          return options.prior ?? null;
        },
        async insertSubmission(input) {
          state.calls.push("insertSubmission");
          const index = draft.submissions.findIndex(item => item.consultationId === input.consultationId);
          const previous = draft.submissions[index];
          if (previous?.revision !== input.expectedRevision) throw new Error("questionnaire revision conflict");
          const record = {
            id: input.id, linkId: input.linkId, submissionKey: input.submissionKey, definitionVersion: input.definitionVersion,
            submittedAt: now(), answers: input.answers, consultationId: input.consultationId, revision: (previous?.revision ?? 0) + 1,
          };
          if (previous) draft.submissions[index] = record; else draft.submissions.push(record);
          draft.receipts.push({ ...record, answers: {} });
          return record;
        },
        async validateSubmissionMedia(input) { state.calls.push("validateSubmissionMedia"); return options.mediaReady === true && input.organizationId === org && input.consultationId === consultationId && input.linkId === linkId; },
        async attachSubmissionMedia() { state.calls.push("attachSubmissionMedia"); if (options.mediaFailure) throw new Error("synthetic media binding failure"); },
        async markLinkSubmitted(id) {
          state.calls.push("markLinkSubmitted");
          if (!draft.submissions.some((item) => item.linkId === id)) throw new Error("제출 행 없음");
          draft.row.link.submittedAt = now();
          return draft.row.link.submittedAt;
        },
        async readPatientConcernTypes(organizationId, id) {
          state.calls.push("readPatientConcernTypes");
          return organizationId === org ? draft.concernTypes.filter((item) => item.consultationId === id).map((item) => item.type) : [];
        },
        async insertPatientConcernTypes(_organizationId, id, types) {
          state.calls.push("insertPatientConcernTypes");
          for (const type of types) {
            if (draft.concernTypes.some((item) => item.consultationId === id && item.type === type)) throw new Error("환자 선택 유형 유일 제약 위반");
            draft.concernTypes.push({ consultationId: id, type });
          }
        },
        async appendSubmissionAudit(entry) { state.calls.push("appendSubmissionAudit"); draft.audits.push({ submissionId: entry.submissionId, requestId: entry.requestId, metadata: entry.metadata }); },
      };
      const result = await work(tx);
      state.row = draft.row;
      state.submissions = draft.submissions;
      state.receipts = draft.receipts;
      state.concernTypes = draft.concernTypes;
      state.audits = draft.audits;
      return result;
    },
  };
  let counter = 0;
  const service = createPublicQuestionnaireService({ store, newId: () => `00000000-0000-4000-a000-${String(++counter).padStart(12, "0")}` });
  return { service, state, token: issued.token };
}

async function routeError(promise: Promise<unknown>, status: number, code: string): Promise<RouteError> {
  const error = await promise.then(() => null, (caught: unknown) => caught);
  expect(error).toBeInstanceOf(RouteError);
  expect(error).toMatchObject({ status, code });
  return error as RouteError;
}
const submitBody = (token: string, extra: Record<string, unknown> = {}) => ({ token, submissionKey: key(1), definitionVersion: questionnaireV1.version, answers, ...extra });

describe("공개 질문지 열기(T07)", () => {
  it("returns only the state, the definition version and the expiry for an open link — no patient, consultation or answers", async () => {
    const { service, token } = await setup();
    const { data, logDetail } = await service.open({ token });
    expect(publicQuestionnaireOpenResponseSchema.parse(data)).toEqual({ state: "OPEN", definitionVersion: questionnaireV1.version, expiresAt: "2026-10-10T00:00:00.000Z", submittedAt: null, revokeReason: null });
    expect(JSON.stringify(data)).not.toMatch(/consultation|patient|organization|00000000-/);
    expect(logDetail).not.toContain(token);
  });

  it("prefills only visible, valid answers for a later visit and submits a separate first revision", async () => {
    const prior = { definitionVersion: questionnaireV1.version, answers: {
      ...answers, C04: 0, C09: ["폐기된 선택지"], P05: 6, C07_DETAIL: "숨은 칸", consent: true, mediaIds: [key(5)], receiptId: key(6),
    } };
    const original = structuredClone(prior);
    const { service, state, token } = await setup({ sequence: 3, prior });
    const { data } = await service.open({ token });
    expect(data).toEqual({
      state: "OPEN", definitionVersion: questionnaireV1.version, expiresAt: "2026-10-10T00:00:00.000Z",
      submittedAt: null, revokeReason: null, initialAnswers: { ...answers, C04: 0 },
    });
    expect(state.submissions).toHaveLength(0);
    const edited = { ...data.initialAnswers, C02: "이번 회차 입력" };
    const saved = await service.submit(submitBody(token, { answers: edited }), "new-round");
    expect(saved.status).toBe(201);
    const reopened = (await service.open({ token })).data;
    expect(reopened.revision).toMatchObject({ version: 1, answers: edited });
    expect(reopened.initialAnswers).toBeUndefined();
    // A newly issued link can be OPEN when the current consultation already has a submission.
    state.row.link.submittedAt = null;
    const reissued = (await service.open({ token })).data;
    expect(reissued).toMatchObject({ state: "OPEN", revision: { version: 1, answers: edited } });
    expect(reissued.initialAnswers).toBeUndefined();
    expect(state.calls.filter(call => call === "findLatestEarlierSubmission")).toHaveLength(1);
    expect(prior).toEqual(original);
  });

  it("skips earlier answers for a first visit, incompatible definition, or closed, expired and revoked link", async () => {
    const prior = { definitionVersion: questionnaireV1.version, answers };
    const first = await setup({ prior });
    expect((await first.service.open({ token: first.token })).data.initialAnswers).toBeUndefined();
    expect(first.state.calls).not.toContain("findLatestEarlierSubmission");
    const otherVersion = await setup({ sequence: 2, prior: { ...prior, definitionVersion: "obsolete" } });
    expect((await otherVersion.service.open({ token: otherVersion.token })).data.initialAnswers).toBeUndefined();

    const { service, state, token } = await setup({ sequence: 2, prior, status: "IN_VISIT" });
    expect((await service.open({ token })).data.initialAnswers).toBeUndefined();
    state.row.consultation.status = "QUESTIONNAIRE";
    state.row.link.revokedAt = "2026-10-08T00:00:00.000Z";
    expect((await service.open({ token })).data.initialAnswers).toBeUndefined();
    state.row.link.revokedAt = null;
    state.row.link.expiresAt = state.clock;
    expect((await service.open({ token })).data.initialAnswers).toBeUndefined();
    expect(state.calls).not.toContain("findLatestEarlierSubmission");
  });

  it("answers 404 alike for malformed, unknown and deleted-consultation tokens, and 400 for unknown body keys", async () => {
    const { service, state, token } = await setup();
    await routeError(service.open({ token: "short" }), 404, "NOT_FOUND");
    await routeError(service.open({}), 404, "NOT_FOUND");
    await routeError(service.open(null), 404, "NOT_FOUND");
    await routeError(service.open({ token: (await generateQuestionnaireToken()).token }), 404, "NOT_FOUND");
    const extra = await routeError(service.open({ token, consultationId }), 400, "VALIDATION_ERROR");
    expect(extra.fieldErrors?._unknown).toBeDefined();
    state.row.consultation.deleted = true;
    await routeError(service.open({ token }), 404, "NOT_FOUND");
  });

  it("reports expired and revoked links even after submission and denies closed links", async () => {
    const { service, state, token } = await setup();
    state.clock = Date.parse("2026-10-10T00:00:00.000Z");
    expect((await service.open({ token })).data).toMatchObject({ state: "EXPIRED", definitionVersion: null, expiresAt: null });
    state.row.link.revokedAt = "2026-10-08T00:00:00.000Z";
    state.row.link.revokeReason = "REISSUED";
    expect((await service.open({ token })).data).toMatchObject({ state: "REVOKED", revokeReason: "REISSUED" });
    state.row.link.revokedAt = null;
    state.row.link.revokeReason = null;
    state.row.link.submittedAt = "2026-10-09T00:00:00.000Z";
    expect((await service.open({ token })).data).toMatchObject({ state: "EXPIRED", submittedAt: null });
    const later = await setup({ status: "IN_VISIT" });
    expect((await later.service.open({ token: later.token })).data.state).toBe("CLOSED");
    later.state.row.consultation.status = "QUESTIONNAIRE";
    later.state.row.organizationActive = false;
    expect((await later.service.open({ token: later.token })).data.state).toBe("CLOSED");
    // 제출 뒤에도 링크 만료가 우선입니다.
    const submittedLater = { linkId, organizationId: org, consultationId, expiresAt: "", expired: true, revokedAt: null, revokeReason: null, submittedAt: "2026-10-09T00:00:00.000Z", consultationStatus: "QUESTIONNAIRE" as const, consultationDeleted: false, organizationActive: true };
    expect(publicQuestionnaireStateOf(submittedLater)).toBe("EXPIRED");
    expect(publicQuestionnaireStateOf({ ...submittedLater, consultationDeleted: true })).toBeNull();
  });
});

describe("공개 질문지 제출(T07, P40~P42)", () => {
  it.each(typeSets.map((types) => [types.join(" + "), types] as const))("stores %s for a new consultation without prior patient-selected types", async (_name, types) => {
    const { service, state, token } = await setup();
    expect((await service.submit(submitBody(token, { answers: answersFor(types) }), "new")).status).toBe(201);
    expect(state.concernTypes.map((item) => item.type)).toEqual(state.submissions[0].answers.C01);
    expect(state.submissions).toHaveLength(1);
    expect(state.audits).toHaveLength(1);
  });

  it.each(typeSets.flatMap((existing) => typeSets.map((submitted) => [existing.join(" + "), submitted.join(" + "), existing, submitted] as const)))(
    "preserves legacy %s when submitting %s, reusing only an exact set match", async (_existingName, _submittedName, existing, submitted) => {
      const { service, state, token } = await setup({ existingTypes: [...existing].reverse() });
      const before = structuredClone(state.concernTypes);
      if (existing.join(",") === submitted.join(",")) {
        expect((await service.submit(submitBody(token, { answers: answersFor(submitted) }), "legacy")).status).toBe(201);
        expect(state.submissions).toHaveLength(1);
        expect(state.submissions[0].answers.C01).toEqual(submitted);
        expect(state.audits).toHaveLength(1);
        expect(state.calls).not.toContain("insertPatientConcernTypes");
        expect((await service.submit(submitBody(token, { answers: answersFor(["NAIL"]) }), "replay")).status).toBe(200);
      } else {
        const error = await routeError(service.submit(submitBody(token, { answers: answersFor(submitted) }), "legacy"), 409, "QUESTIONNAIRE_CONCERN_CONFLICT");
        expect(error.fieldErrors).toBeUndefined();
        expect(error.detail).toBe("questionnaire:concern_conflict");
        expect(state.submissions).toHaveLength(0);
        expect(state.row.link.submittedAt).toBeNull();
        expect(state.audits).toHaveLength(0);
        for (const call of ["insertSubmission", "markLinkSubmitted", "insertPatientConcernTypes", "appendSubmissionAudit"]) expect(state.calls).not.toContain(call);
        expect((await service.open({ token })).data.state).toBe("OPEN");
      }
      expect(state.concernTypes).toEqual(before);
      expect(state.calls.indexOf("lockOpenLink")).toBeLessThan(state.calls.indexOf("readPatientConcernTypes"));
    },
  );

  it("stores the validated answers once with the version, marks the link, records patient-selected types and audits without answers or token", async () => {
    const { service, state, token } = await setup();
    const result = await service.submit(submitBody(token, { answers: { ...answers, C02: "  합성 불편  ", N01: ["R2", "L1"] } }), "req-1");
    expect(result.status).toBe(201);
    expect(publicQuestionnaireSubmitResponseSchema.parse(result.data)).toEqual({ submittedAt: "2026-10-07T00:00:00.000Z", created: true });
    expect(state.submissions).toHaveLength(1);
    expect(state.submissions[0]).toMatchObject({ definitionVersion: questionnaireV1.version, submissionKey: key(1), linkId });
    expect(state.submissions[0].answers).toMatchObject({ C02: "합성 불편", N01: ["L1", "R2"] });
    expect(state.row.link.submittedAt).toBe("2026-10-07T00:00:00.000Z");
    expect(state.concernTypes).toEqual([{ consultationId, type: "NAIL" }]);
    expect(state.audits).toEqual([{ submissionId: state.submissions[0].id, requestId: "req-1", metadata: { consultationId, linkId, definitionVersion: questionnaireV1.version, concernTypes: "NAIL" } }]);
    expect(JSON.stringify(state.audits) + result.logDetail).not.toMatch(/합성|token/);
    expect(JSON.stringify(state.audits)).not.toContain(token);
    // 잠금 순서: 상담 → 링크
    expect(state.calls.indexOf("lockConsultation")).toBeLessThan(state.calls.indexOf("lockOpenLink"));
  });

  it("replays the first result for the same submission key and refuses another key without touching the stored answers", async () => {
    const { service, state, token } = await setup();
    await service.submit(submitBody(token), "req-1");
    state.clock += 60_000;
    const replay = await service.submit(submitBody(token, { answers: { ...answers, C02: "다른 합성 내용" } }), "req-2");
    expect(replay).toMatchObject({ status: 200, data: { submittedAt: "2026-10-07T00:00:00.000Z", created: false }, logDetail: "questionnaire:submission_replayed" });
    await routeError(service.submit(submitBody(token, { submissionKey: key(2) }), "req-3"), 409, "QUESTIONNAIRE_ALREADY_SUBMITTED");
    expect(state.submissions).toHaveLength(1);
    expect(state.submissions[0].answers.C02).toBe("합성 불편");
    expect(state.audits).toHaveLength(1);
    state.clock = Date.parse("2026-10-11T00:00:00.000Z");
    await routeError(service.submit(submitBody(token), "req-4"), 409, "QUESTIONNAIRE_EXPIRED");
  });

  it("returns the current answers, overwrites one row, and rejects stale or expired edits", async () => {
    const { service, state, token } = await setup();
    const first = await service.submit(submitBody(token), "first");
    const opened = await service.open({ token });
    expect(opened.data).toMatchObject({ state: "SUBMITTED", revision: { version: 1, answers: { C02: "합성 불편" } } });
    state.clock += 60_000;
    const edit = { ...submitBody(token, { submissionKey: key(2), answers: { ...answers, C02: "수정 답변" } }), expectedSubmissionVersion: 1 };
    expect((await service.submit(edit, "edit")).status).toBe(201);
    expect(state.submissions).toHaveLength(1);
    expect(state.submissions[0]).toMatchObject({ revision: 2, answers: { C02: "수정 답변" } });
    expect(await service.submit(submitBody(token), "replay")).toMatchObject({ status: 200, data: { submittedAt: first.data.submittedAt, created: false } });
    await routeError(service.submit({ ...edit, submissionKey: key(3) }, "stale"), 409, "VERSION_CONFLICT");
    state.clock = state.row.link.expiresAt;
    expect((await service.open({ token })).data).not.toHaveProperty("revision");
    await routeError(service.submit({ ...edit, submissionKey: key(4), expectedSubmissionVersion: 2 }, "expired"), 409, "QUESTIONNAIRE_EXPIRED");
  });

  it("refuses expired, revoked and closed links and an old definition version, storing nothing", async () => {
    const expired = await setup();
    expired.state.clock = Date.parse("2026-10-10T00:00:00.000Z");
    await routeError(expired.service.submit(submitBody(expired.token), "r"), 409, "QUESTIONNAIRE_EXPIRED");
    const revoked = await setup();
    revoked.state.row.link.revokedAt = "2026-10-07T00:00:00.000Z";
    revoked.state.row.link.revokeReason = "REVOKED_BY_STAFF";
    await routeError(revoked.service.submit(submitBody(revoked.token), "r"), 409, "QUESTIONNAIRE_REVOKED");
    const closed = await setup({ status: "IN_VISIT" });
    await routeError(closed.service.submit(submitBody(closed.token), "r"), 409, "QUESTIONNAIRE_CLOSED");
    const version = await setup();
    const mismatch = await routeError(version.service.submit(submitBody(version.token, { definitionVersion: "v0" }), "r"), 409, "QUESTIONNAIRE_VERSION_MISMATCH");
    expect(mismatch.detail).toContain(questionnaireV1.version);
    for (const item of [expired, revoked, closed, version]) {
      expect(item.state.submissions).toHaveLength(0);
      expect(item.state.row.link.submittedAt).toBeNull();
    }
  });

  it("returns field errors by question for missing, hidden and disallowed answers, keeps the link open and echoes no answer text", async () => {
    const { service, state, token } = await setup();
    const error = await routeError(service.submit(submitBody(token, { answers: { ...answers, C02: "", P01: ["왼쪽 발바닥"], C03: "합성 아무 값" } }), "r"), 400, "VALIDATION_ERROR");
    expect(error.fieldErrors).toMatchObject({ C02: "필수 질문입니다.", P01: expect.any(String), C03: "선택할 수 없는 값입니다." });
    expect(JSON.stringify(error.fieldErrors)).not.toContain("합성");
    expect(state.submissions).toHaveLength(0);
    expect((await service.open({ token })).data.state).toBe("OPEN");
    const shape = await routeError(service.submit({ token, submissionKey: "not-uuid", definitionVersion: questionnaireV1.version, answers }, "r"), 400, "VALIDATION_ERROR");
    expect(shape.fieldErrors?.submissionKey).toBeDefined();
  });

  it("handles a concurrent submit that won the link lock: same key replays, another key is refused, and a concurrent reissue is reported as revoked", async () => {
    const won = await setup();
    won.state.beforeLock = (row, submissions) => {
      submissions.push({ id: "other", linkId, submissionKey: key(1), definitionVersion: questionnaireV1.version, submittedAt: "2026-10-07T00:00:00.000Z", answers: {}, consultationId });
      row.link.submittedAt = "2026-10-07T00:00:00.000Z";
    };
    expect(await won.service.submit(submitBody(won.token), "r")).toMatchObject({ status: 200, data: { created: false } });
    const lost = await setup();
    lost.state.beforeLock = (row, submissions) => {
      submissions.push({ id: "other", linkId, submissionKey: key(9), definitionVersion: questionnaireV1.version, submittedAt: "2026-10-07T00:00:00.000Z", answers: {}, consultationId });
      row.link.submittedAt = "2026-10-07T00:00:00.000Z";
    };
    await routeError(lost.service.submit(submitBody(lost.token), "r"), 409, "QUESTIONNAIRE_ALREADY_SUBMITTED");
    const reissued = await setup();
    reissued.state.beforeLock = (row) => { row.link.revokedAt = "2026-10-07T00:00:00.000Z"; row.link.revokeReason = "REISSUED"; };
    await routeError(reissued.service.submit(submitBody(reissued.token), "r"), 409, "QUESTIONNAIRE_REVOKED");
    expect(reissued.state.submissions).toHaveLength(0);
  });
});


describe("T09 제출 사진 연결", () => {
  it("validates owned READY attachments after the link lock and binds before marking submitted", async () => {
    const {service,state,token}=await setup({mediaReady:true});
    expect((await service.submit(submitBody(token,{mediaIds:[key(3)]}),"request")).status).toBe(201);
    expect(state.calls.indexOf("validateSubmissionMedia")).toBeGreaterThan(state.calls.indexOf("lockOpenLink"));
    expect(state.calls.indexOf("attachSubmissionMedia")).toBeGreaterThan(state.calls.indexOf("insertSubmission"));
    expect(state.calls.indexOf("attachSubmissionMedia")).toBeLessThan(state.calls.indexOf("markLinkSubmitted"));
    expect((await service.submit(submitBody(token,{mediaIds:[key(4)]}),"retry")).data.created).toBe(false);
    expect(state.calls.filter(c=>c==="attachSubmissionMedia")).toHaveLength(1);
  });
  it("rejects unready/foreign attachments without writing answers, link state, concerns or audit", async () => {
    const {service,state,token}=await setup();
    await routeError(service.submit(submitBody(token,{mediaIds:[key(3)]}),"request"),409,"INVALID_STATE");
    expect(state.submissions).toHaveLength(0); expect(state.audits).toHaveLength(0); expect(state.concernTypes).toHaveLength(0); expect(state.row.link.submittedAt).toBeNull();
  });
  it("rolls back the whole submission when attachment binding fails", async () => {
    const {service,state,token}=await setup({mediaReady:true,mediaFailure:true});
    await expect(service.submit(submitBody(token,{mediaIds:[key(3)]}),"request")).rejects.toThrow("synthetic");
    expect(state.submissions).toHaveLength(0); expect(state.audits).toHaveLength(0); expect(state.row.link.submittedAt).toBeNull();
  });
  it("rejects photo attachments without a nail concern", async () => {
    const {service,state,token}=await setup({mediaReady:true});
    await routeError(service.submit(submitBody(token, { answers: answersFor(["PAIN_INSOLE"]), mediaIds: [key(3)] }), "request"), 409, "INVALID_STATE");
    expect(state.calls).not.toContain("attachSubmissionMedia");
  });
  it("attaches five verified photos to a combined submission with a nail concern", async () => {
    const {service,state,token}=await setup({mediaReady:true});
    const result = await service.submit(submitBody(token, { answers: answersFor(["NAIL", "PAIN_INSOLE"]), mediaIds: [key(3), key(4), key(5), key(6), key(7)] }), "request");
    expect(result.status).toBe(201);
    expect(state.calls.filter(call => call === "attachSubmissionMedia")).toHaveLength(1);
  });
  it("replaces submitted attachments atomically on an explicit revision and preserves older clients", async () => {
    const { service, state, token } = await setup({ mediaReady: true });
    await service.submit(submitBody(token, { mediaIds: [key(3)] }), "initial");
    const revision = { expectedSubmissionVersion: 1, submissionKey: key(2), revisionMediaIds: [key(4)] };
    expect((await service.submit(submitBody(token, revision), "edit")).status).toBe(201);
    expect(state.calls.filter(call => call === "attachSubmissionMedia")).toHaveLength(2);
    await service.submit(submitBody(token, revision), "same-key-replay");
    await service.submit(submitBody(token, { expectedSubmissionVersion: 2, submissionKey: key(6), mediaIds: [] }), "older-client");
    expect(state.calls.filter(call => call === "attachSubmissionMedia")).toHaveLength(2);
    await service.submit(submitBody(token, { expectedSubmissionVersion: 3, submissionKey: key(7), revisionMediaIds: [] }), "remove-all");
    expect(state.calls.filter(call => call === "attachSubmissionMedia")).toHaveLength(3);
  });
  it("rejects six photos before linking or storing answers", async () => {
    const { service, state, token } = await setup({ mediaReady: true });
    await routeError(service.submit(submitBody(token, { mediaIds: [key(3), key(4), key(5), key(6), key(7), key(8)] }), "request"), 400, "VALIDATION_ERROR");
    expect(state.submissions).toHaveLength(0);
    expect(state.calls).not.toContain("attachSubmissionMedia");
  });
});
