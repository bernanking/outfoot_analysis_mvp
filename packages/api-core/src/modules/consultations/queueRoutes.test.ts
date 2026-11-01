import { describe, expect, it, vi } from "vitest";
import { createApiHandler, type ApiDeps } from "../../app.ts";
import type { ConsultationStore, StaffPrincipal } from "../../ports.ts";
import { createConsultationService } from "./consultations.ts";
import { createWebCryptoPhoneProtector } from "../patients/phoneProtection.ts";

const principal: StaffPrincipal = { authUserId: "00000000-0000-4000-8000-000000000001", appUserId: "00000000-0000-4000-8000-000000000002", organizationId: "00000000-0000-4000-8000-000000000003", organizationName: "합성 기관", role: "PRACTITIONER", displayName: "합성 시술자", loginId: "synthetic", passwordChangeRequired: false };
const counts = { LINK_NEEDED: 3, AWAITING_QUESTIONNAIRE: 2, READY_FOR_VISIT: 1, IN_VISIT: 1, ANALYSIS_REVIEW: 1 };
const phone = createWebCryptoPhoneProtector({ encryptionKey: new Uint8Array(32).fill(7), lookupKey: new Uint8Array(32).fill(9) });
const env: Record<string, string> = { APP_ENV: "local", AI_MODE: "disabled", ALLOWED_ORIGINS: "http://127.0.0.1:5173" };
function setup(extra: Partial<ApiDeps> = {}, actor = principal) {
  const queueCounts = vi.fn(async () => ({ ...counts }));
  const search = vi.fn<ConsultationStore["search"]>(async () => []);
  // Only these two read methods are exercised; no DB or authentication network.
  const service = createConsultationService({ store: { queueCounts, search } as unknown as ConsultationStore, phone });
  const handler = createApiHandler({ runtime: "test", readEnv: key => env[key], staffAuthenticator: { authenticate: async () => ({ ok: true, principal: actor }) }, consultationService: service, ...extra });
  return { handler, service, queueCounts, search };
}
function request(body: unknown = { scope: "MINE" }, method = "POST", path = "queue-summary") {
  return new Request(`http://localhost/api/v1/consultations/${path}`, { method, ...(method === "POST" ? { headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {}) });
}

describe("작업함 서비스와 실제 API handler(메모리 Request/Response)", () => {
  it.each(["PRACTITIONER", "ADMIN"] as const)("%s는 요청자 기관에서 MINE/ORGANIZATION을 조회하고 합계/DTO/no-store를 반환한다", async role => {
    const actor = { ...principal, role }; const { handler, queueCounts } = setup({}, actor);
    for (const scope of ["MINE", "ORGANIZATION"]) {
      const response = await handler(request({ scope }));
      expect(response.status).toBe(200); expect(response.headers.get("cache-control")).toBe("no-store");
      expect((await response.json()).data).toEqual({ scope, counts, total: 8 });
      expect(queueCounts).toHaveBeenLastCalledWith(actor.organizationId, scope === "MINE" ? actor.appUserId : null);
    }
  });
  it.each([{}, null, { scope: "ALL" }, { scope: "MINE", organizationId: "other" }, { scope: "MINE", practitionerId: "other" }, { scope: "MINE", limit: 1 }])("다른 본문 %j는 조회 전에 400", async body => {
    const { handler, queueCounts } = setup(); const response = await handler(request(body));
    expect(response.status).toBe(400); expect((await response.json()).error.code).toBe("VALIDATION_ERROR"); expect(queueCounts).not.toHaveBeenCalled();
  });
  it("미구성은 빈 성공으로 숨기지 않고 다른 메서드는 405", async () => {
    const { handler, queueCounts } = setup({ consultationService: undefined });
    expect((await handler(request())).status).toBe(500);
    expect((await handler(request(undefined, "PUT"))).status).toBe(405); expect(queueCounts).not.toHaveBeenCalled();
  });
  it.each([
    ["AUTH_INVALID", "MISSING_TOKEN", 401], ["ACCOUNT_DISABLED", "USER_INACTIVE", 403], ["ACCOUNT_DISABLED", "ORGANIZATION_INACTIVE", 403],
  ] as const)("인증 거부 %s/%s를 우회하지 않는다", async (code, reason, status) => {
    const { handler, queueCounts } = setup({ staffAuthenticator: { authenticate: async () => ({ ok: false, code, reason }) as never } });
    expect((await handler(request())).status).toBe(status); expect(queueCounts).not.toHaveBeenCalled();
  });
  it("검색 queue를 기관/담당/정렬 커서 조건과 함께 전달하고 생략 시 필터를 추가하지 않는다", async () => {
    const { service, search } = setup();
    await expect(service.search(principal, { queue: "READY_FOR_VISIT", assignee: "MINE", limit: 5 })).resolves.toMatchObject({ data: { consultations: [], nextCursor: null } });
    expect(search).toHaveBeenLastCalledWith({ organizationId: principal.organizationId, practitionerId: principal.appUserId, queue: "READY_FOR_VISIT", after: undefined, limit: 6 });
    await service.search(principal, { status: "CLOSED" }); expect(search.mock.calls.at(-1)?.[0]).not.toHaveProperty("queue");
  });
});
