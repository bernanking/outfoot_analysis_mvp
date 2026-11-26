import { createPinia } from "pinia";
import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory } from "vue-router";
import PrimeVue from "primevue/config";
import type { AdminAttention, ConsultationListItem, ConsultationSearchResponse, StaffRole } from "@outfoot/contracts";
import { createAppRouter } from "../router";
import { signInForTest } from "../test/session";
import { useSessionStore } from "../stores/session";
import { getAdminAttention } from "../services/adminAttention";
import { searchConsultations } from "../services/consultations";
import AdminUsersPanel from "../components/admin/AdminUsersPanel.vue";
import { installFakeAdminApi } from "../test/adminApi";

vi.mock("../services/adminAttention", () => ({ getAdminAttention: vi.fn() }));
vi.mock("../services/consultations", async importOriginal => ({ ...await importOriginal<object>(), searchConsultations: vi.fn() }));

// 합성 API 응답으로 기존 계약을 사용하는 화면을 검증합니다. 실제 DB·Auth 업무 증거는 아닙니다.
const row = (overrides: Partial<ConsultationListItem> = {}): ConsultationListItem => ({
  id: "00000000-0000-4000-8000-000000000102", sequence: 2, status: "QUESTIONNAIRE", finalDecision: null,
  createdAt: "2026-01-01T00:00:00.123456Z", updatedAt: "2026-01-02T00:00:00Z",
  patient: { id: "00000000-0000-4000-8000-0000000000a1", name: "합성 환자 가", phone: { status: "NOT_PROVIDED" } },
  practitioner: { id: "00000000-0000-4000-8000-000000000011", displayName: "시술자 김", role: "PRACTITIONER", status: "ACTIVE" },
  concernTypes: { patientSelected: ["NAIL"], practitionerConfirmed: [] },
  questionnaireLink: null, canEdit: true, safetyFlagCount: null, unreviewedSafetyFlagCount: null, ...overrides,
});
const page = (items = [row()], nextCursor: string | null = null): ConsultationSearchResponse => ({ mode: "ALL", consultations: items, nextCursor });
function deferred<T>() { let resolve!: (value: T) => void; let reject!: (error: Error) => void; const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; }
const mounted: Array<ReturnType<typeof mount>> = [];
beforeEach(() => {
  vi.mocked(getAdminAttention).mockReset().mockResolvedValue({ authSyncRequired: 0, inactiveAssignees: [] });
  vi.mocked(searchConsultations).mockReset().mockResolvedValue(page());
});
afterEach(() => { mounted.splice(0).forEach(wrapper => wrapper.unmount()); document.body.innerHTML = ""; vi.useRealTimers(); });
async function openConsultations(role: StaffRole = "PRACTITIONER", path = "/consultations") {
  const pinia = createPinia();
  await signInForTest(pinia, role);
  const router = createAppRouter(createMemoryHistory());
  await router.push(path); await router.isReady();
  expect(router.currentRoute.value.name).toBe("consultations");
  const component = router.currentRoute.value.matched.at(-1)!.components!.default!;
  const wrapper = mount(component, { attachTo: document.body, global: { plugins: [pinia, router, PrimeVue] } });
  mounted.push(wrapper); await flushPromises();
  return { wrapper, router, pinia };
}
describe("상담 단일 목록", () => {
  it.each(["PRACTITIONER", "ADMIN"] as const)("%s가 기본 상담 주소에서 진행·종결 상담을 한 목록으로 조회한다", async role => {
    vi.mocked(searchConsultations).mockResolvedValueOnce(page([row(), row({
      id: "00000000-0000-4000-8000-000000000103", status: "FINALIZED",
    })]));
    const { wrapper } = await openConsultations(role);
    expect(wrapper.text()).not.toContain("오늘 이어갈 상담을 확인해 주세요");
    expect(wrapper.find('nav[aria-label="상담 보기"]').exists()).toBe(false);
    expect(wrapper.find("#home-queue-select").exists()).toBe(false);
    expect(wrapper.get("h1").text()).toBe("상담현황");
    expect(wrapper.text()).not.toContain("조회 범위 내 담당");
    expect(wrapper.get('a[href="/patients/new"]').text()).toBe("신규 고객");
    expect(wrapper.find('.consultation-worklist a[href="/consultations/new"]').exists()).toBe(role === "PRACTITIONER");
    expect(wrapper.get('tbody a.row-link[href$="/result"] strong').text()).toBe("합성 환자 가");
    expect(searchConsultations).toHaveBeenCalledOnce();
    expect(searchConsultations).toHaveBeenLastCalledWith(expect.objectContaining({ status: "ALL", assignee: role === "ADMIN" ? "ALL" : "MINE" }));
    expect(wrapper.find("#consultation-assignee-filter").exists()).toBe(role === "ADMIN");
    expect(wrapper.find('[data-test="attention"]').exists()).toBe(role === "ADMIN");
    expect(getAdminAttention).toHaveBeenCalledTimes(role === "ADMIN" ? 1 : 0);
  });

  it("기존 전체 이력 주소로도 같은 목록을 연다", async () => {
    const { wrapper } = await openConsultations("PRACTITIONER", "/consultations?view=history");
    expect(wrapper.find("#consultation-search").exists()).toBe(true);
    expect(wrapper.find('nav[aria-label="상담 보기"]').exists()).toBe(false);
    expect(searchConsultations).toHaveBeenLastCalledWith(expect.objectContaining({ status: "ALL", assignee: "MINE" }));
  });

  it.each(["/patients/new", "/consultations/new"])("제목의 바로가기에서 %s를 연다", async path => {
    const { wrapper, router } = await openConsultations();
    await wrapper.get(`.consultation-worklist a[href="${path}"]`).trigger("click");
    await vi.waitFor(() => expect(router.currentRoute.value.fullPath).toBe(path));
  });

  it("역할이 바뀌면 이전 기관 전체 응답을 폐기한다", async () => {
    const old = deferred<ConsultationSearchResponse>(); vi.mocked(searchConsultations).mockReturnValueOnce(old.promise);
    const { wrapper, pinia } = await openConsultations("ADMIN");
    const session = useSessionStore(pinia), me = session.me!;
    vi.mocked(searchConsultations).mockResolvedValueOnce(page([]));
    session.me = { ...me, user: { ...me.user, role: "PRACTITIONER" } };
    await flushPromises(); old.resolve(page()); await flushPromises();
    expect(wrapper.find("#consultation-assignee-filter").exists()).toBe(false);
    expect(wrapper.text()).not.toContain("합성 환자 가");
    expect(searchConsultations).toHaveBeenLastCalledWith(expect.objectContaining({ status: "ALL", assignee: "MINE" }));
  });
});

