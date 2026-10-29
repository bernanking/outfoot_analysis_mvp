import { describe, expect, it, vi } from "vitest";
import { createApiHandler, type ApiDeps, type ApiLogEntry } from "../../app.ts";
import type { StaffPrincipal } from "../../ports.ts";
import { RouteError } from "../../errors.ts";
import { workStepSummarySchema } from "@outfoot/contracts";

const id = "00000000-0000-4000-8000-0000000000ab";
const principal: StaffPrincipal = { authUserId: "auth", appUserId: "user", organizationId: "org", organizationName: "합성 기관", role: "PRACTITIONER", loginId: "synthetic", displayName: "합성 시술자", passwordChangeRequired: false };
const env: Record<string, string> = { APP_ENV: "local", AI_MODE: "mock", ALLOWED_ORIGINS: "http://127.0.0.1:5173" };
function handler(extra: Partial<ApiDeps> = {}) {
  return createApiHandler({ runtime: "test", readEnv: key => env[key], staffAuthenticator: { authenticate: async () => ({ ok: true, principal }) }, ...extra });
}
const request = (target = id, method = "GET") => new Request(`http://localhost/api/v1/consultations/${target}/steps`, { method });
describe("단계 진행 요약 경로", () => {
  it.each([
    ["unconfigured", 503, "workspace:steps_unconfigured"],
    ["unavailable", 503, "workspace:steps_unavailable"],
    ["partial", 200, "workspace:steps_partial"],
  ] as const)("%s는 안전한 내부 분류만 로그에 남기고 응답에는 포함하지 않는다", async (state, status, detail) => {
    const logs: ApiLogEntry[] = [];
    const failing = { list: async () => { throw new Error("SYNTHETIC_PRIVATE_PROVIDER_PAYLOAD"); } };
    const services = state === "unconfigured" ? {} : {
      aiJobService: failing as never,
      ...(state === "partial" ? { footprintJobService: { list: async () => ({ jobs: [] }) } as never } : {}),
    };
    const response = await handler({ ...services, log: entry => logs.push(entry) })(request());
    expect(response.status).toBe(status);
    expect(logs).toHaveLength(1); expect(logs[0]).toMatchObject({ route: "workspace.steps", status, detail });
    const body = await response.text();
    expect(body).not.toContain("workspace:");
    expect(body + JSON.stringify(logs)).not.toContain("SYNTHETIC_PRIVATE_PROVIDER_PAYLOAD");
  });
  it("전체 미구성/일시 실패는 503이며 상담 없음이나 전부 null인 성공으로 가장하지 않는다", async () => {
    const missing = await handler()(request());
    expect(missing.status).toBe(503); expect((await missing.json()).error.code).toBe("CONFIG_INVALID");
    const list = vi.fn(async () => { throw new Error("synthetic private error"); });
    const failed = await handler({ footprintJobService: { list } as never })(request());
    expect(failed.status).toBe(503);
    const body = await failed.text(); expect(body).toContain("INTERNAL_ERROR"); expect(body).not.toContain("synthetic private error");
  });
  it("정규화한 ID와 현재 인증 주체를 기존 조회 서비스에 넘기고 허용 DTO만 반환한다", async () => {
    const list = vi.fn(async () => ({ jobs: [] }));
    const response = await handler({ footprintJobService: { list } as never })(request(id.toUpperCase()));
    expect(response.status).toBe(200); expect(response.headers.get("cache-control")).toBe("no-store");
    expect(list).toHaveBeenCalledWith(principal, id);
    expect(workStepSummarySchema.parse((await response.json()).data)).toEqual({ capture: null, footprint: "NONE", ai: null, result: null });
  });
  it("잘못된 ID와 쓰기 메서드를 조회 전에 거부한다", async () => {
    const list = vi.fn(); const run = handler({ footprintJobService: { list } as never });
    expect((await run(request("invalid"))).status).toBe(404);
    expect((await run(request(id, "POST"))).status).toBe(405); expect(list).not.toHaveBeenCalled();
  });
  it("익명·비활성과 기존 서비스의 타기관/삭제 거부를 통과시키지 않는다", async () => {
    const list = vi.fn(async () => { throw new RouteError(404, "NOT_FOUND"); });
    const service = { list } as never;
    const anonymous = handler({ footprintJobService: service, staffAuthenticator: { authenticate: async () => ({ ok: false, code: "AUTH_INVALID", reason: "MISSING_TOKEN" }) } });
    expect((await anonymous(request())).status).toBe(401); expect(list).not.toHaveBeenCalled();
    const inactive = handler({ footprintJobService: service, staffAuthenticator: { authenticate: async () => ({ ok: false, code: "ACCOUNT_DISABLED", reason: "USER_INACTIVE" }) } });
    expect((await inactive(request())).status).toBe(403); expect(list).not.toHaveBeenCalled();
    expect((await handler({ footprintJobService: service })(request())).status).toBe(404);
  });
});
