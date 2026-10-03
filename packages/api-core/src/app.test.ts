import { describe, expect, it } from "vitest";
import { apiErrorResponseSchema, dataEnvelope, healthResponseSchema, meResponseSchema } from "@outfoot/contracts";
import { apiRoutes, createApiHandler, type ApiDeps, type ApiLogEntry, type ApiRoute } from "./app.ts";
import { ConfigError, loadServerConfig } from "./config.ts";
import { createStaffAuthenticator } from "./modules/auth/staffAuthenticator.ts";
import type { StaffAuthenticator, StaffRecord } from "./ports.ts";

const env = (values: Record<string, string | undefined>) => (name: string) => values[name];
const validEnv = { APP_ENV: "local", AI_MODE: "mock", ALLOWED_ORIGINS: "http://127.0.0.1:5173, https://outfoot.example" };

function setup(values: Record<string, string | undefined> = validEnv, extra: Partial<ApiDeps> = {}) {
  const logs: ApiLogEntry[] = [];
  const handler = createApiHandler({ runtime: "test", readEnv: env(values), log: (entry) => logs.push(entry), newRequestId: () => "req-test", ...extra });
  return { handler, logs };
}

describe("server config", () => {
  it("names missing and invalid variables without echoing their values", () => {
    expect(() => loadServerConfig(env({}))).toThrow(ConfigError);
    try {
      loadServerConfig(env({ APP_ENV: "local", AI_MODE: "openai", ALLOWED_ORIGINS: "secret-like-value-not-origin" }));
    } catch (error) {
      const configError = error as ConfigError;
      expect(configError.missing).toEqual([]);
      expect(configError.invalid.sort()).toEqual(["AI_MODE", "ALLOWED_ORIGINS"]);
      expect(configError.message).not.toContain("secret-like-value-not-origin");
    }
    try {
      loadServerConfig(env({ AI_MODE: "mock" }));
    } catch (error) {
      expect((error as ConfigError).missing).toEqual(["APP_ENV", "ALLOWED_ORIGINS"]);
    }
  });

  it("refuses wildcard or path origins and real AI modes", () => {
    expect(() => loadServerConfig(env({ ...validEnv, ALLOWED_ORIGINS: "*" }))).toThrow(ConfigError);
    expect(() => loadServerConfig(env({ ...validEnv, ALLOWED_ORIGINS: "https://outfoot.example/app" }))).toThrow(ConfigError);
    expect(() => loadServerConfig(env({ ...validEnv, AI_MODE: "live" }))).toThrow(ConfigError);
    expect(loadServerConfig(env(validEnv)).allowedOrigins).toEqual(["http://127.0.0.1:5173", "https://outfoot.example"]);
  });
});

