import { createPinia, setActivePinia } from "pinia";
import { flushPromises, mount, DOMWrapper } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import PrimeVue from "primevue/config";
import { createMemoryHistory, RouterView } from "vue-router";
import { createAppRouter, installSessionRedirect } from "../../router";
import { useSessionStore } from "../../stores/session";
import { getPatient } from "../../services/patients";
import { usePatientListStore } from "../../stores/patientList";
import { installFakePatientApi, seedFakePatients } from "../../test/patientApi";
import { signInForTest, syntheticMe } from "../../test/session";
import { appRoot, bodyFind, bodyGet, chooseOption, closeOptionList, openOptions, topModalLayer } from "../../test/dom";

// 환자 관리 화면(T05)의 실제 API 연결 동작. 서버는 가짜 환자 API(합성 데이터, 네트워크 흉내)이며
// 실제 서버 규칙(기관 경계·암호화·중복 잠금·버전)은 api-core 테스트와 로컬 통합 검사(npm run patients:check-local)에서 따로 확인합니다.

const mounted: Array<ReturnType<typeof mount>> = [];
const stops: Array<() => void> = [];
afterEach(() => {
  mounted.splice(0).forEach((wrapper) => wrapper.unmount());
  stops.splice(0).forEach((stop) => stop());
  document.body.innerHTML = "";
});

type FakeApi = ReturnType<typeof installFakePatientApi>;
async function openApp(path: string, options: Parameters<typeof installFakePatientApi>[0] & { role?: "PRACTITIONER" | "ADMIN" } = {}, beforeMount?: (api: FakeApi) => void) {
  const pinia = createPinia();
  setActivePinia(pinia);
  const role = options.role ?? "PRACTITIONER";
  await signInForTest(pinia, role);
  const api = installFakePatientApi({ me: syntheticMe(role), ...options });
  beforeMount?.(api);
  const router = createAppRouter(createMemoryHistory());
  stops.push(installSessionRedirect(router));
  await router.push(path);
  await router.isReady();
  const wrapper = mount({ components: { RouterView }, template: "<main><RouterView /></main>" }, { attachTo: appRoot(), global: { plugins: [pinia, router, PrimeVue] } });
  mounted.push(wrapper);
  await flushPromises();
  return { wrapper, router, api, pinia, session: useSessionStore(pinia) };
}
type Wrapper = ReturnType<typeof mount>;
// 지금 조작할 수 있는 층의 버튼: 모달이 열려 있으면 최상위 모달 층(bodyButton과 같은 기준, R1·R7), 아니면 화면.
const button = (wrapper: Wrapper, label: string) => (topModalLayer() ? [...topModalLayer()!.querySelectorAll("button")].map((item) => new DOMWrapper(item)) : wrapper.findAll("button")).find((item) => item.text() === label)!;
const rows = (wrapper: Wrapper) => wrapper.findAll("tbody tr");
async function search(wrapper: Wrapper, text: string) {
  await wrapper.get("#patient-search").setValue(text);
  await wrapper.get("form[role=search]").trigger("submit");
  await flushPromises();
}
async function fillRegister(wrapper: Wrapper, values: { name?: string; phone?: string; birthYear?: string }) {
  if (values.name !== undefined) await wrapper.get("#register-name").setValue(values.name);
  if (values.phone !== undefined) await wrapper.get("#register-phone").setValue(values.phone);
  if (values.birthYear !== undefined) await wrapper.get("#register-birth-year").setValue(values.birthYear);
}
async function submitForm(wrapper: Wrapper) {
  await wrapper.get("form.form-stack").trigger("submit");
  await flushPromises();
}

