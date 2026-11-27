import { describe, expect, it } from "vitest";
import { apiErrorResponseSchema, dataEnvelope, healthResponseSchema, meResponseSchema } from "@outfoot/contracts";
import { apiRoutes, createApiHandler, matchRoutePath, type ApiDeps, type ApiLogEntry, type ApiRoute } from "./app.ts";
import { ConfigError, loadServerConfig } from "./config.ts";
import { RouteError } from "./errors.ts";
import type { AccountAdmin } from "./modules/admin/accounts.ts";
import type { ConsultationService } from "./modules/consultations/consultations.ts";
import type { PatientService } from "./modules/patients/patients.ts";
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
  it("reports a DB observation separately from configuration and business readiness", async () => {
    const checkHealth = async () => ({ database: { state: "CONNECTED" as const, checkedAt: "2026-10-16T00:00:00.000Z" }, auth: "NOT_CONNECTED" as const, storage: "NOT_CONNECTED" as const, businessReady: false });
    const { handler } = setup(validEnv, { checkHealth });
    const response = await handler(new Request("http://localhost/api/v1/health"));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.data.runtimeChecks).toEqual(await checkHealth());
    expect(body.data.integrations.database).toBe("CONFIGURED");
    expect(body.data.integrations.auth).toBe("NOT_CONNECTED");
    expect((await handler(new Request("http://localhost/api/v1/me"))).status).toBe(500);
  });
  it("permits the requested method for every registered route in CORS preflights, including PUT slots", async () => {
    const { handler } = setup();
    expect(apiRoutes.some(route => route.name === "media.slot" && route.method === "PUT")).toBe(true);
    for (const route of apiRoutes) {
      const response = await handler(new Request(`http://localhost/api/v1${route.path}`, {
        method: "OPTIONS", headers: { origin: "https://outfoot.example", "access-control-request-method": route.method, "access-control-request-headers": "authorization,content-type" },
      }));
      expect(response.status).toBe(204);
      expect(response.headers.get("access-control-allow-origin")).toBe("https://outfoot.example");
      expect(response.headers.get("access-control-allow-methods")?.split(",").map(method => method.trim())).toContain(route.method);
    }
  });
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
const staffRoutes = apiRoutes.filter((route) => route.access === "staff");
const questionnaireRoutes = apiRoutes.filter((route) => route.access === "questionnaire");
const adminRoutes = apiRoutes.filter((route) => route.path.startsWith("/admin"));
// 경로 패턴의 :이름 부분을 합성 UUID로 채운 실제 요청 경로
const samplePath = (route: ApiRoute) => route.path.replace(/:[^/]+/g, "00000000-0000-4000-8000-0000000000ff");
const countingRoutes = () => {
  const counter = { handled: 0 };
  const routes = apiRoutes.map((route) => ({ ...route, handle: (context: never) => { counter.handled += 1; return (route.handle as (c: never) => unknown)(context); } }) as ApiRoute);
  return { counter, routes };
};
const jsonRequest = (route: ApiRoute, headers: Record<string, string>, body: unknown = { version: 1 }) => new Request(`http://localhost/api/v1${samplePath(route)}`, {
  method: route.method,
  headers: { origin: "http://127.0.0.1:5173", ...headers, ...(route.method === "GET" || route.method === "DELETE" ? {} : { "content-type": "application/json" }) },
  body: route.method === "GET" || route.method === "DELETE" ? undefined : JSON.stringify(body),
});

