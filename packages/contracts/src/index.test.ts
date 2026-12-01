import { describe, expect, it } from "vitest";

import {
  adminPasswordResetRequestSchema, adminUserCreateRequestSchema, adminUserListResponseSchema, adminUserPaths, adminUserUpdateRequestSchema,
  apiErrorCodeSchema, apiErrorResponseSchema, authEmailDomainSchema, concernTypeSchema, consultationStatusSchema, healthResponseSchema,
  formatPatientPhone, loginIdSchema, loginIdToAuthEmail, looksLikePhone, maskPatientPhone, meResponseSchema, normalizeLoginId, normalizePatientPhone,
  patientCreateRequestSchema, patientDuplicateCandidateLimit, patientPhoneSummarySchema, patientSearchRequestSchema, patientUpdateRequestSchema,
  consultationCreateRequestSchema, consultationPaths, consultationSearchRequestSchema, consultationUpdateRequestSchema, questionnaireLinkIssueRequestSchema,
  questionnaireLinkPath, questionnaireLinkSummarySchema, questionnaireLinkTtlMonths, questionnaireTokenPattern,
  publicQuestionnaireOpenRequestSchema, publicQuestionnaireOpenResponseSchema, publicQuestionnairePaths, publicQuestionnaireSubmitMaxBytes,
  publicQuestionnaireSubmitRequestSchema, publicQuestionnaireSubmitResponseSchema,
} from "./index";

describe("shared contracts", () => {
  it("rejects contradictory runtime readiness instead of stripping the new checks", () => {
    const health = { ok: true, service: "outfoot-api", runtime: "node", integrations: { database: "CONFIGURED", auth: "NOT_CONNECTED", storage: "NOT_CONNECTED", ai: "disabled" },
      runtimeChecks: { database: { state: "CONNECTED", checkedAt: "2026-10-16T00:00:00.000Z" }, auth: "NOT_CONNECTED", storage: "NOT_CONNECTED", businessReady: false } };
    expect(healthResponseSchema.parse(health)).toEqual(health);
    expect(healthResponseSchema.safeParse({ ...health, runtimeChecks: { ...health.runtimeChecks, businessReady: true } }).success).toBe(false);
    expect(healthResponseSchema.safeParse({ ...health, runtimeChecks: { ...health.runtimeChecks, database: { state: "CONNECTED", checkedAt: null } } }).success).toBe(false);
  });
  it.each(["node", "supabase-edge", "test"])("accepts %s health without implying business connectivity", (runtime) => {
    const health = { ok: true, service: "outfoot-api", runtime, integrations: { database: "NOT_CONNECTED", auth: "NOT_CONNECTED", storage: "NOT_CONNECTED", ai: "disabled" } };
    expect(healthResponseSchema.safeParse(health).success).toBe(true);
    expect(healthResponseSchema.safeParse({ ...health, runtime: "unknown" }).success).toBe(false);
  });

  it("does not model BOTH as a third concern type", () => {
    expect(concernTypeSchema.safeParse("BOTH").success).toBe(false);
  });

  it("uses the canonical questionnaire consultation status", () => {
    expect(consultationStatusSchema.parse("QUESTIONNAIRE")).toBe("QUESTIONNAIRE");
  });

  it("does not let a health response claim a connected database or real AI", () => {
    const base = { ok: true, service: "outfoot-api", runtime: "test", integrations: { database: "NOT_CONNECTED", auth: "NOT_CONNECTED", storage: "NOT_CONNECTED", ai: "mock" } };
    expect(healthResponseSchema.safeParse(base).success).toBe(true);
    expect(healthResponseSchema.safeParse({ ...base, integrations: { ...base.integrations, database: "CONNECTED" } }).success).toBe(false);
    expect(healthResponseSchema.safeParse({ ...base, integrations: { ...base.integrations, ai: "openai" } }).success).toBe(false);
  });

  it("accepts CONFIGURED as a configuration state, not as a live connection claim", () => {
    const base = { ok: true, service: "outfoot-api", runtime: "test", integrations: { database: "CONFIGURED", auth: "CONFIGURED", storage: "NOT_CONNECTED", ai: "disabled" } };
    expect(healthResponseSchema.safeParse(base).success).toBe(true);
  });

  it("exposes the staff authentication error codes", () => {
    for (const code of ["AUTH_INVALID", "ACCOUNT_DISABLED", "FORBIDDEN"]) expect(apiErrorCodeSchema.safeParse(code).success).toBe(true);
  });
});

