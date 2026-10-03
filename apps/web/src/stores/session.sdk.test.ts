import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import { z } from "zod";

import { authStorageKey, createStaffAuth, setStaffAuthForTest } from "../services/auth";
import { onAuthFailure, requestData } from "../services/http";
import { useSessionStore } from "./session";
import { createAuthNetwork, deferred, notifyOtherTabChange, sdkTestConfig, users } from "../test/sdkHarness";
import { syntheticMe, testApiBaseUrl } from "../test/session";

// T03 1단계 재검토 결함 1·2 회귀 테스트. 설치된 @supabase/auth-js와 jsdom localStorage를 그대로 쓰는 "탭"을 둘 만들고
// (같은 저장소 공유), Supabase Auth 네트워크와 업무 API(/me) 응답만 바꿉니다. 다른 탭 변화는 브라우저가 보내는 storage 이벤트로 알립니다.
// SDK의 BroadcastChannel 알림은 끄고 storage 이벤트 경로만 확인합니다(실제 브라우저 확인은 별도).

// 테스트가 끝나면 SDK 자동 갱신 타이머를 멈춥니다(SDK 공개 메서드 stopAutoRefresh).
const clients: Array<{ stopAutoRefresh(): void }> = [];
function tab(network: ReturnType<typeof createAuthNetwork>) {
  const { service, client } = createStaffAuth(sdkTestConfig, { storage: window.localStorage, fetch: network.fetch, events: window });
  clients.push(client as unknown as { stopAutoRefresh(): void });
  return service;
}
/** 다른 탭: storage 이벤트를 받지 않는(구독하지 않는) 연동으로 로그인·로그아웃만 합니다. */
function otherTab(network: ReturnType<typeof createAuthNetwork>) {
  const { service, client } = createStaffAuth(sdkTestConfig, { storage: window.localStorage, fetch: network.fetch, events: null });
  clients.push(client as unknown as { stopAutoRefresh(): void });
  return {
    async signIn(loginId: string) { const result = await service.signIn(loginId, "synthetic-pass-1"); notifyOtherTabChange(authStorageKey); return result; },
    async signOut() { await service.signOut(); notifyOtherTabChange(authStorageKey); },
  };
}

const meBody = (role: "PRACTITIONER" | "ADMIN") => new Response(JSON.stringify({ data: syntheticMe(role) }), { status: 200 });
const apiError = (status: number, code: string) => new Response(JSON.stringify({ error: { code, message: "합성 오류", requestId: "r" } }), { status });
const stored = () => JSON.parse(localStorage.getItem(authStorageKey) ?? "null") as { access_token: string; user: { id: string } } | null;
const tokenUser = (authorization: string | null) => {
  const token = authorization?.replace(/^Bearer /, "") ?? "";
  try { return JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).sub as string; } catch { return null; }
};

/** /me 응답 경로. handler는 요청에 붙은 토큰의 사용자로 응답을 고릅니다. */
function routeMe(handler: (userId: string | null) => Response | Promise<Response>) {
  const fetcher = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => handler(tokenUser(new Headers(init?.headers).get("authorization"))));
  vi.stubGlobal("fetch", fetcher);
  return fetcher;
}

function setup() {
  const network = createAuthNetwork();
  network.addAccount(users.kim);
  network.addAccount(users.park);
  const a = tab(network);
  setStaffAuthForTest(a);
  return { network, a, b: otherTab(network), session: useSessionStore() };
}

beforeEach(() => {
  localStorage.clear();
  setActivePinia(createPinia());
  vi.stubGlobal("BroadcastChannel", undefined);
  vi.stubEnv("VITE_API_BASE_URL", testApiBaseUrl);
});
afterEach(() => {
  clients.splice(0).forEach((client) => client.stopAutoRefresh());
  localStorage.clear();
});