describe("route access (verify_jwt = false)", () => {
  it("declares an access mode on every route and keeps the public list explicit", () => {
    for (const route of apiRoutes) expect(["public", "staff", "questionnaire", "internal"]).toContain(route.access);
    expect(apiRoutes.filter(route => route.access === "internal").map(route => `${route.method} ${route.path}`)).toEqual(["POST /internal/ai-jobs/run", "POST /internal/footprint-jobs/run"]);
    // 공개 경로를 추가하려면 이 목록을 함께 바꿔야 합니다(업무 데이터를 다루는 경로는 공개로 두지 않음).
    expect(apiRoutes.filter((route) => route.access === "public").map((route) => route.name)).toEqual(["health"]);
    // 공개 질문지 경로(T07)도 목록을 고정합니다. 모두 /public 아래 POST이고 경로에 토큰 등 변수 부분이 없습니다(토큰은 본문).
    expect(questionnaireRoutes.map((route) => `${route.method} ${route.path}`).sort()).toEqual(["POST /public/questionnaire/open", "POST /public/questionnaire/submit", "POST /public/questionnaire/media/list", "POST /public/questionnaire/media/upload-request", "POST /public/questionnaire/media/complete", "POST /public/questionnaire/media/remove", "POST /public/questionnaire/media/download"].sort());
    for (const route of apiRoutes) expect(route.path.startsWith("/public/")).toBe(route.access === "questionnaire");
    expect(staffRoutes.map((route) => route.name)).toContain("me");
    // 같은 경로·방식이 두 번 등록되지 않음
    expect(new Set(apiRoutes.map((route) => `${route.method} ${route.path}`)).size).toBe(apiRoutes.length);
  });

  it("internal execution rejects absent or failed dedicated authentication and never uses staff auth", async () => {
    let runs = 0, staffCalls = 0;
    const request = () => new Request("http://localhost/api/v1/internal/footprint-jobs/run", { method: "POST", headers: { authorization: "Bearer synthetic-staff" } });
    const extra: Partial<ApiDeps> = { runFootprintJobs: async () => { runs++; return { processed: 1 }; }, staffAuthenticator: { authenticate: async () => { staffCalls++; throw new Error("not used"); } } };
    expect((await setup(validEnv, extra).handler(request())).status).toBe(403);
    expect((await setup(validEnv, { ...extra, authenticateInternal: async () => false }).handler(request())).status).toBe(403);
    expect(runs).toBe(0); expect(staffCalls).toBe(0);
    expect((await setup(validEnv, { ...extra, authenticateInternal: async () => true }).handler(request())).status).toBe(200);
    expect(runs).toBe(1);
  });

  it("runs questionnaire routes without staff authentication: the Authorization header is never read and gives no staff access", async () => {
    let authenticated = 0;
    const spyAuth: StaffAuthenticator = { authenticate: async () => { authenticated += 1; return { ok: false, code: "AUTH_INVALID", reason: "missing" } as never; } };
    const { handler } = setup(validEnv, { staffAuthenticator: spyAuth });
    for (const route of questionnaireRoutes) {
      const response = await handler(jsonRequest(route, bearer(), { token: "A".repeat(43) }));
      // 서비스가 주입되지 않으면 설정 오류이며, 직원 인증 결과(401)가 아닙니다.
      expect(response.status).toBe(500);
      expect(apiErrorResponseSchema.parse(await response.json()).error.code).toBe("CONFIG_INVALID");
    }
    expect(authenticated).toBe(0);
  });

  it("limits every /admin route to staff with the current ADMIN role", () => {
    expect(adminRoutes.map((route) => `${route.method} ${route.path}`).sort()).toEqual([
      "DELETE /admin/users/:userId/provisioning", "GET /admin/users", "GET /admin/attention", "PATCH /admin/users/:userId", "POST /admin/users",
      "POST /admin/users/:userId/password-reset", "POST /admin/users/:userId/provisioning",
      "GET /admin/recent-logins", "POST /admin/records/audit/search", "POST /admin/records/consultations/search", "POST /admin/records/consultations/:id/history",
    ].sort());
    const deletion = apiRoutes.find(route => route.name === "adminRecords.delete");
    expect(deletion?.access).toBe("staff");
    expect(deletion?.access === "staff" ? deletion.roles : []).toBeUndefined();
    for (const route of adminRoutes) {
      expect(route.access).toBe("staff");
      expect(route.access === "staff" ? route.roles : undefined).toEqual(["ADMIN"]);
    }
  });

  it("rejects every staff route without a valid token before running its handler", async () => {
    const { counter, routes } = countingRoutes();
    const { handler, logs } = setup(validEnv, { staffAuthenticator: staffAuth(new Map([[kimAuthId, kim]])), routes });
    for (const route of staffRoutes) {
      for (const headers of [{}, { authorization: "Basic abc" }, bearer("forged.token.value")]) {
        const response = await handler(jsonRequest(route, headers));
        expect(response.status).toBe(401);
        expect(response.headers.get("www-authenticate")).toBe("Bearer");
        expect(response.headers.get("access-control-allow-origin")).toBe("http://127.0.0.1:5173");
        expect(apiErrorResponseSchema.parse(await response.json()).error.code).toBe("AUTH_INVALID");
      }
    }
    expect(counter.handled).toBe(0);
    expect(JSON.stringify(logs)).not.toContain("forged.token.value");
  });

  it("refuses practitioners, inactive or pending users and inactive organizations on every admin route before its handler", async () => {
    const records = new Map<string, StaffRecord>();
    const { counter, routes } = countingRoutes();
    const { handler, logs } = setup(validEnv, { staffAuthenticator: staffAuth(records), routes });
    const cases: Array<[StaffRecord, number, string, string]> = [
      [kim, 403, "FORBIDDEN", "role:PRACTITIONER"],
      [{ ...kim, role: "ADMIN", status: "INACTIVE" }, 403, "ACCOUNT_DISABLED", "auth:USER_INACTIVE"],
      [{ ...kim, role: "ADMIN", status: "PENDING" }, 403, "ACCOUNT_DISABLED", "auth:USER_PENDING"],
      [{ ...kim, role: "ADMIN", organizationStatus: "INACTIVE" }, 403, "ACCOUNT_DISABLED", "auth:ORGANIZATION_INACTIVE"],
    ];
    for (const [record, status, code, detail] of cases) {
      records.set(kimAuthId, record);
      for (const route of adminRoutes) {
        // 요청 본문의 기관 ID·역할은 권한 근거가 아님: 본문에 ADMIN·다른 기관을 넣어도 업무 DB 현재 값으로 거부
        const response = await handler(jsonRequest(route, bearer(), { version: 1, role: "ADMIN", organizationId: "00000000-0000-4000-8000-0000000003f1" }));
        expect(response.status).toBe(status);
        expect(apiErrorResponseSchema.parse(await response.json()).error.code).toBe(code);
        expect(logs.at(-1)?.detail).toBe(detail);
      }
    }
    expect(counter.handled).toBe(0);
  });

  it("answers admin routes with CONFIG_INVALID only after authentication when account management is not configured", async () => {
    const { handler, logs } = setup(validEnv, { staffAuthenticator: staffAuth(new Map([[kimAuthId, { ...kim, role: "ADMIN" }]])) });
    for (const route of adminRoutes) {
      const response = await handler(jsonRequest(route, bearer()));
      expect(response.status).toBe(500);
      expect(apiErrorResponseSchema.parse(await response.json()).error.code).toBe("CONFIG_INVALID");
      const detail = route.name === "admin.attention" ? "admin_attention:not_configured" : route.name.startsWith("adminRecords.") ? "기록관리 설정 없음" : "계정관리 설정 없음";
      expect(logs.at(-1)).toMatchObject({ route: route.name, detail });
    }
    expect((await handler(jsonRequest(adminRoutes[0], {}))).status).toBe(401);
  });

  it("matches path parameters, answers unknown sub-paths with 404 and lists allowed methods on 405", async () => {
    expect(matchRoutePath("/admin/users/:userId", "/admin/users/abc")).toEqual({ userId: "abc" });
    expect(matchRoutePath("/admin/users/:userId", "/admin/users/")).toBeNull();
    expect(matchRoutePath("/admin/users/:userId", "/admin/users/a/b")).toBeNull();
    expect(matchRoutePath("/admin/users/:userId", "/admin/users/%E0%A4%A")).toBeNull();
    const { handler } = setup(validEnv, { staffAuthenticator: staffAuth(new Map([[kimAuthId, kim]])) });
    expect((await handler(new Request("http://localhost/api/v1/admin/users/x/unknown", { headers: bearer() }))).status).toBe(404);
    const wrong = await handler(new Request("http://localhost/api/v1/admin/users", { method: "PUT", headers: bearer() }));
    expect(wrong.status).toBe(405);
    expect(wrong.headers.get("allow")).toBe("GET, POST");
  });

  it("validates JSON bodies (type, size, syntax) after authentication without echoing them", async () => {
    let received: unknown = null;
    const accountAdmin = { create: async (_principal: unknown, body: unknown) => { received = body; throw new Error("stop"); } } as unknown as AccountAdmin;
    const { handler, logs } = setup(validEnv, { staffAuthenticator: staffAuth(new Map([[kimAuthId, { ...kim, role: "ADMIN" }]])), accountAdmin });
    const post = (body: string, type = "application/json") => handler(new Request("http://localhost/api/v1/admin/users", { method: "POST", headers: { ...bearer(), "content-type": type }, body }));
    for (const [send, detail] of [
      [() => post('{"loginId":"secret-like-input"', "application/json"), "body:invalid_json"],
      [() => post('{"loginId":"a"}', "text/plain"), "body:content_type"],
      [() => post(JSON.stringify({ loginId: "x".repeat(20_000) })), "body:too_large"],
    ] as const) {
      const response = await send();
      expect(response.status).toBe(400);
      const body = apiErrorResponseSchema.parse(await response.json());
      expect(body.error.code).toBe("VALIDATION_ERROR");
      expect(JSON.stringify(body)).not.toContain("secret-like-input");
      expect(logs.at(-1)?.detail).toBe(detail);
    }
    expect(received).toBeNull();
    const handled = await post(JSON.stringify({ loginId: "new.staff" }), "application/json; charset=utf-8");
    expect(handled.status).toBe(500);
    expect(received).toEqual({ loginId: "new.staff" });
    expect(logs.at(-1)?.detail).toBe("handler:Error");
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
    const routes: ApiRoute[] = [
      ...apiRoutes,
      { name: "admin-probe", method: "GET", path: "/admin-probe", access: "staff", roles: ["ADMIN"], handle: () => ({ status: 200, body: { data: { ok: true } } }) },
    ];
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

describe("patient routes (T05)", () => {
  const patientRoutes = apiRoutes.filter((route) => route.name.startsWith("patients."));
  // 처리기 호출만 세는 가짜 환자 서비스. 실제 규칙은 modules/patients/patients.test.ts에서 확인합니다.
  const fakePatients = () => {
    const calls: string[] = [];
    const service = {
      search: async (principal: { organizationId: string; role: string }) => { calls.push(`search:${principal.role}:${principal.organizationId}`); return { data: { mode: "ALL", patients: [], nextCursor: null } }; },
      create: async () => { calls.push("create"); return { patient: {} }; },
      get: async () => { calls.push("get"); return { data: { patient: {} } }; },
      update: async () => { calls.push("update"); return { patient: {}, changed: false }; },
      listConsultations: async () => { calls.push("consultations"); return { consultations: [] }; },
    } as unknown as PatientService;
    return { calls, service };
  };

  it("registers five staff routes open to every active staff role (no ADMIN-only limit)", () => {
    expect(patientRoutes.map((route) => `${route.method} ${route.path}`).sort()).toEqual([
      "GET /patients/:patientId", "GET /patients/:patientId/consultations", "PATCH /patients/:patientId", "POST /patients", "POST /patients/search",
    ]);
    for (const route of patientRoutes) {
      expect(route.access).toBe("staff");
      expect(route.access === "staff" ? route.roles : "public").toBeUndefined();
    }
  });

  it("refuses inactive, pending and inactive-organization callers before the handler, but lets practitioners and admins in", async () => {
    const records = new Map<string, StaffRecord>();
    const { calls, service } = fakePatients();
    const { handler } = setup(validEnv, { staffAuthenticator: staffAuth(records), patientService: service });
    for (const record of [{ ...kim, status: "INACTIVE" as const }, { ...kim, status: "PENDING" as const }, { ...kim, organizationStatus: "INACTIVE" as const }]) {
      records.set(kimAuthId, record);
      for (const route of patientRoutes) {
        const response = await handler(jsonRequest(route, bearer(), { query: "" }));
        expect(response.status).toBe(403);
        expect(apiErrorResponseSchema.parse(await response.json()).error.code).toBe("ACCOUNT_DISABLED");
      }
    }
    expect(calls).toEqual([]);
    for (const role of ["PRACTITIONER", "ADMIN"] as const) {
      records.set(kimAuthId, { ...kim, role });
      const response = await handler(jsonRequest(patientRoutes.find((route) => route.name === "patients.search")!, bearer(), {}));
      expect(response.status).toBe(200);
    }
    expect(calls).toEqual([`search:PRACTITIONER:${kim.organizationId}`, `search:ADMIN:${kim.organizationId}`]);
  });

  it("keeps patient lookup working on the same token right after an admin is demoted, while admin routes are refused (AT-24)", async () => {
    const records = new Map<string, StaffRecord>([[kimAuthId, { ...kim, role: "ADMIN" }]]);
    const { calls, service } = fakePatients();
    const { handler } = setup(validEnv, { staffAuthenticator: staffAuth(records), patientService: service });
    const search = () => handler(new Request("http://localhost/api/v1/patients/search", { method: "POST", headers: { ...bearer(), "content-type": "application/json" }, body: "{}" }));
    const adminList = () => handler(new Request("http://localhost/api/v1/admin/users", { headers: bearer() }));
    expect((await search()).status).toBe(200);
    records.set(kimAuthId, { ...kim, role: "PRACTITIONER" });
    expect((await adminList()).status).toBe(403);
    expect((await search()).status).toBe(200);
    expect(calls).toEqual([`search:ADMIN:${kim.organizationId}`, `search:PRACTITIONER:${kim.organizationId}`]);
  });

  it("answers CONFIG_INVALID after authentication when the patient service is not configured (no plaintext fallback)", async () => {
    const { handler, logs } = setup(validEnv, { staffAuthenticator: staffAuth(new Map([[kimAuthId, kim]])) });
    for (const route of patientRoutes) {
      const response = await handler(jsonRequest(route, bearer(), {}));
      expect(response.status).toBe(500);
      expect(apiErrorResponseSchema.parse(await response.json()).error.code).toBe("CONFIG_INVALID");
      expect(logs.at(-1)).toMatchObject({ route: route.name, detail: "고객 설정 없음" });
    }
  });

  it("sends duplicate candidates in the error envelope and logs only their count", async () => {
    const candidate = {
      id: "00000000-0000-4000-8000-0000000000a1", name: "합성 환자 가", phone: { status: "AVAILABLE", masked: "010-****-5678" }, sex: "FEMALE", birthYear: 1984,
      ageAtRegistration: null, createdAt: "2026-10-01T00:00:00.000Z", lastConsultationAt: null, consultationCount: 0, lastPractitionerName: null,
    };
    const service = { create: async () => { throw new RouteError(409, "PATIENT_DUPLICATE_CANDIDATES", { detail: "duplicate:candidates=1", duplicateCandidates: [candidate as never], duplicateCandidateTotal: 1 }); } } as unknown as PatientService;
    const { handler, logs } = setup(validEnv, { staffAuthenticator: staffAuth(new Map([[kimAuthId, kim]])), patientService: service });
    const response = await handler(new Request("http://localhost/api/v1/patients", { method: "POST", headers: { ...bearer(), "content-type": "application/json" }, body: "{}" }));
    expect(response.status).toBe(409);
    const body = apiErrorResponseSchema.parse(await response.json());
    expect(body.error.duplicateCandidates).toEqual([candidate]);
    expect(body.error.duplicateCandidateTotal).toBe(1);
    expect(logs.at(-1)).toMatchObject({ code: "PATIENT_DUPLICATE_CANDIDATES", detail: "duplicate:candidates=1" });
    expect(JSON.stringify(logs)).not.toContain("합성 환자 가");
  });

  it("does not take the search text from the URL (GET /patients is not a search route)", async () => {
    const { handler } = setup(validEnv, { staffAuthenticator: staffAuth(new Map([[kimAuthId, kim]])), patientService: fakePatients().service });
    const response = await handler(new Request("http://localhost/api/v1/patients?q=%ED%95%A9%EC%84%B1", { headers: bearer() }));
    expect(response.status).toBe(405);
    expect(response.headers.get("allow")).toBe("POST");
  });
});

describe("consultation routes (T06)", () => {
  const consultationRoutes = apiRoutes.filter((route) => route.name.startsWith("consultations."));
  // 처리기 호출만 세는 가짜 상담 서비스. 실제 규칙은 modules/consultations/consultations.test.ts에서 확인합니다.
  const syntheticToken = "SyntheticTokenForLogCheck_0000000000000000";
  const fakeConsultations = () => {
    const calls: string[] = [];
    const service = {
      search: async (principal: { role: string }) => { calls.push(`search:${principal.role}`); return { data: { mode: "ALL", consultations: [], nextCursor: null } }; },
      get: async () => { calls.push("get"); return { data: { consultation: {} } }; },
      create: async () => { calls.push("create"); return { status: 201, data: { consultation: {}, created: true } }; },
      update: async () => { calls.push("update"); return { consultation: {}, changed: true }; },
      issueLink: async (principal: { role: string }) => { calls.push(`issue:${principal.role}`); return { consultation: {}, token: syntheticToken }; },
      recoverLink: async () => { calls.push("recover"); return { token: syntheticToken }; },
      revokeLink: async () => { calls.push("revoke"); return { consultation: {}, changed: true }; },
      listAssignees: async () => { calls.push("assignees"); return { assignees: [] }; },
    } as unknown as ConsultationService;
    return { calls, service };
  };

  it("registers consultation staff routes, with only reassignment limited to ADMIN", () => {
    expect(consultationRoutes.map((route) => `${route.method} ${route.path}`).sort()).toEqual([
      "GET /consultation-assignees", "GET /consultations/:consultationId", "GET /consultations/:consultationId/questionnaire-links/:linkId/token", "PATCH /consultations/:consultationId",
      "POST /consultations/:consultationId/questionnaire-links", "POST /consultations/:consultationId/questionnaire-links/:linkId/revoke",
      "POST /consultations/queue-summary", "POST /consultations/search", "POST /patients/:patientId/consultations",
    ]);
    for (const route of consultationRoutes) {
      expect(route.access).toBe("staff");
      expect(route.access === "staff" ? route.roles ?? null : "public").toEqual(route.method === "PATCH" ? ["ADMIN"] : null);
    }
  });

  it("refuses inactive, pending and inactive-organization callers before every consultation handler", async () => {
    const records = new Map<string, StaffRecord>();
    const { calls, service } = fakeConsultations();
    const { handler } = setup(validEnv, { staffAuthenticator: staffAuth(records), consultationService: service });
    for (const record of [{ ...kim, status: "INACTIVE" as const }, { ...kim, status: "PENDING" as const }, { ...kim, organizationStatus: "INACTIVE" as const }]) {
      records.set(kimAuthId, record);
      for (const route of consultationRoutes) {
        const response = await handler(jsonRequest(route, bearer(), {}));
        expect(response.status).toBe(403);
        expect(apiErrorResponseSchema.parse(await response.json()).error.code).toBe("ACCOUNT_DISABLED");
      }
    }
    expect(calls).toEqual([]);
  });

  it("re-evaluates the DB role on the same token: a demoted admin keeps link management but loses reassignment (AT-24)", async () => {
    const records = new Map<string, StaffRecord>([[kimAuthId, { ...kim, role: "ADMIN" }]]);
    const { calls, service } = fakeConsultations();
    const { handler, logs } = setup(validEnv, { staffAuthenticator: staffAuth(records), consultationService: service });
    const issue = consultationRoutes.find((route) => route.name === "consultations.links.issue")!;
    const reassign = consultationRoutes.find((route) => route.name === "consultations.update")!;
    expect((await handler(jsonRequest(reassign, bearer(), { version: 1, practitionerId: kim.appUserId }))).status).toBe(200);
    records.set(kimAuthId, { ...kim, role: "PRACTITIONER" });
    const refused = await handler(jsonRequest(reassign, bearer(), { version: 1, practitionerId: kim.appUserId }));
    expect(refused.status).toBe(403);
    expect(apiErrorResponseSchema.parse(await refused.json()).error.code).toBe("FORBIDDEN");
    const issued = await handler(jsonRequest(issue, bearer(), { expectedOpenLinkId: null }));
    expect(issued.status).toBe(201);
    expect(issued.headers.get("cache-control")).toBe("no-store");
    expect(await issued.text()).toContain(syntheticToken);
    expect(calls).toEqual(["update", "issue:PRACTITIONER"]);
    // 발급 응답의 원문 토큰은 로그에 남지 않습니다(경로 이름·상태만).
    expect(JSON.stringify(logs)).not.toContain(syntheticToken);
    expect(logs.at(-1)).toMatchObject({ route: "consultations.links.issue", status: 201 });
    const recover = consultationRoutes.find((route) => route.name === "consultations.links.token")!;
    const recovered = await handler(jsonRequest(recover, bearer(), {}));
    expect(recovered.status).toBe(200);
    expect(recovered.headers.get("cache-control")).toBe("no-store");
    expect(await recovered.json()).toEqual({ data: { token: syntheticToken } });
    expect(JSON.stringify(logs)).not.toContain(syntheticToken);
  });

  it("answers CONFIG_INVALID after authentication when the consultation service is not configured, and 404 for non-UUID IDs", async () => {
    const { handler, logs } = setup(validEnv, { staffAuthenticator: staffAuth(new Map([[kimAuthId, { ...kim, role: "ADMIN" }]])) });
    for (const route of consultationRoutes) {
      const response = await handler(jsonRequest(route, bearer(), {}));
      expect(response.status).toBe(500);
      expect(apiErrorResponseSchema.parse(await response.json()).error.code).toBe("CONFIG_INVALID");
      expect(logs.at(-1)).toMatchObject({ route: route.name, detail: "상담 설정 없음" });
    }
    const { handler: configured } = setup(validEnv, { staffAuthenticator: staffAuth(new Map([[kimAuthId, kim]])), consultationService: fakeConsultations().service });
    const response = await configured(new Request("http://localhost/api/v1/consultations/not-a-uuid", { headers: bearer() }));
    expect(response.status).toBe(404);
  });
});
