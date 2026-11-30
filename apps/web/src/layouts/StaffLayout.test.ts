import { mount, flushPromises } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory } from "vue-router";
import { createPinia, setActivePinia } from "pinia";
import PrimeVue from "primevue/config";
import type { StaffRole } from "@outfoot/contracts";

import { createAppRouter } from "../router";
import { useSessionStore } from "../stores/session";
import { meResponse, signInForTest, syntheticMe } from "../test/session";
import { setStaffAuthForTest } from "../services/auth";
import { createNodeStaffAuth } from "../services/nodeAuth";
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
    global: { plugins: [pinia, router, PrimeVue], stubs: { RouterView: true } },
  });
  mounted.push(wrapper);
  return { wrapper, router, pinia, auth };
}

describe("staff layout with a signed-in session", () => {
  it.each(["PRACTITIONER", "ADMIN"] as const)("%s 메뉴를 상담·고객 순으로 보이고 관리자만 관리 3개를 본다", async (role) => {
    const { wrapper } = await mountLayout("/home", role);
    expect(wrapper.find('.sidebar a[href="/consultations/new"]').exists()).toBe(false);
    expect(wrapper.findAll(".side-nav .nav-text").map(link => link.text())).toEqual(role === "ADMIN"
      ? ["상담", "고객", "사용자", "상담 기록", "감사 기록"] : ["상담", "고객"]);
    expect(wrapper.find(".nav-heading").exists()).toBe(false);
    expect(wrapper.get(".brand--sidebar").attributes()).toMatchObject({ href: "/consultations", "aria-label": "OUTFOOT 상담" });
  });

  it("사이드바의 5개 링크는 서로 다른 그림과 이름 툴팁을 제공한다", async () => {
    const { wrapper } = await mountLayout("/consultations/00000000-0000-4000-8000-000000000102/visit", "ADMIN");
    const links = wrapper.findAll(".nav-link");
    expect(links.map(link => link.attributes("title"))).toEqual(["상담", "고객", "사용자", "상담 기록", "감사 기록"]);
    const drawings = links.map(link => {
      const icon = link.get("svg.nav-icon");
      expect(icon.attributes("aria-hidden")).toBe("true");
      expect(icon.attributes("focusable")).toBe("false");
      expect(icon.find("text").exists()).toBe(false);
      expect(icon.text()).toBe("");
      return icon.element.innerHTML;
    });
    expect(new Set(drawings).size).toBe(5);
  });

  it("촬영 전용 경로는 사이드바·메뉴 토글 없이 계정 머리만 두고 다른 경로에서 메뉴를 복구한다", async () => {
    const { wrapper, router } = await mountLayout("/capture/00000000-0000-4000-8000-000000000102");
    expect(router.currentRoute.value.name).toBe("capture");
    expect(wrapper.classes()).toContain("staff-layout--capture");
    expect(wrapper.find(".sidebar").exists()).toBe(false); expect(wrapper.find(".menu-toggle").exists()).toBe(false);
    expect(wrapper.find(".preview-badge").exists()).toBe(false); expect(wrapper.get(".current-user").text()).toContain("시술자 김");
    expect(wrapper.get(".logout-link").text()).toBe("로그아웃");
    await router.push("/patients"); await flushPromises();
    expect(wrapper.find(".sidebar").exists()).toBe(true); expect(wrapper.find(".menu-toggle").exists()).toBe(true);
  });
  it("uses the same sidebar on consultation and patient routes with no width toggle", async () => {
    const { wrapper, router } = await mountLayout("/consultations/00000000-0000-4000-8000-000000000102/visit");
    expect(wrapper.classes()).toEqual(["staff-layout"]);
    expect(wrapper.find(".sidebar-compact-toggle").exists()).toBe(false);
    for (const link of wrapper.findAll(".nav-link")) {
      expect(link.attributes("aria-label")).toBeTruthy(); expect(link.find('[aria-hidden="true"]').exists()).toBe(true);
    }
    await router.push("/patients"); await flushPromises();
    expect(wrapper.classes()).toEqual(["staff-layout"]);
    expect(wrapper.find(".sidebar-compact-toggle").exists()).toBe(false);
  });
  it.each([
    ["/home", "/consultations"],
    ["/consultations/c-103/visit", "/consultations"],
    ["/consultations/c-101/print", "/consultations"],
    ["/patients/00000000-0000-4000-8000-0000000000a1/edit", "/patients"],
    ["/consultations/new", "/consultations"],
    ["/patients/new", "/patients"],
  ])("keeps the parent menu active on %s", async (path, activeHref) => {
    const { wrapper } = await mountLayout(path);
    const active = wrapper.findAll(".nav-link.nav-link--active");
    expect(active).toHaveLength(1);
    expect(active[0].attributes("href")).toBe(activeHref);
  });

  it("shows the signed-in user and role and omits the organization name from the header", async () => {
    const { wrapper } = await mountLayout("/consultations/c-101/visit");
    expect(wrapper.get(".current-user").text()).toBe("시술자 김 · 시술자");
    expect(wrapper.get(".staff-topbar").text()).not.toContain("OUTFOOT 합성 기관");
    expect(wrapper.find("#preview-role").exists()).toBe(false);
    expect(wrapper.find(".topbar-user details.preview-tools").exists()).toBe(false);
    // Task 5: 개발용 연결 표시를 없애고 합성 시안 경로(c-101)에서만 ‘시안’ 배지 하나를 남깁니다.
    expect(wrapper.get(".preview-badge").text()).toBe("시안");
    expect(wrapper.find(".desktop-preview-badge").exists()).toBe(false);
    expect(wrapper.find(".mobile-preview-badge").exists()).toBe(false);
    expect(wrapper.get(".sidebar-logout").text()).toBe("로그아웃");
  });

  it("shows no badge on connected screens and a single ‘시안’ badge only on synthetic preview routes", async () => {
    const patients = await mountLayout("/patients");
    expect(patients.wrapper.find(".preview-badge").exists()).toBe(false);
    for (const path of ["/consultations", "/consultations/new", "/consultations/00000000-0000-4000-8000-000000000101/intake", "/consultations/00000000-0000-4000-8000-000000000101/questionnaire", "/consultations/00000000-0000-4000-8000-000000000101/visit"]) {
      await patients.router.push(path);
      await flushPromises();
      expect(patients.wrapper.find(".preview-badge").exists(), path).toBe(false);
    }
    await patients.router.push("/consultations/c-101/questionnaire");
    await flushPromises();
    expect(patients.wrapper.get(".preview-badge").text()).toBe("시안");
    const admin = await mountLayout("/admin/users", "ADMIN");
    expect(admin.wrapper.find(".preview-badge").exists()).toBe(false);
    expect(admin.wrapper.get(".sidebar-logout").text()).toBe("로그아웃");
    await admin.router.push("/admin/records/audit");
    await flushPromises();
    expect(admin.wrapper.find(".preview-badge").exists()).toBe(false);
    await admin.router.push("/preview/admin/records/audit");
    await flushPromises();
    expect(admin.wrapper.get(".preview-badge").text()).toBe("시안");
  });

  it("keeps the workspace free of the environment banner in the local review build", async () => {
    vi.stubEnv("VITE_SYNTHETIC_ENVIRONMENT", "true");
    const { wrapper } = await mountLayout("/patients");
    expect(wrapper.find(".environment-banner").exists()).toBe(false);
    expect(wrapper.get(".current-user").text()).toContain("시술자");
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
    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe("login"));
  });

  it("메뉴를 열면 상담에 초점을 두고 Escape로 토글에 돌려준다", async () => {
    const { wrapper } = await mountLayout();
    const toggle = wrapper.get<HTMLButtonElement>(".menu-toggle");
    await toggle.trigger("click");
    await flushPromises();

    expect(document.activeElement).toBe(wrapper.get('.side-nav a[href="/consultations"]').element);
    expect(wrapper.get(".staff-content").attributes("inert")).toBeDefined();

    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    await flushPromises();
    expect(document.activeElement).toBe(toggle.element);
    expect(wrapper.get(".staff-content").attributes("inert")).toBeUndefined();
  });

  it("모바일 메뉴 바깥을 누르면 메뉴를 닫고 초점을 돌려준다", async () => {
    const { wrapper } = await mountLayout();
    const toggle = wrapper.get(".menu-toggle");
    await toggle.trigger("click");
    expect(wrapper.find('button[aria-label="메뉴 닫기"]').exists()).toBe(false);
    await wrapper.get(".mobile-scrim").trigger("click");
    await flushPromises();
    expect(toggle.attributes("aria-expanded")).toBe("false");
    expect(wrapper.find(".mobile-scrim").exists()).toBe(false);
    expect(wrapper.get(".staff-content").attributes("inert")).toBeUndefined();
    expect(document.activeElement).toBe(toggle.element);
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
    await vi.waitFor(() => expect(router.currentRoute.value.path).toBe("/403"));
  });
});