describe("결함 1 · 늦은 Auth 로그인 응답(실제 auth-js)", () => {
  it("다른 탭이 로그인 후 로그아웃하는 동안 멈춰 있던 로그인 응답은 세션을 저장하지 않는다", async () => {
    const { network, b, session } = setup();
    routeMe(() => meBody("PRACTITIONER"));
    network.holdNext();
    const pending = session.login("practitioner.kim", "synthetic-pass-1");
    await vi.waitFor(() => expect(network.passwordRequests.length).toBe(1));
    await b.signIn("practitioner.kim");
    await b.signOut();
    network.releaseHeld();
    await expect(pending).resolves.toEqual({ ok: false, reason: "INTERRUPTED" });
    expect(localStorage.getItem(authStorageKey)).toBeNull();
    expect(session.status).not.toBe("authenticated");
  });

  it("응답이 이미 오는 중이라 중단이 늦어도, 그 세션은 저장되지 않고 서버 종료를 요청한다", async () => {
    const { network, b, session } = setup();
    routeMe(() => meBody("PRACTITIONER"));
    network.holdNext({ ignoreAbort: true });
    const pending = session.login("practitioner.kim", "synthetic-pass-1");
    await vi.waitFor(() => expect(network.passwordRequests.length).toBe(1));
    await b.signIn("admin.park");
    await b.signOut();
    network.releaseHeld();
    await pending;
    expect(localStorage.getItem(authStorageKey)).toBeNull();
    expect(session.status).not.toBe("authenticated");
    await vi.waitFor(() => expect(network.logouts.some((header) => tokenUser(header) === users.kim.id)).toBe(true));
  });

  it.each([
    ["다음 로그인 실패", "practitioner.kim", "wrong-pass-1", null],
    ["같은 사용자 재로그인", "practitioner.kim", "synthetic-pass-1", users.kim.id],
    ["다른 사용자 로그인", "admin.park", "synthetic-pass-1", users.park.id],
  ])("이전 로그인 지연 → 로그아웃 → %s → 이전 응답 도착: 새 상태를 덮어쓰거나 되살리지 않는다", async (_label, nextId, nextPassword, expectedUser) => {
    for (const ignoreAbort of [false, true]) {
      localStorage.clear();
      setActivePinia(createPinia());
      const { network, session } = setup();
      routeMe((userId) => meBody(userId === users.park.id ? "ADMIN" : "PRACTITIONER"));
      network.holdNext({ ignoreAbort });
      const first = session.login("practitioner.kim", "synthetic-pass-1");
      await vi.waitFor(() => expect(network.passwordRequests.length).toBe(1));
      await session.logout();
      // 중단을 존중하는 실제 fetch: 이전 요청은 즉시 끝나고 응답은 다음 로그인 뒤에 와도 버려집니다.
      // ignoreAbort(응답이 이미 도착하는 중): 다음 로그인 전에 응답이 도착해 SDK까지 전달됩니다.
      if (ignoreAbort) network.releaseHeld();
      const next = await session.login(nextId, nextPassword);
      if (!ignoreAbort) network.releaseHeld();
      await first;
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(stored()?.user.id ?? null).toBe(expectedUser);
      expect(session.status).toBe(expectedUser ? "authenticated" : "anonymous");
      expect(next.ok).toBe(expectedUser !== null);
      // 이전(취소된) 로그인 응답의 세션은 서버 종료 요청 대상이 되고, 남은 세션은 다음 로그인 것입니다.
      if (ignoreAbort) await vi.waitFor(() => expect(network.issuedSessionIds.length).toBeGreaterThanOrEqual(1));
      if (expectedUser) expect(sessionIdOf(stored()!.access_token)).toBe(network.issuedSessionIds.at(-1));
      // 새 탭(새 클라이언트)으로 복원해도 같은 결과입니다.
      const restored = tab(network);
      expect((await restored.getSessionUser())?.authUserId ?? null).toBe(expectedUser);
    }
  });
});

const sessionIdOf = (token: string) => JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).session_id as string;

