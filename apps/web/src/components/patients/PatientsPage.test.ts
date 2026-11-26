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
import { appRoot, bodyFind, bodyGet, chooseOption, openOptions, topModalLayer } from "../../test/dom";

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
  it("lists the organization's patients with masked phones and a consultation registration column", async () => {
    const patients = seedFakePatients();
    patients[0].address = { residence: "DOMESTIC", addressLine1: "합성 국내 주소" };
    patients[2].address = { residence: "OVERSEAS", country: "US", city: "Example City", addressLine1: "Example Street" };
    const { wrapper, api } = await openApp("/patients", { patients });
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
    expect(wrapper.findAll("thead th").map(th => th.text())).toEqual(["등록일", "이름", "전화번호", "성별", "회차", "상담 등록"]);
    expect(rows(wrapper).map(row => row.findAll("td").map(cell => cell.text()))).toEqual([
      ["2026. 09. 01.", "합성 환자 가", "010-****-1201", "여성", "1회", "등록"],
      ["2026. 08. 20.", "합성 환자 나", "전화번호 없음", "남성", "2회", "등록"],
      ["2026. 07. 17.", "합성 환자 라", "02-****-5678", "미입력", "3회", "등록"],
    ]);
    expect(rows(wrapper)[0].get("a.row-link").text()).toBe("합성 환자 가");
    expect(wrapper.find(".record-cards").exists()).toBe(false);
    expect(wrapper.findAll("th.desktop-only").map(column => column.text())).toEqual(["성별", "회차"]);
    expect(wrapper.text()).not.toContain("합성 국내 주소");
    expect(wrapper.text()).not.toContain("1201-");
    const intakeLink = rows(wrapper)[0].get("td:last-child a");
    expect(intakeLink.attributes("aria-label")).toBe("합성 환자 가 상담 등록");
    expect(intakeLink.attributes("href")).toBe(`/consultations/new?patientId=${patients[0].id}`);
  });

  it("opens the selected customer's intake separately from editing the row", async () => {
    const { wrapper, router, api } = await openApp("/patients");
    const row = rows(wrapper)[1];
    expect(row.get("a.row-link").attributes("href")).toBe("/patients/00000000-0000-4000-8000-0000000000a2/edit");
    await row.get("td:last-child a").trigger("click");
    await vi.waitFor(() => {
      expect(router.currentRoute.value.fullPath).toBe("/consultations/new?patientId=00000000-0000-4000-8000-0000000000a2");
      expect(wrapper.get(".candidate-row").text()).toContain("합성 환자 나");
    });
    expect(wrapper.text()).toContain("진행 중인 상담이 있습니다");
    expect(api.consultationRequests().some(request => request.method === "POST")).toBe(false);
  });

  it("does not show consultation registration to administrators", async () => {
    const { wrapper } = await openApp("/patients", { role: "ADMIN" });
    expect(wrapper.findAll("thead th").map(th => th.text())).toEqual(["등록일", "이름", "전화번호", "성별", "회차"]);
    expect(rows(wrapper)[0].find('a[href^="/consultations/new"]').exists()).toBe(false);
    expect(rows(wrapper)[0].get("a.row-link").attributes("href")).toBe("/patients/00000000-0000-4000-8000-0000000000a1/edit");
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

    await wrapper.get('a[href="/patients/00000000-0000-4000-8000-0000000000a2/edit"]').trigger("click");
    await flushPromises();
    const back = wrapper.findAll("a").find((link) => link.text() === "수정 취소")!;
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
  it("checks an exact phone before saving and reuses acknowledgement when registering a different person", async () => {
    const { wrapper, api, router } = await openApp("/patients/new");
    const existingId = api.state.patients[0].id;
    const check = () => button(wrapper, "확인");
    expect(check().attributes("disabled")).toBeDefined();
    await fillRegister(wrapper, { phone: "010-0000-1201" });
    await check().trigger("click"); await flushPromises();
    const lookup = api.patientRequests().find((item) => item.path === "/patients/search")!;
    expect(lookup.body).toEqual({ query: "01000001201", limit: 50 });
    expect(lookup.url).not.toContain("1201");
    expect(api.patientRequests().some((item) => item.path === "/patients" && item.method === "POST")).toBe(false);
    const warning = wrapper.get("#register-phone").element.closest(".stacked-label")!.querySelector('[role="status"]')!;
    expect(warning.textContent.trim()).toBe("동일한 전화번호로 등록된 고객이 있습니다.");
    expect(warning.classList.contains("field-error")).toBe(true);
    expect(wrapper.find('[aria-labelledby="duplicate-title"]').exists()).toBe(false);
    await fillRegister(wrapper, { name: "합성 가족" });
    await submitForm(wrapper);
    expect(api.patientRequests().some((item) => item.path === "/patients" && item.method === "POST")).toBe(false);
    expect(wrapper.get("#patient-basic-title").element.closest("section")!.querySelector('[aria-labelledby="duplicate-title"]')).toBeNull();
    const candidates = wrapper.get('ul[aria-label="중복 후보 고객"]');
    expect(candidates.text()).toContain("010-****-1201");
    expect(candidates.get("a").attributes("href")).toBe(`/patients/${existingId}/edit`);
    await wrapper.get('section[aria-labelledby="duplicate-title"] input[type="checkbox"]').setValue(true);
    await submitForm(wrapper);
    const writes = api.patientRequests().filter((item) => item.path === "/patients" && item.method === "POST");
    expect(writes).toHaveLength(1);
    expect(writes[0].body).toMatchObject({ acknowledgedDuplicateIds: [existingId] });
    expect(router.currentRoute.value.path).toMatch(/\/edit$/);
  });

  it("discards a late duplicate lookup after the phone changes and reports the current result", async () => {
    const { wrapper, api } = await openApp("/patients/new");
    await fillRegister(wrapper, { phone: "01000001201" });
    api.holdNext("POST", "/patients/search");
    await button(wrapper, "확인").trigger("click"); await flushPromises();
    await fillRegister(wrapper, { phone: "01000009999" });
    await button(wrapper, "확인").trigger("click"); await flushPromises();
    expect(wrapper.text()).toContain("같은 전화번호로 등록된 고객이 없습니다.");
    api.release("POST", "/patients/search"); await flushPromises();
    expect(wrapper.find('[aria-labelledby="duplicate-title"]').exists()).toBe(false);
    expect(wrapper.text()).toContain("같은 전화번호로 등록된 고객이 없습니다.");
    await fillRegister(wrapper, { phone: "01000009998" });
    expect(wrapper.text()).not.toContain("같은 전화번호로 등록된 고객이 없습니다.");
    api.failNext("POST", "/patients/search", { status: 0, network: true });
    await button(wrapper, "확인").trigger("click"); await flushPromises();
    expect(wrapper.text()).toContain("중복 여부를 확인하지 못했습니다");
    await button(wrapper, "확인").trigger("click"); await flushPromises();
    expect(wrapper.text()).toContain("같은 전화번호로 등록된 고객이 없습니다.");
  });

  it("shows a new candidate at registration even after the earlier check found none", async () => {
    const { wrapper, api } = await openApp("/patients/new", { patients: [] });
    await fillRegister(wrapper, { name: "합성 신규 고객", phone: "01000001201" });
    await button(wrapper, "확인").trigger("click"); await flushPromises();
    expect(wrapper.text()).toContain("같은 전화번호로 등록된 고객이 없습니다.");
    api.state.patients.push(seedFakePatients()[0]);
    await submitForm(wrapper);
    expect(wrapper.text()).toContain("아직 등록하지 않았습니다");
    expect(wrapper.get('ul[aria-label="중복 후보 고객"]').text()).toContain("합성 환자 가");
    expect(api.state.patients).toHaveLength(1);
  });

  it("checks required fields locally, registers, and opens the new customer in the edit form", async () => {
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
    expect(router.currentRoute.value.path).toMatch(/^\/patients\/00000000-0000-4000-8000-00000000f001\/edit$/);
    expect(wrapper.text()).toContain("고객을 등록했습니다");
    expect(wrapper.get<HTMLInputElement>("#edit-phone").element.value).toBe("01000009999");
  });

  it("filters calling codes by country and keeps the phone example separate from the input value", async () => {
    const { wrapper } = await openApp("/patients/new");
    const selector = wrapper.get("#register-calling-code");
    const phone = wrapper.get<HTMLInputElement>("#register-phone");
    expect(selector.text()).toBe("+82");
    expect(phone.attributes("placeholder")).toBe("01012345678");
    expect(phone.element.value).toBe("");
    expect(wrapper.text()).not.toContain("하이픈 없이 입력할 수 있습니다.");

    const options = await openOptions(selector);
    const search = bodyGet('input[aria-label="국가 검색"]');
    await search.setValue("미국");
    expect(options.findAll('[role="option"]').map(option => option.text())).toEqual(["미국 +1", "미국령 버진아일랜드 +1"]);
    await chooseOption(selector, "미국 +1");
    expect(selector.text()).toBe("+1");
    expect(phone.attributes("placeholder")).toBe("01012345678");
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
    expect(candidates.get("a").attributes("href")).toBe("/patients/00000000-0000-4000-8000-0000000000a1/edit");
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

describe("고객 정보 수정", () => {
  const a1 = "/patients/00000000-0000-4000-8000-0000000000a1/edit";
  const a4 = "/patients/00000000-0000-4000-8000-0000000000a4/edit";

  it("redirects a saved detail URL to edit without loading consultation history", async () => {
    const { wrapper, router, api } = await openApp("/patients/00000000-0000-4000-8000-0000000000a1#consultation-history");
    expect(router.currentRoute.value.fullPath).toBe(a1);
    expect(wrapper.get("h1").text()).toBe("고객 정보 수정");
    expect(wrapper.find("#consultation-history").exists()).toBe(false);
    expect(wrapper.text()).not.toContain("상담 이력 보기");
    expect(api.patientRequests().map(item => item.path)).toEqual(["/patients/00000000-0000-4000-8000-0000000000a1"]);
  });

  it("shows a not-found state and retries a failed edit load", async () => {
    const missing = await openApp("/patients/00000000-0000-4000-8000-0000000000ee/edit");
    expect(missing.wrapper.get(".empty-panel").text()).toContain("다른 기관의 고객이거나");
    const { wrapper } = await openApp(a1, {}, api => api.failNext("GET", "/patients/00000000-0000-4000-8000-0000000000a1", { status: 0, network: true }));
    expect(wrapper.text()).toContain("고객 정보를 불러오지 못했습니다");
    await button(wrapper, "다시 시도").trigger("click");
    await flushPromises();
    expect(wrapper.get<HTMLInputElement>("#edit-name").element.value).toBe("합성 환자 가");
  });

  it("saves edits with the version the user saw and returns to the list", async () => {
    const { wrapper, api, router } = await openApp(a1);
    await wrapper.get("#edit-name").setValue("합성 환자 가(수정)");
    await submitForm(wrapper);
    expect(api.patientRequests().find((item) => item.method === "PATCH")?.body).toEqual({
      version: 1, name: "합성 환자 가(수정)", phone: "010-0000-1201", sex: "FEMALE", birthYear: 1984, ageAtRegistration: null, acknowledgedDuplicateIds: [],
    });
    expect(router.currentRoute.value.path).toBe("/patients");
    expect(rows(wrapper)[0].text()).toContain("합성 환자 가(수정)");
  });

  it("never overwrites a newer edit: shows the conflict with current values, keeps the input, and restarts from them on request (AT-19)", async () => {
    const { wrapper, api } = await openApp(a1);
    await wrapper.get('#edit-sex input[value="MALE"]').setValue(true);
    // 다른 직원이 먼저 이름을 바꿈(서버 상태만 바뀜)
    const target = api.find("00000000-0000-4000-8000-0000000000a1")!;
    Object.assign(target, { name: "합성 환자 가(다른 직원)", version: 2, updatedAt: "2026-10-05T03:00:00.000Z" });
    await submitForm(wrapper);
    expect(wrapper.text()).toContain("다른 사용자가 먼저 수정했습니다");
    expect(wrapper.text()).toContain("현재 저장값");
    expect(wrapper.text()).toContain("합성 환자 가(다른 직원)");
    expect(wrapper.get<HTMLInputElement>('#edit-sex input[value="MALE"]').element.checked).toBe(true);
    expect(target).toMatchObject({ name: "합성 환자 가(다른 직원)", sex: "FEMALE", version: 2 });
    await button(wrapper, "내 입력 버리고 현재 값으로 다시 시작").trigger("click");
    expect((wrapper.get("#edit-name").element as HTMLInputElement).value).toBe("합성 환자 가(다른 직원)");
    expect(wrapper.get<HTMLInputElement>('#edit-sex input[value="FEMALE"]').element.checked).toBe(true);
    await wrapper.get('#edit-sex input[value="MALE"]').setValue(true);
    await submitForm(wrapper);
    expect(api.patientRequests().filter((item) => item.method === "PATCH").at(-1)?.body).toMatchObject({ version: 2, sex: "MALE" });
    expect(target).toMatchObject({ name: "합성 환자 가(다른 직원)", sex: "MALE", version: 3 });
  });

  it("asks about duplicate candidates when the phone changes and says the result is unknown when the response is lost", async () => {
    const { wrapper, api } = await openApp(a4);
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
    const { wrapper, api } = await openApp("/patients/00000000-0000-4000-8000-0000000000a2/edit");
    expect(wrapper.text()).toContain("저장된 전화번호가 없습니다");
    await submitForm(wrapper);
    expect(wrapper.text()).toContain("전화번호를 입력해 주세요.");
    expect(api.patientRequests().some((item) => item.method === "PATCH")).toBe(false);
  });

  it("confirms before leaving an edit with unsaved changes", async () => {
    const { wrapper, router } = await openApp(a1);
    await wrapper.get("#edit-name").setValue("합성 작성 중");
    await router.push("/patients").catch(() => undefined);
    await flushPromises();
    expect(router.currentRoute.value.path).toBe(a1);
    expect(bodyGet('[role="dialog"]').text()).toContain("저장하지 않은 변경이 있습니다");
    await button(wrapper, "저장하지 않고 이동").trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.path).toBe("/patients");
  });
});

describe("검토 보완 재현(2026-10-05)", () => {
  const a1 = "/patients/00000000-0000-4000-8000-0000000000a1/edit";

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
    await wrapper.get("#edit-name").setValue("합성 지연 수정");
    api.holdNext("PATCH", "/patients/");
    api.failNext("PATCH", "/patients/", { status: 0, network: true });
    api.failNext("GET", "/patients/00000000-0000-4000-8000-0000000000a1", { status: 0, network: true });
    await submitForm(wrapper);
    await wrapper.get('a.nav-link[href="/patients"]').trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.path).toBe(a1);
    expect(bodyGet('[role="dialog"]').text()).toContain("저장 요청을 처리하는 중입니다");
    api.release();
    await flushPromises();
    expect(wrapper.text()).toContain("저장 결과를 확인하지 못했습니다");
    expect((wrapper.get("#edit-name").element as HTMLInputElement).value).toBe("합성 지연 수정");
  });

  it("D3: a lost response for an applied save shows the re-read values and reopens from them", async () => {
    const { wrapper, api, router } = await openApp(a1);
    await wrapper.get("#edit-name").setValue("합성 환자 가(반영됨)");
    const target = api.find("00000000-0000-4000-8000-0000000000a1")!;
    api.failNext("PATCH", "/patients/", { status: 0, network: true, apply: () => Object.assign(target, { name: "합성 환자 가(반영됨)", version: 2, updatedAt: "2026-10-05T04:00:00.000Z" }) });
    await submitForm(wrapper);
    expect(wrapper.text()).toContain("저장 결과를 확인하지 못했습니다");
    expect(wrapper.get(".candidate-row").text()).toContain("합성 환자 가(반영됨)");
    await wrapper.get('a.secondary-link[href="/patients"]').trigger("click");
    await flushPromises();
    await button(wrapper, "저장하지 않고 이동").trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.path).toBe("/patients");
    await router.push(a1);
    await flushPromises();
    expect(wrapper.get<HTMLInputElement>("#edit-name").element.value).toBe("합성 환자 가(반영됨)");
    await wrapper.get("#edit-birth-year").setValue("1985");
    await submitForm(wrapper);
    expect(api.patientRequests().filter(item => item.method === "PATCH").at(-1)?.body).toMatchObject({ version: 2, birthYear: 1985 });
  });

  it("D3: if the re-read also fails, keeps the draft and explains how to check the stored values", async () => {
    const { wrapper, api } = await openApp(a1);
    await wrapper.get("#edit-name").setValue("합성 결과 불명");
    api.failNext("PATCH", "/patients/", { status: 0, network: true });
    api.failNext("GET", "/patients/00000000-0000-4000-8000-0000000000a1", { status: 0, network: true });
    await submitForm(wrapper);
    expect(wrapper.text()).toContain("현재 저장값도 불러오지 못했습니다");
    expect(wrapper.get<HTMLInputElement>("#edit-name").element.value).toBe("합성 결과 불명");
  });
});

