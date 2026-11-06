import { createPinia } from "pinia";
import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory } from "vue-router";
import PrimeVue from "primevue/config";
import type { AdminAttention, ConsultationListItem, ConsultationSearchResponse, StaffRole, WorkQueueSummary } from "@outfoot/contracts";
import { createAppRouter } from "../router";
import { signInForTest } from "../test/session";
import { useSessionStore } from "../stores/session";
import { usePatientListStore } from "../stores/patientList";
import { getAdminAttention } from "../services/adminAttention";
import { getWorkQueueSummary } from "../services/workQueue";
import { searchConsultations } from "../services/consultations";
import { searchPatients } from "../services/patients";
import AdminUsersPanel from "../components/admin/AdminUsersPanel.vue";
import { installFakeAdminApi } from "../test/adminApi";
import PatientListPanel from "../components/patients/PatientListPanel.vue";

vi.mock("../services/adminAttention", () => ({ getAdminAttention: vi.fn() }));
vi.mock("../services/workQueue", () => ({ getWorkQueueSummary: vi.fn() }));
vi.mock("../services/consultations", async importOriginal => ({ ...await importOriginal<object>(), searchConsultations: vi.fn() }));
vi.mock("../services/patients", async importOriginal => ({ ...await importOriginal<object>(), searchPatients: vi.fn() }));

// 합성 API 응답으로 기존 계약을 사용하는 화면을 검증합니다. 실제 DB·Auth 업무 증거는 아닙니다.
const counts = { LINK_NEEDED: 1, AWAITING_QUESTIONNAIRE: 4, READY_FOR_VISIT: 3, IN_VISIT: 2, ANALYSIS_REVIEW: 2 };
const summary = (scope: WorkQueueSummary["scope"] = "MINE"): WorkQueueSummary => ({ scope, counts: { ...counts }, total: 12 });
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
  vi.mocked(getWorkQueueSummary).mockReset().mockImplementation(async scope => summary(scope));
  vi.mocked(searchConsultations).mockReset().mockResolvedValue(page());
  vi.mocked(searchPatients).mockReset().mockResolvedValue({ mode: "NAME", patients: [], nextCursor: null });
});
afterEach(() => { mounted.splice(0).forEach(wrapper => wrapper.unmount()); document.body.innerHTML = ""; });
async function openHome(role: StaffRole = "PRACTITIONER") {
  const pinia = createPinia();
  await signInForTest(pinia, role);
  const router = createAppRouter(createMemoryHistory());
  await router.push("/home"); await router.isReady();
  expect(router.currentRoute.value.name).toBe("home");
  const component = router.currentRoute.value.matched.at(-1)!.components!.default!;
  const wrapper = mount(component, { attachTo: document.body, global: { plugins: [pinia, router, PrimeVue] } });
  mounted.push(wrapper); await flushPromises();
  return { wrapper, router, pinia };
}
type Wrapper = ReturnType<typeof mount>;
const tab = (wrapper: Wrapper, key: string) => wrapper.get(`[data-test="queue-tab"][data-queue="${key}"]`);

