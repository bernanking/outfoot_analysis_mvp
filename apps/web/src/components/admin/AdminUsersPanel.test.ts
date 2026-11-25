import PrimeVue from "primevue/config";
import { createPinia, setActivePinia } from "pinia";
import { flushPromises, mount, DOMWrapper } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory } from "vue-router";
import AdminPage from "../../pages/AdminPage.vue";
import { createAppRouter, installSessionRedirect } from "../../router";
import { useSessionStore } from "../../stores/session";
import { installFakeAdminApi, seedAdminUsers } from "../../test/adminApi";
import { signInForTest, syntheticMe } from "../../test/session";
import { appRoot, bodyFind, bodyGet, chooseOption, closeOptionList, openOptions, topModalLayer } from "../../test/dom";

vi.mock("../../services/consultations", () => ({ searchConsultations: vi.fn(async () => ({ mode: "ALL", consultations: [], nextCursor: null })) }));

// 사용자 관리 화면(T03 후속)의 실제 API 연결 동작. 서버는 가짜 관리자 API(합성 데이터, 네트워크 흉내)이며
// 실제 서버 규칙·Supabase Auth 동작은 api-core 테스트와 로컬 통합 검사(npm run auth:check-admin-local)에서 따로 확인합니다.

const mounted: Array<ReturnType<typeof mount>> = [];
const stops: Array<() => void> = [];
afterEach(() => {
  mounted.splice(0).forEach((wrapper) => wrapper.unmount());
  stops.splice(0).forEach((stop) => stop());
  document.body.innerHTML = "";
  localStorage.clear();
  sessionStorage.clear();
});

async function openUsers(options: Parameters<typeof installFakeAdminApi>[0] = {}, beforeMount?: (api: ReturnType<typeof installFakeAdminApi>) => void) {
  const pinia = createPinia();
  setActivePinia(pinia);
  await signInForTest(pinia, "ADMIN");
  const api = installFakeAdminApi(options);
  beforeMount?.(api);
  const router = createAppRouter(createMemoryHistory());
  stops.push(installSessionRedirect(router));
  await router.push("/admin/users");
  await router.isReady();
  const wrapper = mount(AdminPage, { attachTo: appRoot(), global: { plugins: [pinia, router, PrimeVue] } });
  mounted.push(wrapper);
  await flushPromises();
  return { wrapper, router, api, session: useSessionStore(pinia) };
}

const rowFor = (wrapper: ReturnType<typeof mount>, text: string) => wrapper.findAll("tbody tr").find((row) => row.text().includes(text))!;
// 지금 조작할 수 있는 층의 버튼: 모달이 열려 있으면 최상위 모달 층(bodyButton과 같은 기준, R1·R7), 아니면 화면.
const button = (wrapper: ReturnType<typeof mount>, label: string) => (topModalLayer() ? [...topModalLayer()!.querySelectorAll("button")].map((item) => new DOMWrapper(item)) : wrapper.findAll("button")).find((item) => item.text() === label)!;
async function openAccount(wrapper: ReturnType<typeof mount>, name: string) {
  await wrapper.get(`button[aria-label="${name} 계정 관리"]`).trigger("click");
  await flushPromises();
  return bodyGet('[role="dialog"]');
}

describe("사용자 목록: 실제 API 연결", () => {
  it("marks the screen as connected, shows server statuses, and keeps synthetic sections labelled", async () => {
    const { wrapper, api, router } = await openUsers();
    expect(wrapper.text()).toContain("기관의 시술자·관리자 계정을 등록하고 사용 상태를 관리합니다.");   // Task 5: 화면별 한 줄 설명
    expect(api.adminRequests().map(r => r.path)).toEqual(["/admin/users", "/admin/recent-logins"]);
    expect(api.adminRequests().every(r => r.authorization?.startsWith("Bearer "))).toBe(true);
    expect(wrapper.text()).toContain("미확인");
    expect(wrapper.findAll("tbody tr")).toHaveLength(4);
    expect(rowFor(wrapper, "관리자 박").text()).toContain("본인");
    const choi = rowFor(wrapper, "시술자 최");
    expect(choi.text()).toContain("사용 중지");
    expect(choi.text()).toContain("로그인 차단 확인 필요");
    await wrapper.get('input[value="ATTENTION"]').setValue();
    expect(wrapper.findAll("tbody tr")).toHaveLength(1);
    await router.push("/admin/records/audit");
    await flushPromises();
    expect(wrapper.text()).toContain("감사 기록");
    expect(wrapper.text()).toContain("기록을 조회하지 못했습니다");
  });

  it("distinguishes loading, error with retry, and filtered-empty states", async () => {
    const { wrapper, api } = await openUsers({}, (fake) => {
      fake.state.hold = { method: "GET", pathPrefix: "/admin/users" };
    });
    expect(wrapper.text()).toContain("사용자 목록을 불러오는 중입니다.");
    api.failNext("GET", "/admin/users", { status: 500, code: "INTERNAL_ERROR" });
    api.state.hold = null;
    api.release();
    await flushPromises();
    expect(wrapper.get('[role="alert"]').text()).toContain("사용자 목록을 불러오지 못했습니다");
    await button(wrapper, "다시 시도").trigger("click");
    await flushPromises();
    expect(wrapper.findAll("tbody tr")).toHaveLength(4);
    await wrapper.get('input[type="search"]').setValue("없는 사람");
    expect(wrapper.text()).toContain("조건에 맞는 사용자가 없습니다");
  });

  it("goes to the 403 screen after re-checking /me when the server says the admin role is gone", async () => {
    const { router, api, session } = await openUsers({}, (fake) => {
      fake.failNext("GET", "/admin/users", { status: 403, code: "FORBIDDEN" });
      fake.state.me = syntheticMe("PRACTITIONER");
    });
    expect(router.currentRoute.value.name).toBe("forbidden");
    expect(session.status).toBe("authenticated");
    expect(session.role).toBe("PRACTITIONER");
    expect(api.state.requests.filter((request) => request.path === "/me").length).toBeGreaterThan(0);
  });

  it("ends the session and returns to login when a change is refused because the caller was deactivated", async () => {
    const { wrapper, router, api, session } = await openUsers();
    const dialog = await openAccount(wrapper, "시술자 김");
    await chooseOption(dialog.get('[role="combobox"]'), "관리자");
    await button(wrapper, "역할 변경").trigger("click");
    api.failNext("PATCH", "/admin/users/", { status: 403, code: "ACCOUNT_DISABLED" });
    await button(wrapper, "관리자로 변경 확정").trigger("click");
    await flushPromises();
    expect(session.status).toBe("anonymous");
    expect(session.notice).toBe("DISABLED");
    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe("login"));
  });
});

