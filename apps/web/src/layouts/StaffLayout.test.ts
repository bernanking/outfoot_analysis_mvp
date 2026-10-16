import { mount, flushPromises } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import { createMemoryHistory } from "vue-router";
import { createPinia } from "pinia";
import type { StaffRole } from "@outfoot/contracts";

import { createAppRouter } from "../router";
import { useSessionStore } from "../stores/session";
import { signInForTest, syntheticMe } from "../test/session";
import StaffLayout from "./StaffLayout.vue";

const mounted: Array<ReturnType<typeof mount>> = [];

afterEach(() => {
  mounted.forEach((wrapper) => wrapper.unmount());
  mounted.length = 0;
  document.body.innerHTML = "";
});

async function mountLayout(path = "/consultations", role: StaffRole = "PRACTITIONER") {
  const pinia = createPinia();
  const auth = await signInForTest(pinia, role);
  const router = createAppRouter(createMemoryHistory());
  await router.push(path);
  await router.isReady();
  const wrapper = mount(StaffLayout, {
    attachTo: document.body,
    global: { plugins: [pinia, router], stubs: { RouterView: true } },
  });
  mounted.push(wrapper);
  return { wrapper, router, pinia, auth };
}

describe("staff layout with a signed-in session", () => {
  it.each([
    ["/consultations/c-103/visit", "/consultations"],
    ["/consultations/c-101/print", "/consultations"],
    ["/patients/00000000-0000-4000-8000-0000000000a1", "/patients"],
    ["/consultations/new", "/consultations/new"],
    ["/patients/new", "/patients/new"],
  ])("keeps the parent menu active on %s", async (path, activeHref) => {
    const { wrapper } = await mountLayout(path);
    const active = wrapper.findAll(".nav-link.nav-link--active");
    expect(active).toHaveLength(1);
    expect(active[0].attributes("href")).toBe(activeHref);
  });

  it("shows the signed-in user and organization from /me, without a preview role switcher", async () => {
    const { wrapper } = await mountLayout("/consultations/c-101/visit");
    expect(wrapper.get(".current-user").text()).toBe("시술자 김 · 시술자");
    expect(wrapper.get(".organization-name").text()).toBe("OUTFOOT 합성 기관");
    expect(wrapper.find("#preview-role").exists()).toBe(false);
    expect(wrapper.find(".topbar-user details.preview-tools").exists()).toBe(false);
    // 실제 로그인·실제 연결 화면(환자 관리, T06 상담 목록·접수, 관리자는 사용자 관리)과 합성 시안 화면(상담 작업)을 구분해 표시합니다.
    expect(wrapper.get(".desktop-preview-badge").text()).toBe("업무 화면 시안 · 합성 데이터");
    const foot = wrapper.get(".sidebar-foot").text();
    expect(foot).toContain("로그인: 실제 인증 연결");
    expect(foot).toContain("실제 연결: 환자·상담·질문지·방문·사진·분석 작업·최종결과·인쇄");
    expect(foot).not.toContain("사용자 관리");
    expect(foot).toContain("합성 시안: 예시 상담 작업(사진·분석·결과 포함) 화면");
    expect(foot).not.toContain("기능 미연결");
  });

  it("switches the top badge by route: connected screens say so, synthetic screens stay labelled as previews", async () => {
    const patients = await mountLayout("/patients");
    expect(patients.wrapper.get(".desktop-preview-badge").text()).toBe("실제 서버 연결 화면");
    expect(patients.wrapper.get(".mobile-preview-badge").text()).toBe("실제");
    for (const path of ["/consultations", "/consultations/new", "/consultations/00000000-0000-4000-8000-000000000101/intake", "/consultations/00000000-0000-4000-8000-000000000101/questionnaire", "/consultations/00000000-0000-4000-8000-000000000101/visit"]) {
      await patients.router.push(path);
      await flushPromises();
      expect(patients.wrapper.get(".desktop-preview-badge").text()).toBe("실제 서버 연결 화면");
    }
    await patients.router.push("/consultations/c-101/questionnaire");
    await flushPromises();
    expect(patients.wrapper.get(".desktop-preview-badge").text()).toBe("업무 화면 시안 · 합성 데이터");
    const admin = await mountLayout("/admin/users", "ADMIN");
    expect(admin.wrapper.get(".desktop-preview-badge").text()).toBe("실제 서버 연결 화면");
    expect(admin.wrapper.get(".sidebar-foot").text()).toContain("실제 연결: 환자·상담·질문지·방문·사진·분석 작업·최종결과·인쇄 · 사용자·기록 관리");
    expect(admin.wrapper.get(".sidebar-foot").text()).toContain("합성 시안: 예시 상담 작업(사진·분석·결과 포함)·기록 예시 화면");
    await admin.router.push("/admin/records/audit");
    await flushPromises();
    expect(admin.wrapper.get(".desktop-preview-badge").text()).toBe("실제 서버 연결 화면");
    await admin.router.push("/preview/admin/records/audit");
    await flushPromises();
    expect(admin.wrapper.get(".desktop-preview-badge").text()).toBe("업무 화면 시안 · 합성 데이터");
  });

  it("shows operations links only when /me says ADMIN", async () => {
    const practitioner = await mountLayout();
    expect(practitioner.wrapper.find('a[href="/admin/users"]').exists()).toBe(false);
    const admin = await mountLayout("/consultations", "ADMIN");
    expect(admin.wrapper.get(".current-user").text()).toBe("관리자 박 · 관리자");
    expect(admin.wrapper.find('a[href="/admin/users"]').exists()).toBe(true);
    expect(admin.wrapper.find('a[href="/admin/records/audit"]').exists()).toBe(true);
  });

  it("signs out through the auth service and returns to the login screen", async () => {
    const { wrapper, router, auth } = await mountLayout("/patients");
    const signOut = auth.service.signOut;
    expect(wrapper.findAll("button").filter((button) => button.text() === "로그아웃")).toHaveLength(2);
    await wrapper.get(".logout-link").trigger("click");
    await flushPromises();
    expect(signOut).toHaveBeenCalledTimes(1);
    expect(useSessionStore().status).toBe("anonymous");
    expect(useSessionStore().notice).toBe("SIGNED_OUT");
    expect(router.currentRoute.value.name).toBe("login");
  });

  it("moves focus into the menu and restores it on Escape", async () => {
    const { wrapper } = await mountLayout();
    const toggle = wrapper.get<HTMLButtonElement>(".menu-toggle");
    await toggle.trigger("click");
    await flushPromises();

    expect(document.activeElement).toBe(wrapper.get('a[href="/consultations"].nav-link').element);
    expect(wrapper.get(".staff-content").attributes("inert")).toBeDefined();

    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    await flushPromises();
    expect(document.activeElement).toBe(toggle.element);
    expect(wrapper.get(".staff-content").attributes("inert")).toBeUndefined();
  });

  it("closes the menu and releases inert when the current route link is clicked", async () => {
    const { wrapper } = await mountLayout();
    await wrapper.get(".menu-toggle").trigger("click");
    await flushPromises();

    await wrapper.get('a[href="/consultations"].nav-link').trigger("click");
    await flushPromises();

    expect(wrapper.get(".menu-toggle").attributes("aria-expanded")).toBe("false");
    expect(wrapper.find(".mobile-scrim").exists()).toBe(false);
    expect(wrapper.get(".staff-content").attributes("inert")).toBeUndefined();
    expect(document.activeElement).toBe(wrapper.get("#main-content").element);
  });

  it("leaves an administrator page when the /me role changes to practitioner", async () => {
    const { router } = await mountLayout("/admin/users", "ADMIN");
    useSessionStore().$patch({ me: syntheticMe("PRACTITIONER") });
    await flushPromises();
    expect(router.currentRoute.value.path).toBe("/403");
  });
});
