import PrimeVue from "primevue/config";
import { createPinia } from "pinia";
import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createMemoryHistory } from "vue-router";
import type { ConsultationListItem, ConsultationSearchResponse } from "@outfoot/contracts";
import AdminUsersPanel from "./AdminUsersPanel.vue";
import { createAppRouter } from "../../router";
import { installFakeAdminApi, seedAdminUsers } from "../../test/adminApi";
import { signInForTest } from "../../test/session";
import { appRoot, bodyButton, bodyFind, bodyGet, chooseOption } from "../../test/dom";
import { useSessionStore } from "../../stores/session";
import { searchConsultations } from "../../services/consultations";

vi.mock("../../services/consultations", () => ({ searchConsultations: vi.fn() }));
const users = seedAdminUsers();
const row = (i: number): ConsultationListItem => ({
  id: `00000000-0000-4000-8000-${String(100 + i).padStart(12, "0")}`, sequence: i + 1, status: "INTAKE", finalDecision: null,
  createdAt: "2026-10-01T00:00:00Z", updatedAt: "2026-10-01T00:00:00Z", patient: { id: "00000000-0000-4000-8000-000000000099", name: "합성 환자", phone: { status: "NOT_PROVIDED" } },
  practitioner: { id: users[3].id, displayName: users[3].displayName, role: "ADMIN", status: "INACTIVE" },
  concernTypes: { patientSelected: [], practitionerConfirmed: [] }, questionnaireLink: null, canEdit: true, safetyFlagCount: null, unreviewedSafetyFlagCount: null,
});
const page = (count = 0, nextCursor: string | null = null): ConsultationSearchResponse => ({ mode: "ALL", consultations: Array.from({ length: count }, (_, i) => row(i)), nextCursor });
function deferred() { let resolve!: (value: ConsultationSearchResponse) => void; const promise = new Promise<ConsultationSearchResponse>(yes => { resolve = yes; }); return { promise, resolve }; }
const mounted: Array<ReturnType<typeof mount>> = [];
beforeEach(() => { vi.mocked(searchConsultations).mockReset().mockResolvedValue(page()); });
afterEach(() => { mounted.splice(0).forEach(w => w.unmount()); document.body.innerHTML = ""; });
async function open(path = "/admin/users", pending = false) {
  const pinia = createPinia(); await signInForTest(pinia, "ADMIN");
  installFakeAdminApi({ users: users.map(u => u.status === "INACTIVE" ? { ...u, role: "ADMIN", ...(pending ? { status: "PENDING", authSyncRequired: false } : {}) } : u) });
  const router = createAppRouter(createMemoryHistory()); await router.push(path); await router.isReady();
  const wrapper = mount(AdminUsersPanel, { attachTo: appRoot(), global: { plugins: [pinia, router, PrimeVue] } }); mounted.push(wrapper); await flushPromises();
  return { wrapper, router, session: useSessionStore(pinia) };
}
async function account(wrapper: ReturnType<typeof mount>, index = 3) { await wrapper.get(`button[aria-label="${users[index].displayName} 계정 관리"]`).trigger("click"); await flushPromises(); return bodyGet(".side-panel"); }

it("uses desktop rows, status chips, account buttons and the confirmation wording", async () => {
  const { wrapper } = await open();
  expect(wrapper.find(".data-list").exists()).toBe(true);
  expect(wrapper.find(".record-cards").exists()).toBe(false);
  expect(wrapper.findAll('.filter-chips input').map(w => w.attributes("value"))).toEqual(["ALL", "ACTIVE", "INACTIVE", "ATTENTION"]);
  expect(wrapper.text()).toContain("로그인 차단 확인 필요"); expect(wrapper.text()).not.toContain("동기화 필요");
  expect(wrapper.text()).not.toContain("전화번호");
  const panel = await account(wrapper); expect(panel.attributes("aria-label")).toBe(`${users[3].displayName} 계정`);
  expect(searchConsultations).toHaveBeenCalledWith({ assignee: users[3].id, status: "OPEN", limit: 50 });
  expect(panel.text()).toContain("담당 진행 상담"); expect(panel.text()).toContain("0건");
});
it.each([null, "next"])("distinguishes the final 50 rows from a next page (%s)", async cursor => {
  vi.mocked(searchConsultations).mockResolvedValue(page(50, cursor));
  const { wrapper } = await open(); const panel = await account(wrapper);
  expect(panel.get('[data-test="assigned-count"]').text()).toBe(cursor ? "50건 이상" : "50건");
  expect(panel.findAll('a[href^="/consultations/"]')).toHaveLength(50);
});
it("does not turn failure into zero and retries the selected account", async () => {
  vi.mocked(searchConsultations).mockRejectedValueOnce(new Error("synthetic"));
  const { wrapper } = await open(); const panel = await account(wrapper);
  expect(panel.text()).toContain("담당 진행 상담을 불러오지 못했습니다"); expect(panel.find('[data-test="assigned-count"]').exists()).toBe(false);
  await bodyButton("다시 시도").trigger("click"); await flushPromises(); expect(panel.get('[data-test="assigned-count"]').text()).toBe("0건");
});
it("opens the inactive ADMIN from a home link and clears the target when closed", async () => {
  const { router } = await open(`/admin/users?userId=${users[3].id}`);
  expect(bodyGet(".side-panel").text()).toContain(users[3].loginId);
  expect(searchConsultations).toHaveBeenCalledWith({ assignee: users[3].id, status: "OPEN", limit: 50 });
  await bodyButton("닫기").trigger("click"); await flushPromises(); expect(router.currentRoute.value.query.userId).toBeUndefined();
});
it("discards the previous account response after switching the route target", async () => {
  const old = deferred(); vi.mocked(searchConsultations).mockReturnValueOnce(old.promise).mockResolvedValue(page(1));
  const { wrapper, router } = await open(); await account(wrapper);
  await router.push(`/admin/users?userId=${users[0].id}`); await flushPromises(); old.resolve(page(50, "next")); await flushPromises();
  expect(bodyGet(".side-panel").attributes("aria-label")).toBe(`${users[0].displayName} 계정`);
  expect(bodyGet('[data-test="assigned-count"]').text()).toBe("1건");
});
it.each(["close", "logout", "organization", "unmount"])("discards a late response after %s", async action => {
  const late = deferred(); vi.mocked(searchConsultations).mockReturnValueOnce(late.promise);
  const { wrapper, session } = await open(); await account(wrapper);
  if (action === "close") await bodyButton("닫기").trigger("click");
  if (action === "logout") await session.logout();
  if (action === "organization") session.me = { ...session.me!, organization: { ...session.me!.organization, id: "00000000-0000-4000-8000-000000000099" } };
  if (action === "unmount") wrapper.unmount();
  await flushPromises(); late.resolve(page(50, "next")); await flushPromises();
  expect(bodyFind('[data-test="assigned-count"]')).toBeNull(); expect(bodyFind(".side-panel")).toBeNull();
});