describe("api handler", () => {
  it("answers health without claiming connected integrations", async () => {
    const { handler } = setup();
    for (const path of ["/api/v1/health", "/functions/v1/api/v1/health"]) {
      const response = await handler(new Request(`http://localhost${path}`));
      expect(response.status).toBe(200);
      expect(response.headers.get("cache-control")).toBe("no-store");
      const body = dataEnvelope(healthResponseSchema).parse(await response.json());
      expect(body.data.integrations).toEqual({ database: "NOT_CONNECTED", auth: "NOT_CONNECTED", storage: "NOT_CONNECTED", ai: "mock" });
    }
  });

  it("returns a clear configuration error on every request when variables are missing", async () => {
    const { handler, logs } = setup({ APP_ENV: "local" });
    const response = await handler(new Request("http://localhost/api/v1/health"));
    expect(response.status).toBe(500);
    const body = apiErrorResponseSchema.parse(await response.json());
    expect(body.error.code).toBe("CONFIG_INVALID");
    expect(JSON.stringify(body)).not.toContain("AI_MODE");
    expect(logs[0].detail).toContain("AI_MODE");
    expect(logs[0].detail).toContain("ALLOWED_ORIGINS");
  });

  it("uses the error envelope for unknown paths and wrong methods", async () => {
    const { handler } = setup();
    const missing = await handler(new Request("http://localhost/api/v1/unknown"));
    expect(missing.status).toBe(404);
    expect(apiErrorResponseSchema.parse(await missing.json()).error).toMatchObject({ code: "NOT_FOUND", requestId: "req-test" });
    const wrongMethod = await handler(new Request("http://localhost/api/v1/health", { method: "POST" }));
    expect(wrongMethod.status).toBe(405);
    expect(wrongMethod.headers.get("allow")).toBe("GET");
  });

  it("allows only configured browser origins", async () => {
    const { handler } = setup();
    const allowed = await handler(new Request("http://localhost/api/v1/health", { headers: { origin: "http://127.0.0.1:5173" } }));
    expect(allowed.headers.get("access-control-allow-origin")).toBe("http://127.0.0.1:5173");
    const preflight = await handler(new Request("http://localhost/api/v1/health", { method: "OPTIONS", headers: { origin: "https://outfoot.example" } }));
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get("access-control-allow-headers")).toContain("authorization");
    const denied = await handler(new Request("http://localhost/api/v1/health", { headers: { origin: "https://evil.example" } }));
    expect(denied.status).toBe(403);
    expect(denied.headers.get("access-control-allow-origin")).toBeNull();
  });

  it("lets an allowed origin read CONFIG_INVALID when only other settings are broken", async () => {
    const { handler, logs } = setup({ APP_ENV: "local", ALLOWED_ORIGINS: validEnv.ALLOWED_ORIGINS });
    const preflight = await handler(new Request("http://localhost/api/v1/health", { method: "OPTIONS", headers: { origin: "http://127.0.0.1:5173" } }));
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get("access-control-allow-origin")).toBe("http://127.0.0.1:5173");
    const response = await handler(new Request("http://localhost/api/v1/health", { headers: { origin: "http://127.0.0.1:5173" } }));
    expect(response.status).toBe(500);
    expect(response.headers.get("access-control-allow-origin")).toBe("http://127.0.0.1:5173");
    expect(response.headers.get("vary")).toBe("Origin");
    expect(apiErrorResponseSchema.parse(await response.json()).error.code).toBe("CONFIG_INVALID");
    expect(logs.at(-1)?.detail).toContain("AI_MODE");
    // 허용되지 않은 출처는 설정 오류 중에도 차단하고 Origin을 되돌려 주지 않습니다.
    const denied = await handler(new Request("http://localhost/api/v1/health", { headers: { origin: "https://evil.example" } }));
    expect(denied.status).toBe(403);
    expect(denied.headers.get("access-control-allow-origin")).toBeNull();
    const deniedPreflight = await handler(new Request("http://localhost/api/v1/health", { method: "OPTIONS", headers: { origin: "https://evil.example" } }));
    expect(deniedPreflight.status).toBe(403);
    expect(deniedPreflight.headers.get("access-control-allow-origin")).toBeNull();
  });

  it("adds no CORS headers when the origin list itself is missing or invalid", async () => {
    for (const values of [{ ...validEnv, ALLOWED_ORIGINS: undefined }, { ...validEnv, ALLOWED_ORIGINS: "*" }, { ...validEnv, ALLOWED_ORIGINS: "https://a.example/path" }]) {
      const { handler } = setup(values);
      for (const method of ["GET", "OPTIONS"]) {
        const response = await handler(new Request("http://localhost/api/v1/health", { method, headers: { origin: "http://127.0.0.1:5173" } }));
        expect(response.status).toBe(500);
        expect(response.headers.get("access-control-allow-origin")).toBeNull();
        expect(await response.text()).not.toContain("https://a.example/path");
      }
    }
  });

  it("logs route names, never the raw path that may carry a questionnaire token", async () => {
    const { handler, logs } = setup();
    await handler(new Request("http://localhost/api/v1/public/questionnaires/raw-token-should-not-be-logged"));
    expect(logs).toHaveLength(1);
    expect(JSON.stringify(logs)).not.toContain("raw-token-should-not-be-logged");
    expect(logs[0]).toMatchObject({ route: "unmatched", status: 404 });
  });
});