describe("staff login id mapping (P20 proposal, O13 pending)", () => {
  it.each([
    ["practitioner.kim", "practitioner.kim"],
    ["  Practitioner.KIM  ", "practitioner.kim"],
    ["\tADMIN.park\n", "admin.park"],
    ["\u3000ｐｒａｃｔｉｔｉｏｎｅｒ．ｌｅｅ\u3000", "practitioner.lee"],
  ])("normalizes %j to %j", (raw, expected) => {
    const normalized = normalizeLoginId(raw);
    expect(normalized).toBe(expected);
    expect(loginIdSchema.safeParse(normalized).success).toBe(true);
  });

  it.each(["ab", "a".repeat(33), "admin park", "admin..park", ".admin", "admin.", "admin_-park", "관리자", "admin@park", "admin+1", "ADMIN"])("rejects %j after normalization rules", (value) => {
    expect(loginIdSchema.safeParse(value).success).toBe(false);
  });

  it("maps a normalized id to a non-delivering internal auth email", () => {
    expect(loginIdToAuthEmail("practitioner.kim", "staff.outfoot.test")).toBe("practitioner.kim@staff.outfoot.test");
    expect(() => loginIdToAuthEmail("Practitioner.Kim", "staff.outfoot.test")).toThrow();
    expect(() => loginIdToAuthEmail("practitioner.kim", "localhost")).toThrow();
    expect(() => loginIdToAuthEmail("practitioner.kim", "Staff.Outfoot.Test")).toThrow();
    expect(authEmailDomainSchema.safeParse("-bad.example").success).toBe(false);
  });

  it("does not echo the rejected login id in mapping errors", () => {
    try {
      loginIdToAuthEmail("secret value", "staff.outfoot.test");
    } catch (error) {
      expect(String(error)).not.toContain("secret value");
    }
  });
});

describe("me response", () => {
  const me = {
    user: { id: "00000000-0000-4000-8000-000000000011", loginId: "practitioner.kim", displayName: "시술자 김", role: "PRACTITIONER", status: "ACTIVE", passwordChangeRequired: false },
    organization: { id: "00000000-0000-4000-8000-000000000001", name: "OUTFOOT 합성 기관" },
  };

  it("accepts an active staff member and organization", () => {
    expect(meResponseSchema.parse(me)).toEqual(me);
  });

  it("never represents an inactive user or an unknown role as a successful /me", () => {
    expect(meResponseSchema.safeParse({ ...me, user: { ...me.user, status: "INACTIVE" } }).success).toBe(false);
    expect(meResponseSchema.safeParse({ ...me, user: { ...me.user, role: "SUPERUSER" } }).success).toBe(false);
  });
});