describe("환자 목록: 실제 API 연결", () => {
  it("lists the organization's patients with masked phones and a secondary registration entry", async () => {
    const { wrapper, api } = await openApp("/patients");
    expect(wrapper.text()).not.toContain("환자 관리는 실제 서버에 연결되어 있습니다");
    expect(wrapper.find('nav[aria-label="현재 위치"]').exists()).toBe(false);
    expect(wrapper.find('.page-heading a[href="/patients/new"]').exists()).toBe(false);
    expect(wrapper.find(".result-summary").exists()).toBe(false);
    const searchRow = wrapper.get('form[role="search"] .list-filter-search');
    expect(searchRow.get("#patient-search").attributes("placeholder")).toBe("이름 일부 또는 전화번호(전체·뒤 4자리)");
    expect(searchRow.get('label[for="patient-search"]').classes()).toContain("sr-only");
    expect(searchRow.find("#patient-search-help").exists()).toBe(false);
    expect(searchRow.get('button[type="submit"]').text()).toBe("검색");
    const register = searchRow.get('a[href="/patients/new"]');
    expect(register.classes()).toContain("secondary-link");
    expect(register.text()).toBe("신규 고객");
    expect(wrapper.find(".preview-badge").exists()).toBe(false);   // Task 5: 실제 연결 화면에는 개발용 배지 없음
    expect(api.patientRequests()).toEqual([expect.objectContaining({ method: "POST", path: "/patients/search", body: { query: "" }, authorization: expect.stringMatching(/^Bearer /) })]);
    expect(rows(wrapper)).toHaveLength(3);
    const first = rows(wrapper)[0].text();
    expect(first).toContain("합성 환자 가");
    expect(first).toContain("010-****-1201");
    expect(first).toContain("여성 · 1984년생");
    expect(first).toContain("1회 · 최근 담당 시술자 김");
    expect(rows(wrapper)[1].text()).toContain("전화번호 없음");
    expect(rows(wrapper)[2].text()).toContain("미입력 · 등록 시 57세");
    expect(wrapper.text()).not.toContain("1201-");
    // 목록 행에 합성 상담 접수로 가는 행동을 두지 않음(상담 접수는 T06). 좌측 메뉴의 '신규 상담 접수'는 합성 시안 화면 링크입니다.
    expect(wrapper.get("#main-content").find('a[href^="/consultations/new"]').exists()).toBe(false);
  });

  it("sends the search text in the request body, never in the address, and remembers it only in memory", async () => {
    const { wrapper, api, router, pinia } = await openApp("/patients");
    await search(wrapper, "환자 나");
    expect(api.patientRequests().at(-1)).toMatchObject({ method: "POST", path: "/patients/search", body: { query: "환자 나" } });
    expect(api.patientRequests().every((item) => !item.url.includes("?"))).toBe(true);
    expect(router.currentRoute.value.fullPath).toBe("/patients");
    expect(rows(wrapper)).toHaveLength(1);
    expect(usePatientListStore(pinia).query).toBe("환자 나");
    expect(wrapper.find(".result-summary").exists()).toBe(false);
    expect(wrapper.get('form[role="search"] .patient-search-reset button').text()).toBe("검색어 지우기");

    await wrapper.get('a[href="/patients/00000000-0000-4000-8000-0000000000a2"]').trigger("click");
    await flushPromises();
    const back = wrapper.findAll("a").find((link) => link.text() === "고객 목록으로")!;
    expect(back.attributes("href")).toBe("/patients");
    await back.trigger("click");
    await flushPromises();
    expect((wrapper.get("#patient-search").element as HTMLInputElement).value).toBe("환자 나");
    expect(rows(wrapper)).toHaveLength(1);
  });

  it("searches by the full phone number or its final four digits and keeps the list on invalid input", async () => {
    const { wrapper } = await openApp("/patients");
    await search(wrapper, "02 1234 5678");
    expect(rows(wrapper).map((row) => row.text())).toEqual([expect.stringContaining("합성 환자 라")]);
    await search(wrapper, "1201");
    expect(rows(wrapper).map((row) => row.text())).toEqual([expect.stringContaining("합성 환자 가")]);
    await search(wrapper, "201");
    expect(wrapper.get("#patient-search-error").text()).toContain("뒤 네 자리");
    expect(rows(wrapper).map((row) => row.text())).toEqual([expect.stringContaining("합성 환자 가")]);
  });

  it("separates no results from an empty organization and retries after a list error", async () => {
    const empty = await openApp("/patients", { patients: [] });
    expect(empty.wrapper.get(".empty-panel").text()).toContain("등록된 고객이 없습니다");
    expect(empty.wrapper.get('.empty-panel a[href="/patients/new"]').text()).toBe("신규 고객");
    const { wrapper, api } = await openApp("/patients");
    await search(wrapper, "없는 이름");
    expect(wrapper.get(".empty-panel").text()).toContain("조건에 맞는 고객이 없습니다");
    api.failNext("POST", "/patients/search", { status: 0, network: true });
    await button(wrapper, "검색어 지우기").trigger("click");
    await flushPromises();
    expect(wrapper.text()).toContain("목록을 가져오지 못했습니다");
    await button(wrapper, "다시 시도").trigger("click");
    await flushPromises();
    // 실패한 마지막 검색(검색어 지우기 = 전체 목록)을 다시 보냄(그 전 검색어가 아님)
    expect(api.patientRequests().at(-1)?.body).toEqual({ query: "" });
    expect(rows(wrapper)).toHaveLength(3);
  });

  it("pages with 더 보기 and ignores a late answer to an older search", async () => {
    const many = Array.from({ length: 3 }, (_, index) => ({ ...seedFakePatients()[0], id: `00000000-0000-4000-8000-0000000001b${index}`, name: `합성 페이지 ${index}`, phone: `0100000300${index}`, createdAt: `2026-09-0${index + 1}T00:00:00.000Z` }));
    const { wrapper, api } = await openApp("/patients", { patients: many, pageSize: 2 });
    expect(rows(wrapper)).toHaveLength(2);
    await button(wrapper, "더 보기").trigger("click");
    await flushPromises();
    expect(rows(wrapper)).toHaveLength(3);
    expect(wrapper.findAll("button").some((item) => item.text() === "더 보기")).toBe(false);

    api.holdNext("POST", "/patients/search");
    await search(wrapper, "페이지 0");
    await search(wrapper, "페이지 2");
    expect(rows(wrapper).map((row) => row.text())).toEqual([expect.stringContaining("합성 페이지 2")]);
    api.release();
    await flushPromises();
    expect(rows(wrapper).map((row) => row.text())).toEqual([expect.stringContaining("합성 페이지 2")]);
  });

  it("새 검색의 더 보기는 이전 페이지 대기와 독립적이고 늦은 페이지가 새 로딩을 풀지 않는다", async () => {
    const { wrapper, api } = await openApp("/patients", { pageSize: 1 });
    api.holdNext("POST", "/patients/search");
    await button(wrapper, "더 보기").trigger("click"); await flushPromises();
    await search(wrapper, "합성");
    expect(button(wrapper, "더 보기").attributes("disabled")).toBeUndefined();
    api.holdNext("POST", "/patients");
    await button(wrapper, "더 보기").trigger("click"); await flushPromises();
    api.release("POST", "/patients/search"); await flushPromises();
    expect(rows(wrapper)).toHaveLength(1);
    expect(button(wrapper, "불러오는 중…").attributes("disabled")).toBeDefined();
    api.release("POST", "/patients"); await flushPromises();
    expect(rows(wrapper)).toHaveLength(2);
    expect(api.patientRequests().at(-1)?.body).toEqual({ query: "합성", cursor: "idx:1" });
  });

  it("페이지 오류는 현재 목록을 보존하고 같은 커서로 재시도한다", async () => {
    const { wrapper, api } = await openApp("/patients", { pageSize: 1 });
    const first = rows(wrapper)[0].text();
    api.failNext("POST", "/patients/search", { status: 0, network: true });
    await button(wrapper, "더 보기").trigger("click"); await flushPromises();
    const attempted = api.patientRequests().at(-1)?.body;
    expect(rows(wrapper).map(row => row.text())).toEqual([first]);
    expect(wrapper.get('[role="alert"]').text()).toContain("서버 응답");
    await button(wrapper, "더 보기").trigger("click"); await flushPromises();
    expect(api.patientRequests().at(-1)?.body).toEqual(attempted);
    expect(rows(wrapper)).toHaveLength(2);
  });

  it("세션 종료 뒤 늦은 검색 성공으로 메모리 검색어를 되살리지 않는다", async () => {
    const { wrapper, api, router, pinia } = await openApp("/patients");
    api.holdNext("POST", "/patients/search");
    await search(wrapper, "환자 가");
    await router.push("/logout"); await flushPromises();
    api.release(); await flushPromises();
    expect(router.currentRoute.value.path).toBe("/login");
    expect(usePatientListStore(pinia).query).toBe("");
    expect(wrapper.find(".data-list").exists()).toBe(false);
  });

  it("forgets the remembered search when the session ends", async () => {
    const { wrapper, router, pinia } = await openApp("/patients");
    await search(wrapper, "환자 가");
    await router.push("/logout");
    await flushPromises();
    expect(usePatientListStore(pinia).query).toBe("");
  });
});