describe("홈 작업함", () => {
  it.each(["PRACTITIONER", "ADMIN"] as const)("%s의 기본 범위와 집계·목록 요청을 맞춘다", async role => {
    const { wrapper } = await openHome(role);
    expect(getWorkQueueSummary).toHaveBeenLastCalledWith(role === "ADMIN" ? "ORGANIZATION" : "MINE");
    expect(searchConsultations).toHaveBeenLastCalledWith({ queue: "LINK_NEEDED", assignee: role === "ADMIN" ? "ALL" : "MINE", status: "OPEN", limit: 20 });
    expect(wrapper.findAll('[data-test="queue-tab"]').map(t => t.text())).toEqual(["링크 발급 필요 1", "질문지 대기 4", "방문 시작 가능 3", "방문·사진 작성 중 2", "분석·결과 작성 2"]);
    expect(wrapper.get('[data-test="queue-row"]').text()).toContain("합성 환자 가");
    expect(wrapper.get('[data-test="queue-row"]').text()).toContain("2회");
    expect(wrapper.get('[data-test="queue-row"]').text()).toContain("발톱");
    expect(wrapper.get('[data-test="queue-row"]').text()).toContain("판정 불가");
    expect(wrapper.text()).not.toContain("제출 시각");
    expect(wrapper.text()).not.toContain("2026-01-01");
    expect(wrapper.text()).not.toContain("2026-01-02");
    // Task22 결정: 관리자 카드 연결. 시술자는 요청도 표시도 하지 않습니다.
    expect(wrapper.find('[data-test="attention"]').exists()).toBe(role === "ADMIN");
    expect(getAdminAttention).toHaveBeenCalledTimes(role === "ADMIN" ? 1 : 0);
  });

  it.each([
    ["LINK_NEEDED", "QUESTIONNAIRE", null, "consultation-intake"],
    ["AWAITING_QUESTIONNAIRE", "QUESTIONNAIRE", "ACTIVE", "consultation-intake"],
    ["READY_FOR_VISIT", "QUESTIONNAIRE", "SUBMITTED", "consultation-visit"],
    ["IN_VISIT", "IN_VISIT", "SUBMITTED", "consultation-visit"],
    ["ANALYSIS_REVIEW", "ANALYSIS_REVIEW", "SUBMITTED", "consultation-analysis"],
  ] as const)("%s 행을 기존 단계 규칙으로 연다", async (queue, status, link, routeName) => {
    vi.mocked(searchConsultations).mockResolvedValue(page([row({ status, questionnaireLink: link ? { state: link, expiresAt: "2026-02-01T00:00:00Z" } : null })]));
    const { wrapper, router } = await openHome();
    await tab(wrapper, queue).trigger("click"); await flushPromises();
    expect(searchConsultations).toHaveBeenLastCalledWith({ queue, assignee: "MINE", status: "OPEN", limit: 20 });
    await wrapper.get('[data-test="queue-row"]').trigger("click"); await flushPromises();
    expect(router.currentRoute.value.name).toBe(routeName);
  });

  it("방문 묶음의 촬영 보조 링크는 토큰 없이 전용 경로를 연다", async () => {
    vi.mocked(searchConsultations).mockResolvedValue(page([row({ status: "IN_VISIT" })]));
    const { wrapper, router } = await openHome();
    await tab(wrapper, "IN_VISIT").trigger("click"); await flushPromises();
    const capture = wrapper.get('[data-test="capture-link"]');
    expect(capture.text()).toBe("촬영 화면 열기");
    expect(wrapper.text()).toContain("촬영 화면에서 바로 사진을 찍거나 이미지를 올릴 수 있습니다");
    expect(capture.attributes("href")).toBe(`/capture/${row().id}`);
    await capture.trigger("click"); await flushPromises();
    expect(router.currentRoute.value.name).toBe("capture");
  });

  it("검색어는 메모리로 전달하여 기존 환자 검색을 실행하고 세션 종료 시 지운다", async () => {
    const { wrapper, router, pinia } = await openHome();
    const storage = vi.spyOn(Storage.prototype, "setItem");
    await wrapper.get('#home-patient-search').setValue("  합성 환자 가  ");
    expect(searchPatients).not.toHaveBeenCalled();
    await wrapper.get('form[role="search"]').trigger("submit"); await flushPromises();
    expect(router.currentRoute.value.fullPath).toBe("/patients");
    expect(usePatientListStore(pinia).query).toBe("합성 환자 가");
    const list = mount(PatientListPanel, { global: { plugins: [pinia, router, PrimeVue] } }); mounted.push(list);
    await flushPromises();
    expect(searchPatients).toHaveBeenLastCalledWith({ query: "합성 환자 가" });
    expect(storage).not.toHaveBeenCalled();
    await useSessionStore(pinia).logout(); await flushPromises();
    expect(usePatientListStore(pinia).query).toBe("");
    expect(wrapper.get<HTMLInputElement>('#home-patient-search').element.value).toBe("");
  });

  it("범위 변경 중 이전 건수·목록을 치우고 새 응답만 표시한다", async () => {
    const { wrapper } = await openHome();
    const next = deferred<WorkQueueSummary>();
    vi.mocked(getWorkQueueSummary).mockReturnValueOnce(next.promise);
    vi.mocked(searchConsultations).mockResolvedValueOnce(page([row({ patient: { ...row().patient, name: "합성 기관 환자" } })]));
    await wrapper.get('input[value="ORGANIZATION"]').setValue(); await flushPromises();
    expect(wrapper.text()).not.toContain("합성 환자 가");
    expect(wrapper.find('[data-test="queue-tab"]').exists()).toBe(false);
    expect(wrapper.text()).toContain("불러오는 중");
    next.resolve(summary("ORGANIZATION")); await flushPromises();
    expect(searchConsultations).toHaveBeenLastCalledWith({ queue: "LINK_NEEDED", assignee: "ALL", status: "OPEN", limit: 20 });
    expect(wrapper.text()).toContain("합성 기관 환자");
  });

  it("늦은 이전 범위 집계가 최신 범위 건수를 덮어쓰지 않는다", async () => {
    const old = deferred<WorkQueueSummary>(); vi.mocked(getWorkQueueSummary).mockReturnValueOnce(old.promise);
    const { wrapper } = await openHome();
    await wrapper.get('input[value="ORGANIZATION"]').setValue(); await flushPromises();
    old.resolve({ ...summary(), counts: { ...counts, LINK_NEEDED: 99 }, total: 110 }); await flushPromises();
    expect(tab(wrapper, "LINK_NEEDED").text()).toBe("링크 발급 필요 1");
    expect(searchConsultations).toHaveBeenLastCalledWith(expect.objectContaining({ assignee: "ALL" }));
  });

  it("탭 변경 뒤 늦게 온 이전 목록은 버린다", async () => {
    const old = deferred<ConsultationSearchResponse>(); vi.mocked(searchConsultations).mockReturnValueOnce(old.promise);
    const { wrapper } = await openHome();
    vi.mocked(searchConsultations).mockResolvedValueOnce(page([row({ patient: { ...row().patient, name: "새 묶음 환자" } })]));
    await tab(wrapper, "IN_VISIT").trigger("click"); await flushPromises();
    old.resolve(page([row({ patient: { ...row().patient, name: "이전 묶음 환자" } })])); await flushPromises();
    expect(wrapper.text()).toContain("새 묶음 환자"); expect(wrapper.text()).not.toContain("이전 묶음 환자");
  });

  it("집계 실패를 0으로 표시하지 않고 재시도한다", async () => {
    vi.mocked(getWorkQueueSummary).mockRejectedValueOnce(new Error("synthetic"));
    const { wrapper } = await openHome();
    expect(wrapper.text()).toContain("작업함을 불러오지 못했습니다");
    expect(wrapper.find('[data-test="queue-tab"]').exists()).toBe(false);
    await wrapper.get('[data-test="summary-retry"]').trigger("click"); await flushPromises();
    expect(tab(wrapper, "LINK_NEEDED").text()).toBe("링크 발급 필요 1");
  });

  it("목록 실패·빈 결과를 구분하고 해당 묶음을 재시도한다", async () => {
    vi.mocked(searchConsultations).mockRejectedValueOnce(new Error("synthetic"));
    const { wrapper } = await openHome();
    expect(wrapper.text()).toContain("상담 목록을 불러오지 못했습니다"); expect(wrapper.text()).not.toContain("이 묶음에 상담이 없습니다");
    vi.mocked(searchConsultations).mockResolvedValueOnce(page([]));
    await wrapper.get('[data-test="list-retry"]').trigger("click"); await flushPromises();
    expect(wrapper.text()).toContain("이 묶음에 상담이 없습니다");
  });

  it("더 보기 실패를 재시도할 때 같은 불투명 커서를 보내고 중복 행을 합치지 않는다", async () => {
    const cursor = "opaque-microsecond-cursor";
    vi.mocked(searchConsultations).mockResolvedValueOnce(page([row()], cursor));
    const { wrapper } = await openHome();
    vi.mocked(searchConsultations).mockRejectedValueOnce(new Error("synthetic"));
    await wrapper.get('[data-test="load-more"]').trigger("click"); await flushPromises();
    expect(wrapper.text()).toContain("추가 상담을 불러오지 못했습니다");
    expect(wrapper.findAll('[data-test="queue-row"]')).toHaveLength(1);
    vi.mocked(searchConsultations).mockResolvedValueOnce(page([row(), row({ id: "00000000-0000-4000-8000-000000000103" })]));
    await wrapper.get('[data-test="load-more"]').trigger("click"); await flushPromises();
    expect(searchConsultations).toHaveBeenLastCalledWith({ queue: "LINK_NEEDED", assignee: "MINE", status: "OPEN", limit: 20, cursor });
    expect(wrapper.findAll('[data-test="queue-row"]')).toHaveLength(2);
    expect(wrapper.find('[data-test="load-more"]').exists()).toBe(false);
  });

  it("이전 더 보기의 성공·종료가 새 범위의 로딩 상태를 바꾸지 않는다", async () => {
    vi.mocked(searchConsultations).mockResolvedValueOnce(page([row()], "old-cursor"));
    const { wrapper } = await openHome();
    const old = deferred<ConsultationSearchResponse>(); vi.mocked(searchConsultations).mockReturnValueOnce(old.promise);
    await wrapper.get('[data-test="load-more"]').trigger("click");
    vi.mocked(searchConsultations).mockResolvedValueOnce(page([], "new-cursor"));
    await wrapper.get('input[value="ORGANIZATION"]').setValue(); await flushPromises();
    const next = deferred<ConsultationSearchResponse>(); vi.mocked(searchConsultations).mockReturnValueOnce(next.promise);
    await wrapper.get('[data-test="load-more"]').trigger("click");
    old.resolve(page([row()])); await flushPromises();
    expect(wrapper.find('[data-test="queue-row"]').exists()).toBe(false);
    expect(wrapper.get('[data-test="load-more"]').attributes("disabled")).toBeDefined();
    next.resolve(page([])); await flushPromises();
    expect(wrapper.find('[data-test="load-more"]').exists()).toBe(false);
  });

  it("세션 종료 뒤 성공 응답은 환자·건수를 다시 노출하지 않는다", async () => {
    const old = deferred<ConsultationSearchResponse>(); vi.mocked(searchConsultations).mockReturnValueOnce(old.promise);
    const { wrapper, pinia } = await openHome();
    await useSessionStore(pinia).logout(); await flushPromises();
    old.resolve(page()); await flushPromises();
    expect(wrapper.text()).not.toContain("합성 환자 가"); expect(wrapper.find('[data-test="queue-tab"]').exists()).toBe(false);
  });

  it("같은 사용자·기관의 me 갱신은 재조회하거나 입력·목록을 지우지 않는다", async () => {
    const { wrapper, pinia } = await openHome();
    const session = useSessionStore(pinia);
    await wrapper.get("#home-patient-search").setValue("합성 검색어");
    expect(getWorkQueueSummary).toHaveBeenCalledTimes(1);
    expect(searchConsultations).toHaveBeenCalledTimes(1);
    const me = session.me!;
    session.me = { user: { ...me.user, displayName: "시술자 새 이름" }, organization: { ...me.organization } };
    await flushPromises();
    expect(getWorkQueueSummary).toHaveBeenCalledTimes(1);
    expect(searchConsultations).toHaveBeenCalledTimes(1);
    expect(wrapper.text()).toContain("시술자 새 이름");
    expect(wrapper.get<HTMLInputElement>("#home-patient-search").element.value).toBe("합성 검색어");
    expect(wrapper.get('[data-test="queue-row"]').text()).toContain("합성 환자 가");
  });

  it.each(["user", "organization"] as const)("%s 교체는 이전 조회를 무효화하고 새 목록만 표시한다", async changed => {
    const old = deferred<ConsultationSearchResponse>(); vi.mocked(searchConsultations).mockReturnValueOnce(old.promise);
    const { wrapper, pinia } = await openHome();
    const session = useSessionStore(pinia);
    const me = session.me!;
    await wrapper.get("#home-patient-search").setValue("이전 검색어");
    vi.mocked(searchConsultations).mockResolvedValueOnce(page([row({ patient: { ...row().patient, name: "새 세션 환자" } })]));
    session.me = {
      user: { ...me.user, id: changed === "user" ? "00000000-0000-4000-8000-000000000099" : me.user.id },
      organization: { ...me.organization, id: changed === "organization" ? "00000000-0000-4000-8000-000000000099" : me.organization.id },
    };
    await flushPromises();
    expect(getWorkQueueSummary).toHaveBeenCalledTimes(2);
    expect(wrapper.get<HTMLInputElement>("#home-patient-search").element.value).toBe("");
    old.resolve(page()); await flushPromises();
    expect(wrapper.text()).toContain("새 세션 환자");
    expect(wrapper.text()).not.toContain("합성 환자 가");
  });

  it("언마운트 뒤 집계 완료는 목록 요청을 시작하지 않는다", async () => {
    const old = deferred<WorkQueueSummary>(); vi.mocked(getWorkQueueSummary).mockReturnValueOnce(old.promise);
    const { wrapper } = await openHome(); wrapper.unmount(); mounted.splice(mounted.indexOf(wrapper), 1);
    const calls = vi.mocked(searchConsultations).mock.calls.length;
    old.resolve(summary()); await flushPromises();
    expect(searchConsultations).toHaveBeenCalledTimes(calls);
  });
});