describe("사용자 등록", () => {
  it("closes the role dropdown before the registration dialog on Escape", async () => {
    const { wrapper } = await openUsers();
    await button(wrapper, "사용자 등록").trigger("click");
    const dialog = bodyGet('[role="dialog"]');
    const role = dialog.get("#admin-create-role");
    const options = await openOptions(role);
    expect(dialog.element.contains(options.element)).toBe(true);
    await closeOptionList(role);
    expect(document.body.contains(dialog.element)).toBe(true);
    await role.trigger("keydown", { key: "Escape", code: "Escape" });
    expect(bodyFind('[role="dialog"]')).toBeNull();
  });

  it("validates on the client, shows the normalized id, and never sends organization or role grounds", async () => {
    const { wrapper, api } = await openUsers();
    await button(wrapper, "사용자 등록").trigger("click");
    const dialog = bodyGet('[role="dialog"]');
    await dialog.findAll("input")[0].setValue("신규 직원");
    await dialog.findAll("input")[1].setValue("bad id");
    await dialog.get("form").trigger("submit");
    expect(dialog.text()).toContain("로그인 아이디는 3~32자");
    expect(api.adminRequests().filter((request) => request.method === "POST")).toHaveLength(0);
    await dialog.findAll("input")[1].setValue("  New.Staff ");
    expect(dialog.text()).toContain("저장될 아이디: new.staff");
    await chooseOption(dialog.get('[role="combobox"]'), "관리자");
    await dialog.get("form").trigger("submit");
    await flushPromises();
    const post = api.adminRequests().find((request) => request.method === "POST")!;
    expect(post.body).toEqual({ loginId: "  New.Staff ", displayName: "신규 직원", role: "ADMIN" });
  });

  it("blocks duplicate submits while the request is pending and shows the temporary password only in the handoff dialog", async () => {
    const { wrapper, api, router } = await openUsers();
    await button(wrapper, "사용자 등록").trigger("click");
    const dialog = bodyGet('[role="dialog"]');
    await dialog.findAll("input")[0].setValue("신규 직원");
    await dialog.findAll("input")[1].setValue("new.staff");
    api.state.hold = { method: "POST", pathPrefix: "/admin/users" };
    await dialog.get("form").trigger("submit");
    await dialog.get("form").trigger("submit");
    await flushPromises();
    expect(button(wrapper, "등록 중…").attributes("disabled")).toBeDefined();
    api.state.hold = null;
    api.release();
    await flushPromises();
    expect(api.adminRequests().filter((request) => request.method === "POST")).toHaveLength(1);
    const handoff = bodyGet('[role="dialog"]');
    expect(handoff.text()).toContain("임시 비밀번호 전달");
    expect(handoff.text()).toContain("관리자에게 초기화를 요청하도록 안내해 주세요");
    expect(handoff.get('.credential-notes').text()).not.toContain("직원");
    expect(handoff.get('[data-testid="temporary-password"]').text()).toBe("Synth-Temp-0001");
    expect(rowFor(wrapper, "신규 직원").text()).toContain("임시 비밀번호");
    expect(rowFor(wrapper, "신규 직원").text()).not.toContain("Synth-Temp-0001");
    // 바깥 클릭으로는 닫히지 않고, 닫으면 화면·URL·브라우저 저장소 어디에도 남지 않음
    await bodyGet(".dialog-backdrop").trigger("click");
    expect(bodyFind('[data-testid="temporary-password"]')).not.toBeNull();
    await button(wrapper, "전달했습니다 · 닫기").trigger("click");
    await flushPromises();
    expect(document.body.innerHTML).not.toContain("Synth-Temp-0001");
    expect(router.currentRoute.value.fullPath).toBe("/admin/users");
    const stored = [...Object.keys(localStorage).map((key) => localStorage.getItem(key)), ...Object.keys(sessionStorage).map((key) => sessionStorage.getItem(key))].join("\n");
    expect(stored).not.toContain("Synth-Temp-0001");
  });

  it("maps duplicate ids and server field errors to the form, and explains a lost response", async () => {
    const { wrapper, api } = await openUsers();
    await button(wrapper, "사용자 등록").trigger("click");
    const dialog = bodyGet('[role="dialog"]');
    await dialog.findAll("input")[0].setValue("중복");
    await dialog.findAll("input")[1].setValue("Practitioner.Kim");
    await dialog.get("form").trigger("submit");
    await flushPromises();
    expect(dialog.text()).toContain("합성 LOGIN_ID_TAKEN");
    api.failNext("POST", "/admin/users", { status: 400, code: "VALIDATION_ERROR", fieldErrors: { displayName: "이름을 1~40자로 입력해 주세요.", _unknown: "정의하지 않은 항목은 보낼 수 없습니다." } });
    await dialog.findAll("input")[1].setValue("other.staff");
    await dialog.get("form").trigger("submit");
    await flushPromises();
    expect(dialog.text()).toContain("이름을 1~40자로 입력해 주세요.");
    expect(dialog.text()).toContain("정의하지 않은 항목은 보낼 수 없습니다.");
    const listCalls = api.adminRequests().filter((request) => request.method === "GET").length;
    api.failNext("POST", "/admin/users", { status: 0, network: true });
    await dialog.get("form").trigger("submit");
    await flushPromises();
    expect(dialog.text()).toContain("등록 결과를 확인하지 못했습니다");
    expect(dialog.text()).toContain("'비밀번호 초기화'로 새로 발급");
    expect(api.adminRequests().filter((request) => request.method === "GET").length).toBeGreaterThan(listCalls);
  });
});