describe("admin account management (T03 follow-up)", () => {
  it("normalizes the login id in create requests and refuses organization or other undefined fields", () => {
    expect(adminUserCreateRequestSchema.parse({ loginId: "  New.Staff ", displayName: " 신규 ", role: "ADMIN" })).toEqual({ loginId: "new.staff", displayName: "신규", role: "ADMIN" });
    expect(adminUserCreateRequestSchema.safeParse({ loginId: "new.staff", displayName: "x", role: "ADMIN", organizationId: "00000000-0000-4000-8000-000000000001" }).success).toBe(false);
    expect(adminUserCreateRequestSchema.safeParse({ loginId: "new staff", displayName: "x", role: "ADMIN" }).success).toBe(false);
    expect(adminUserCreateRequestSchema.safeParse({ loginId: "new.staff", displayName: "   ", role: "ADMIN" }).success).toBe(false);
    expect(adminUserCreateRequestSchema.safeParse({ loginId: "new.staff", displayName: "x", role: "OWNER" }).success).toBe(false);
  });

  it("changes exactly one of status or role, never to PENDING, always with a version", () => {
    expect(adminUserUpdateRequestSchema.safeParse({ version: 1, status: "INACTIVE" }).success).toBe(true);
    expect(adminUserUpdateRequestSchema.safeParse({ version: 1, role: "ADMIN" }).success).toBe(true);
    expect(adminUserUpdateRequestSchema.safeParse({ version: 1, status: "INACTIVE", role: "ADMIN" }).success).toBe(false);
    expect(adminUserUpdateRequestSchema.safeParse({ version: 1 }).success).toBe(false);
    expect(adminUserUpdateRequestSchema.safeParse({ version: 1, status: "PENDING" }).success).toBe(false);
    expect(adminUserUpdateRequestSchema.safeParse({ status: "INACTIVE" }).success).toBe(false);
    expect(adminPasswordResetRequestSchema.safeParse({ version: 0 }).success).toBe(false);
  });

  it("lists users without internal auth identifiers and exposes provisioning state", () => {
    const user = { id: "00000000-0000-4000-8000-000000000011", loginId: "practitioner.kim", displayName: "시술자 김", role: "PRACTITIONER", status: "PENDING", passwordChangeRequired: true, authSyncRequired: false, version: 1, createdAt: "2026-10-03T00:00:00.000Z" };
    const parsed = adminUserListResponseSchema.parse({ users: [{ ...user, authUserId: "5f0c2a8e-3b1d-4c6e-9a7f-1d2e3f4a5b6c" }] });
    expect(parsed.users[0]).toEqual(user);
    expect(adminUserPaths.passwordReset("a/b")).toBe("/admin/users/a%2Fb/password-reset");
  });

  it("carries field errors and the account management error codes", () => {
    for (const code of ["VALIDATION_ERROR", "VERSION_CONFLICT", "LOGIN_ID_TAKEN", "ACCOUNT_PROVISIONING_INCOMPLETE", "AUTH_ACCOUNT_CONFLICT", "SELF_CHANGE_NOT_ALLOWED", "INVALID_STATE", "PASSWORD_RESET_FAILED", "AUTH_ADMIN_FAILED"]) {
      expect(apiErrorCodeSchema.safeParse(code).success).toBe(true);
    }
    expect(apiErrorResponseSchema.parse({ error: { code: "VALIDATION_ERROR", message: "입력값을 확인해 주세요.", requestId: "r", fieldErrors: { loginId: "형식" } } }).error.fieldErrors).toEqual({ loginId: "형식" });
  });
});

