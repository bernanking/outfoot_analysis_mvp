import { describe, expect, it } from "vitest";
import type { StaffPrincipal } from "@outfoot/api-core";
import { RouteError } from "@outfoot/api-core";
import { createNodeHandler, type NodeServices } from "./server.ts";

// 실제 Node 처리기/로그 변환, 메모리 Request/Response. 인증·업무 조회만 대역이며 소켓/DB를 사용하지 않습니다.
const env: Record<string, string> = { APP_ENV: "local", AI_MODE: "disabled", ALLOWED_ORIGINS: "http://localhost:5173" };
const principal: StaffPrincipal = { authUserId: "auth", appUserId: "user", organizationId: "org", organizationName: "합성 기관", role: "PRACTITIONER", loginId: "synthetic", displayName: "합성 시술자", passwordChangeRequired: false };
const id = "00000000-0000-4000-8000-0000000000ab";
async function run(services: NodeServices, path = "steps") {
  const logs: Record<string, unknown>[] = [];
  const handle = createNodeHandler(key => env[key], entry => logs.push(entry), { ...services, staffAuthenticator: { authenticate: async () => ({ ok: true, principal }) } });
  const response = await handle(new Request(`http://localhost/api/v1/consultations/${id}/${path}`));
  return { logs, status: response.status, body: await response.text() };
}
describe("Node 단계 요약 로그의 제한 분류", () => {
  it.each([
    ["unconfigured", 503, "workspace:steps_unconfigured"],
    ["unavailable", 503, "workspace:steps_unavailable"],
    ["partial", 200, "workspace:steps_partial"],
  ] as const)("%s 분류는 Node 로그까지 도달하며 원문은 버린다", async (state, status, detail) => {
    const failing = { list: async () => { throw new Error("SYNTHETIC_PRIVATE_PROVIDER_PAYLOAD"); } };
    const services = state === "unconfigured" ? {} : {
      aiJobService: failing as never,
      ...(state === "partial" ? { footprintJobService: { list: async () => ({ jobs: [] }) } as never } : {}),
    };
    const result = await run(services);
    expect(result.status).toBe(status);
    expect(result.logs).toHaveLength(1);
    expect(result.logs[0]).toMatchObject({ event: "request", route: "workspace.steps", status, detail });
    expect(result.body).not.toContain("workspace:");
    expect(JSON.stringify(result)).not.toContain("SYNTHETIC_PRIVATE_PROVIDER_PAYLOAD");
  });
  it("다른 경로가 같은 분류나 원문 detail을 보내도 Node 로그의 허용 범위를 넓히지 않는다", async () => {
    for (const detail of ["workspace:steps_unavailable", "SYNTHETIC_PRIVATE_PROVIDER_PAYLOAD"]) {
      const result = await run({ finalReportService: { list: async () => { throw new RouteError(503, "INTERNAL_ERROR", { detail }); } } as never }, "final-reports");
      expect(result.status).toBe(503); expect(result.logs[0]).not.toHaveProperty("detail");
      expect(JSON.stringify(result)).not.toContain(detail);
    }
  });
});