describe('temporary password prompt', () => {
  it.each(["PRACTITIONER", "ADMIN"] as const)("opens after an authenticated %s with an issued password enters the staff layout", async (role) => {
    const { pinia } = await mountLayout("/home", role);
    vi.stubEnv("VITE_PLATFORM", "node");
    const session = useSessionStore(pinia);
    session.me = { ...syntheticMe(role), user: { ...syntheticMe(role).user, passwordChangeRequired: true } };
    await flushPromises();
    const dialog = document.querySelector('[role="dialog"]');
    expect(dialog?.querySelector('h2')?.textContent).toBe("비밀번호 변경");
    expect(dialog?.querySelectorAll('input[type="password"]')).toHaveLength(3);
    const later = [...(dialog?.querySelectorAll('button') ?? [])].find(button => button.textContent?.trim() === "나중에");
    later?.click();
    await flushPromises();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    const reopen = document.querySelector<HTMLButtonElement>('button[data-test="change-temporary-password"]');
    reopen?.click();
    await flushPromises();
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();
  });
});

it("submits the own temporary password once and signs the staff UI out after success", async () => {
  const pinia = createPinia();
  setActivePinia(pinia);
  vi.stubEnv("VITE_PLATFORM", "node");
  const sessionId = "00000000-0000-4000-8000-000000000123";
  const me = syntheticMe("ADMIN");
  me.user.passwordChangeRequired = true;
  const submitted: { session: string | null; body: unknown }[] = [];
  const fetcher: typeof fetch = async (url, options) => {
    const path = String(url);
    if (path.endsWith("/auth/login")) return Response.json({ data: { ok: true } });
    if (path.endsWith("/auth/session")) return Response.json({ data: {
      authUserId: me.user.id, sessionId, expiresAt: "2030-01-01T00:00:00.000Z",
      lastLoginAt: null, authenticationCoverage: "CONFIRMED_PASSWORD_MISMATCH",
    } });
    if (path.endsWith("/me")) return meResponse(me);
    if (path.endsWith("/auth/change-password")) {
      submitted.push({
        session: new Headers(options?.headers).get("x-outfoot-session"),
        body: JSON.parse(String(options?.body)),
      });
      return Response.json({ data: { ok: true } });
    }
    return new Response(null, { status: 404 });
  };
  setStaffAuthForTest(createNodeStaffAuth({ fetcher, exclusive: work => work() }));
  vi.stubGlobal("fetch", fetcher);
  const session = useSessionStore(pinia);
  expect(await session.login(me.user.loginId, "synthetic-issued")).toEqual({ ok: true });
  const router = createAppRouter(createMemoryHistory());
  await router.push("/home");
  await router.isReady();
  mounted.push(mount(StaffLayout, {
    attachTo: document.body,
    global: { plugins: [pinia, router, PrimeVue], stubs: { RouterView: true } },
  }));
  await flushPromises();
  function fill(selector: string, value: string) {
    const field = document.querySelector<HTMLInputElement>(selector)!;
    field.value = value;
    field.dispatchEvent(new Event("input", { bubbles: true }));
  }
  fill("#staff-current-password", "synthetic-issued");
  fill("#staff-new-password", "synthetic-replacement");
  fill("#staff-confirm-password", "synthetic-mismatch");
  const form = document.querySelector('[role="dialog"] form')!;
  form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  await flushPromises();
  expect(submitted).toHaveLength(0);
  expect(document.querySelector('[role="dialog"]')?.textContent).toContain("일치하지 않습니다");
  fill("#staff-confirm-password", "synthetic-replacement");
  form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  await flushPromises();
  expect(submitted).toEqual([{ session: sessionId, body: {
    currentPassword: "synthetic-issued", newPassword: "synthetic-replacement",
  } }]);
  expect(session.status).toBe("anonymous");
  expect(session.notice).toBe("PASSWORD_CHANGED");
  expect(document.querySelector('[role="dialog"]')).toBeNull();
});
