import { describe, expect, it, vi } from "vitest";
import { visitSaveMaxBytes, type ConsultationWorkResponse } from "@outfoot/contracts";
import { apiRoutes, createApiHandler, type ApiLogEntry } from "../../app.ts";
import type { StaffAuthenticator, StaffPrincipal } from "../../ports.ts";
import type { VisitService } from "./visits.ts";

const id = "00000000-0000-4000-8000-000000000002";
const principal: StaffPrincipal = {
  appUserId: "00000000-0000-4000-8000-000000000003", authUserId: "00000000-0000-4000-8000-000000000004",
  organizationId: "00000000-0000-4000-8000-000000000001", organizationName: "합성 기관", role: "PRACTITIONER",
  loginId: "synthetic", displayName: "합성 직원", passwordChangeRequired: false,
};
const auth: StaffAuthenticator = {
  authenticate: async (request) => request.headers.get("authorization")
    ? { ok: true, principal }
    : { ok: false, code: "AUTH_INVALID", reason: "MISSING_TOKEN" },
};
function setup(configured = true) {
  const logs: ApiLogEntry[] = [];
  // 라우팅·본문 한도·로그 검증용 합성 응답입니다. 서비스 업무 계약은 visits.test.ts에서 실제 서비스로 검증합니다.
  const work = { synthetic: true } as unknown as ConsultationWorkResponse;
  const visits: VisitService = { get: vi.fn(async () => work), save: vi.fn(async () => ({ work, changed: false })) };
  const env: Record<string, string> = { APP_ENV: "local", AI_MODE: "mock", ALLOWED_ORIGINS: "http://127.0.0.1:5173" };
  const handler = createApiHandler({
    runtime: "test", readEnv: (name) => env[name], log: (entry) => logs.push(entry), newRequestId: () => "synthetic-request",
    staffAuthenticator: auth, ...(configured ? { visitService: visits } : {}),
  });
  const request = (method: "GET" | "PUT", targetId = id, body?: unknown, authenticated = true) => handler(new Request(`http://localhost/api/v1/consultations/${targetId}/${method === "GET" ? "work" : "visit"}`, {
    method, headers: { ...(authenticated ? { authorization: "Bearer synthetic-access-token" } : {}), "content-type": "application/json" },
    ...(method === "PUT" ? { body: typeof body === "string" ? body : JSON.stringify(body ?? {}) } : {}),
  }));
  return { visits, logs, request };
}

describe("방문 경로 직원 접근과 본문 경계", () => {
  it("registers both endpoints as staff-only and authenticates before dispatch or ID validation", async () => {
    const routes = apiRoutes.filter((route) => route.name.startsWith("visits."));
    expect(routes.map(({ method, access }) => ({ method, access }))).toEqual([{ method: "GET", access: "staff" }, { method: "PUT", access: "staff" }]);
    const { request, visits } = setup();
    for (const method of ["GET", "PUT"] as const) {
      const response = await request(method, "invalid-id", {}, false);
      expect(response.status).toBe(401);
      expect(await response.json()).toMatchObject({ error: { code: "AUTH_INVALID" } });
    }
    expect(visits.get).not.toHaveBeenCalled();
    expect(visits.save).not.toHaveBeenCalled();
  });

  it("returns not found for malformed IDs without calling the service, and config invalid if visits are not connected", async () => {
    const { request, visits } = setup();
    for (const method of ["GET", "PUT"] as const) {
      const invalid = await request(method, "invalid-id");
      expect(invalid.status).toBe(404);
      expect(await invalid.json()).toMatchObject({ error: { code: "NOT_FOUND" } });
    }
    expect(visits.get).not.toHaveBeenCalled();
    expect(visits.save).not.toHaveBeenCalled();
    const missing = await setup(false).request("GET");
    expect(missing.status).toBe(500);
    expect(await missing.json()).toMatchObject({ error: { code: "CONFIG_INVALID" } });
  });

  it("permits a visit body above the common 16KB limit, still rejects the 128KB ceiling, and omits answer/token content from logs", async () => {
    const { request, visits, logs } = setup();
    const body = { syntheticAnswer: `합성 방문 답변 ${"x".repeat(20 * 1024)}` };
    const response = await request("PUT", id, body);
    expect(response.status).toBe(200);
    expect(visits.save).toHaveBeenCalledWith(principal, id, body, "synthetic-request");
    expect(await response.json()).toMatchObject({ data: { changed: false } });
    expect(response.headers.get("cache-control")).toBe("no-store");
    const tooLarge = await request("PUT", id, { syntheticAnswer: "x".repeat(visitSaveMaxBytes) });
    expect(tooLarge.status).toBe(400);
    expect(await tooLarge.json()).toMatchObject({ error: { code: "VALIDATION_ERROR" } });
    expect(visits.save).toHaveBeenCalledTimes(1);
    const logText = JSON.stringify(logs);
    for (const privateText of ["합성 방문 답변", "syntheticAnswer", "synthetic-access-token", id]) expect(logText).not.toContain(privateText);
    expect(logs[0]).toMatchObject({ route: "visits.save", detail: "visit:unchanged" });
  });
});
