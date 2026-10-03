import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import { createMemoryHistory } from "vue-router";

import { createAppRouter } from "../router";
import { setStaffAuthForTest, StaffAuthUnavailableError } from "../services/auth";
import { installFakeStaffAuth } from "../test/fakeAuth";
import { useSessionStore } from "./session";
import { syntheticMe } from "../test/session";

// 결함 3(로그인 뒤 /me 재확인)·결함 4(늦은 /me 응답) 회귀 테스트. 실제 세션 스토어·라우터·HTTP 서비스를 쓰고
// 인증 연동(가짜)과 /me 응답(fetch)만 바꿉니다. 스토어를 직접 $patch하지 않습니다.
const apiBaseUrl = "http://127.0.0.1:54321/functions/v1/api/v1";
const ok = (body: unknown) => new Response(JSON.stringify({ data: body }), { status: 200, headers: { "content-type": "application/json" } });
const fail = (status: number, code: string) => new Response(JSON.stringify({ error: { code, message: "합성 오류", requestId: "r" } }), { status, headers: { "content-type": "application/json" } });

// 공용 가짜 인증 연동(저장 세션·다른 탭 변화 흉내). 실제 SDK·저장소 경합은 session.sdk.test.ts에서 확인합니다.
function fakeAuth() {
  const fake = installFakeStaffAuth();
  return { service: fake.service, setToken: fake.setToken, otherTabSignOut: fake.otherTabSignOut };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => { resolve = r; });
  return { promise, resolve };
}