describe("환자 전화번호·입력 규칙(T05, 구현 제안 P31·P33)", () => {
  it("normalizes Korean and international numbers and refuses partial numbers", () => {
    for (const [raw, expected] of [
      ["01012345678", "01012345678"], ["+1 415 555 0100", "+14155550100"], ["010-1234-5678", "01012345678"], [" 010 1234 5678 ", "01012345678"], ["(010)1234.5678", "01012345678"], ["+82 10-1234-5678", "01012345678"],
      ["+82 (0)10 1234 5678", "01012345678"], ["０１０－１２３４－５６７８", "01012345678"], ["02-123-4567", "021234567"], ["02-1234-5678", "0212345678"],
      ["031-123-4567", "0311234567"], ["070-1234-5678", "07012345678"], ["011-123-4567", "0111234567"], ["010-123-4567", "0101234567"],
    ] as const) expect(normalizePatientPhone(raw), raw).toBe(expected);
    for (const raw of ["5678", "1588-1234", "010-123-456", "010-1234-56789", "+0 415 555 0100", "010-1234-5678 내선", "", "02-12-3456"]) {
      expect(normalizePatientPhone(raw), raw).toBeNull();
    }
    expect(looksLikePhone("0002")).toBe(true);
    expect(looksLikePhone("합성 환자")).toBe(false);
    expect(looksLikePhone("   ")).toBe(false);
  });

  it("formats and masks without revealing the middle digits' length", () => {
    expect(formatPatientPhone("01012345678")).toBe("010-1234-5678");
    expect(formatPatientPhone("+14155550100")).toBe("+14155550100");
    expect(maskPatientPhone("+14155550100")).toBe("+****-0100");
    expect(formatPatientPhone("021234567")).toBe("02-123-4567");
    expect(maskPatientPhone("0212345678")).toBe("02-****-5678");
    expect(maskPatientPhone("0111234567")).toBe("011-****-4567");
  });

  it("keeps organization and unknown fields out of patient bodies, and allows only one age input", () => {
    const body = { name: " 합성 ", phone: "010-1234-5678" };
    expect(patientCreateRequestSchema.parse(body)).toEqual({ name: "합성", phone: "01012345678", sex: null, birthYear: null, ageAtRegistration: null, acknowledgedDuplicateIds: [] });
    expect(patientCreateRequestSchema.safeParse({ ...body, organizationId: "00000000-0000-4000-8000-000000000001" }).success).toBe(false);
    expect(patientCreateRequestSchema.safeParse({ ...body, birthYear: 1980, ageAtRegistration: 45 }).success).toBe(false);
    expect(patientCreateRequestSchema.safeParse({ ...body, sex: "OTHER" }).success).toBe(false);
    expect(patientCreateRequestSchema.safeParse({ ...body, sex: "UNDISCLOSED", ageAtRegistration: 45 }).success).toBe(true);
    expect(patientUpdateRequestSchema.safeParse({ version: 1, ...body }).success).toBe(false);
    expect(patientUpdateRequestSchema.safeParse({ version: 1, ...body, sex: null, birthYear: null, ageAtRegistration: null }).success).toBe(true);
    expect(patientSearchRequestSchema.safeParse({ query: "합성", q: "x" }).success).toBe(false);
  });

  it("limits acknowledgements to the displayable candidate count and carries the full candidate total (review fix)", () => {
    const ids = (n: number) => Array.from({ length: n }, (_, index) => `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`);
    expect(patientDuplicateCandidateLimit).toBe(50);
    expect(patientCreateRequestSchema.safeParse({ name: "합성", phone: "010-1234-5678", acknowledgedDuplicateIds: ids(50) }).success).toBe(true);
    expect(patientCreateRequestSchema.safeParse({ name: "합성", phone: "010-1234-5678", acknowledgedDuplicateIds: ids(51) }).success).toBe(false);
    const parsed = apiErrorResponseSchema.parse({ error: { code: "PATIENT_DUPLICATE_CANDIDATES", message: "m", requestId: "r", duplicateCandidates: [], duplicateCandidateTotal: 51 } });
    expect(parsed.error.duplicateCandidateTotal).toBe(51);
  });

  it("carries duplicate candidates in the error envelope with masked phones only", () => {
    const parsed = apiErrorResponseSchema.parse({ error: { code: "PATIENT_DUPLICATE_CANDIDATES", message: "m", requestId: "r", duplicateCandidates: [{
      id: "00000000-0000-4000-8000-0000000000a1", name: "합성", phone: { status: "AVAILABLE", masked: "010-****-5678" }, sex: null, birthYear: null,
      ageAtRegistration: null, createdAt: "2026-10-01T00:00:00.000Z", lastConsultationAt: null, consultationCount: 0, lastPractitionerName: null,
    }] } });
    expect(parsed.error.duplicateCandidates).toHaveLength(1);
    expect(patientPhoneSummarySchema.safeParse({ status: "AVAILABLE", masked: "010-****-5678", number: "010-1234-5678" }).data).toEqual({ status: "AVAILABLE", masked: "010-****-5678" });
  });
});

