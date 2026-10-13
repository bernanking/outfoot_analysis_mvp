import { describe, expect, it, vi } from "vitest";
import { apiRoutes, createApiHandler, type ApiLogEntry } from "../../app.ts";
import type { StaffAuthenticator, StaffPrincipal } from "../../ports.ts";
import type { MediaService } from "./media.ts";
const id = "00000000-0000-4000-8000-000000000001";
const principal: StaffPrincipal = { appUserId: id, organizationId: id, authUserId: id, role: "PRACTITIONER", organizationName: "합성", loginId: "synthetic", displayName: "합성", passwordChangeRequired: false };
function setup(configured = true) {
  const logs: ApiLogEntry[] = [];
  const auth: StaffAuthenticator = { authenticate: vi.fn<StaffAuthenticator["authenticate"]>(async (request) => request.headers.has("authorization") ? { ok: true, principal } : { ok: false, code: "AUTH_INVALID", reason: "MISSING_TOKEN" }) };
  const service = Object.fromEntries(["list", "reserve", "complete", "remove", "assess", "updateSlot", "download", "publicList", "publicReserve", "publicComplete", "publicRemove", "publicDownload"].map((method) => [method, vi.fn(async () => ({ synthetic: true }))])) as unknown as MediaService;
  const env: Record<string, string> = { APP_ENV: "local", AI_MODE: "mock", ALLOWED_ORIGINS: "http://127.0.0.1:5173" };
  const handler = createApiHandler({ runtime: "test", readEnv: (key) => env[key], staffAuthenticator: auth, ...(configured ? { mediaService: service } : {}), log: (row) => logs.push(row) });
  const request = (method: string, path: string, body?: unknown, authenticated = true) => handler(new Request(`http://localhost/api/v1${path}`, { method, headers: { "content-type": "application/json", ...(authenticated ? { authorization: "Bearer synthetic-token" } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }));
  return { logs, auth, service, request };
}
describe("T09 직원·공개 경로와 본문/로그 경계", () => {
  it("직원7개·공개5개 경로의 접근 정책을 등록한다", () => {
    expect(apiRoutes.filter((r) => r.name.startsWith("media.")).map((r) => r.access)).toEqual(Array(7).fill("staff"));
    expect(apiRoutes.filter((r) => r.name.startsWith("publicMedia.")).map((r) => r.access)).toEqual(Array(5).fill("questionnaire"));
  });
  it("직원 인증은 ID 판단보다 먼저이며 공개 경로는 직원 토큰을 읽지 않는다", async () => {
    const t = setup();
    expect((await t.request("GET", "/consultations/bad/media", undefined, false)).status).toBe(401);
    expect(t.service.list).not.toHaveBeenCalled();
    vi.mocked(t.auth.authenticate).mockClear();
    expect((await t.request("POST", "/public/questionnaire/media/list", { token: "synthetic-public-token" })).status).toBe(200);
    expect(t.auth.authenticate).not.toHaveBeenCalled();
    expect(t.service.publicList).toHaveBeenCalledWith({ token: "synthetic-public-token" });
  });
  it("잘못된 식별자/좌우와 설정 누락을 안전하게 응답한다", async () => {
    const t = setup(); expect((await t.request("GET", "/consultations/bad/media")).status).toBe(404);
    expect((await t.request("PUT", `/consultations/${id}/media/slots/BOTH`, {})).status).toBe(404);
    expect((await setup(false).request("GET", `/consultations/${id}/media`)).status).toBe(500);
  });
  it("다운로드 응답은 no-store이며 로그에는 URL/토큰/본문을 남기지 않는다", async () => {
    const t = setup(); vi.mocked(t.service.download).mockResolvedValue({ url: "https://storage.invalid/a?token=synthetic-download-token", expiresAt: "2026-10-13T00:01:00.000Z" });
    const response = await t.request("GET", `/media/${id}/download`);
    expect(response.headers.get("cache-control")).toBe("no-store"); expect(response.status).toBe(200);
    await t.request("POST", "/public/questionnaire/media/upload-request", { token: "synthetic-public-token", checksum: "synthetic-checksum" });
    for (const secret of [id, "synthetic-public-token", "synthetic-download-token", "synthetic-checksum", "https://storage.invalid"]) expect(JSON.stringify(t.logs)).not.toContain(secret);
  });
});