// 직원 인증을 실제 규칙(createStaffAuthenticator)으로 두고 토큰 검증·DB 조회만 가짜로 바꿉니다. 토큰 문자열마다 인증 사용자 ID를 정합니다.
const token = "header.payload.signature-of-kim";
const kimAuthId = "5f0c2a8e-3b1d-4c6e-9a7f-1d2e3f4a5b6c";
const kim: StaffRecord = {
  appUserId: "00000000-0000-4000-8000-000000000011", authUserId: kimAuthId, organizationId: "00000000-0000-4000-8000-000000000001",
  organizationName: "OUTFOOT 합성 기관", organizationStatus: "ACTIVE", loginId: "practitioner.kim", displayName: "시술자 김",
  role: "PRACTITIONER", status: "ACTIVE", passwordChangeRequired: false,
};
function staffAuth(records: Map<string, StaffRecord>) {
  return createStaffAuthenticator({
    verifier: { verify: async (value) => value === token ? { ok: true, authUserId: kimAuthId } : { ok: false, detail: "ERR_JWS_SIGNATURE_VERIFICATION_FAILED" } },
    directory: { findByAuthUserId: async (id) => records.get(id) ?? null },
  });
}
const bearer = (value = token) => ({ authorization: `Bearer ${value}` });
const staffRoutes = Object.entries(apiRoutes).filter(([, route]) => route.access !== "public");

describe("route access (verify_jwt = false)", () => {
  it("declares an access mode on every route and keeps the public list explicit", () => {
    for (const route of Object.values(apiRoutes)) expect(["public", "staff"]).toContain(route.access);
    // 공개 경로를 추가하려면 이 목록을 함께 바꿔야 합니다(업무 데이터를 다루는 경로는 공개로 두지 않음).
    expect(Object.values(apiRoutes).filter((route) => route.access === "public").map((route) => route.name)).toEqual(["health"]);
    expect(staffRoutes.map(([, route]) => route.name)).toContain("me");
  });

  it("rejects every staff route without a valid token before running its handler", async () => {
    let handled = 0;
    const routes = Object.fromEntries(Object.entries(apiRoutes).map(([path, route]) => [path, { ...route, handle: (context: never) => { handled += 1; return (route.handle as (c: never) => unknown)(context); } } as ApiRoute]));
    const { handler, logs } = setup(validEnv, { staffAuthenticator: staffAuth(new Map([[kimAuthId, kim]])), routes });
    for (const [path, route] of staffRoutes) {
      for (const headers of [{}, { authorization: "Basic abc" }, bearer("forged.token.value")]) {
        const response = await handler(new Request(`http://localhost/api/v1${path}`, { method: route.method, headers: { origin: "http://127.0.0.1:5173", ...headers } }));
        expect(response.status).toBe(401);
        expect(response.headers.get("www-authenticate")).toBe("Bearer");
        expect(response.headers.get("access-control-allow-origin")).toBe("http://127.0.0.1:5173");
        expect(apiErrorResponseSchema.parse(await response.json()).error.code).toBe("AUTH_INVALID");
      }
    }
    expect(handled).toBe(0);
    expect(JSON.stringify(logs)).not.toContain("forged.token.value");
  });

  it("answers staff routes with CONFIG_INVALID when no authenticator is configured, and health says NOT_CONNECTED", async () => {
    const { handler, logs } = setup();
    const response = await handler(new Request("http://localhost/api/v1/me", { headers: bearer() }));
    expect(response.status).toBe(500);
    expect(apiErrorResponseSchema.parse(await response.json()).error.code).toBe("CONFIG_INVALID");
    expect(logs.at(-1)?.detail).toBe("직원 인증 설정 없음");
  });

  it("reports auth and database as CONFIGURED (not a live check) once an authenticator is wired", async () => {
    const { handler } = setup(validEnv, { staffAuthenticator: staffAuth(new Map()) });
    const body = dataEnvelope(healthResponseSchema).parse(await (await handler(new Request("http://localhost/api/v1/health"))).json());
    expect(body.data.integrations).toEqual({ database: "CONFIGURED", auth: "CONFIGURED", storage: "NOT_CONNECTED", ai: "mock" });
  });

  it("returns 500, not 401, when token keys or the business DB cannot be reached", async () => {
    const broken: StaffAuthenticator = { authenticate: async () => { throw new TypeError("fetch failed"); } };
    const { handler, logs } = setup(validEnv, { staffAuthenticator: broken });
    const response = await handler(new Request("http://localhost/api/v1/me", { headers: bearer() }));
    expect(response.status).toBe(500);
    expect(apiErrorResponseSchema.parse(await response.json()).error.code).toBe("INTERNAL_ERROR");
    expect(logs.at(-1)?.detail).toBe("auth:TypeError");
  });
});

