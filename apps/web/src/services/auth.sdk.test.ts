import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthClient } from "@supabase/auth-js";
import { authStorageKey, createAuthClient, createSessionStorageGuard, createStaffAuth, createStaffAuthService, StaffAuthUnavailableError } from "./auth";
import { syntheticSession, users } from "../test/sdkHarness";

// 결함 1 회귀 테스트: 설치된 @supabase/auth-js와 jsdom localStorage를 그대로 쓰고 네트워크 응답(fetch)만 바꿉니다.
// signOut을 가짜 성공으로 바꾸지 않습니다.
const config = { supabaseUrl: "http://127.0.0.1:54321", publishableKey: "sb_publishable_synthetic", authEmailDomain: "staff.outfoot.test" };
// 접근 토큰은 sub·session_id가 있는 합성 JWT입니다(세션 식별). expiresInSeconds로 저장 세션의 만료 시각을 바꿉니다.
const user = syntheticSession(users.kim).user;
const session = (expiresInSeconds: number, sessionId = "stored") => ({
  ...syntheticSession(users.kim, sessionId),
  expires_at: Math.floor(Date.now() / 1000) + expiresInSeconds,
});
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
type Route = (url: string, init?: RequestInit) => Response | Promise<Response>;

function setup(route: Route) {
  const calls: Array<{ url: string; auth: string | null }> = [];
  const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, auth: new Headers(init?.headers).get("authorization") });
    return route(url, init);
  }) as unknown as typeof fetch;
  // 앱과 같은 조립(저장 경계·로그인 추적·SDK 클라이언트)을 쓰고 네트워크만 바꿉니다.
  const { service, client } = createStaffAuth(config, { storage: window.localStorage, fetch: fetcher, events: null });
  return { service, client: client as unknown as InstanceType<typeof AuthClient>, calls };
}
const clients: Array<InstanceType<typeof AuthClient>> = [];

