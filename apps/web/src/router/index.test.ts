import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory } from "vue-router";
import { createPinia, setActivePinia } from "pinia";

import { createAppRouter, installSessionRedirect, safeRedirect } from "./index";
import { requestData } from "../services/http";
import { useSessionStore } from "../stores/session";
import { signInForTest, syntheticMe } from "../test/session";
import { installFakeStaffAuth } from "../test/fakeAuth";
import { z } from "zod";

const apiBaseUrl = "http://127.0.0.1:54321/functions/v1/api/v1";

// 저장된 세션(token)이 있는 가짜 인증 연동. 실제 세션 스토어·라우터·HTTP 서비스로 /me를 부릅니다.
const fakeAuth = (token: string | null) => installFakeStaffAuth({ token }).service;
const jsonResponse = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

beforeEach(() => {
  setActivePinia(createPinia());
  vi.stubEnv("VITE_API_BASE_URL", apiBaseUrl);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("loads only the login screen when entering without a session", async () => {
  fakeAuth(null);
  const router = createAppRouter(createMemoryHistory());
  await router.push("/login");
  const componentAt = (path: string) => router.resolve(path).matched.at(-1)?.components?.default;

  expect(componentAt("/login")).toEqual(expect.any(Object));
  for (const path of ["/consultations", "/patients", "/admin/users", "/q", "/capture/example-id"]) {
    expect(typeof componentAt(path), path).toBe("function");
  }
});

describe("T04 routes with a signed-in staff session", () => {
  it.each([
    ["/", "/consultations", "consultations"],
    ["/home", "/consultations", "consultations"],
    ["/admin/records", "/admin/records/consultations", "admin-consultation-records"],
    ["/admin/records/audit", "/admin/records/audit", "admin-audit-records"],
    ["/missing-screen", "/404", "not-found"],
  ])("resolves %s to %s", async (path, destination, name) => {
    await signInForTest(createPinia(), "ADMIN");
    const router = createAppRouter(createMemoryHistory());
    await router.push(path);
    await router.isReady();
    expect(router.currentRoute.value.path).toBe(destination);
    expect(router.currentRoute.value.name).toBe(name);
  });

  it("blocks a practitioner (role from /me) from administrator pages", async () => {
    await signInForTest(createPinia(), "PRACTITIONER");
    const router = createAppRouter(createMemoryHistory());
    await router.push("/admin/users");
    expect(router.currentRoute.value.path).toBe("/403");
  });

  it("hides logically deleted synthetic consultations from practitioners only", async () => {
    await signInForTest(createPinia(), "PRACTITIONER");
    const router = createAppRouter(createMemoryHistory());
    await router.push("/consultations/c-106-deleted/intake");
    expect(router.currentRoute.value.path).toBe("/404");
    await signInForTest(createPinia(), "ADMIN");
    const adminRouter = createAppRouter(createMemoryHistory());
    await adminRouter.push("/consultations/c-106-deleted/intake");
    expect(adminRouter.currentRoute.value.path).toBe("/consultations/c-106-deleted/intake");
  });

  it.each([
    "/consultations", "/patients", "/patients/new", "/patients/00000000-0000-4000-8000-0000000000a1/edit", "/consultations/new",
    "/consultations/c-101/intake", "/consultations/c-101/questionnaire",
    "/consultations/c-101/visit", "/consultations/c-101/media",
    "/consultations/c-101/analysis", "/consultations/c-101/result",
    "/consultations/c-101/print",
  ])("opens T04A screen %s", async (path) => {
    await signInForTest(createPinia());
    const router = createAppRouter(createMemoryHistory());
    await router.push(path);
    expect(router.currentRoute.value.path).toBe(path);
    expect(router.currentRoute.value.name).not.toBe("unknown-path");
  });
});

describe("staff authentication guard", () => {
  it("sends direct entry without a session to login and remembers the target", async () => {
    fakeAuth(null);
    const router = createAppRouter(createMemoryHistory());
    await router.push("/patients/00000000-0000-4000-8000-0000000000a1/edit?tab=history");
    expect(router.currentRoute.value.name).toBe("login");
    expect(router.currentRoute.value.query.redirect).toBe("/patients/00000000-0000-4000-8000-0000000000a1/edit?tab=history");
    expect(useSessionStore().status).toBe("anonymous");
  });

  it("restores a saved session through /me and attaches the staff token", async () => {
    const auth = fakeAuth("restored-access-token");
    const restoredToken = auth.peekStoredSession()!.accessToken;
    const fetcher = vi.fn(async (_url: string, init?: RequestInit) => {
      expect(new Headers(init?.headers).get("authorization")).toBe(`Bearer ${restoredToken}`);
      return jsonResponse(200, { data: syntheticMe("ADMIN") });
    });
    vi.stubGlobal("fetch", fetcher);
    const router = createAppRouter(createMemoryHistory());
    await router.push("/admin/users");
    expect(router.currentRoute.value.path).toBe("/admin/users");
    expect(fetcher).toHaveBeenCalledWith(`${apiBaseUrl}/me`, expect.anything());
    expect(useSessionStore().role).toBe("ADMIN");
  });

  it("signs out a restored session whose account is disabled and explains why", async () => {
    const auth = fakeAuth("disabled-access-token");
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse(403, { error: { code: "ACCOUNT_DISABLED", message: "사용할 수 없는 계정입니다.", requestId: "r" } })));
    const router = createAppRouter(createMemoryHistory());
    await router.push("/consultations");
    expect(router.currentRoute.value.name).toBe("login");
    expect(auth.signOut).toHaveBeenCalledTimes(1);
    expect(useSessionStore().notice).toBe("DISABLED");
  });

  it("keeps the saved session when /me cannot be reached and shows a connection notice", async () => {
    const auth = fakeAuth("valid-access-token");
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("offline"); }));
    const router = createAppRouter(createMemoryHistory());
    await router.push("/consultations");
    expect(router.currentRoute.value.name).toBe("login");
    expect(auth.signOut).not.toHaveBeenCalled();
    expect(useSessionStore().notice).toBe("NETWORK");
  });

  it("does not require staff login for the patient questionnaire or error pages", async () => {
    const auth = fakeAuth(null);
    for (const path of ["/q/preview-active", "/q/preview-active/complete", "/403", "/404"]) {
      const router = createAppRouter(createMemoryHistory());
      await router.push(path);
      expect(router.currentRoute.value.path).toBe(path);
    }
    expect(auth.getAccessToken).not.toHaveBeenCalled();
    expect(auth.getSessionUser).not.toHaveBeenCalled();
  });

  it("moves an already signed-in user away from the login screen to a safe target", async () => {
    await signInForTest(createPinia());
    const router = createAppRouter(createMemoryHistory());
    await router.push("/login?redirect=/patients");
    expect(router.currentRoute.value.path).toBe("/patients");
    const other = createAppRouter(createMemoryHistory());
    await other.push("/login?redirect=//evil.example/steal");
    expect(other.currentRoute.value.path).toBe("/consultations");
  });

  it("returns to login when a business API later reports AUTH_INVALID", async () => {
    const { service: auth } = await signInForTest(createPinia());
    const router = createAppRouter(createMemoryHistory());
    const stop = installSessionRedirect(router);
    await router.push("/patients");
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse(401, { error: { code: "AUTH_INVALID", message: "만료", requestId: "r" } })));
    await expect(requestData("/patients", z.unknown())).rejects.toMatchObject({ code: "AUTH_INVALID" });
    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe("login"));
    expect(router.currentRoute.value.query.redirect).toBe("/patients");
    expect(useSessionStore().notice).toBe("EXPIRED");
    expect(auth.signOut).toHaveBeenCalledTimes(1);
    stop();
  });
});

describe("login redirect target", () => {
  it.each([
    [undefined, "/consultations"],
    ["/capture/00000000-0000-4000-8000-000000000102", "/capture/00000000-0000-4000-8000-000000000102"],
    ["/patients?q=1", "/patients?q=1"],
    ["//evil.example", "/consultations"],
    ["/\\evil.example", "/consultations"],
    ["https://evil.example", "/consultations"],
    ["/login?redirect=/x", "/consultations"],
    [["/patients", "/admin/users"], "/patients"],
  ])("maps %j to %j", (value, expected) => {
    expect(safeRedirect(value as never)).toBe(expected);
  });
});
