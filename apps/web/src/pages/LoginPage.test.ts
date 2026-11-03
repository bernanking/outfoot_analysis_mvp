import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory } from "vue-router";
import { createPinia, setActivePinia } from "pinia";
import PrimeVue from "primevue/config";

import LoginPage from "./LoginPage.vue";
import { createAppRouter } from "../router";
import { type SignInFailure } from "../services/auth";
import { installFakeStaffAuth } from "../test/fakeAuth";
import { useSessionStore } from "../stores/session";
import { syntheticMe } from "../test/session";

const mounted: Array<ReturnType<typeof mount>> = [];
const jsonResponse = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

// 로그인 전에는 저장된 세션이 없고, 로그인이 성공하면 접근 토큰이 생기는 가짜 인증 연동입니다.
const fakeAuth = (result: { ok: true } | { ok: false; reason: SignInFailure }) => installFakeStaffAuth(result.ok ? {} : { signInResult: result }).service;

async function openLogin(path = "/login") {
  const pinia = createPinia();
  setActivePinia(pinia);
  const router = createAppRouter(createMemoryHistory());
  await router.push(path);
  await router.isReady();
  const wrapper = mount(LoginPage, { attachTo: document.body, global: { plugins: [pinia, router, PrimeVue] } });
  mounted.push(wrapper);
  return { wrapper, router };
}

async function submit(wrapper: ReturnType<typeof mount>, id: string, password: string) {
  await wrapper.get("#login-id").setValue(id);
  await wrapper.get("#password").setValue(password);
  await wrapper.get("form").trigger("submit");
  await flushPromises();
}

beforeEach(() => vi.stubEnv("VITE_API_BASE_URL", "http://127.0.0.1:54321/functions/v1/api/v1"));
afterEach(() => {
  mounted.forEach((wrapper) => wrapper.unmount());
  mounted.length = 0;
  document.body.innerHTML = "";
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("staff login page (real authentication)", () => {
  it("shows Node login without reading or refreshing a legacy session", async () => {
    vi.stubEnv("VITE_PLATFORM", "node");
    const network = vi.fn(); vi.stubGlobal("fetch", network);
    const { wrapper } = await openLogin();
    expect(wrapper.text()).toContain("Node 환경 로그인");
    expect(wrapper.find("form").exists()).toBe(true);
    expect(wrapper.text()).not.toContain("실제 서버에 연결되어 있습니다");
    expect(network).not.toHaveBeenCalled();
  });
  // Task 5: 연결 현황 장문은 없애고, 검수 환경 안내는 화면 맨 위 띠 하나로 대신합니다(설계 9절).
  it("does not list connected screens and shows the review banner only when the public setting is true", async () => {
    vi.stubEnv("VITE_SYNTHETIC_ENVIRONMENT", "true");
    const on = await openLogin();
    expect(on.wrapper.find(".auth-footnote").exists()).toBe(false);
    expect(on.wrapper.get(".environment-banner").text()).toBe("합성 데이터 검수 환경 · 실제 환자 정보를 입력하지 마세요");
    on.wrapper.unmount();
    vi.stubEnv("VITE_SYNTHETIC_ENVIRONMENT", "false");
    const off = await openLogin();
    expect(off.wrapper.find(".environment-banner").exists()).toBe(false);
  });

  it("has no preview state tools and asks for both fields before calling Auth", async () => {
    const auth = fakeAuth({ ok: true });
    const { wrapper } = await openLogin();
    expect(wrapper.find("details.preview-tools").exists()).toBe(false);
    expect(wrapper.text()).not.toContain("인증 기능 미연결");
    await wrapper.get("form").trigger("submit");
    await flushPromises();
    expect(wrapper.text()).toContain("아이디를 입력해 주세요.");
    expect(auth.signIn).not.toHaveBeenCalled();
  });

  it.each(["/login", "/login?redirect=//evil.example"])("%s 로그인 기본 도착지는 홈이다", async path => {
    fakeAuth({ ok: true });
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse(200, { data: syntheticMe() })));
    const { wrapper, router } = await openLogin(path);
    await submit(wrapper, "practitioner.kim", "synthetic-pass-1");
    expect(router.currentRoute.value.path).toBe("/home");
  });

  it("logs in, confirms /me and returns to the requested screen", async () => {
    const auth = fakeAuth({ ok: true });
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse(200, { data: syntheticMe() })));
    const { wrapper, router } = await openLogin("/login?redirect=/patients/00000000-0000-4000-8000-0000000000a1");
    await submit(wrapper, "  Practitioner.KIM ", "synthetic-pass-1");
    expect(auth.signIn).toHaveBeenCalledWith("  Practitioner.KIM ", "synthetic-pass-1");
    expect(router.currentRoute.value.path).toBe("/patients/00000000-0000-4000-8000-0000000000a1");
    expect(useSessionStore().displayName).toBe("시술자 김");
  });

  it("shows a generic message for wrong credentials and clears the password", async () => {
    fakeAuth({ ok: false, reason: "INVALID_CREDENTIALS" });
    const { wrapper, router } = await openLogin();
    await submit(wrapper, "practitioner.kim", "wrong-pass-1");
    expect(wrapper.get('[role="alert"]').text()).toContain("아이디 또는 비밀번호를 확인해 주세요.");
    expect((wrapper.get("#password").element as HTMLInputElement).value).toBe("");
    expect(router.currentRoute.value.name).toBe("login");
  });

  it("explains a disabled business account after a successful Auth sign-in", async () => {
    const auth = fakeAuth({ ok: true });
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse(403, { error: { code: "ACCOUNT_DISABLED", message: "사용할 수 없는 계정", requestId: "r" } })));
    const { wrapper } = await openLogin();
    await submit(wrapper, "practitioner.choi", "synthetic-pass-1");
    expect(wrapper.text()).toContain("사용 중지된 계정입니다");
    expect(auth.signOut).toHaveBeenCalledTimes(1);
  });

  it("shows why the previous session ended", async () => {
    fakeAuth({ ok: true });
    const { wrapper } = await openLogin();
    useSessionStore().$patch({ notice: "EXPIRED" });
    await flushPromises();
    expect(wrapper.text()).toContain("로그인이 만료되었습니다");
  });
});
