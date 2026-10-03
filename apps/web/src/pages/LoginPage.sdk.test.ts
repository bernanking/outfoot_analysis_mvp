import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory, RouterView } from "vue-router";
import { createPinia, setActivePinia } from "pinia";
import PrimeVue from "primevue/config";

import { createAppRouter } from "../router";
import { authStorageKey, createStaffAuth, setStaffAuthForTest } from "../services/auth";
import { createAuthNetwork, sdkTestConfig, users } from "../test/sdkHarness";
import { syntheticMe, testApiBaseUrl } from "../test/session";

// 재검토 P1(입력 검증 실패 시 이전 로그인 취소 누락)의 화면 재현 회귀 테스트.
// 실제 로그인 화면·라우터·세션 스토어와 설치된 @supabase/auth-js·jsdom 저장소를 쓰고 Auth 네트워크 응답만 흉내 냅니다.

const mounted: Array<ReturnType<typeof mount>> = [];
const clients: Array<{ stopAutoRefresh(): void }> = [];
function tab(network: ReturnType<typeof createAuthNetwork>, events: Window | null = window) {
  const { service, client } = createStaffAuth(sdkTestConfig, { storage: window.localStorage, fetch: network.fetch, events });
  clients.push(client as unknown as { stopAutoRefresh(): void });
  return service;
}

async function submit(wrapper: ReturnType<typeof mount>, id: string, password: string) {
  await wrapper.get("#login-id").setValue(id);
  await wrapper.get("#password").setValue(password);
  await wrapper.get("form").trigger("submit");
  await flushPromises();
}

beforeEach(() => {
  localStorage.clear();
  setActivePinia(createPinia());
  vi.stubGlobal("BroadcastChannel", undefined);
  vi.stubEnv("VITE_API_BASE_URL", testApiBaseUrl);
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ data: syntheticMe() }), { status: 200 })));
});
afterEach(() => {
  mounted.forEach((wrapper) => wrapper.unmount());
  mounted.length = 0;
  clients.splice(0).forEach((client) => client.stopAutoRefresh());
  document.body.innerHTML = "";
  localStorage.clear();
});

describe("로그인 화면: 정상 로그인 응답 보류 → 다른 화면 → 복귀 → 형식 오류 재시도", () => {
  it.each([
    ["시술자", "practitioner.kim", users.kim.email],
    ["관리자", "admin.park", users.park.email],
  ])("%s 계정의 보류된 이전 응답이 나중에 와도 세션이 저장·복원되지 않는다", async (_label, loginId, email) => {
    const network = createAuthNetwork();
    network.addAccount(users.kim);
    network.addAccount(users.park);
    setStaffAuthForTest(tab(network));
    const pinia = createPinia();
    setActivePinia(pinia);
    const router = createAppRouter(createMemoryHistory());
    await router.push("/login");
    await router.isReady();
    const wrapper = mount({ components: { RouterView }, template: "<RouterView />" }, { attachTo: document.body, global: { plugins: [pinia, router, PrimeVue] } });
    mounted.push(wrapper);
    await flushPromises();

    network.holdNext();
    await submit(wrapper, loginId, "synthetic-pass-1");
    await vi.waitFor(() => expect(network.heldEmails()).toEqual([email]));
    await router.push("/q/preview-active");
    await flushPromises();
    await router.push("/login");
    await flushPromises();
    await submit(wrapper, "admin park", "synthetic-pass-1");
    expect(wrapper.get('[role="alert"]').text()).toContain("아이디 또는 비밀번호를 확인해 주세요.");
    expect(network.passwordRequests.length).toBe(1);

    network.releaseHeld(email);
    await flushPromises();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await flushPromises();
    expect(localStorage.getItem(authStorageKey)).toBeNull();
    expect(router.currentRoute.value.name).toBe("login");
    expect(await tab(network, null).getSessionUser()).toBeNull();
  });
});
