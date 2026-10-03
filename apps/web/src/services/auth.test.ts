import { describe, expect, it, vi } from "vitest";
import { AuthApiError, AuthRetryableFetchError } from "@supabase/auth-js";
import { authStorageKey, createSessionStorageGuard, createStaffAuthService, sameSession, sessionRefFromAccessToken, type AuthClientLike } from "./auth";
import { readAuthConfig, WebConfigError } from "./config";

type SignInArgs = { email: string; password: string };
const authUserId = "5f0c2a8e-3b1d-4c6e-9a7f-1d2e3f4a5b6c";
const b64url = (value: unknown) => btoa(JSON.stringify(value)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
/** 서명 없는 합성 JWT(sub·session_id만 의미 있음) */
const jwt = (sub: string, sessionId: string) => `${b64url({ alg: "none" })}.${b64url({ sub, session_id: sessionId })}.sig`;
const signedInToken = jwt(authUserId, "s-login");
function fakeClient(overrides: Partial<Record<keyof AuthClientLike, unknown>> = {}) {
  const calls: SignInArgs[] = [];
  const adminSignOut = vi.fn(async () => ({ data: null, error: null }));
  const client = {
    signInWithPassword: vi.fn(async (credentials: SignInArgs) => { calls.push(credentials); return { data: { user: { id: authUserId }, session: { access_token: signedInToken, user: { id: authUserId } } }, error: null }; }),
    getSession: vi.fn(async () => ({ data: { session: { access_token: "access-token", user: { id: authUserId } } }, error: null })),
    onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
    admin: { signOut: adminSignOut },
    ...overrides,
  } as unknown as AuthClientLike;
  return { client, calls, adminSignOut };
}
const domain = { authEmailDomain: "staff.outfoot.test" };
const service = (client: AuthClientLike) => createStaffAuthService(domain, client, createSessionStorageGuard(window.localStorage), null);

describe("staff auth service (Supabase Auth, P20 id mapping)", () => {
  it("normalizes the login id and signs in with the internal auth email", async () => {
    const { client, calls } = fakeClient();
    await expect(service(client).signIn("  Practitioner.KIM ", "synthetic-pass-1")).resolves.toEqual({ ok: true, session: { accessToken: signedInToken, authUserId, sessionId: "s-login" } });
    expect(calls).toEqual([{ email: "practitioner.kim@staff.outfoot.test", password: "synthetic-pass-1" }]);
  });

  it("does not send ids outside the allowed format to the server", async () => {
    const { client, calls } = fakeClient();
    for (const id of ["admin park", "관리자", "a", "admin@park"]) {
      await expect(service(client).signIn(id, "synthetic-pass-1")).resolves.toEqual({ ok: false, reason: "INVALID_CREDENTIALS" });
    }
    expect(calls).toEqual([]);
  });

  it.each([
    [new AuthApiError("Invalid login credentials", 400, "invalid_credentials"), "INVALID_CREDENTIALS"],
    [new AuthApiError("User is banned", 400, "user_banned"), "ACCOUNT_DISABLED"],
    [new AuthApiError("Too many requests", 429, "over_request_rate_limit"), "RATE_LIMITED"],
    [new AuthRetryableFetchError("network", 0), "NETWORK"],
    [new AuthApiError("Unexpected", 500, "unexpected_failure"), "UNAVAILABLE"],
  ])("maps %s to %s", async (error, reason) => {
    const { client } = fakeClient({ signInWithPassword: vi.fn(async () => ({ data: {}, error })) });
    await expect(service(client).signIn("practitioner.kim", "synthetic-pass-1")).resolves.toEqual({ ok: false, reason });
  });

  it("clears the stored session first and asks the server to end only this session, ignoring server failures", async () => {
    const storedToken = jwt(authUserId, "s-stored");
    window.localStorage.setItem(authStorageKey, JSON.stringify({ access_token: storedToken, refresh_token: "r", expires_at: 1, user: { id: authUserId } }));
    window.localStorage.setItem(`${authStorageKey}-user`, "{}");
    window.localStorage.setItem("unrelated", "keep");
    const failing = vi.fn(async () => { throw new TypeError("offline"); });
    const { client } = fakeClient({ admin: { signOut: failing } });
    await expect(service(client).signOut()).resolves.toBeUndefined();
    expect(failing).toHaveBeenCalledWith(storedToken, "local");
    expect(window.localStorage.getItem(authStorageKey)).toBeNull();
    expect(window.localStorage.getItem(`${authStorageKey}-user`)).toBeNull();
    expect(window.localStorage.getItem("unrelated")).toBe("keep");
    window.localStorage.removeItem("unrelated");
  });

  it("rejects only the ended session after sign-out: its late refresh is dropped, a new session is stored", async () => {
    const guard = createSessionStorageGuard(window.localStorage);
    const { client } = fakeClient();
    const auth = createStaffAuthService(domain, client, guard, null);
    const ended = { access_token: jwt(authUserId, "s-ended"), refresh_token: "r1", user: { id: authUserId } };
    window.localStorage.setItem(authStorageKey, JSON.stringify(ended));
    await auth.signOut();
    // 같은 세션(session_id)의 늦은 토큰 갱신 저장은 거부
    await guard.storage.setItem(authStorageKey, JSON.stringify({ ...ended, access_token: jwt(authUserId, "s-ended") + "x", refresh_token: "r2" }));
    expect(window.localStorage.getItem(authStorageKey)).toBeNull();
    // 다른 세션(새 로그인·다른 탭)은 저장
    const next = { access_token: jwt(authUserId, "s-next"), refresh_token: "r3", user: { id: authUserId } };
    await guard.storage.setItem(authStorageKey, JSON.stringify(next));
    expect(JSON.parse(window.localStorage.getItem(authStorageKey) ?? "{}").refresh_token).toBe("r3");
    window.localStorage.clear();
  });

  it("signOut({ only }) clears storage only when the stored session is that session", async () => {
    const guard = createSessionStorageGuard(window.localStorage);
    const { client, adminSignOut } = fakeClient();
    const auth = createStaffAuthService(domain, client, guard, null);
    const old = sessionRefFromAccessToken(jwt(authUserId, "s-old"))!;
    const other = { access_token: jwt("other-user", "s-other"), refresh_token: "r", user: { id: "other-user" } };
    window.localStorage.setItem(authStorageKey, JSON.stringify(other));
    await auth.signOut({ only: old });
    expect(JSON.parse(window.localStorage.getItem(authStorageKey) ?? "{}").user.id).toBe("other-user");
    expect(adminSignOut).toHaveBeenCalledWith(old.accessToken, "local");
    const current = { access_token: jwt(authUserId, "s-old"), refresh_token: "r", user: { id: authUserId } };
    window.localStorage.setItem(authStorageKey, JSON.stringify(current));
    await auth.signOut({ only: old });
    expect(window.localStorage.getItem(authStorageKey)).toBeNull();
  });

  it("identifies sessions by user and session_id, so refresh is the same session and re-login is not", () => {
    const a = sessionRefFromAccessToken(jwt(authUserId, "s1"));
    expect(sameSession(a, sessionRefFromAccessToken(jwt(authUserId, "s1") + "refreshed"))).toBe(true);
    expect(sameSession(a, sessionRefFromAccessToken(jwt(authUserId, "s2")))).toBe(false);
    expect(sameSession(a, sessionRefFromAccessToken(jwt("other", "s1")))).toBe(false);
    expect(sameSession(a, null)).toBe(false);
  });

  it("returns the access token and auth user only while a session exists", async () => {
    expect(await service(fakeClient().client).getAccessToken()).toBe("access-token");
    expect(await service(fakeClient().client).getSessionUser()).toEqual({ accessToken: "access-token", authUserId, sessionId: null });
    const none = fakeClient({ getSession: vi.fn(async () => ({ data: { session: null }, error: null })) });
    expect(await service(none.client).getAccessToken()).toBeNull();
    expect(await service(none.client).getSessionUser()).toBeNull();
    const failed = fakeClient({ getSession: vi.fn(async () => ({ data: { session: null }, error: new AuthApiError("refresh failed", 400, "refresh_token_not_found") })) });
    expect(await service(failed.client).getAccessToken()).toBeNull();
  });

  it("reports SDK auth events with the stored session read synchronously, ignoring INITIAL_SESSION", async () => {
    let callback: (event: string) => void = () => undefined;
    const { client } = fakeClient({ onAuthStateChange: vi.fn((cb: typeof callback) => { callback = cb; return { data: { subscription: { unsubscribe: vi.fn() } } }; }) });
    const listener = vi.fn();
    service(client).onSessionChange(listener);
    callback("INITIAL_SESSION");
    callback("SIGNED_OUT");
    expect(listener.mock.calls).toEqual([[{ external: false, stored: null }]]);
  });
});

describe("auth config", () => {
  const valid = { VITE_SUPABASE_URL: "http://127.0.0.1:54321/", VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_synthetic", VITE_AUTH_EMAIL_DOMAIN: "Staff.Outfoot.Test" };
  const serviceRoleJwt = `e30.${btoa(JSON.stringify({ role: "service_role" })).replace(/=+$/, "")}.sig`;

  it("reads the public auth settings", () => {
    expect(readAuthConfig(valid)).toEqual({ supabaseUrl: "http://127.0.0.1:54321", publishableKey: "sb_publishable_synthetic", authEmailDomain: "staff.outfoot.test" });
  });

  it.each([
    [{ ...valid, VITE_SUPABASE_URL: undefined }, "VITE_SUPABASE_URL"],
    [{ ...valid, VITE_SUPABASE_URL: "ftp://x" }, "VITE_SUPABASE_URL"],
    [{ ...valid, VITE_SUPABASE_PUBLISHABLE_KEY: "" }, "VITE_SUPABASE_PUBLISHABLE_KEY"],
    [{ ...valid, VITE_SUPABASE_PUBLISHABLE_KEY: "sb_secret_should_never_be_here" }, "VITE_SUPABASE_PUBLISHABLE_KEY"],
    [{ ...valid, VITE_SUPABASE_PUBLISHABLE_KEY: serviceRoleJwt }, "VITE_SUPABASE_PUBLISHABLE_KEY"],
    [{ ...valid, VITE_AUTH_EMAIL_DOMAIN: "localhost" }, "VITE_AUTH_EMAIL_DOMAIN"],
    [{ ...valid, VITE_AUTH_EMAIL_DOMAIN: undefined }, "VITE_AUTH_EMAIL_DOMAIN"],
  ])("rejects invalid settings (%#)", (env, variable) => {
    expect(() => readAuthConfig(env)).toThrow(WebConfigError);
    try {
      readAuthConfig(env);
    } catch (error) {
      expect((error as WebConfigError).variable).toBe(variable);
      expect(String(error)).not.toContain("sb_secret_should_never_be_here");
    }
  });
});