describe("계정 상태·역할·비밀번호", () => {
  it("deactivates after confirmation with only version and status, and reports the result", async () => {
    const { wrapper, api } = await openUsers();
    const dialog = await openAccount(wrapper, "시술자 김");
    await button(wrapper, "계정 사용 중지").trigger("click");
    expect(api.adminRequests().filter((request) => request.method === "PATCH")).toHaveLength(0);
    await button(wrapper, "사용 중지 확정").trigger("click");
    await flushPromises();
    expect(api.adminRequests().find((request) => request.method === "PATCH")).toMatchObject({ path: "/admin/users/00000000-0000-4000-8000-000000000011", body: { version: 2, status: "INACTIVE" } });
    expect(dialog.text()).toContain("계정을 사용 중지했습니다");
    expect(rowFor(wrapper, "시술자 김").text()).toContain("사용 중지");
  });

  it("does not hide an auth ban failure and retries only the sync", async () => {
    const { wrapper, api } = await openUsers();
    api.state.authSync = "FAILED";
    const dialog = await openAccount(wrapper, "시술자 김");
    await button(wrapper, "계정 사용 중지").trigger("click");
    await button(wrapper, "사용 중지 확정").trigger("click");
    await flushPromises();
    expect(dialog.text()).toContain("로그인 차단이 적용됐는지 확인하지 못했습니다");
    expect(rowFor(wrapper, "시술자 김").text()).toContain("로그인 차단 확인 필요");
    api.state.authSync = "APPLIED";
    await button(wrapper, "로그인 차단 다시 맞추기").trigger("click");
    await flushPromises();
    const patches = api.adminRequests().filter((request) => request.method === "PATCH");
    expect(patches.at(-1)?.body).toEqual({ version: 3, status: "INACTIVE" });
    expect(dialog.text()).toContain("로그인 차단 상태를 다시 맞췄습니다");
    expect(rowFor(wrapper, "시술자 김").text()).not.toContain("로그인 차단 확인 필요");
  });

  // 결함 2·3(T03 후속 검토): 안내는 요청값이 아니라 응답의 현재 상태와 동기화 결과를 기준으로 합니다.
  it("tells the current status from the response when another admin reactivated right after this deactivation", async () => {
    const { wrapper, api } = await openUsers();
    const dialog = await openAccount(wrapper, "시술자 김");
    const kim = api.state.users.find((user) => user.loginId === "practitioner.kim")!;
    const now = { ...kim, status: "ACTIVE" as const, version: 4, authSyncRequired: false };
    api.failNext("PATCH", `/admin/users/${kim.id}`, { status: 200, data: { user: now, changed: true, authSync: "APPLIED" }, apply: () => { api.state.users = api.state.users.map((user) => user.id === kim.id ? now : user); } });
    const listCalls = api.adminRequests().filter((request) => request.method === "GET").length;
    await button(wrapper, "계정 사용 중지").trigger("click");
    await button(wrapper, "사용 중지 확정").trigger("click");
    await flushPromises();
    expect(dialog.text()).toContain("다른 변경이 반영되어 지금은 '사용 중' 상태입니다");
    expect(dialog.text()).toContain("로그인 차단은 지금 상태(사용 중)에 맞춰 해제했습니다");
    expect(dialog.text()).not.toContain("계정을 사용 중지했습니다");
    expect(dialog.text()).not.toContain("모두 막혔습니다");
    expect(rowFor(wrapper, "시술자 김").text()).not.toContain("사용 중지");
    expect(api.adminRequests().filter((request) => request.method === "GET").length).toBeGreaterThan(listCalls);
  });

  it("tells the current status when another admin deactivated again right after this reactivation", async () => {
    const { wrapper, api } = await openUsers();
    const dialog = await openAccount(wrapper, "시술자 최");
    const choi = api.state.users.find((user) => user.loginId === "practitioner.choi")!;
    const now = { ...choi, status: "INACTIVE" as const, version: 4, authSyncRequired: false };
    api.failNext("PATCH", `/admin/users/${choi.id}`, { status: 200, data: { user: now, changed: true, authSync: "APPLIED" }, apply: () => { api.state.users = api.state.users.map((user) => user.id === choi.id ? now : user); } });
    await button(wrapper, "계정 다시 사용").trigger("click");
    await button(wrapper, "다시 사용 확정").trigger("click");
    await flushPromises();
    expect(dialog.text()).toContain("다른 변경이 반영되어 지금은 '사용 중지' 상태입니다");
    expect(dialog.text()).toContain("로그인 차단은 지금 상태(사용 중지)에 맞춰 적용했습니다");
    expect(dialog.text()).not.toContain("다시 사용하도록 바꿨습니다");
  });

  it("does not claim the user still cannot log in when the unban result is unknown", async () => {
    const { wrapper, api } = await openUsers();
    api.state.authSync = "FAILED";
    const dialog = await openAccount(wrapper, "시술자 최");
    const listCalls = api.adminRequests().filter((request) => request.method === "GET").length;
    await button(wrapper, "계정 다시 사용").trigger("click");
    await button(wrapper, "다시 사용 확정").trigger("click");
    await flushPromises();
    expect(dialog.text()).toContain("로그인 차단 해제가 적용됐는지 확인하지 못했습니다");
    expect(dialog.text()).toContain("이미 해제되어 로그인할 수 있을 수도");
    expect(dialog.text()).not.toContain("아직 로그인할 수 없습니다");
    expect(api.adminRequests().filter((request) => request.method === "GET").length).toBeGreaterThan(listCalls);
  });

  it("separates the business block (DB) from the unknown auth ban result on deactivation", async () => {
    const { wrapper, api } = await openUsers();
    api.state.authSync = "FAILED";
    const dialog = await openAccount(wrapper, "시술자 이");
    await button(wrapper, "계정 사용 중지").trigger("click");
    await button(wrapper, "사용 중지 확정").trigger("click");
    await flushPromises();
    expect(dialog.text()).toContain("업무 기능 사용은 이미 막혔습니다");
    expect(dialog.text()).toContain("로그인 차단이 적용됐는지 확인하지 못했습니다");
    expect(dialog.text()).not.toContain("반영하지 못했습니다");
    // 재시도 결과도 응답의 현재 상태로 안내
    api.state.authSync = "APPLIED";
    await button(wrapper, "로그인 차단 다시 맞추기").trigger("click");
    await flushPromises();
    expect(dialog.text()).toContain("로그인 차단 상태를 다시 맞췄습니다");
    expect(dialog.text()).toContain("지금 상태(사용 중지)");
  });

  it("reloads on a version conflict and shows the latest values", async () => {
    const { wrapper, api } = await openUsers();
    const dialog = await openAccount(wrapper, "시술자 이");
    // 다른 관리자가 그사이 비밀번호를 초기화해 버전이 올라간 상황(화면은 아직 이전 버전)
    api.state.users = api.state.users.map((user) => user.loginId === "practitioner.lee" ? { ...user, passwordChangeRequired: true, version: 3 } : user);
    await chooseOption(dialog.get('[role="combobox"]'), "관리자");
    await button(wrapper, "역할 변경").trigger("click");
    await button(wrapper, "관리자로 변경 확정").trigger("click");
    await flushPromises();
    expect(api.adminRequests().find((request) => request.method === "PATCH")?.body).toEqual({ version: 2, role: "ADMIN" });
    expect(dialog.text()).toContain("다른 변경이 먼저 반영되었습니다");
    expect(rowFor(wrapper, "시술자 이").text()).toContain("임시 비밀번호");
    expect(rowFor(wrapper, "시술자 이").text()).toContain("시술자");
    // 다시 불러온 최신 버전으로 재시도하면 반영
    await chooseOption(dialog.get('[role="combobox"]'), "관리자");
    await button(wrapper, "역할 변경").trigger("click");
    await button(wrapper, "관리자로 변경 확정").trigger("click");
    await flushPromises();
    expect(api.adminRequests().filter((request) => request.method === "PATCH").at(-1)?.body).toEqual({ version: 3, role: "ADMIN" });
    expect(rowFor(wrapper, "시술자 이").text()).toContain("관리자");
  });

  it("resets a password into the handoff dialog and reports an unknown result without showing a password", async () => {
    const { wrapper, api } = await openUsers();
    const dialog = await openAccount(wrapper, "시술자 이");
    api.failNext("POST", "/admin/users/00000000-0000-4000-8000-000000000012/password-reset", { status: 502, code: "PASSWORD_RESET_FAILED" });
    await button(wrapper, "비밀번호 초기화").trigger("click");
    await button(wrapper, "초기화 확정").trigger("click");
    await flushPromises();
    expect(dialog.text()).toContain("합성 PASSWORD_RESET_FAILED");
    expect(bodyFind('[data-testid="temporary-password"]')).toBeNull();
    await button(wrapper, "비밀번호 초기화").trigger("click");
    await button(wrapper, "초기화 확정").trigger("click");
    await flushPromises();
    expect(api.adminRequests().filter((request) => request.path.endsWith("/password-reset")).map((request) => request.body)).toEqual([{ version: 2 }, { version: 2 }]);
    expect(bodyGet('[role="dialog"]').text()).toContain("기존 로그인 세션은 끝났습니다");
    expect(bodyGet('[data-testid="temporary-password"]').text()).toBe("Synth-Temp-0001");
  });

  it("disables changes to the caller's own account", async () => {
    const { wrapper } = await openUsers();
    const dialog = await openAccount(wrapper, "관리자 박");
    expect(dialog.text()).toContain("본인 계정의 상태·역할·비밀번호는 이 화면에서 바꿀 수 없습니다");
    expect(button(wrapper, "계정 사용 중지").attributes("disabled")).toBeDefined();
    expect(button(wrapper, "비밀번호 초기화").attributes("disabled")).toBeDefined();
    expect(dialog.get('[role="combobox"]').attributes("aria-disabled")).toBe("true");
  });

  it("resumes or cancels an unfinished creation", async () => {
    const pending = { ...seedAdminUsers()[1], id: "00000000-0000-4000-8000-0000000000e1", loginId: "pending.staff", displayName: "예약 직원", status: "PENDING" as const, passwordChangeRequired: true, version: 1 };
    const { wrapper, api } = await openUsers({ users: [...seedAdminUsers(), pending, { ...pending, id: "00000000-0000-4000-8000-0000000000e2", loginId: "pending.two", displayName: "예약 직원 둘" }] });
    expect(rowFor(wrapper, "예약 직원 둘").text()).toContain("생성 미완료");
    await openAccount(wrapper, "예약 직원");
    await button(wrapper, "생성 이어서 하기").trigger("click");
    await flushPromises();
    expect(bodyGet('[data-testid="temporary-password"]').text()).toBe("Synth-Temp-0001");
    await button(wrapper, "전달했습니다 · 닫기").trigger("click");
    expect(rowFor(wrapper, "pending.staff").text()).toContain("사용 중");
    await openAccount(wrapper, "예약 직원 둘");
    await button(wrapper, "생성 취소").trigger("click");
    await button(wrapper, "취소 확정").trigger("click");
    await flushPromises();
    expect(api.adminRequests().at(-1)).toMatchObject({ method: "DELETE", path: "/admin/users/00000000-0000-4000-8000-0000000000e2/provisioning" });
    expect(wrapper.text()).toContain("계정 생성을 취소했습니다");
    expect(wrapper.findAll("tbody tr").some((row) => row.text().includes("예약 직원 둘"))).toBe(false);
  });
});