describe("신규 환자 등록", () => {
  it("checks required fields locally, registers, and opens the new patient's detail", async () => {
    const { wrapper, api, router } = await openApp("/patients/new");
    expect(wrapper.text()).not.toContain("환자 관리는 실제 서버에 연결되어 있습니다");
    expect(wrapper.find('input[placeholder="합성 이름만 입력"]').exists()).toBe(false);
    expect(wrapper.find('nav[aria-label="현재 위치"]').exists()).toBe(false);
    expect(wrapper.get("h1").text()).toBe("고객 등록");
    const options = wrapper.findAll<HTMLInputElement>('#register-sex input[type="checkbox"]');
    expect(options.map(option => option.element.value)).toEqual(["FEMALE", "MALE"]);
    const [female, male] = options;
    expect(female.element.checked || male.element.checked).toBe(false);
    await female.setValue(true);
    await male.setValue(true);
    expect(female.element.checked).toBe(false);
    expect(male.element.checked).toBe(true);
    await male.setValue(false);
    expect(female.element.checked || male.element.checked).toBe(false);
    expect(wrapper.get<HTMLInputElement>("#register-birth-year").element.required).toBe(false);
    expect(wrapper.find('input[value="AGE"], #register-age').exists()).toBe(false);
    await submitForm(wrapper);
    expect(wrapper.text()).toContain("이름을 1~50자로 입력해 주세요.");
    expect(wrapper.text()).toContain("전화번호를 입력해 주세요.");
    expect(api.patientRequests().filter((item) => item.method === "POST" && item.path === "/patients")).toHaveLength(0);
    await fillRegister(wrapper, { name: " 합성 새 환자 ", phone: "010 0000 9999", birthYear: "1990" });
    await female.setValue(true);
    await submitForm(wrapper);
    const created = api.patientRequests().find((item) => item.method === "POST" && item.path === "/patients")!;
    expect(created.body).toEqual({ name: "합성 새 환자", phone: "010-0000-9999", sex: "FEMALE", birthYear: 1990, ageAtRegistration: null, acknowledgedDuplicateIds: [] });
    expect(router.currentRoute.value.path).toMatch(/^\/patients\/00000000-0000-4000-8000-00000000f001$/);
    expect(wrapper.text()).toContain("고객을 등록했습니다");
    expect(wrapper.text()).toContain("010-****-9999");
  });

  it("filters calling codes by country and keeps the national phone example separate from the input value", async () => {
    const { wrapper } = await openApp("/patients/new");
    const selector = wrapper.get("#register-calling-code");
    const phone = wrapper.get<HTMLInputElement>("#register-phone");
    expect(selector.text()).toBe("+82");
    expect(phone.attributes("placeholder")).toBe("예: 01020000000");
    expect(phone.element.value).toBe("");
    expect(wrapper.text()).not.toContain("하이픈 없이 입력할 수 있습니다.");

    const options = await openOptions(selector);
    const search = bodyGet('input[aria-label="국가 검색"]');
    await search.setValue("미국");
    expect(options.findAll('[role="option"]').map(option => option.text())).toEqual(["미국 +1", "미국령 버진아일랜드 +1"]);
    await chooseOption(selector, "미국 +1");
    expect(selector.text()).toBe("+1");
    expect(phone.attributes("placeholder")).toBe("예: 2015550123");
    expect(phone.element.value).toBe("");

    await openOptions(selector);
    expect(bodyGet('input[aria-label="국가 검색"]').element).toHaveProperty("value", "");
  });

  it("stops on duplicate candidates and resends only after the user confirms a different person (AT-02)", async () => {
    const { wrapper, api } = await openApp("/patients/new");
    await fillRegister(wrapper, { name: "합성 가족", phone: "+82 10-0000-1201" });
    await submitForm(wrapper);
    expect(wrapper.text()).toContain("아직 등록하지 않았습니다");
    const candidates = wrapper.get('ul[aria-label="중복 후보 고객"]');
    expect(candidates.text()).toContain("합성 환자 가");
    expect(candidates.text()).toContain("010-****-1201");
    expect(candidates.get("a").attributes("href")).toBe("/patients/00000000-0000-4000-8000-0000000000a1");
    expect(api.state.patients).toHaveLength(3);
    await submitForm(wrapper);
    expect(wrapper.text()).toContain("중복 후보를 먼저 확인해 주세요");
    expect(api.patientRequests().filter((item) => item.method === "POST" && item.path === "/patients")).toHaveLength(1);
    await wrapper.get('section[aria-labelledby="duplicate-title"] input[type="checkbox"]').setValue(true);
    expect(wrapper.get(".action-bar .primary-button").text()).toBe("중복 아님 확인하고 등록");
    await submitForm(wrapper);
    expect(api.patientRequests().filter((item) => item.method === "POST" && item.path === "/patients").at(-1)?.body).toMatchObject({ acknowledgedDuplicateIds: ["00000000-0000-4000-8000-0000000000a1"] });
    expect(api.state.patients).toHaveLength(4);
    expect(api.find("00000000-0000-4000-8000-0000000000a1")?.name).toBe("합성 환자 가");
  });

  it("drops the candidate confirmation when the phone number changes", async () => {
    const { wrapper } = await openApp("/patients/new");
    await fillRegister(wrapper, { name: "합성 가족", phone: "010-0000-1201" });
    await submitForm(wrapper);
    expect(wrapper.find('section[aria-labelledby="duplicate-title"]').exists()).toBe(true);
    await fillRegister(wrapper, { phone: "010-0000-1202" });
    expect(wrapper.find('section[aria-labelledby="duplicate-title"]').exists()).toBe(false);
  });

  it("keeps the input and says the result is unknown when the response is lost, and shows server field errors", async () => {
    const { wrapper, api, router } = await openApp("/patients/new");
    await fillRegister(wrapper, { name: "합성 응답 유실", phone: "010-0000-7777" });
    api.failNext("POST", "/patients", { status: 0, network: true });
    await submitForm(wrapper);
    expect(wrapper.text()).toContain("등록 결과를 확인하지 못했습니다");
    expect(wrapper.text()).toContain("같은 전화번호 후보로 알려 드립니다");
    expect((wrapper.get("#register-name").element as HTMLInputElement).value).toBe("합성 응답 유실");
    expect(router.currentRoute.value.path).toBe("/patients/new");
    api.failNext("POST", "/patients", { status: 400, code: "VALIDATION_ERROR", fieldErrors: { name: "서버 이름 안내" } });
    await submitForm(wrapper);
    expect(wrapper.text()).toContain("서버 이름 안내");
    api.failNext("POST", "/patients", { status: 500, code: "CONFIG_INVALID" });
    await submitForm(wrapper);
    expect(wrapper.text()).toContain("고객 기능의 서버 설정이 필요합니다");
  });

  it("returns to intake with the new patient selected (T06) and confirms before leaving with unsaved input", async () => {
    const created = await openApp("/patients/new?from=intake");
    await fillRegister(created.wrapper, { name: "합성 접수 연결", phone: "010-0000-6161" });
    await submitForm(created.wrapper);
    await vi.waitFor(() => expect(created.router.currentRoute.value.path).toBe("/consultations/new"));
    const request = created.api.patientRequests().find(item => item.method === "POST" && item.path === "/patients");
    expect(request?.body).toMatchObject({ sex: null, birthYear: null, ageAtRegistration: null });
    expect(created.router.currentRoute.value.query).toEqual({ patientId: "00000000-0000-4000-8000-00000000f001" });
    const { wrapper, router } = await openApp("/patients/new?from=intake");
    expect(wrapper.text()).toContain("등록을 마치면 상담 접수로 돌아가 이 고객을 선택합니다");
    expect(wrapper.get(".action-bar a").attributes("href")).toBe("/consultations/new");
    await fillRegister(wrapper, { name: "합성 작성 중" });
    await wrapper.get(".action-bar a").trigger("click");
    await flushPromises();
    expect(bodyGet('[role="dialog"]').text()).toContain("저장하지 않은 입력이 있습니다");
    await button(wrapper, "계속 작성").trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.path).toBe("/patients/new");
    await wrapper.get(".action-bar a").trigger("click");
    await flushPromises();
    await button(wrapper, "저장하지 않고 이동").trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.path).toBe("/consultations/new");
  });

  it("does not hold the user with the unsaved-input dialog when the account is disabled", async () => {
    const { wrapper, api, router } = await openApp("/patients/new");
    await fillRegister(wrapper, { name: "합성 중지 전", phone: "010-0000-5555" });
    api.failNext("POST", "/patients", { status: 403, code: "ACCOUNT_DISABLED" });
    await submitForm(wrapper);
    await flushPromises();
    expect(router.currentRoute.value.path).toBe("/login");
    expect(document.body.textContent).not.toContain("저장하지 않은 입력이 있습니다");
  });
});