describe("관리 확인 필요", () => {
 const attention: AdminAttention = { authSyncRequired: 2, inactiveAssignees: [{ userId: '00000000-0000-4000-8000-000000000014', displayName: '사용 중지 관리자', openConsultations: 50, atLeast: true }, { userId: '00000000-0000-4000-8000-000000000015', displayName: '사용 중지 담당자', openConsultations: 50, atLeast: false }] };
 it("shows loading independently of the consultation list, then an explicit zero state", async () => {
  const late=deferred<AdminAttention>(); vi.mocked(getAdminAttention).mockReturnValueOnce(late.promise);
  const { wrapper }=await openConsultations('ADMIN'); expect(wrapper.get('[data-test="attention"]').text()).toContain('불러오는 중'); expect(wrapper.find("tbody tr").exists()).toBe(true);
  late.resolve({authSyncRequired:0,inactiveAssignees:[]});await flushPromises();expect(wrapper.get('[data-test="attention"]').text()).toContain('확인이 필요한 항목이 없습니다');
 });
 it("shows role-neutral counts and links inactive assignees to their account panels", async () => {
  vi.mocked(getAdminAttention).mockResolvedValue(attention); const { wrapper,router }=await openConsultations('ADMIN'); const card=wrapper.get('[data-test="attention"]');
  expect(card.text()).toContain('로그인 차단 확인 필요 2건'); expect(card.text()).toContain('사용 중지 관리자'); expect(card.text()).toContain('50건 이상'); expect(card.text()).toContain('사용 중지 담당자'); expect(card.text()).not.toContain('시술자');
  expect(card.findAll('button')).toHaveLength(0); const links=card.findAll('a');expect(links.map(a=>a.text())).toContain('사용 중지 담당자 · 50건');
  await links.find(a => a.text().includes('사용 중지 관리자'))!.trigger('click');
  await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/admin/users'));
  expect(router.currentRoute.value.query).toEqual({ userId: attention.inactiveAssignees[0].userId });
 });
 it("retries a summary error without resetting a successful consultation list or displaying zero", async () => {
  vi.mocked(getAdminAttention).mockRejectedValueOnce(new Error('synthetic')); const { wrapper }=await openConsultations('ADMIN');
  expect(wrapper.get('[data-test="attention"]').text()).toContain('불러오지 못했습니다'); expect(wrapper.get('[data-test="attention"]').text()).not.toContain('확인이 필요한 항목이 없습니다'); expect(wrapper.find("tbody tr").exists()).toBe(true);
  const calls=vi.mocked(searchConsultations).mock.calls.length; await wrapper.get('[data-test="attention-retry"]').trigger('click'); await flushPromises(); expect(wrapper.get('[data-test="attention"]').text()).toContain('확인이 필요한 항목이 없습니다');expect(searchConsultations).toHaveBeenCalledTimes(calls);
 });
 it("still displays a successful summary when the consultation list fails", async () => {
  vi.mocked(searchConsultations).mockRejectedValueOnce(new Error('synthetic')); vi.mocked(getAdminAttention).mockResolvedValue(attention); const { wrapper }=await openConsultations('ADMIN');expect(wrapper.text()).toContain('목록을 가져오지 못했습니다');expect(wrapper.get('[data-test="attention"]').text()).toContain('50건 이상');
 });
 it.each(['role','user','organization','logout','unmount'] as const)("discards a late summary after %s", async changed => {
  const late=deferred<AdminAttention>(); vi.mocked(getAdminAttention).mockReturnValueOnce(late.promise); const { wrapper,pinia }=await openConsultations('ADMIN'); const session=useSessionStore(pinia),me=session.me!;
  if(changed==='role')session.me={...me,user:{...me.user,role:'PRACTITIONER'}};
  if(changed==='user')session.me={...me,user:{...me.user,id:'00000000-0000-4000-8000-000000000099'}};
  if(changed==='organization')session.me={...me,organization:{...me.organization,id:'00000000-0000-4000-8000-000000000099'}};
  if(changed==='logout')await session.logout();
  if(changed==='unmount'){wrapper.unmount();mounted.splice(mounted.indexOf(wrapper),1);}
  await flushPromises(); late.resolve(attention);await flushPromises(); expect(wrapper.text()).not.toContain('사용 중지 관리자');
  if(changed==='role'||changed==='logout')expect(wrapper.find('[data-test="attention"]').exists()).toBe(false);
  if(changed==='user'||changed==='organization')expect(wrapper.get('[data-test="attention"]').text()).toContain('확인이 필요한 항목이 없습니다');
 });
});


it('P3-2: the auth-block attention link opens users with the attention chip applied', async () => {
 vi.mocked(getAdminAttention).mockResolvedValue({authSyncRequired:1,inactiveAssignees:[]});const {wrapper,router,pinia}=await openConsultations('ADMIN');installFakeAdminApi();
 const link=wrapper.get('[data-test="attention"] a');await link.trigger('click');await flushPromises();
 expect(router.currentRoute.value.path).toBe('/admin/users');expect(router.currentRoute.value.query).toEqual({filter:'ATTENTION'});
 const users=mount(AdminUsersPanel,{global:{plugins:[pinia,router]}});mounted.push(users);await flushPromises();
 expect(users.get<HTMLInputElement>('input[value="ATTENTION"]').element.checked).toBe(true);expect(users.findAll('tbody tr')).toHaveLength(1);expect(users.get('tbody tr').text()).toContain('로그인 차단 확인 필요');
});