it.each([['ALL',4],['ACTIVE',3],['INACTIVE',1],['ATTENTION',1]] as const)('P3-2: accepts URL chip %s and filters the list', async (filter,count) => {
 const {wrapper,router}=await open(`/admin/users?filter=${filter}`);
 expect(wrapper.get<HTMLInputElement>(`input[value="${filter}"]`).element.checked).toBe(true);expect(wrapper.findAll('tbody tr')).toHaveLength(count);
 if(filter==='ATTENTION')expect(wrapper.get('tbody tr').text()).toContain('로그인 차단 확인 필요');
 await wrapper.get('input[value="ACTIVE"]').setValue();await flushPromises();expect(router.currentRoute.value.query.filter).toBe('ACTIVE');expect(wrapper.findAll('tbody tr')).toHaveLength(3);
 await wrapper.get('input[value="ALL"]').setValue();await flushPromises();expect(router.currentRoute.value.query.filter).toBeUndefined();expect(wrapper.findAll('tbody tr')).toHaveLength(4);
});
it.each(['filter=INVALID','filter=ACTIVE&filter=ATTENTION','filter'])('P3-2: ignores and removes invalid URL chip %s', async query => {
 const {wrapper,router}=await open(`/admin/users?${query}`);expect(wrapper.get<HTMLInputElement>('input[value="ALL"]').element.checked).toBe(true);expect(wrapper.findAll('tbody tr')).toHaveLength(4);expect(router.currentRoute.value.query.filter).toBeUndefined();
});
it('P3-2: filter URL coexists with account targets and route changes update the selected chip', async () => {
 const {wrapper,router}=await open(`/admin/users?filter=ATTENTION&userId=${users[3].id}`);expect(bodyGet('.side-panel').text()).toContain(users[3].loginId);
 await bodyButton('닫기').trigger('click');await flushPromises();expect(router.currentRoute.value.query).toEqual({filter:'ATTENTION'});expect(wrapper.findAll('tbody tr')).toHaveLength(1);
 await router.push('/admin/users?filter=INACTIVE');await flushPromises();expect(wrapper.get<HTMLInputElement>('input[value="INACTIVE"]').element.checked).toBe(true);
 await router.push('/admin/users');await flushPromises();expect(wrapper.get<HTMLInputElement>('input[value="ALL"]').element.checked).toBe(true);expect(wrapper.findAll('tbody tr')).toHaveLength(4);
});

it.each([["계정 다시 사용", 3, false], ["비밀번호 초기화", 3, false], ["역할 변경", 3, false], ["계정 사용 중지", 1, false], ["생성 취소", 3, true]] as const)("keeps keyboard focus inside the account panel while opening and cancelling %s", async (label, index, pending) => {
  const { wrapper } = await open("/admin/users", pending); const panel = await account(wrapper, index);
  if (label === "역할 변경") await chooseOption(panel.get('[role="combobox"]'), "시술자");
  const trigger = bodyButton(label); (trigger.element as HTMLElement).focus(); await trigger.trigger("click"); await flushPromises();
  expect(document.activeElement).toBe(bodyButton("돌아가기").element);
  await bodyButton("돌아가기").trigger("click"); await flushPromises();
  expect(document.activeElement).toBe(bodyButton(label).element);
  expect(bodyGet(".side-panel").element.contains(document.activeElement)).toBe(true);
  await bodyButton(label).trigger("keydown", { key: "Escape" }); await flushPromises();
  expect(bodyFind(".side-panel")).toBeNull();
});