describe("환자 상세·수정·회차", () => {
  const a1 = "/patients/00000000-0000-4000-8000-0000000000a1";
  const a4 = "/patients/00000000-0000-4000-8000-0000000000a4";

  it.each([
    ["INTAKE", "intake", "다음: 접수"], ["QUESTIONNAIRE", "intake", "다음: 접수"],
    ["IN_VISIT", "visit", "다음: 방문상담"], ["ANALYSIS_REVIEW", "analysis", "다음: 분석"], ["FINALIZED", "result", "최종결과"],
  ] as const)("회차 %s는 %s 단계로 열고 FINALIZED만 최종결과를 표시한다", async (status, target, action) => {
    const { wrapper } = await openApp(a1, {}, fake => { fake.state.patients[0].consultations[0].status = status; });
    const history = wrapper.get("#consultation-history");
    expect(history.findAll("thead th").map(cell => cell.text())).toContain("상태");
    expect(history.findAll("thead th").map(cell => cell.text())).not.toContain("상태·담당");
    for (const selector of ["tbody tr", "li.record-card"]) {
      const row = history.get(selector);
      expect(row.get("a.row-link").attributes("href")).toBe(`/consultations/00000000-0000-4000-8000-000000000101/${target}`);
      expect(row.get("a.next-action").text()).toBe(action);
      expect(row.get("a.next-action").attributes("href")).toBe(`/consultations/00000000-0000-4000-8000-000000000101/${target}`);
      expect(row.text().includes("최종결과")).toBe(status === "FINALIZED");
      expect(row.text()).toContain("판정 불가");
      expect(row.text()).not.toMatch(/원답 없음|지원하지 않는 질문지/);
    }
  });

  it("shows masked phone with an explicit reveal, server history with kept-apart types, and marks unconnected parts", async () => {
    const { wrapper } = await openApp(a4);
    expect(wrapper.get("h1").text()).toBe("합성 환자 라");
    expect(wrapper.text()).toContain("02-****-5678");
    expect(wrapper.text()).not.toContain("02-1234-5678");
    await button(wrapper, "번호 보기").trigger("click");
    expect(wrapper.text()).toContain("02-1234-5678");
    await button(wrapper, "번호 가리기").trigger("click");
    expect(wrapper.text()).not.toContain("02-1234-5678");
    const history = rows(wrapper);
    expect(history.map((row) => row.get("a.row-link strong").text())).toEqual(["3회", "2회", "1회"]);
    expect(history[0].text()).toContain("시술자 확인: 발톱 + 통증·인솔");
    expect(history[0].text()).toContain("내 담당 · 수정 가능");
    expect(history[0].get("td:nth-child(3) .list-tablet-detail").text()).toBe("담당 시술자 김(내 담당) · 수정 가능");
    expect(history[1].text()).toContain("의료기관 우선");
    expect(history[1].text()).not.toContain("내 담당");
    expect(history[1].text()).toContain("조회 전용");
    expect(history[1].get("td:nth-child(3) .list-tablet-detail").text()).toBe("담당 시술자 이 · 조회 전용");
    expect(history.map(row => row.get("a.row-link").attributes("href"))).toEqual([
      "/consultations/00000000-0000-4000-8000-000000000104/analysis", "/consultations/00000000-0000-4000-8000-000000000304/result", "/consultations/00000000-0000-4000-8000-000000000404/result",
    ]);
    expect(history[0].text()).not.toContain("최종결과");
    expect(history[1].get("a.next-action").text()).toBe("최종결과");
    expect(history[2].get("a.next-action").text()).toBe("최종결과");
    expect(wrapper.get('#main-content a.primary-link[href^="/consultations/new"]').attributes("href")).toBe("/consultations/new?patientId=00000000-0000-4000-8000-0000000000a4");
    expect(wrapper.text()).not.toContain("삭제된 상담은 이 목록에 나오지 않습니다");
    const admin = await openApp(a4, { role: "ADMIN" });
    expect(admin.wrapper.get("#main-content").text()).toContain("삭제된 상담은 이 목록에 나오지 않습니다");
  });

  it("shows a not-found state for unknown or other-organization patients and retries a failed history load", async () => {
    const missing = await openApp("/patients/00000000-0000-4000-8000-0000000000ee");
    expect(missing.wrapper.get(".empty-panel").text()).toContain("다른 기관의 고객이거나");
    const { wrapper } = await openApp(a1, {}, (api) => api.failNext("GET", "/patients/00000000-0000-4000-8000-0000000000a1/consultations", { status: 0, network: true }));
    expect(wrapper.get("h1").text()).toBe("합성 환자 가");
    expect(wrapper.text()).toContain("상담 회차를 불러오지 못했습니다");
    await button(wrapper, "다시 시도").trigger("click");
    await flushPromises();
    expect(rows(wrapper)).toHaveLength(1);
  });

  it("saves edits with the version the user saw and reports unchanged saves", async () => {
    const { wrapper, api } = await openApp(a1);
    await button(wrapper, "정보 수정").trigger("click");
    await wrapper.get("#edit-name").setValue("합성 환자 가(수정)");
    await submitForm(wrapper);
    expect(api.patientRequests().find((item) => item.method === "PATCH")?.body).toEqual({
      version: 1, name: "합성 환자 가(수정)", phone: "010-0000-1201", sex: "FEMALE", birthYear: 1984, ageAtRegistration: null, acknowledgedDuplicateIds: [],
    });
    expect(wrapper.text()).toContain("고객 정보를 저장했습니다");
    expect(wrapper.get("h1").text()).toBe("합성 환자 가(수정)");
    await button(wrapper, "정보 수정").trigger("click");
    await submitForm(wrapper);
    expect(wrapper.text()).toContain("바뀐 내용이 없습니다");
  });

  it("never overwrites a newer edit: shows the conflict with current values, keeps the input, and restarts from them on request (AT-19)", async () => {
    const { wrapper, api } = await openApp(a1);
    await button(wrapper, "정보 수정").trigger("click");
    await chooseOption(wrapper.get("#edit-sex"), "응답 안 함");
    // 다른 직원이 먼저 이름을 바꿈(서버 상태만 바뀜)
    const target = api.find("00000000-0000-4000-8000-0000000000a1")!;
    Object.assign(target, { name: "합성 환자 가(다른 직원)", version: 2, updatedAt: "2026-10-05T03:00:00.000Z" });
    await submitForm(wrapper);
    expect(wrapper.text()).toContain("다른 사용자가 먼저 수정했습니다");
    expect(wrapper.text()).toContain("현재 저장값");
    expect(wrapper.text()).toContain("합성 환자 가(다른 직원)");
    expect(wrapper.get("#edit-sex").text()).toBe("응답 안 함");
    expect(target).toMatchObject({ name: "합성 환자 가(다른 직원)", sex: "FEMALE", version: 2 });
    await button(wrapper, "내 입력 버리고 현재 값으로 다시 시작").trigger("click");
    expect((wrapper.get("#edit-name").element as HTMLInputElement).value).toBe("합성 환자 가(다른 직원)");
    expect(wrapper.get("#edit-sex").text()).toBe("여성");
    await chooseOption(wrapper.get("#edit-sex"), "응답 안 함");
    await submitForm(wrapper);
    expect(api.patientRequests().filter((item) => item.method === "PATCH").at(-1)?.body).toMatchObject({ version: 2, sex: "UNDISCLOSED" });
    expect(target).toMatchObject({ name: "합성 환자 가(다른 직원)", sex: "UNDISCLOSED", version: 3 });
  });

  it("asks about duplicate candidates when the phone changes and says the result is unknown when the response is lost", async () => {
    const { wrapper, api } = await openApp(a4);
    await button(wrapper, "정보 수정").trigger("click");
    await wrapper.get("#edit-phone").setValue("010-0000-1201");
    await submitForm(wrapper);
    expect(wrapper.text()).toContain("바꾼 전화번호로 등록된 다른 고객이 있습니다");
    await wrapper.get('section[aria-labelledby="duplicate-title"] input[type="checkbox"]').setValue(true);
    api.failNext("PATCH", "/patients/", { status: 0, network: true });
    await submitForm(wrapper);
    expect(wrapper.text()).toContain("저장 결과를 확인하지 못했습니다");
    expect(wrapper.text()).toContain("현재 저장값");
    expect((wrapper.get("#edit-phone").element as HTMLInputElement).value).toBe("010-0000-1201");
    await submitForm(wrapper);
    expect(api.find("00000000-0000-4000-8000-0000000000a4")?.phone).toBe("01000001201");
  });

  it("requires a phone when editing a patient stored without one (proposal: phone required)", async () => {
    const { wrapper, api } = await openApp("/patients/00000000-0000-4000-8000-0000000000a2");
    expect(wrapper.text()).toContain("전화번호 없음");
    await button(wrapper, "정보 수정").trigger("click");
    expect(wrapper.text()).toContain("저장된 전화번호가 없습니다");
    await submitForm(wrapper);
    expect(wrapper.text()).toContain("전화번호를 입력해 주세요.");
    expect(api.patientRequests().some((item) => item.method === "PATCH")).toBe(false);
  });

  it("confirms before leaving an edit with unsaved changes", async () => {
    const { wrapper, router } = await openApp(a1);
    await button(wrapper, "정보 수정").trigger("click");
    await wrapper.get("#edit-name").setValue("합성 작성 중");
    await router.push("/patients").catch(() => undefined);
    await flushPromises();
    expect(router.currentRoute.value.path).toBe("/patients/00000000-0000-4000-8000-0000000000a1");
    expect(bodyGet('[role="dialog"]').text()).toContain("저장하지 않은 변경이 있습니다");
    await button(wrapper, "저장하지 않고 이동").trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.path).toBe("/patients");
  });
});