// 재검토 P2(2026-10-04): authSync=FAILED 응답의 user는 서버가 저장한 과거 값일 수 있으므로, 안내는 FAILED 뒤 목록 재조회 결과로 정합니다.
// PATCH 응답(과거 값)과 이어지는 GET(현재 값)을 따로 제어하고, 요청 순서(PATCH → GET)로 판정합니다.
describe("authSync=FAILED 뒤 안내는 재조회한 현재 상태 기준", () => {
  const requestsAfterPatch = (api: ReturnType<typeof installFakeAdminApi>) => {
    const requests = api.adminRequests().filter(r => r.path.startsWith("/admin/users"));
    const patchIndex = requests.findIndex((request) => request.method === "PATCH");
    return requests.slice(patchIndex + 1).map((request) => `${request.method} ${request.path}`);
  };
  const dialogNotice = () => bodyGet('[role="dialog"] .notice').text();   // 대화상자는 Teleport되므로 화면 전체에서 찾음(R7)

  it("deactivation FAILED with a stale INACTIVE answer, but the re-read shows another admin reactivated", async () => {
    const { wrapper, api } = await openUsers();
    await openAccount(wrapper, "시술자 김");
    const kim = api.state.users.find((user) => user.loginId === "practitioner.kim")!;
    const stale = { ...kim, status: "INACTIVE" as const, version: 3, authSyncRequired: true };
    const current = { ...kim, status: "ACTIVE" as const, version: 4, authSyncRequired: true };
    api.failNext("PATCH", `/admin/users/${kim.id}`, { status: 200, data: { user: stale, changed: true, authSync: "FAILED" }, apply: () => { api.state.users = api.state.users.map((user) => user.id === kim.id ? current : user); } });
    await button(wrapper, "계정 사용 중지").trigger("click");
    await button(wrapper, "사용 중지 확정").trigger("click");
    await flushPromises();
    expect(requestsAfterPatch(api)).toEqual(["GET /admin/users"]);
    const notice = dialogNotice();
    expect(notice).toContain("다른 변경이 반영되어 지금은 '사용 중' 상태입니다");
    expect(notice).toContain("업무 기능은 쓸 수 있습니다");
    expect(notice).toContain("차단 해제가 적용됐는지는 확인하지 못했습니다");
    expect(notice).not.toContain("업무 기능 사용은 이미 막혔습니다");
    expect(rowFor(wrapper, "시술자 김").text()).not.toContain("사용 중지");
    expect(rowFor(wrapper, "시술자 김").text()).toContain("로그인 차단 확인 필요");
  });

  it("reactivation FAILED with a stale ACTIVE answer, but the re-read shows another admin deactivated", async () => {
    const { wrapper, api } = await openUsers();
    await openAccount(wrapper, "시술자 최");
    const choi = api.state.users.find((user) => user.loginId === "practitioner.choi")!;
    const stale = { ...choi, status: "ACTIVE" as const, version: 3, authSyncRequired: true };
    const current = { ...choi, status: "INACTIVE" as const, version: 4, authSyncRequired: true };
    api.failNext("PATCH", `/admin/users/${choi.id}`, { status: 200, data: { user: stale, changed: true, authSync: "FAILED" }, apply: () => { api.state.users = api.state.users.map((user) => user.id === choi.id ? current : user); } });
    await button(wrapper, "계정 다시 사용").trigger("click");
    await button(wrapper, "다시 사용 확정").trigger("click");
    await flushPromises();
    expect(requestsAfterPatch(api)).toEqual(["GET /admin/users"]);
    const notice = dialogNotice();
    expect(notice).toContain("다른 변경이 반영되어 지금은 '사용 중지' 상태입니다");
    expect(notice).toContain("업무 기능 사용은 막혀 있습니다");
    expect(notice).toContain("차단이 적용됐는지는 확인하지 못했습니다");
    expect(notice).not.toContain("업무 기능은 다시 쓸 수 있습니다");
    expect(rowFor(wrapper, "시술자 최").text()).toContain("사용 중지");
  });

  it("says neither the business status nor the auth result is known when the re-read fails, and does not show the stale answer as current", async () => {
    const { wrapper, api } = await openUsers();
    await openAccount(wrapper, "시술자 김");
    const kim = api.state.users.find((user) => user.loginId === "practitioner.kim")!;
    api.failNext("PATCH", `/admin/users/${kim.id}`, { status: 200, data: { user: { ...kim, status: "INACTIVE", version: 3, authSyncRequired: true }, changed: true, authSync: "FAILED" } });
    api.failNext("GET", "/admin/users", { status: 500, code: "INTERNAL_ERROR" });
    await button(wrapper, "계정 사용 중지").trigger("click");
    await button(wrapper, "사용 중지 확정").trigger("click");
    await flushPromises();
    expect(requestsAfterPatch(api)).toEqual(["GET /admin/users"]);
    const notice = dialogNotice();
    expect(notice).toContain("현재 업무 상태와 로그인 차단 반영 여부를 확인하지 못했습니다");
    expect(notice).not.toContain("업무 기능 사용은 이미 막혔습니다");
    expect(notice).not.toContain("업무 기능은 쓸 수 있습니다");
    // 과거 응답(INACTIVE)을 현재 상태로 표시하지 않고, 마지막으로 불러온 값임을 표시
    expect(rowFor(wrapper, "시술자 김").text()).toContain("상태 확인 필요");
    expect(rowFor(wrapper, "시술자 김").text()).not.toContain("사용 중지");
    expect(bodyGet('[role="dialog"]').text()).toContain("마지막으로 불러온 값 · 확인 필요");
    // 다시 불러오기에 성공하면 표시가 풀림. ‘목록 새로 고침’은 화면에 있으므로 대화상자를 닫은 뒤 누릅니다(열린 동안 화면은 inert, R1).
    await bodyGet('[role="dialog"]').trigger("keydown", { key: "Escape" }); await flushPromises();
    await button(wrapper, "목록 새로 고침").trigger("click");
    await flushPromises();
    expect(rowFor(wrapper, "시술자 김").text()).not.toContain("상태 확인 필요");
  });

  it("keeps the ordinary FAILED guidance when the re-read confirms the requested status is still pending sync, then retries", async () => {
    const { wrapper, api } = await openUsers();
    api.state.authSync = "FAILED";
    await openAccount(wrapper, "시술자 이");
    await button(wrapper, "계정 사용 중지").trigger("click");
    await button(wrapper, "사용 중지 확정").trigger("click");
    await flushPromises();
    expect(requestsAfterPatch(api)).toEqual(["GET /admin/users"]);
    expect(dialogNotice()).toContain("업무 기능 사용은 이미 막혔습니다");
    expect(dialogNotice()).toContain("로그인 차단이 적용됐는지 확인하지 못했습니다");
    api.state.authSync = "APPLIED";
    await button(wrapper, "로그인 차단 다시 맞추기").trigger("click");
    await flushPromises();
    expect(dialogNotice()).toContain("로그인 차단 상태를 다시 맞췄습니다");
  });

  it("reports that another request already synced the auth block when the re-read shows no pending sync", async () => {
    const { wrapper, api } = await openUsers();
    await openAccount(wrapper, "시술자 이");
    const lee = api.state.users.find((user) => user.loginId === "practitioner.lee")!;
    const now = { ...lee, status: "INACTIVE" as const, version: 3, authSyncRequired: false };
    api.failNext("PATCH", `/admin/users/${lee.id}`, { status: 200, data: { user: { ...now, authSyncRequired: true }, changed: true, authSync: "FAILED" }, apply: () => { api.state.users = api.state.users.map((user) => user.id === lee.id ? now : user); } });
    await button(wrapper, "계정 사용 중지").trigger("click");
    await button(wrapper, "사용 중지 확정").trigger("click");
    await flushPromises();
    expect(dialogNotice()).toContain("다른 요청이 지금 상태에 맞춰 로그인 차단을 처리했습니다");
    expect(dialogNotice()).toContain("업무 기능 사용은 막혀 있습니다");
  });
});

