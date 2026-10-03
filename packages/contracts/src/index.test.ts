import { describe, expect, it } from "vitest";

import {
  apiErrorCodeSchema, authEmailDomainSchema, concernTypeSchema, consultationStatusSchema, healthResponseSchema,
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