describe("결함 1 · 토큰 갱신 장애 중 로그아웃(실제 auth-js)", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });
  afterEach(async () => {
    clients.splice(0).forEach((client) => client.stopAutoRefresh());
    vi.useRealTimers();
    localStorage.clear();
  });

  it("removes the stored session immediately even when refresh answers 503, and a new client does not restore it", async () => {
    localStorage.setItem(authStorageKey, JSON.stringify(session(-600)));
    const outage = setup((url) => (url.includes("grant_type=refresh_token") ? json(503, { message: "unavailable" }) : json(503, {})));
    clients.push(outage.client);
    await outage.service.signOut();
    expect(localStorage.getItem(authStorageKey)).toBeNull();
    // 진행 중이던 SDK 초기 갱신 재시도가 끝날 때까지 시간을 보내도 세션이 다시 저장되지 않습니다.
    await vi.advanceTimersByTimeAsync(40_000);
    expect(localStorage.getItem(authStorageKey)).toBeNull();
    expect(await outage.service.getAccessToken()).toBeNull();

    const recovered = setup(() => json(200, session(3600, "new.access.token")));
    clients.push(recovered.client);
    expect(await recovered.service.getAccessToken()).toBeNull();
    expect(recovered.calls.filter((call) => call.url.includes("grant_type=refresh_token"))).toEqual([]);
  }, 30_000);

  it("reports a refresh outage as unavailable instead of 'no session', and keeps the stored session", async () => {
    localStorage.setItem(authStorageKey, JSON.stringify(session(-600)));
    const outage = setup((url) => (url.includes("grant_type=refresh_token") ? json(503, { message: "unavailable" }) : json(503, {})));
    clients.push(outage.client);
    const token = outage.service.getAccessToken().then(() => "resolved", (error) => error);
    for (let i = 0; i < 40; i += 1) await vi.advanceTimersByTimeAsync(1_000);
    expect(await token).toBeInstanceOf(StaffAuthUnavailableError);
    await expect(outage.service.getSessionUser()).rejects.toBeInstanceOf(StaffAuthUnavailableError);
    expect(localStorage.getItem(authStorageKey)).not.toBeNull();
    expect(outage.calls.filter((call) => call.url.includes("grant_type=refresh_token")).length).toBeGreaterThan(0);
  }, 30_000);

  it("does not let a refresh that was in flight re-save the session after sign-out", async () => {
    localStorage.setItem(authStorageKey, JSON.stringify(session(30)));
    let releaseRefresh!: () => void;
    const refreshGate = new Promise<void>((resolve) => { releaseRefresh = resolve; });
    const slow = setup(async (url) => {
      if (url.includes("grant_type=refresh_token")) {
        await refreshGate;
        // 같은 세션(session_id)의 토큰 갱신 결과
        return json(200, { ...session(3600, "stored"), refresh_token: "refresh-rotated" });
      }
      return json(204, {});
    });
    clients.push(slow.client);
    const tokenRequest = slow.service.getAccessToken();
    await vi.waitFor(() => expect(slow.calls.some((call) => call.url.includes("grant_type=refresh_token"))).toBe(true));
    await slow.service.signOut();
    releaseRefresh();
    await tokenRequest;
    await vi.advanceTimersByTimeAsync(1_000);
    expect(localStorage.getItem(authStorageKey)).toBeNull();
    expect(await slow.service.getAccessToken()).toBeNull();
  });

  it("asks the server to end this session with the stored access token, without waiting for it", async () => {
    const stored = session(3600, "valid");
    localStorage.setItem(authStorageKey, JSON.stringify(stored));
    let releaseLogout!: () => void;
    const logoutGate = new Promise<void>((resolve) => { releaseLogout = resolve; });
    const online = setup(async (url) => {
      if (url.includes("/logout")) { await logoutGate; return new Response(null, { status: 204 }); }
      return json(200, {});
    });
    clients.push(online.client);
    await online.service.signOut();
    expect(localStorage.getItem(authStorageKey)).toBeNull();
    const logout = online.calls.find((call) => call.url.includes("/logout"));
    expect(logout?.url).toContain("scope=local");
    expect(logout?.auth).toBe(`Bearer ${stored.access_token}`);
    releaseLogout();
  });

  it("allows the next sign-in to store its session again", async () => {
    localStorage.setItem(authStorageKey, JSON.stringify(session(3600)));
    const next = session(3600, "next");
    const flow = setup((url) => (url.includes("grant_type=password") ? json(200, next) : new Response(null, { status: 204 })));
    clients.push(flow.client);
    await flow.service.signOut();
    expect(localStorage.getItem(authStorageKey)).toBeNull();
    const expected = { accessToken: next.access_token, authUserId: user.id, sessionId: "next" };
    await expect(flow.service.signIn("practitioner.kim", "synthetic-pass-1")).resolves.toEqual({ ok: true, session: expected });
    expect(JSON.parse(localStorage.getItem(authStorageKey) ?? "{}").access_token).toBe(next.access_token);
    expect(await flow.service.getSessionUser()).toEqual(expected);
  });
});

describe("다른 탭의 세션 변화(storage 이벤트)", () => {
  it("reports other-tab removal and replacement as external changes with the new stored session", () => {
    const guard = createSessionStorageGuard(window.localStorage);
    const client = createAuthClient(config, guard, (async () => json(200, {})) as unknown as typeof fetch);
    clients.push(client as unknown as InstanceType<typeof AuthClient>);
    const service = createStaffAuthService(config, client, guard);
    const changes: Array<[boolean, string | null]> = [];
    const stop = service.onSessionChange(({ external, stored }) => { if (external) changes.push([external, stored?.authUserId ?? null]); });
    window.dispatchEvent(new StorageEvent("storage", { key: authStorageKey, newValue: null }));
    window.dispatchEvent(new StorageEvent("storage", { key: authStorageKey, newValue: JSON.stringify({ ...session(3600), user: { ...user, id: "other-user" } }) }));
    window.dispatchEvent(new StorageEvent("storage", { key: "unrelated", newValue: null }));
    stop();
    window.dispatchEvent(new StorageEvent("storage", { key: authStorageKey, newValue: null }));
    expect(changes).toEqual([[true, null], [true, "other-user"]]);
  });
});