describe("검토 보완 재현(2026-10-05)", () => {
  const a1 = "/patients/00000000-0000-4000-8000-0000000000a1";

  it("D2: keeps the register screen and input while the save request is pending, shows the failure when it arrives", async () => {
    const { wrapper, api, router } = await openApp("/patients/new");
    await fillRegister(wrapper, { name: "합성 지연 등록", phone: "010-0000-4444" });
    api.holdNext("POST", "/patients");
    api.failNext("POST", "/patients", { status: 0, network: true });
    await submitForm(wrapper);
    await wrapper.get('a.nav-link[href="/consultations"]').trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.path).toBe("/patients/new");
    const dialog = bodyGet('[role="dialog"]').text();
    expect(dialog).toContain("저장 요청을 처리하는 중입니다");
    expect(dialog).toContain("요청은 취소되지 않");
    api.release();
    await flushPromises();
    expect(router.currentRoute.value.path).toBe("/patients/new");
    expect(bodyFind('[role="dialog"]')).toBeNull();
    expect(wrapper.text()).toContain("등록 결과를 확인하지 못했습니다");
    expect((wrapper.get("#register-name").element as HTMLInputElement).value).toBe("합성 지연 등록");
  });

  it("D2: keeps the edit form while the save request is pending and shows the failure afterwards", async () => {
    const { wrapper, api, router } = await openApp(a1);
    await button(wrapper, "정보 수정").trigger("click");
    await wrapper.get("#edit-name").setValue("합성 지연 수정");
    api.holdNext("PATCH", "/patients/");
    api.failNext("PATCH", "/patients/", { status: 0, network: true });
    api.failNext("GET", "/patients/00000000-0000-4000-8000-0000000000a1", { status: 0, network: true });
    await submitForm(wrapper);
    await wrapper.get('a.nav-link[href="/patients"]').trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.path).toBe("/patients/00000000-0000-4000-8000-0000000000a1");
    expect(bodyGet('[role="dialog"]').text()).toContain("저장 요청을 처리하는 중입니다");
    api.release();
    await flushPromises();
    expect(wrapper.text()).toContain("저장 결과를 확인하지 못했습니다");
    expect((wrapper.get("#edit-name").element as HTMLInputElement).value).toBe("합성 지연 수정");
  });

  it("D3: after a lost response for an applied save, cancelling shows the re-read values and the next edit starts from them", async () => {
    const { wrapper, api } = await openApp(a1);
    await button(wrapper, "정보 수정").trigger("click");
    await wrapper.get("#edit-name").setValue("합성 환자 가(반영됨)");
    const target = api.find("00000000-0000-4000-8000-0000000000a1")!;
    api.failNext("PATCH", "/patients/", { status: 0, network: true, apply: () => Object.assign(target, { name: "합성 환자 가(반영됨)", version: 2, updatedAt: "2026-10-05T04:00:00.000Z" }) });
    await submitForm(wrapper);
    expect(wrapper.text()).toContain("저장 결과를 확인하지 못했습니다");
    await button(wrapper, "수정 취소").trigger("click");
    expect(wrapper.get("h1").text()).toBe("합성 환자 가(반영됨)");
    await button(wrapper, "정보 수정").trigger("click");
    expect((wrapper.get("#edit-name").element as HTMLInputElement).value).toBe("합성 환자 가(반영됨)");
    await wrapper.get("#edit-birth-year").setValue("1985");
    await submitForm(wrapper);
    expect(api.patientRequests().filter((item) => item.method === "PATCH").at(-1)?.body).toMatchObject({ version: 2, birthYear: 1985 });
    expect(target).toMatchObject({ version: 3, birthYear: 1985, name: "합성 환자 가(반영됨)" });
  });

  it("D3: after a version conflict, cancelling shows the current values (not the stale ones)", async () => {
    const { wrapper, api } = await openApp(a1);
    await button(wrapper, "정보 수정").trigger("click");
    await wrapper.get("#edit-name").setValue("합성 내 수정");
    Object.assign(api.find("00000000-0000-4000-8000-0000000000a1")!, { name: "합성 다른 직원 수정", version: 2 });
    await submitForm(wrapper);
    expect(wrapper.text()).toContain("다른 사용자가 먼저 수정했습니다");
    await button(wrapper, "수정 취소").trigger("click");
    expect(wrapper.get("h1").text()).toBe("합성 다른 직원 수정");
  });

  it("D3: when the re-read also fails, does not present the old values as current after cancelling", async () => {
    const { wrapper, api } = await openApp(a1);
    await button(wrapper, "정보 수정").trigger("click");
    await wrapper.get("#edit-name").setValue("합성 결과 불명");
    api.failNext("PATCH", "/patients/", { status: 0, network: true });
    api.failNext("GET", "/patients/00000000-0000-4000-8000-0000000000a1", { status: 0, network: true });
    await submitForm(wrapper);
    expect(wrapper.text()).toContain("현재 저장값도 불러오지 못했습니다");
    await button(wrapper, "수정 취소").trigger("click");
    expect(wrapper.get("#main-content").text()).toContain("현재 저장값을 확인하지 못했습니다");
    expect(wrapper.findAll("button").find((item) => item.text() === "정보 수정")?.attributes("disabled")).toBeDefined();
    await button(wrapper, "다시 불러오기").trigger("click");
    await flushPromises();
    expect(wrapper.get("#main-content").text()).not.toContain("현재 저장값을 확인하지 못했습니다");
    expect(button(wrapper, "정보 수정").attributes("disabled")).toBeUndefined();
  });
});

