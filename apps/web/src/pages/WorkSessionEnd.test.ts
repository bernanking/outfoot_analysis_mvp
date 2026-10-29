import { createPinia, setActivePinia } from "pinia";
import PrimeVue from "primevue/config";
import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory, RouterView } from "vue-router";
import { z } from "zod";

import { createAppRouter, installSessionRedirect } from "../router";
import { setStaffAuthForTest } from "../services/auth";
import { installFakeStaffAuth } from "../test/fakeAuth";
import { requestData } from "../services/http";
import { useSessionStore } from "../stores/session";
import { useWorkDraftStore } from "../stores/workDraft";
import { syntheticMe } from "../test/session";
import { appRoot, bodyFind, bodyGet } from "../test/dom";

// 결함 2 회귀 테스트: 실제 직원 레이아웃·상담 작업 화면·라우터·세션 스토어를 함께 띄우고 인증 연동과 /me 응답만 바꿉니다.
const apiBaseUrl = "http://127.0.0.1:54321/functions/v1/api/v1";
const mounted: Array<ReturnType<typeof mount>> = [];
const stops: Array<() => void> = [];

// 저장 세션이 있는 상태로 시작하는 공용 가짜 인증 연동(다른 탭 로그아웃 흉내 포함).
function fakeAuth() {
  const fake = installFakeStaffAuth({ token: "access-token" });
  return { service: fake.service, otherTabSignOut: fake.otherTabSignOut };
}

async function openWork(path = "/consultations/c-101/visit") {
  const pinia = createPinia();
  setActivePinia(pinia);
  const router = createAppRouter(createMemoryHistory());
  stops.push(installSessionRedirect(router));
  await router.push(path);
  await router.isReady();
  const wrapper = mount({ components: { RouterView }, template: "<RouterView />" }, { attachTo: appRoot(), global: { plugins: [pinia, router, PrimeVue] } });
  mounted.push(wrapper);
  await flushPromises();
  return { wrapper, router };
}
const v02 = (wrapper: ReturnType<typeof mount>) => wrapper.get<HTMLTextAreaElement>('[placeholder="오늘 가장 먼저 다룰 불편과 목표"]');
const dialogButton = (wrapper: ReturnType<typeof mount>, label: string) => bodyGet('[role="dialog"]').findAll("button").find((button) => button.text() === label)!;

beforeEach(() => {
  vi.stubEnv("VITE_API_BASE_URL", apiBaseUrl);
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ data: syntheticMe() }), { status: 200 })));
});
afterEach(() => {
  mounted.forEach((wrapper) => wrapper.unmount());
  mounted.length = 0;
  stops.splice(0).forEach((stop) => stop());
  document.body.innerHTML = "";
  setStaffAuthForTest(null);
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("결함 2 · 미저장 입력과 로그아웃·인증 종료", () => {
  it("asks about unsaved input before signing out, and keeps the session and input when cancelled", async () => {
    const { service } = fakeAuth();
    const { wrapper, router } = await openWork();
    await v02(wrapper).setValue("합성 주호소");
    await wrapper.get(".logout-link").trigger("click");
    await flushPromises();
    expect(bodyFind('[role="dialog"]')).not.toBeNull();
    expect(useSessionStore().status).toBe("authenticated");
    expect(service.signOut).not.toHaveBeenCalled();
    await dialogButton(wrapper, "계속 작성").trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.path).toBe("/consultations/c-101/visit");
    expect(useSessionStore().status).toBe("authenticated");
    expect(v02(wrapper).element.value).toBe("합성 주호소");

    await wrapper.get(".logout-link").trigger("click");
    await flushPromises();
    await dialogButton(wrapper, "저장하지 않고 이동").trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.name).toBe("login");
    expect(router.currentRoute.value.query.redirect).toBeUndefined();
    expect(useSessionStore().status).toBe("anonymous");
    expect(useSessionStore().notice).toBe("SIGNED_OUT");
    expect(service.signOut).toHaveBeenCalledTimes(1);
    expect(useWorkDraftStore().isDirty("c-101")).toBe(false);
    expect(Object.keys(useWorkDraftStore().drafts)).toEqual([]);
  });

  it("is not blocked by the unsaved-input guard when a business API reports AUTH_INVALID", async () => {
    fakeAuth();
    const { wrapper, router } = await openWork();
    await v02(wrapper).setValue("합성 주호소");
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: { code: "AUTH_INVALID", message: "만료", requestId: "r" } }), { status: 401 })));
    await expect(requestData("/patients", z.unknown())).rejects.toMatchObject({ code: "AUTH_INVALID" });
    await flushPromises();
    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe("login"));
    expect(bodyFind('[role="dialog"]')).toBeNull();
    expect(useSessionStore().notice).toBe("EXPIRED");
    expect(Object.keys(useWorkDraftStore().drafts)).toEqual([]);
  });

  it("is not blocked when another tab signs out", async () => {
    const { otherTabSignOut } = fakeAuth();
    const { wrapper, router } = await openWork();
    await v02(wrapper).setValue("합성 주호소");
    otherTabSignOut();
    await flushPromises();
    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe("login"));
    expect(bodyFind('[role="dialog"]')).toBeNull();
    expect(Object.keys(useWorkDraftStore().drafts)).toEqual([]);
  });

  it("does not show the previous user's draft to the next user on the same browser", async () => {
    fakeAuth();
    const { wrapper, router } = await openWork();
    await v02(wrapper).setValue("이전 사용자 합성 입력");
    await wrapper.get(".logout-link").trigger("click");
    await flushPromises();
    await dialogButton(wrapper, "저장하지 않고 이동").trigger("click");
    await flushPromises();
    await useSessionStore().login("admin.park", "synthetic-pass-1");
    await router.push("/consultations/c-101/visit");
    await flushPromises();
    expect(v02(wrapper).element.value).toBe("");
  });
});