beforeEach(() => {
  setActivePinia(createPinia());
  vi.stubEnv("VITE_API_BASE_URL", apiBaseUrl);
});
afterEach(() => {
  setStaffAuthForTest(null);
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("결함 3 · 로그인 뒤 역할·활성 상태 재확인", () => {
  it("re-reads /me before an administrator route, so a demoted admin gets /403 but keeps practitioner screens", async () => {
    const { setToken } = fakeAuth();
    setToken("access-token");
    let role: "ADMIN" | "PRACTITIONER" = "ADMIN";
    const fetcher = vi.fn(async () => ok(syntheticMe(role)));
    vi.stubGlobal("fetch", fetcher);
    const router = createAppRouter(createMemoryHistory());
    await router.push("/admin/users");
    expect(router.currentRoute.value.path).toBe("/admin/users");
    role = "PRACTITIONER";
    await router.push("/consultations");
    await router.push("/admin/users");
    expect(router.currentRoute.value.path).toBe("/403");
    expect(useSessionStore().role).toBe("PRACTITIONER");
    expect(useSessionStore().status).toBe("authenticated");
    await router.push("/patients");
    expect(router.currentRoute.value.path).toBe("/patients");
  });

  it("ends the session when a later /me says the account was disabled", async () => {
    const { setToken, service } = fakeAuth();
    setToken("access-token");
    let disabled = false;
    vi.stubGlobal("fetch", vi.fn(async () => (disabled ? fail(403, "ACCOUNT_DISABLED") : ok(syntheticMe("ADMIN")))));
    const router = createAppRouter(createMemoryHistory());
    await router.push("/admin/users");
    disabled = true;
    await router.push("/admin/records/audit");
    expect(router.currentRoute.value.name).toBe("login");
    expect(useSessionStore().notice).toBe("DISABLED");
    expect(service.signOut).toHaveBeenCalled();
  });

  it("does not log out on infrastructure failures, but does not open admin routes without a fresh check", async () => {
    const { setToken, service } = fakeAuth();
    setToken("access-token");
    let down = false;
    vi.stubGlobal("fetch", vi.fn(async () => (down ? fail(500, "INTERNAL_ERROR") : ok(syntheticMe("ADMIN")))));
    const router = createAppRouter(createMemoryHistory());
    await router.push("/admin/users");
    down = true;
    await router.push("/consultations");
    expect(router.currentRoute.value.path).toBe("/consultations");
    await router.push("/admin/records/consultations");
    expect(router.currentRoute.value.path).toBe("/error");
    expect(useSessionStore().status).toBe("authenticated");
    expect(service.signOut).not.toHaveBeenCalled();
  });

  it("keeps the session when the token refresh itself is failing (outage), and sends admin routes to /error", async () => {
    const { setToken, service } = fakeAuth();
    setToken("access-token");
    vi.stubGlobal("fetch", vi.fn(async () => ok(syntheticMe("ADMIN"))));
    const router = createAppRouter(createMemoryHistory());
    await router.push("/admin/users");
    service.getAccessToken.mockRejectedValue(new StaffAuthUnavailableError());
    service.getSessionUser.mockRejectedValue(new StaffAuthUnavailableError());
    await router.push("/admin/records/audit");
    expect(router.currentRoute.value.path).toBe("/error");
    expect(useSessionStore().status).toBe("authenticated");
    expect(service.signOut).not.toHaveBeenCalled();
  });

  it("revalidates ordinary staff routes once the last check is older than the freshness window", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { setToken } = fakeAuth();
    setToken("access-token");
    const fetcher = vi.fn(async () => ok(syntheticMe()));
    vi.stubGlobal("fetch", fetcher);
    const router = createAppRouter(createMemoryHistory());
    await router.push("/consultations");
    await router.push("/patients");
    expect(fetcher).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(61_000);
    await router.push("/consultations/new");
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("shares one /me request between concurrent revalidations", async () => {
    const { setToken } = fakeAuth();
    setToken("access-token");
    const fetcher = vi.fn(async () => ok(syntheticMe("ADMIN")));
    vi.stubGlobal("fetch", fetcher);
    const session = useSessionStore();
    await session.ensureRestored();
    await Promise.all([session.revalidate(0), session.revalidate(0), session.revalidate(0)]);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
});

describe("결함 4 · 종료·교체된 세션의 늦은 /me 응답", () => {
  it("ignores a late /me after another tab signed out during login", async () => {
    const { otherTabSignOut } = fakeAuth();
    const me = deferred<Response>();
    vi.stubGlobal("fetch", vi.fn(() => me.promise));
    const session = useSessionStore();
    const pending = session.login("practitioner.kim", "synthetic-pass-1");
    await vi.waitFor(() => expect(fetch).toHaveBeenCalled());
    otherTabSignOut();
    me.resolve(ok(syntheticMe("ADMIN")));
    const result = await pending;
    expect(result).toEqual({ ok: false, reason: "INTERRUPTED" });
    expect(session.status).not.toBe("authenticated");
    expect(session.me).toBeNull();
    const router = createAppRouter(createMemoryHistory());
    await router.push("/admin/users");
    expect(router.currentRoute.value.name).toBe("login");
  });

  it("ignores a late /me success after the user logged out", async () => {
    fakeAuth();
    const me = deferred<Response>();
    vi.stubGlobal("fetch", vi.fn(() => me.promise));
    const session = useSessionStore();
    const pending = session.login("practitioner.kim", "synthetic-pass-1");
    await vi.waitFor(() => expect(fetch).toHaveBeenCalled());
    await session.logout();
    me.resolve(ok(syntheticMe("ADMIN")));
    await pending;
    expect(session.status).toBe("anonymous");
    expect(session.notice).toBe("SIGNED_OUT");
  });

  it("does not let an older login failure undo a newer successful login", async () => {
    const { service } = fakeAuth();
    const first = deferred<Response>();
    let call = 0;
    vi.stubGlobal("fetch", vi.fn(() => (++call === 1 ? first.promise : Promise.resolve(ok(syntheticMe("ADMIN"))))));
    const session = useSessionStore();
    const older = session.login("practitioner.choi", "synthetic-pass-1");
    await vi.waitFor(() => expect(call).toBe(1));
    await expect(session.login("admin.park", "synthetic-pass-1")).resolves.toEqual({ ok: true });
    first.resolve(fail(403, "ACCOUNT_DISABLED"));
    await older;
    expect(session.status).toBe("authenticated");
    expect(session.role).toBe("ADMIN");
    expect(service.signOut).not.toHaveBeenCalled();
  });

  it("does not let a slow restore overwrite a login that finished first", async () => {
    const { setToken } = fakeAuth();
    setToken("stored-token");
    const restoreMe = deferred<Response>();
    let call = 0;
    vi.stubGlobal("fetch", vi.fn(() => (++call === 1 ? restoreMe.promise : Promise.resolve(ok(syntheticMe("ADMIN"))))));
    const session = useSessionStore();
    const restoring = session.ensureRestored();
    await vi.waitFor(() => expect(call).toBe(1));
    await expect(session.login("admin.park", "synthetic-pass-1")).resolves.toEqual({ ok: true });
    restoreMe.resolve(fail(401, "AUTH_INVALID"));
    await restoring;
    expect(session.status).toBe("authenticated");
    expect(session.role).toBe("ADMIN");
  });

  it("subscribes to auth events once and only while needed", async () => {
    const { service, setToken } = fakeAuth();
    setToken("access-token");
    vi.stubGlobal("fetch", vi.fn(async () => ok(syntheticMe())));
    const session = useSessionStore();
    await session.ensureRestored();
    await session.logout();
    await session.login("practitioner.kim", "synthetic-pass-1");
    await session.login("practitioner.kim", "synthetic-pass-1");
    expect(service.onSessionChange.mock.calls.length).toBe(1);
  });
});