describe("검토 보완 추가 확인(2026-10-05)", () => {
  const a1 = "/patients/00000000-0000-4000-8000-0000000000a1";

  it("D2: leaving while pending says the request is not cancelled; the late result is ignored", async () => {
    const { wrapper, api, router } = await openApp("/patients/new");
    await fillRegister(wrapper, { name: "합성 떠남", phone: "010-0000-4545" });
    api.holdNext("POST", "/patients");
    await submitForm(wrapper);
    await wrapper.get('a.nav-link[href="/consultations"]').trigger("click");
    await flushPromises();
    await button(wrapper, "결과를 보지 않고 이동").trigger("click");
    await vi.waitFor(() => expect(router.currentRoute.value.path).toBe("/consultations"));
    api.release();
    await flushPromises();
    // 요청은 취소되지 않음: 서버에는 저장되고, 떠난 화면은 결과를 보여 주지 않음
    expect(api.state.patients.some((item) => item.name === "합성 떠남")).toBe(true);
    expect(router.currentRoute.value.path).toBe("/consultations");
  });

  it("D2: if the save succeeds while the pending notice is open, closes it and opens the new patient", async () => {
    const { wrapper, api, router } = await openApp("/patients/new");
    await fillRegister(wrapper, { name: "합성 성공 대기", phone: "010-0000-4646" });
    api.holdNext("POST", "/patients");
    await submitForm(wrapper);
    await wrapper.get('a.nav-link[href="/consultations"]').trigger("click");
    await flushPromises();
    expect(bodyFind('[role="dialog"]')).not.toBeNull();
    api.release();
    await flushPromises();
    expect(router.currentRoute.value.path).toMatch(/^\/patients\/00000000-0000-4000-8000-00000000f001$/);
    expect(document.body.querySelector('[role="dialog"]')).toBeNull();
    expect(wrapper.text()).toContain("고객을 등록했습니다");
  });

  it("D2: asks before a user logout while pending, but a forced session end is never held", async () => {
    const { wrapper, api, router, session } = await openApp("/patients/new");
    await fillRegister(wrapper, { name: "합성 로그아웃", phone: "010-0000-4747" });
    api.holdNext("POST", "/patients");
    await submitForm(wrapper);
    await wrapper.get(".logout-link").trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.path).toBe("/patients/new");
    expect(session.status).toBe("authenticated");
    expect(bodyGet('[role="dialog"]').text()).toContain("저장 요청을 처리하는 중입니다");
    await button(wrapper, "기다리기").trigger("click");
    // 처리 중에 다른 업무 요청이 현재 토큰으로 ACCOUNT_DISABLED를 받으면(관리자가 사용 중지) 세션이 끝나고 강제 이동은 막지 않음
    api.failNext("GET", "/patients/00000000-0000-4000-8000-0000000000a1", { status: 403, code: "ACCOUNT_DISABLED" });
    await getPatient("00000000-0000-4000-8000-0000000000a1").catch(() => undefined);
    await flushPromises();
    expect(session.status).toBe("anonymous");
    expect(router.currentRoute.value.path).toBe("/login");
    expect(document.body.querySelector('[role="dialog"]')).toBeNull();
    api.release();
    await flushPromises();
  });

  it("D1: blocks saving when more same-number patients exist than can be shown, without offering the confirmation", async () => {
    const many = Array.from({ length: 51 }, (_, index) => ({ ...seedFakePatients()[0], id: `00000000-0000-4000-8000-000000002${String(index).padStart(3, "0")}`, name: `합성 같은번호 ${index}`, phone: "01000008888", createdAt: `2026-09-01T00:${String(index).padStart(2, "0")}:00.000Z`, consultations: [] }));
    const { wrapper, api } = await openApp("/patients/new", { patients: many });
    await fillRegister(wrapper, { name: "합성 52번째", phone: "010-0000-8888" });
    await submitForm(wrapper);
    const section = wrapper.get('section[aria-labelledby="duplicate-title"]');
    expect(section.findAll("li")).toHaveLength(50);
    expect(section.text()).toContain("51명이라 이 화면에서 모두 확인할 수 없어 등록할 수 없습니다");
    expect(section.find('input[type="checkbox"]').exists()).toBe(false);
    expect(wrapper.get(".action-bar .primary-button").attributes("disabled")).toBeDefined();
    expect(api.patientRequests().filter((item) => item.method === "POST" && item.path === "/patients")).toHaveLength(1);
    expect(api.state.patients).toHaveLength(51);
  });

  it("D3: when the re-read finds the patient gone, finishing the edit shows the not-found state", async () => {
    const { wrapper, api } = await openApp(a1);
    await button(wrapper, "정보 수정").trigger("click");
    await wrapper.get("#edit-name").setValue("합성 사라짐");
    api.failNext("PATCH", "/patients/", { status: 0, network: true });
    api.failNext("GET", "/patients/00000000-0000-4000-8000-0000000000a1", { status: 404, code: "NOT_FOUND" });
    await submitForm(wrapper);
    expect(wrapper.text()).toContain("고객을 찾을 수 없습니다");
    expect(wrapper.get("form .action-bar .primary-button").attributes("disabled")).toBeDefined();
    await button(wrapper, "수정 취소").trigger("click");
    expect(wrapper.get(".empty-panel").text()).toContain("고객을 찾을 수 없습니다");
  });

  it("D4: an unreadable stored phone asks for re-entry, and saving the number makes it readable again", async () => {
    const patients = seedFakePatients();
    patients[0] = { ...patients[0], phone: "UNREADABLE" };
    const { wrapper, api } = await openApp(a1, { patients });
    expect(wrapper.text()).toContain("전화번호 확인 불가");
    await button(wrapper, "정보 수정").trigger("click");
    expect(wrapper.text()).toContain("번호를 다시 입력해 저장하면 새로 암호화해 저장합니다");
    expect((wrapper.get("#edit-phone").element as HTMLInputElement).value).toBe("");
    await wrapper.get("#edit-phone").setValue("010-0000-1201");
    await submitForm(wrapper);
    expect(wrapper.text()).toContain("고객 정보를 저장했습니다");
    expect(api.find("00000000-0000-4000-8000-0000000000a1")?.phone).toBe("01000001201");
    expect(wrapper.text()).toContain("010-****-1201");
  });
});