describe("결함 2 · 이전 /me 결과가 새 세션을 지우지 않음(실제 auth-js)", () => {
  it.each([
    ["403 ACCOUNT_DISABLED", () => apiError(403, "ACCOUNT_DISABLED")],
    ["401 AUTH_INVALID", () => apiError(401, "AUTH_INVALID")],
    ["500 서버 오류", () => apiError(500, "INTERNAL_ERROR")],
    ["네트워크 오류", () => { throw new TypeError("offline"); }],
  ])("로그인 경로: /me 대기 중 다른 탭이 다른 사용자로 로그인한 뒤 이전 요청이 %s → 새 세션 유지·서버 종료 요청 없음", async (_label, failure) => {
    const { network, b, session } = setup();
    const kimMe = deferred<void>();
    routeMe(async (userId) => {
      if (userId === users.kim.id) { await kimMe.promise; return failure(); }
      return meBody("ADMIN");
    });
    const pending = session.login("practitioner.kim", "synthetic-pass-1");
    await vi.waitFor(() => expect(fetch).toHaveBeenCalled());
    await b.signIn("admin.park");
    const parkSession = stored();
    kimMe.resolve();
    await expect(pending).resolves.toMatchObject({ ok: false });
    expect(stored()).toEqual(parkSession);
    expect(network.logouts.filter((header) => tokenUser(header) === users.park.id)).toEqual([]);
  });

  it.each([
    ["403 ACCOUNT_DISABLED", () => apiError(403, "ACCOUNT_DISABLED")],
    ["401 AUTH_INVALID", () => apiError(401, "AUTH_INVALID")],
    ["500 서버 오류", () => apiError(500, "INTERNAL_ERROR")],
  ])("복원 경로: /me 대기 중 다른 탭이 다른 사용자로 바꾼 뒤 이전 요청이 %s → 새 세션으로 다시 확인", async (_label, failure) => {
    const { network, b, session } = setup();
    await b.signIn("practitioner.kim");
    const kimMe = deferred<void>();
    routeMe(async (userId) => {
      if (userId === users.kim.id) { await kimMe.promise; return failure(); }
      return meBody("ADMIN");
    });
    const restoring = session.ensureRestored();
    await vi.waitFor(() => expect(fetch).toHaveBeenCalled());
    await b.signIn("admin.park");
    const parkSession = stored();
    kimMe.resolve();
    await restoring;
    expect(stored()).toEqual(parkSession);
    expect(network.logouts.filter((header) => tokenUser(header) === users.park.id)).toEqual([]);
    expect(session.status).toBe("authenticated");
    expect(session.role).toBe("ADMIN");
  });

  it.each([
    ["403 ACCOUNT_DISABLED", () => apiError(403, "ACCOUNT_DISABLED"), "DISABLED", false],
    ["401 AUTH_INVALID", () => apiError(401, "AUTH_INVALID"), "EXPIRED", false],
    ["500 서버 오류", () => apiError(500, "INTERNAL_ERROR"), "UNAVAILABLE", true],
    ["네트워크 오류", () => { throw new TypeError("offline"); }, "NETWORK", true],
  ])("복원 경로: 세션이 그대로인 채 %s → 정상 처리(인증 실패만 그 세션 종료)", async (_label, failure, notice, keeps) => {
    const { network, b, session } = setup();
    await b.signIn("practitioner.kim");
    const kimSession = stored();
    routeMe(() => failure());
    await session.ensureRestored();
    expect(session.notice).toBe(notice);
    expect(stored()).toEqual(keeps ? kimSession : null);
    if (!keeps) await vi.waitFor(() => expect(network.logouts.some((header) => tokenUser(header) === users.kim.id)).toBe(true));
  });

  it.each([
    ["403 ACCOUNT_DISABLED", () => apiError(403, "ACCOUNT_DISABLED"), "ACCOUNT_DISABLED"],
    ["401 AUTH_INVALID", () => apiError(401, "AUTH_INVALID"), "UNMAPPED"],
    ["500 서버 오류", () => apiError(500, "INTERNAL_ERROR"), "UNAVAILABLE"],
  ])("로그인 경로: 세션이 그대로인 채 %s → 이 로그인 세션만 남기지 않음", async (_label, failure, reason) => {
    const { session } = setup();
    routeMe(() => failure());
    await expect(session.login("practitioner.kim", "synthetic-pass-1")).resolves.toEqual({ ok: false, reason });
    expect(stored()).toBeNull();
  });

  it("재확인 경로: 대기 중 다른 탭이 다른 사용자로 로그인하면 이 탭 화면 세션만 끝나고, 늦은 403은 새 세션을 지우지 않는다", async () => {
    const { network, b, session } = setup();
    routeMe(() => meBody("PRACTITIONER"));
    await session.login("practitioner.kim", "synthetic-pass-1");
    const kimMe = deferred<void>();
    routeMe(async (userId) => { if (userId === users.kim.id) { await kimMe.promise; return apiError(403, "ACCOUNT_DISABLED"); } return meBody("ADMIN"); });
    const checking = session.revalidate(0);
    await vi.waitFor(() => expect(fetch).toHaveBeenCalled());
    await b.signIn("admin.park");
    expect(session.status).toBe("anonymous");
    const parkSession = stored();
    kimMe.resolve();
    await checking;
    expect(stored()).toEqual(parkSession);
    expect(network.logouts.filter((header) => tokenUser(header) === users.park.id)).toEqual([]);
  });

  it("재확인 경로: 같은 사용자의 새 세션(다른 탭 재로그인)은 이어 쓰고, 이전 세션 토큰의 401은 새 세션을 끝내지 않는다", async () => {
    const { b, session } = setup();
    routeMe(() => meBody("PRACTITIONER"));
    await session.login("practitioner.kim", "synthetic-pass-1");
    const oldToken = stored()!.access_token;
    const firstCall = deferred<void>();
    let calls = 0;
    routeMe(async () => { calls += 1; if (calls === 1) { await firstCall.promise; return apiError(401, "AUTH_INVALID"); } return meBody("PRACTITIONER"); });
    const checking = session.revalidate(0);
    await vi.waitFor(() => expect(calls).toBe(1));
    await b.signIn("practitioner.kim");
    const newSession = stored();
    expect(newSession?.access_token).not.toBe(oldToken);
    firstCall.resolve();
    await expect(checking).resolves.toBe("OK");
    expect(session.status).toBe("authenticated");
    expect(stored()).toEqual(newSession);
  });

  it("업무 API의 401이 이전 세션 토큰으로 보낸 요청이면 지금 세션을 끝내지 않는다", async () => {
    const { b, session } = setup();
    routeMe(() => meBody("PRACTITIONER"));
    await session.login("practitioner.kim", "synthetic-pass-1");
    const oldToken = stored()!.access_token;
    await b.signIn("practitioner.kim");
    const newSession = stored();
    const stop = onAuthFailure((code, usedToken) => session.expire(code, usedToken));
    vi.stubGlobal("fetch", vi.fn(async () => apiError(401, "AUTH_INVALID")));
    await expect(requestData("/patients", z.unknown(), { tokenProvider: async () => oldToken })).rejects.toMatchObject({ code: "AUTH_INVALID" });
    stop();
    expect(session.status).toBe("authenticated");
    expect(stored()).toEqual(newSession);
  });

  it("업무 API의 401이 지금 세션이면 그 세션을 끝내고 서버 종료를 그 세션 토큰으로 요청한다", async () => {
    const { network, session } = setup();
    routeMe(() => meBody("PRACTITIONER"));
    await session.login("practitioner.kim", "synthetic-pass-1");
    const token = stored()!.access_token;
    const stop = onAuthFailure((code, usedToken) => session.expire(code, usedToken));
    vi.stubGlobal("fetch", vi.fn(async () => apiError(403, "ACCOUNT_DISABLED")));
    await expect(requestData("/patients", z.unknown())).rejects.toMatchObject({ code: "ACCOUNT_DISABLED" });
    stop();
    expect(session.status).toBe("anonymous");
    expect(session.notice).toBe("DISABLED");
    expect(stored()).toBeNull();
    await vi.waitFor(() => expect(network.logouts).toContain(`Bearer ${token}`));
  });
});