describe("관리 확인 필요", () => {
 const attention: AdminAttention = { authSyncRequired: 2, inactiveAssignees: [{ userId: '00000000-0000-4000-8000-000000000014', displayName: '사용 중지 관리자', openConsultations: 50, atLeast: true }, { userId: '00000000-0000-4000-8000-000000000015', displayName: '사용 중지 담당자', openConsultations: 50, atLeast: false }] };
 it("shows loading independently of the work queue, then an explicit zero state", async () => {
  const late=deferred<AdminAttention>(); vi.mocked(getAdminAttention).mockReturnValueOnce(late.promise);
  const { wrapper }=await openHome('ADMIN'); expect(wrapper.get('[data-test="attention"]').text()).toContain('불러오는 중'); expect(wrapper.find('[data-test="queue-row"]').exists()).toBe(true);
  late.resolve({authSyncRequired:0,inactiveAssignees:[]});await flushPromises();expect(wrapper.get('[data-test="attention"]').text()).toContain('확인이 필요한 항목이 없습니다');
 });
 it("shows role-neutral counts and links inactive assignees to their account panels", async () => {
  vi.mocked(getAdminAttention).mockResolvedValue(attention); const { wrapper,router }=await openHome('ADMIN'); const card=wrapper.get('[data-test="attention"]');
  expect(card.text()).toContain('로그인 차단 확인 필요 2건'); expect(card.text()).toContain('사용 중지 관리자'); expect(card.text()).toContain('50건 이상'); expect(card.text()).toContain('사용 중지 담당자'); expect(card.text()).not.toContain('시술자');
  expect(card.findAll('button')).toHaveLength(0); const links=card.findAll('a');expect(links.map(a=>a.text())).toContain('사용 중지 담당자 · 50건');
  await links.find(a=>a.text().includes('사용 중지 관리자'))!.trigger('click'); await flushPromises(); expect(router.currentRoute.value.path).toBe('/admin/users'); expect(router.currentRoute.value.query).toEqual({userId:attention.inactiveAssignees[0].userId});
 });
 it("retries a summary error without resetting a successful work queue or displaying zero", async () => {
  vi.mocked(getAdminAttention).mockRejectedValueOnce(new Error('synthetic')); const { wrapper }=await openHome('ADMIN');
  expect(wrapper.get('[data-test="attention"]').text()).toContain('불러오지 못했습니다'); expect(wrapper.get('[data-test="attention"]').text()).not.toContain('확인이 필요한 항목이 없습니다'); expect(wrapper.find('[data-test="queue-row"]').exists()).toBe(true);
  const calls=vi.mocked(getWorkQueueSummary).mock.calls.length; await wrapper.get('[data-test="attention-retry"]').trigger('click'); await flushPromises(); expect(wrapper.get('[data-test="attention"]').text()).toContain('확인이 필요한 항목이 없습니다');expect(getWorkQueueSummary).toHaveBeenCalledTimes(calls);
 });
 it("still displays a successful summary when the work queue fails", async () => {
  vi.mocked(getWorkQueueSummary).mockRejectedValueOnce(new Error('synthetic')); vi.mocked(getAdminAttention).mockResolvedValue(attention); const { wrapper }=await openHome('ADMIN');expect(wrapper.text()).toContain('작업함을 불러오지 못했습니다');expect(wrapper.get('[data-test="attention"]').text()).toContain('50건 이상');
 });
 it.each(['role','user','organization','logout','unmount'] as const)("discards a late summary after %s", async changed => {
  const late=deferred<AdminAttention>(); vi.mocked(getAdminAttention).mockReturnValueOnce(late.promise); const { wrapper,pinia }=await openHome('ADMIN'); const session=useSessionStore(pinia),me=session.me!;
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
 vi.mocked(getAdminAttention).mockResolvedValue({authSyncRequired:1,inactiveAssignees:[]});const {wrapper,router,pinia}=await openHome('ADMIN');installFakeAdminApi();
 const link=wrapper.get('[data-test="attention"] a');await link.trigger('click');await flushPromises();
 expect(router.currentRoute.value.path).toBe('/admin/users');expect(router.currentRoute.value.query).toEqual({filter:'ATTENTION'});
 const users=mount(AdminUsersPanel,{global:{plugins:[pinia,router]}});mounted.push(users);await flushPromises();
 expect(users.get<HTMLInputElement>('input[value="ATTENTION"]').element.checked).toBe(true);expect(users.findAll('tbody tr')).toHaveLength(1);expect(users.get('tbody tr').text()).toContain('로그인 차단 확인 필요');
});