describe("consultation contracts (T06)", () => {
  const uuid = "00000000-0000-4000-8000-000000000101";

  it("keeps organization, role and status out of intake bodies and needs the seen round and a request key", () => {
    expect(consultationCreateRequestSchema.safeParse({ expectedSequence: 2, requestKey: uuid }).success).toBe(true);
    expect(consultationCreateRequestSchema.safeParse({ expectedSequence: 2 }).success).toBe(false);
    expect(consultationCreateRequestSchema.safeParse({ expectedSequence: 0, requestKey: uuid }).success).toBe(false);
    expect(consultationCreateRequestSchema.safeParse({ expectedSequence: 2, requestKey: uuid, organizationId: uuid }).success).toBe(false);
    expect(consultationCreateRequestSchema.safeParse({ expectedSequence: 2, requestKey: uuid, status: "FINALIZED" }).success).toBe(false);
    expect(consultationUpdateRequestSchema.safeParse({ version: 1, practitionerId: uuid }).success).toBe(true);
    expect(consultationUpdateRequestSchema.safeParse({ version: 1, practitionerId: uuid, status: "IN_VISIT" }).success).toBe(false);
    expect(consultationSearchRequestSchema.safeParse({ status: "OPEN", assignee: "MINE" }).success).toBe(true);
    expect(consultationSearchRequestSchema.safeParse({ status: "DONE" }).success).toBe(false);
    expect(consultationSearchRequestSchema.safeParse({ assignee: "SOMEONE" }).success).toBe(false);
    expect(questionnaireLinkIssueRequestSchema.safeParse({ expectedOpenLinkId: null }).success).toBe(true);
    expect(questionnaireLinkIssueRequestSchema.safeParse({}).success).toBe(false);
  });

  it("puts the questionnaire token only in the URL fragment and never in link summaries", () => {
    const token = "A".repeat(43);
    expect(questionnaireTokenPattern.test(token)).toBe(true);
    expect(questionnaireLinkPath(token)).toBe(`/q#${token}`);
    expect(() => questionnaireLinkPath("short")).toThrow();
    expect(questionnaireLinkTtlMonths).toBe(1);
    const summary = questionnaireLinkSummarySchema.parse({
      id: uuid, state: "ACTIVE", issuedAt: "2026-10-06T00:00:00.000Z", expiresAt: "2026-10-09T00:00:00.000Z", revokedAt: null, revokeReason: null,
      submittedAt: null, issuedBy: { id: uuid, displayName: "합성" }, token, tokenHash: "x",
    });
    expect(Object.keys(summary)).not.toContain("token");
    expect(Object.keys(summary)).not.toContain("tokenHash");
    expect(consultationPaths.revokeQuestionnaireLink(uuid, uuid)).toBe(`/consultations/${uuid}/questionnaire-links/${uuid}/revoke`);
    expect(consultationPaths.create("a/b")).toBe("/patients/a%2Fb/consultations");
    expect(apiErrorCodeSchema.options).toEqual(expect.arrayContaining(["SEQUENCE_CONFLICT", "REQUEST_KEY_REUSED"]));
  });

  it("keeps public questionnaire tokens in the JSON body only and omits patient identifiers (T07)", () => {
    const token = "A".repeat(43);
    for (const path of Object.values(publicQuestionnairePaths)) {
      expect(path.startsWith("/public/")).toBe(true);
      expect(path).not.toContain(":");
    }
    expect(publicQuestionnaireOpenRequestSchema.safeParse({ token }).success).toBe(true);
    expect(publicQuestionnaireOpenRequestSchema.safeParse({ token, consultationId: uuid }).success).toBe(false);
    expect(publicQuestionnaireOpenRequestSchema.safeParse({ token: "short" }).success).toBe(false);
    const opened = publicQuestionnaireOpenResponseSchema.parse({ state: "OPEN", definitionVersion: "v1", expiresAt: "2026-10-10T00:00:00.000Z", submittedAt: null, revokeReason: null, patient: { name: "합성" } });
    expect(Object.keys(opened).sort()).toEqual(["definitionVersion", "expiresAt", "revokeReason", "state", "submittedAt"]);
    const prefilled = { ...opened, initialAnswers: { C02: "이전 답변" } };
    expect(publicQuestionnaireOpenResponseSchema.safeParse(prefilled).success).toBe(true);
    for (const state of ["CLOSED", "EXPIRED", "REVOKED", "SUBMITTED"]) {
      expect(publicQuestionnaireOpenResponseSchema.safeParse({ ...prefilled, state }).success).toBe(false);
    }
    expect(publicQuestionnaireOpenResponseSchema.safeParse({ ...prefilled, revision: { version: 1, answers: {} } }).success).toBe(false);
    const body = { token, submissionKey: uuid, definitionVersion: "v1", answers: { C01: ["NAIL"] } };
    expect(publicQuestionnaireSubmitRequestSchema.safeParse(body).success).toBe(true);
    expect(publicQuestionnaireSubmitRequestSchema.safeParse({ ...body, submissionKey: "x" }).success).toBe(false);
    expect(publicQuestionnaireSubmitRequestSchema.safeParse({ ...body, organizationId: uuid }).success).toBe(false);
    expect(publicQuestionnaireSubmitResponseSchema.parse({ submittedAt: "2026-10-07T00:00:00.000Z", created: false }).created).toBe(false);
    expect(publicQuestionnaireSubmitMaxBytes).toBeGreaterThan(16 * 1024);
    expect(apiErrorCodeSchema.options).toEqual(expect.arrayContaining([
      "QUESTIONNAIRE_EXPIRED", "QUESTIONNAIRE_REVOKED", "QUESTIONNAIRE_CLOSED", "QUESTIONNAIRE_ALREADY_SUBMITTED", "QUESTIONNAIRE_VERSION_MISMATCH",
      "QUESTIONNAIRE_CONCERN_CONFLICT",
    ]));
  });
});