// 재검토 P2·P3(2026-10-05): 비동기 결과 안내는 작업 대상에 묶고, 대상 누락·조회 실패·조회 복구를 구분합니다.
// 사용자가 할 수 있는 흐름만 씁니다: 열린 창은 Esc로 닫은 뒤 목록의 다른 "계정 관리"·"목록 새로 고침"을 누릅니다(모달 뒤 버튼을 직접 누르지 않음).
// PATCH 응답과 후속 GET은 따로 제어하고(보류·응답 지정), 판정은 요청 순서로 합니다.
describe("안내 대상 연결·대상 누락·조회 복구", () => {
  const pageNotices = (wrapper: ReturnType<typeof mount>) => wrapper.findAll(".notice").filter((notice) => !notice.element.closest('[role="dialog"]')).map((notice) => notice.text());
  const closeWithEscape = async () => {
    await bodyGet('[role="dialog"]').trigger("keydown", { key: "Escape" });
    await flushPromises();
    expect(bodyFind('[role="dialog"]')).toBeNull();
  };
  const adminCalls = (api: ReturnType<typeof installFakeAdminApi>) => api.adminRequests().filter(r => r.path.startsWith("/admin/users")).map((request) => `${request.method} ${request.path}`);

  it("shows a late FAILED result for account A on the page with A's name, never in account B's dialog", async () => {
    const { wrapper, api } = await openUsers();
    api.state.authSync = "FAILED";
    await openAccount(wrapper, "시술자 김");
    api.state.hold = { method: "GET", pathPrefix: "/admin/users" };
    await button(wrapper, "계정 사용 중지").trigger("click");
    await button(wrapper, "사용 중지 확정").trigger("click");
    await flushPromises();
    // FAILED 응답은 왔고, 이어진 목록 GET이 보류 중
    expect(adminCalls(api).slice(-2)).toEqual(["PATCH /admin/users/00000000-0000-4000-8000-000000000011", "GET /admin/users"]);
    await closeWithEscape();
    await openAccount(wrapper, "시술자 이");
    api.state.hold = null;
    api.release();
    await flushPromises();
    const dialog = bodyGet('[role="dialog"]');
    expect(dialog.text()).toContain("시술자 이 계정");
    expect(dialog.find(".notice").exists()).toBe(false);
    expect(dialog.text()).not.toContain("업무 기능 사용은 이미 막혔습니다");
    const page = pageNotices(wrapper).join("\n");
    expect(page).toContain("시술자 김(practitioner.kim) 계정:");
    expect(page).toContain("업무 기능 사용은 이미 막혔습니다");
  });

  it("routes a late error result (version conflict) of account A to the page, not to account B's dialog", async () => {
    const { wrapper, api } = await openUsers();
    await openAccount(wrapper, "시술자 김");
    api.failNext("PATCH", "/admin/users/00000000-0000-4000-8000-000000000011", { status: 409, code: "VERSION_CONFLICT" });
    api.state.hold = { method: "PATCH", pathPrefix: "/admin/users/" };
    await button(wrapper, "계정 사용 중지").trigger("click");
    await button(wrapper, "사용 중지 확정").trigger("click");
    await flushPromises();
    await closeWithEscape();
    await openAccount(wrapper, "시술자 이");
    api.state.hold = null;
    api.release();
    await flushPromises();
    expect(bodyGet('[role="dialog"]').find(".notice").exists()).toBe(false);
    expect(pageNotices(wrapper).join("\n")).toContain("시술자 김(practitioner.kim) 계정: 다른 변경이 먼저 반영되었습니다");
  });

  it("drops a late result after leaving the users screen", async () => {
    const { wrapper, api, router } = await openUsers();
    api.state.authSync = "FAILED";
    await openAccount(wrapper, "시술자 김");
    api.state.hold = { method: "GET", pathPrefix: "/admin/users" };
    await button(wrapper, "계정 사용 중지").trigger("click");
    await button(wrapper, "사용 중지 확정").trigger("click");
    await flushPromises();
    await closeWithEscape();
    await router.push("/admin/records/consultations");
    await flushPromises();
    expect(router.currentRoute.value.path).toBe("/admin/records/consultations");
    api.state.hold = null;
    api.release();
    await flushPromises();
    expect(wrapper.text()).not.toContain("업무 기능 사용은 이미 막혔습니다");
    await router.push("/admin/users");
    await flushPromises();
    expect(wrapper.text()).not.toContain("업무 기능 사용은 이미 막혔습니다");
    expect(pageNotices(wrapper)).toEqual([]);
  });

  it("tells on the page, with the account's name, that the re-read list did not contain the account (without claiming deletion or a block)", async () => {
    const { wrapper, api } = await openUsers();
    await openAccount(wrapper, "시술자 김");
    const kim = api.state.users.find((user) => user.loginId === "practitioner.kim")!;
    api.failNext("PATCH", `/admin/users/${kim.id}`, { status: 200, data: { user: { ...kim, status: "INACTIVE", version: 3, authSyncRequired: true }, changed: true, authSync: "FAILED" }, apply: () => { api.state.users = api.state.users.filter((user) => user.id !== kim.id); } });
    await button(wrapper, "계정 사용 중지").trigger("click");
    await button(wrapper, "사용 중지 확정").trigger("click");
    await flushPromises();
    expect(adminCalls(api).slice(-1)).toEqual(["GET /admin/users"]);
    const page = pageNotices(wrapper).join("\n");
    expect(page).toContain("시술자 김(practitioner.kim) 계정을 목록에서 확인하지 못했습니다");
    expect(page).toContain("현재 업무 상태와 로그인 차단 반영 여부를 확인하지 못했습니다");
    expect(page).not.toMatch(/삭제했|차단했|막혔습니다/);
    // 과거 응답 값을 목록에 되살리지 않음
    expect(wrapper.findAll("tbody tr").some((row) => row.text().includes("시술자 김"))).toBe(false);
  });

  it("names the missing account even when another account's dialog is open", async () => {
    const { wrapper, api } = await openUsers();
    await openAccount(wrapper, "시술자 김");
    const kim = api.state.users.find((user) => user.loginId === "practitioner.kim")!;
    api.failNext("PATCH", `/admin/users/${kim.id}`, { status: 200, data: { user: { ...kim, status: "INACTIVE", version: 3, authSyncRequired: true }, changed: true, authSync: "FAILED" }, apply: () => { api.state.users = api.state.users.filter((user) => user.id !== kim.id); } });
    api.state.hold = { method: "GET", pathPrefix: "/admin/users" };
    await button(wrapper, "계정 사용 중지").trigger("click");
    await button(wrapper, "사용 중지 확정").trigger("click");
    await flushPromises();
    await closeWithEscape();
    await openAccount(wrapper, "시술자 이");
    api.state.hold = null;
    api.release();
    await flushPromises();
    expect(bodyGet('[role="dialog"]').text()).toContain("시술자 이 계정");
    expect(bodyGet('[role="dialog"]').find(".notice").exists()).toBe(false);
    expect(pageNotices(wrapper).join("\n")).toContain("시술자 김(practitioner.kim) 계정을 목록에서 확인하지 못했습니다");
  });

  it("clears the list error after a successful refresh while keeping another work notice", async () => {
    const pending = { ...seedAdminUsers()[1], id: "00000000-0000-4000-8000-0000000000e3", loginId: "pending.three", displayName: "예약 직원 셋", status: "PENDING" as const, passwordChangeRequired: true, version: 1 };
    const { wrapper, api } = await openUsers({ users: [...seedAdminUsers(), pending] });
    // 다른 작업의 성공 안내(페이지)
    await openAccount(wrapper, "예약 직원 셋");
    await button(wrapper, "생성 취소").trigger("click");
    await button(wrapper, "취소 확정").trigger("click");
    await flushPromises();
    expect(pageNotices(wrapper).join("\n")).toContain("계정 생성을 취소했습니다");
    // FAILED 뒤 재조회 실패 → 목록 오류 안내
    api.state.authSync = "FAILED";
    await openAccount(wrapper, "시술자 김");
    api.failNext("GET", "/admin/users", { status: 500, code: "INTERNAL_ERROR" });
    await button(wrapper, "계정 사용 중지").trigger("click");
    await button(wrapper, "사용 중지 확정").trigger("click");
    await flushPromises();
    expect(pageNotices(wrapper).join("\n")).toContain("목록을 새로 고치지 못했습니다");
    expect(rowFor(wrapper, "시술자 김").text()).toContain("상태 확인 필요");
    await closeWithEscape();
    await button(wrapper, "목록 새로 고침").trigger("click");
    await flushPromises();
    const page = pageNotices(wrapper).join("\n");
    expect(page).not.toContain("목록을 새로 고치지 못했습니다");
    expect(page).not.toContain("마지막으로 불러온");
    expect(page).toContain("계정 생성을 취소했습니다");
    expect(rowFor(wrapper, "시술자 김").text()).not.toContain("상태 확인 필요");
  });
});
