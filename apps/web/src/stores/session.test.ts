import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";

import { setStaffAuthForTest, type SignInResult } from "../services/auth";
import { installFakeStaffAuth } from "../test/fakeAuth";
import { useSessionStore } from "./session";
import { syntheticMe } from "../test/session";

const apiBaseUrl = "http://127.0.0.1:54321/functions/v1/api/v1";
const jsonResponse = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const apiError = (status: number, code: string) => jsonResponse(status, { error: { code, message: "합성 오류", requestId: "req" } });

// 저장 세션이 있는 상태로 시작하는 가짜 인증 연동(실제 스토어·HTTP 서비스로 /me를 부름).
function fakeAuth(signInResult?: SignInResult) {
  const fake = installFakeStaffAuth({ signInResult, token: "access-token" });
  return { service: fake.service, emitSignedOut: fake.otherTabSignOut };
}

beforeEach(() => {
  setActivePinia(createPinia());
  vi.stubEnv("VITE_API_BASE_URL", apiBaseUrl);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("session store login", () => {
  it("becomes authenticated only after /me confirms the business user", async () => {
    const { service } = fakeAuth();
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse(200, { data: syntheticMe("ADMIN") })));
    const session = useSessionStore();
    await expect(session.login(" Admin.Park ", "synthetic-pass-1")).resolves.toEqual({ ok: true });
    expect(service.signIn).toHaveBeenCalledWith(" Admin.Park ", "synthetic-pass-1");
    expect(session.status).toBe("authenticated");
    expect(session.role).toBe("ADMIN");
    expect(session.displayName).toBe("관리자 박");
  });

  it("passes Auth failures through without calling /me", async () => {
    fakeAuth({ ok: false, reason: "INVALID_CREDENTIALS" });
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    await expect(useSessionStore().login("practitioner.kim", "wrong-pass-1")).resolves.toEqual({ ok: false, reason: "INVALID_CREDENTIALS" });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it.each([
    [401, "AUTH_INVALID", "UNMAPPED"],
    [403, "ACCOUNT_DISABLED", "ACCOUNT_DISABLED"],
  ])("signs out again when /me answers %s %s", async (status, code, reason) => {
    const { service } = fakeAuth();
    vi.stubGlobal("fetch", vi.fn(async () => apiError(status, code)));
    const session = useSessionStore();
    await expect(session.login("practitioner.choi", "synthetic-pass-1")).resolves.toEqual({ ok: false, reason });
    expect(service.signOut).toHaveBeenCalledTimes(1);
    expect(session.status).toBe("anonymous");
    expect(session.me).toBeNull();
  });

  it("reports missing auth settings as CONFIG", async () => {
    setStaffAuthForTest(null);
    // 개발자 PC의 apps/web/.env.local과 관계없이 설정 누락을 재현합니다.
    for (const name of ["VITE_SUPABASE_URL", "VITE_SUPABASE_PUBLISHABLE_KEY", "VITE_AUTH_EMAIL_DOMAIN"]) vi.stubEnv(name, "");
    await expect(useSessionStore().login("practitioner.kim", "synthetic-pass-1")).resolves.toEqual({ ok: false, reason: "CONFIG" });
  });
});

describe("session store lifecycle", () => {
  it("logs out locally and records why", async () => {
    const { service } = fakeAuth();
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse(200, { data: syntheticMe() })));
    const session = useSessionStore();
    await session.login("practitioner.kim", "synthetic-pass-1");
    await session.logout();
    expect(service.signOut).toHaveBeenCalledTimes(1);
    expect(session.status).toBe("anonymous");
    expect(session.notice).toBe("SIGNED_OUT");
  });

  it("ends the session when another tab signs out", async () => {
    const { emitSignedOut } = fakeAuth();
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse(200, { data: syntheticMe() })));
    const session = useSessionStore();
    await session.login("practitioner.kim", "synthetic-pass-1");
    emitSignedOut();
    expect(session.status).toBe("anonymous");
    expect(session.notice).toBe("EXPIRED");
  });

  it("restores once even when the guard asks concurrently", async () => {
    const { service } = fakeAuth();
    const fetcher = vi.fn(async () => jsonResponse(200, { data: syntheticMe() }));
    vi.stubGlobal("fetch", fetcher);
    const session = useSessionStore();
    await Promise.all([session.ensureRestored(), session.ensureRestored()]);
    expect(service.getSessionUser).toHaveBeenCalled();
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(session.status).toBe("authenticated");
  });

  it("expires on business API auth failures only while authenticated and only for the current session's token", async () => {
    const { service } = fakeAuth();
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse(200, { data: syntheticMe() })));
    const session = useSessionStore();
    session.expire("AUTH_INVALID", "unrelated-token");
    expect(service.signOut).not.toHaveBeenCalled();
    await session.login("practitioner.kim", "synthetic-pass-1");
    const current = service.peekStoredSession()!;
    // 다른(이전) 세션 토큰으로 보낸 요청의 실패는 지금 세션을 끝내지 않습니다.
    session.expire("ACCOUNT_DISABLED", "header.eyJzdWIiOiJvdGhlciIsInNlc3Npb25faWQiOiJvbGQifQ.sig");
    expect(session.status).toBe("authenticated");
    session.expire("ACCOUNT_DISABLED", current.accessToken);
    expect(session.notice).toBe("DISABLED");
    expect(service.signOut).toHaveBeenCalledWith({ only: current });
  });

  it("treats AUTH_INVALID while restoring as an expired login, not an unmapped account", async () => {
    const { service } = fakeAuth();
    vi.stubGlobal("fetch", vi.fn(async () => apiError(401, "AUTH_INVALID")));
    const session = useSessionStore();
    await session.ensureRestored();
    expect(service.signOut).toHaveBeenCalledTimes(1);
    expect(session.notice).toBe("EXPIRED");
  });
});