describe("검토 보완 추가 확인(2026-10-05)", () => {
  const a1 = "/patients/00000000-0000-4000-8000-0000000000a1/edit";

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
    expect(router.currentRoute.value.path).toMatch(/^\/patients\/00000000-0000-4000-8000-00000000f001\/edit$/);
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
    await button(wrapper, "확인").trigger("click"); await flushPromises();
    expect(wrapper.find('[aria-labelledby="duplicate-title"]').exists()).toBe(false);
    await submitForm(wrapper);
    const checkedSection = wrapper.get('section[aria-labelledby="duplicate-title"]');
    expect(checkedSection.findAll("li")).toHaveLength(50);
    expect(checkedSection.text()).toContain("50명을 넘어 이 화면에서 모두 확인할 수 없어 등록할 수 없습니다");
    expect(checkedSection.find('input[type="checkbox"]').exists()).toBe(false);
    expect(wrapper.get(".action-bar .primary-button").attributes("disabled")).toBeDefined();
    expect(api.state.patients).toHaveLength(51);
  });

  it("D3: when the re-read finds the patient gone, stops saves and offers a return to the list", async () => {
    const { wrapper, api } = await openApp(a1);
    await wrapper.get("#edit-name").setValue("합성 사라짐");
    api.failNext("PATCH", "/patients/", { status: 0, network: true });
    api.failNext("GET", "/patients/00000000-0000-4000-8000-0000000000a1", { status: 404, code: "NOT_FOUND" });
    await submitForm(wrapper);
    expect(wrapper.text()).toContain("고객을 찾을 수 없습니다");
    expect(wrapper.get("form .action-bar .primary-button").attributes("disabled")).toBeDefined();
    expect(wrapper.get('a.secondary-link[href="/patients"]').text()).toBe("수정 취소");
  });

  it("D4: an unreadable stored phone asks for re-entry, and saving the number makes it readable again", async () => {
    const patients = seedFakePatients();
    patients[0] = { ...patients[0], phone: "UNREADABLE" };
    const { wrapper, api } = await openApp(a1, { patients });
    expect(wrapper.text()).toContain("번호를 다시 입력해 저장하면 새로 암호화해 저장합니다");
    expect((wrapper.get("#edit-phone").element as HTMLInputElement).value).toBe("");
    await wrapper.get("#edit-phone").setValue("010-0000-1201");
    await submitForm(wrapper);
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
    expect(router.currentRoute.value.path).toMatch(/^\/patients\/00000000-0000-4000-8000-00000000f001\/edit$/);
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

describe("고객 목록과 수정 화면", () => {
  const a4 = "/patients/00000000-0000-4000-8000-0000000000a4";

  it("links the customer row directly to the registration-style edit form and saves its address", async () => {
    const patients = seedFakePatients();
    patients[0].phone = "+14155550100";
    patients[0].address = { residence: "OVERSEAS", country: "US", city: "Example City", addressLine1: "Example Street" };
    const { wrapper, router, api } = await openApp("/patients", { patients });
    await rows(wrapper)[0].get("a.row-link").trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.path).toBe("/patients/00000000-0000-4000-8000-0000000000a1/edit");
    expect(wrapper.get("h1").text()).toBe("고객 정보 수정");
    expect(wrapper.find("#consultation-history").exists()).toBe(false);
    expect(wrapper.get("#edit-calling-code").text()).toBe("+1");
    expect(wrapper.get<HTMLInputElement>("#edit-phone").element.value).toBe("4155550100");
    expect(wrapper.get<HTMLInputElement>('input[name="edit-residence"][value="OVERSEAS"]').element.checked).toBe(true);
    expect(wrapper.find("#edit-age").exists()).toBe(false);
    const city = wrapper.findAll("label").find(label => label.text() === "도시")!;
    await city.get("input").setValue("Updated City");
    await submitForm(wrapper);
    expect(api.patientRequests().find(request => request.method === "PATCH")?.body).toMatchObject({
      phone: "+14155550100", address: { residence: "OVERSEAS", country: "US", city: "Updated City", addressLine1: "Example Street" },
    });
    expect(router.currentRoute.value.path).toBe("/patients");
  });

  it("preserves registration-era age and undisclosed sex when changing only the name", async () => {
    const patients = seedFakePatients();
    patients[2].sex = "UNDISCLOSED";
    const { wrapper, api } = await openApp(`${a4}/edit`, { patients });
    await wrapper.get("#edit-name").setValue("합성 수정 이름");
    await submitForm(wrapper);
    expect(api.patientRequests().find(item => item.method === "PATCH")?.body).toMatchObject({
      name: "합성 수정 이름", birthYear: null, ageAtRegistration: 57, sex: "UNDISCLOSED",
    });
  });
});