describe("재검토 보완(2026-10-05): 이동 확정 뒤 늦은 등록 결과", () => {
  // 관리자 경로 이동은 실제 라우터 가드가 /me를 다시 확인합니다(ADMIN_REVALIDATE_MAX_AGE_MS=0). 그 /me 응답을 붙잡아 이동이 끝나기 전에
  // 등록 응답이 먼저 도착하는 순서를 만듭니다(시간 지연이 아니라 요청 순서로 판정).
  async function startLeaveWithHeldMe(options: Parameters<typeof installFakePatientApi>[0] = {}) {
    const app = await openApp("/patients/new", { role: "ADMIN", ...options });
    await fillRegister(app.wrapper, { name: "합성 늦은 성공", phone: "010-0000-6161" });
    app.api.holdNext("POST", "/patients");
    await submitForm(app.wrapper);
    expect(app.api.isHeld("POST", "/patients")).toBe(true);
    await app.wrapper.get('a.nav-link[href="/admin/users"]').trigger("click");
    await flushPromises();
    expect(bodyGet('[role="dialog"]').text()).toContain("저장 요청을 처리하는 중입니다");
    app.api.holdNext("GET", "/me");
    await button(app.wrapper, "결과를 보지 않고 이동").trigger("click");
    await flushPromises();
    expect(app.api.isHeld("GET", "/me")).toBe(true);
    expect(app.router.currentRoute.value.path).toBe("/patients/new");
    return app;
  }

  it("P2: a late registration success does not replace the destination the user confirmed", async () => {
    const { api, router } = await startLeaveWithHeldMe();
    api.release("POST", "/patients");
    await flushPromises();
    api.release("GET", "/me");
    await vi.waitFor(() => expect(router.currentRoute.value.path).toBe("/admin/users"));
    // 요청은 취소되지 않았으므로 서버에는 저장됨(사용자는 목록에서 확인)
    expect(api.state.patients.some((item) => item.name === "합성 늦은 성공")).toBe(true);
  });

  it("P2: a late failure also stays out of the way while the confirmed navigation completes", async () => {
    const { api, router, wrapper } = await startLeaveWithHeldMe();
    api.failNext("POST", "/patients", { status: 0, network: true });
    api.release("POST", "/patients");
    await flushPromises();
    api.release("GET", "/me");
    await vi.waitFor(() => expect(router.currentRoute.value.path).toBe("/admin/users"));
    expect(wrapper.text()).not.toContain("등록 결과를 확인하지 못했습니다");
  });

  it("P2: if the confirmed navigation is cancelled and the screen stays, the late success is applied (opens the new patient)", async () => {
    const { api, router, wrapper } = await startLeaveWithHeldMe();
    api.release("POST", "/patients");
    await flushPromises();
    // 이동이 끝나기 전에 같은 화면으로의 새 이동이 들어와 확정한 이동이 취소됨(화면 유지)
    await router.replace("/patients/new?again=1");
    await flushPromises();
    api.release("GET", "/me");
    await flushPromises();
    expect(router.currentRoute.value.path).toMatch(/^\/patients\/00000000-0000-4000-8000-00000000f001$/);
    expect(wrapper.text()).toContain("고객을 등록했습니다");
  });

  it("P2: if the confirmed navigation is cancelled, a late failure keeps the input and shows the failure", async () => {
    const { api, router, wrapper } = await startLeaveWithHeldMe();
    api.failNext("POST", "/patients", { status: 0, network: true });
    api.release("POST", "/patients");
    await flushPromises();
    await router.replace("/patients/new?again=1");
    await flushPromises();
    api.release("GET", "/me");
    await flushPromises();
    expect(router.currentRoute.value.path).toBe("/patients/new");
    expect(wrapper.text()).toContain("등록 결과를 확인하지 못했습니다");
    expect((wrapper.get("#register-name").element as HTMLInputElement).value).toBe("합성 늦은 성공");
  });
});

