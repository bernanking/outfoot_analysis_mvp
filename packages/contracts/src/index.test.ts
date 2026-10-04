import { describe, expect, it } from "vitest";

import {
  adminPasswordResetRequestSchema, adminUserCreateRequestSchema, adminUserListResponseSchema, adminUserPaths, adminUserUpdateRequestSchema,
  apiErrorCodeSchema, apiErrorResponseSchema, authEmailDomainSchema, concernTypeSchema, consultationStatusSchema, healthResponseSchema,
  loginIdSchema, loginIdToAuthEmail, meResponseSchema, normalizeLoginId,
} from "./index";

describe("shared contracts", () => {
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
