import { createPinia } from "pinia";
import { describe, expect, it, vi } from "vitest";
import { signInForTest } from "../test/session";
import { getAdminAttention } from "./adminAttention";
import { onAuthFailure } from "./http";

const item = { userId: "00000000-0000-4000-8000-000000000011", displayName: "합성 시술자", openConsultations: 50, atLeast: true };
const result = { authSyncRequired: 1, inactiveAssignees: [item] };
describe("관리 확인 필요 웹 서비스(인증/fetch 대역)", () => {
  it.each(["supabase", "node"])("%s의 기존 인증 전송을 재사용하고 본문 없는 GET 응답을 검증한다", async platform => {
    const auth = await signInForTest(createPinia(), "ADMIN"); vi.stubEnv("VITE_PLATFORM", platform);
    const fetcher = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({ data: result }))); vi.stubGlobal("fetch", fetcher);
    await expect(getAdminAttention()).resolves.toEqual(result);
    expect(fetcher).toHaveBeenCalledTimes(1); const [url, init] = fetcher.mock.calls[0]!;
    expect(String(url)).toMatch(/\/api\/v1\/admin\/attention$/); expect(init?.method).toBe("GET"); expect(init?.body).toBeUndefined();
    const headers = new Headers(init?.headers);
    if (platform === "node") {
      expect(String(url)).toBe("/api/v1/admin/attention"); expect(init?.credentials).toBe("same-origin"); expect(init?.cache).toBe("no-store");
      expect(headers.get("authorization")).toBeNull(); expect(headers.get("x-outfoot-session")).toBe(auth.stored()!.sessionId);
    } else expect(headers.get("authorization")).toBe(`Bearer ${auth.stored()!.accessToken}`);
    expect(headers.has("idempotency-key")).toBe(false);
  });
  it.each([
    { authSyncRequired: -1, inactiveAssignees: [] }, { authSyncRequired: 0 },
    { ...result, raw: "private" }, { ...result, inactiveAssignees: [{ ...item, loginId: "private" }] },
    { ...result, inactiveAssignees: [{ ...item, atLeast: "true" }] },
    { ...result, inactiveAssignees: [{ ...item, openConsultations: 0 }] },
    { ...result, inactiveAssignees: [{ ...item, openConsultations: 51 }] },
  ])("잘못된 응답을 빈 요약으로 바꾸지 않는다: %o", async data => {
    await signInForTest(createPinia(), "ADMIN");
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ data }))));
    await expect(getAdminAttention()).rejects.toMatchObject({ code: "INVALID_RESPONSE" });
  });
  it.each([[403, "FORBIDDEN"], [500, "CONFIG_INVALID"], [500, "INTERNAL_ERROR"]] as const)("서버 %s/%s 오류를 전파한다", async (status, code) => {
    await signInForTest(createPinia(), "ADMIN");
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: { code, message: "합성 오류", requestId: "attention-test" } }), { status })));
    await expect(getAdminAttention()).rejects.toMatchObject({ status, code, requestId: "attention-test" });
  });
  it("네트워크 오류를 전파한다", async () => {
    await signInForTest(createPinia(), "ADMIN"); vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("synthetic network"); }));
    await expect(getAdminAttention()).rejects.toMatchObject({ code: "NETWORK_ERROR" });
  });
  it("세션이 없으면 요청하지 않고 기존 인증 실패 처리기에 알린다", async () => {
    const auth = await signInForTest(createPinia(), "ADMIN"); await auth.service.signOut();
    const listener = vi.fn(), off = onAuthFailure(listener); const fetcher = vi.fn(); vi.stubGlobal("fetch", fetcher);
    try {
      await expect(getAdminAttention()).rejects.toMatchObject({ status: 401, code: "AUTH_INVALID" });
      expect(fetcher).not.toHaveBeenCalled(); expect(listener).toHaveBeenCalledWith("AUTH_INVALID", null);
    } finally { off(); }
  });
});