describe("최종 보완(2026-10-05): 모바일 최근 담당자·회차 상태 필터", () => {
  const a4 = "/patients/00000000-0000-4000-8000-0000000000a4";
  const cards = (wrapper: Wrapper) => wrapper.findAll("ul.record-cards li");

  it("shows the same recent practitioner on the mobile card as on the desktop row, and nothing invented when absent", async () => {
    const patients = seedFakePatients();
    patients.push({ ...patients[0], id: "00000000-0000-4000-8000-0000000000a9", name: "합성 이력 없음", phone: "01000009999", createdAt: "2026-06-01T00:00:00.000Z", consultations: [] });
    const { wrapper } = await openApp("/patients", { patients });
    const rowFor = (name: string) => rows(wrapper).find((row) => row.text().includes(name))!;
    const cardFor = (name: string) => cards(wrapper).find((card) => card.text().includes(name))!;
    expect(rowFor("합성 환자 가").text()).toContain("최근 담당 시술자 김");
    expect(cardFor("합성 환자 가").text()).toContain("최근 담당 시술자 김");
    expect(cardFor("합성 환자 가").text()).toContain("010-****-1201");
    expect(cardFor("합성 환자 가").text()).toContain("여성 · 1984년생");
    expect(cardFor("합성 환자 라").text()).toContain("최근 담당 시술자 김");
    expect(cardFor("합성 이력 없음").text()).toContain("0회");
    expect(cardFor("합성 이력 없음").text()).not.toContain("최근 담당");
    expect(rowFor("합성 이력 없음").text()).not.toContain("최근 담당");
  });

  it("filters rounds by status (default all), keeps newest first, and separates 'no history' from 'no match'", async () => {
    const { wrapper } = await openApp(a4);
    const select = wrapper.get("#history-status-filter");
    expect(select.text()).toBe("전체");
    expect(select.attributes("aria-describedby")).toBe("history-count");
    expect(wrapper.get(`#${select.attributes("aria-labelledby")}`).text()).toBe("진행 상태");
    expect((await openOptions(select)).findAll('[role="option"]').map((option) => option.text())).toEqual(["전체", "접수", "사전질문", "방문상담", "분석 검토", "종결"]);
    await closeOptionList(select);
    expect(wrapper.get("#history-count").text()).toBe("전체 3회");
    await chooseOption(select, "종결");
    expect(rows(wrapper).map((row) => row.get("a.row-link strong").text())).toEqual(["2회", "1회"]);
    expect(wrapper.get("#history-count").text()).toBe("전체 3회 중 종결 2회");
    await chooseOption(select, "분석 검토");
    expect(rows(wrapper).map((row) => row.get("a.row-link strong").text())).toEqual(["3회"]);
    await chooseOption(select, "접수");
    expect(rows(wrapper)).toHaveLength(0);
    expect(wrapper.get("#consultation-history .empty-panel").text()).toContain("접수 상태의 회차가 없습니다");
    expect(wrapper.get("#history-count").text()).toBe("전체 3회 중 접수 0회");
    await button(wrapper, "전체 보기").trigger("click");
    expect(wrapper.get("#history-status-filter").text()).toBe("전체");
    expect(rows(wrapper)).toHaveLength(3);

    const empty = await openApp("/patients/00000000-0000-4000-8000-0000000000a1", { patients: seedFakePatients().map((item) => ({ ...item, consultations: [] })) });
    expect(empty.wrapper.get("#consultation-history .empty-panel").text()).toContain("상담 이력이 없습니다");
    expect(empty.wrapper.find("#history-status-filter").exists()).toBe(false);
  });

  it("does not carry the filter to another patient, and keeps working through a failed load and retry", async () => {
    const { wrapper, router, api } = await openApp(a4);
    await chooseOption(wrapper.get("#history-status-filter"), "종결");
    expect(rows(wrapper)).toHaveLength(2);
    await router.push("/patients/00000000-0000-4000-8000-0000000000a2");
    await flushPromises();
    expect(wrapper.get("h1").text()).toBe("합성 환자 나");
    expect(wrapper.get("#history-status-filter").text()).toBe("전체");
    expect(rows(wrapper)).toHaveLength(2);
    api.failNext("GET", "/patients/00000000-0000-4000-8000-0000000000a4/consultations", { status: 0, network: true });
    await router.push(a4);
    await flushPromises();
    expect(wrapper.text()).toContain("상담 회차를 불러오지 못했습니다");
    expect(wrapper.find("#history-status-filter").exists()).toBe(false);
    await button(wrapper, "다시 시도").trigger("click");
    await flushPromises();
    expect(wrapper.get("#history-count").text()).toBe("전체 3회");
    await chooseOption(wrapper.get("#history-status-filter"), "사전질문");
    expect(wrapper.get("#consultation-history .empty-panel").text()).toContain("사전질문 상태의 회차가 없습니다");
  });
});