describe("GET /me", () => {
  it("returns only the caller and their organization from the business DB", async () => {
    const { handler, logs } = setup(validEnv, { staffAuthenticator: staffAuth(new Map([[kimAuthId, kim]])) });
    const response = await handler(new Request("http://localhost/api/v1/me", { headers: bearer() }));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const raw = await response.json();
    expect(raw).toEqual({ data: {
      user: { id: kim.appUserId, loginId: "practitioner.kim", displayName: "시술자 김", role: "PRACTITIONER", status: "ACTIVE", passwordChangeRequired: false },
      organization: { id: kim.organizationId, name: "OUTFOOT 합성 기관" },
    } });
    expect(dataEnvelope(meResponseSchema).safeParse(raw).success).toBe(true);
    expect(JSON.stringify(raw)).not.toContain(kimAuthId);
    expect(JSON.stringify(logs)).not.toContain(token);
  });

  it("reflects role and status changes in the business DB on the next request with the same token", async () => {
    const records = new Map([[kimAuthId, kim]]);
    const { handler, logs } = setup(validEnv, { staffAuthenticator: staffAuth(records) });
    const me = async () => handler(new Request("http://localhost/api/v1/me", { headers: bearer() }));
    expect((await (await me()).json()).data.user.role).toBe("PRACTITIONER");
    records.set(kimAuthId, { ...kim, role: "ADMIN" });
    expect((await (await me()).json()).data.user.role).toBe("ADMIN");
    records.set(kimAuthId, { ...kim, status: "INACTIVE" });
    const disabled = await me();
    expect(disabled.status).toBe(403);
    expect(apiErrorResponseSchema.parse(await disabled.json()).error.code).toBe("ACCOUNT_DISABLED");
    expect(logs.at(-1)?.detail).toBe("auth:USER_INACTIVE");
    records.set(kimAuthId, { ...kim, organizationStatus: "INACTIVE" });
    expect((await me()).status).toBe(403);
    records.delete(kimAuthId);
    const unmapped = await me();
    expect(unmapped.status).toBe(401);
    expect(logs.at(-1)?.detail).toBe("auth:UNMAPPED");
  });
});

describe("role-limited staff routes", () => {
  it("uses the current DB role, so a demoted admin is refused with FORBIDDEN on the same token", async () => {
    const records = new Map<string, StaffRecord>([[kimAuthId, { ...kim, role: "ADMIN" }]]);
    const routes: Record<string, ApiRoute> = {
      ...apiRoutes,
      "/admin-probe": { name: "admin-probe", method: "GET", access: "staff", roles: ["ADMIN"], handle: () => ({ status: 200, body: { data: { ok: true } } }) },
    };
    const { handler } = setup(validEnv, { staffAuthenticator: staffAuth(records), routes });
    const call = () => handler(new Request("http://localhost/api/v1/admin-probe", { headers: bearer() }));
    expect((await call()).status).toBe(200);
    records.set(kimAuthId, kim);
    const demoted = await call();
    expect(demoted.status).toBe(403);
    expect(apiErrorResponseSchema.parse(await demoted.json()).error.code).toBe("FORBIDDEN");
    // 시술자에게 허용된 경로(/me)는 같은 토큰으로 계속 쓸 수 있습니다.
    expect((await handler(new Request("http://localhost/api/v1/me", { headers: bearer() }))).status).toBe(200);
  });
});
