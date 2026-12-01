import { createPinia, setActivePinia } from "pinia";
import { flushPromises, mount, DOMWrapper } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PrimeVue from "primevue/config";
import { createMemoryHistory, RouterView } from "vue-router";
import type { ConsultationSearchResponse, MeResponse } from "@outfoot/contracts";
import { createAppRouter, installSessionRedirect } from "../../router";
import { useConsultationListStore } from "../../stores/consultationList";
import { useSessionStore } from "../../stores/session";
import { fakeApiEpoch, fakeStaff, installFakePatientApi } from "../../test/patientApi";
import { workFixture } from "../../test/workFixtures";
import { signInForTest, syntheticMe } from "../../test/session";
import { appRoot, bodyFind, bodyGet, chooseOption, closeOptionList, openOptions, topModalLayer } from "../../test/dom";
import { stubMatchMedia } from "../../test/media";

// 상담 목록·신규 접수·접수 상세·질문지 링크(T06)의 실제 API 연결 동작. 서버는 가짜 API(합성 데이터, 네트워크 흉내)이며
// 실제 서버 규칙(기관 경계·권한 재확인·회차 잠금·토큰 해시·동시성)은 api-core 테스트와 로컬 통합 검사(npm run consultations:check-local)에서 확인합니다.

const mounted: Array<ReturnType<typeof mount>> = [];
const stops: Array<() => void> = [];
afterEach(() => {
  mounted.splice(0).forEach((wrapper) => wrapper.unmount());
  stops.splice(0).forEach((stop) => stop());
  document.body.innerHTML = "";
});

const ids = {
  c101: "00000000-0000-4000-8000-000000000101", c102: "00000000-0000-4000-8000-000000000102", c304: "00000000-0000-4000-8000-000000000304",
  a1: "00000000-0000-4000-8000-0000000000a1", a2: "00000000-0000-4000-8000-0000000000a2", lee: "00000000-0000-4000-8000-000000000012",
};
const leeMe = (): MeResponse => ({ ...syntheticMe("PRACTITIONER"), user: { ...syntheticMe("PRACTITIONER").user, id: ids.lee, loginId: "practitioner.lee", displayName: "시술자 이" } });

type FakeApi = ReturnType<typeof installFakePatientApi>;
async function openApp(path: string, options: Parameters<typeof installFakePatientApi>[0] & { role?: "PRACTITIONER" | "ADMIN" } = {}, beforeMount?: (api: FakeApi) => void, afterMount?: (wrapper: ReturnType<typeof mount>) => void) {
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
  afterMount?.(wrapper);
  await flushPromises();
  return { wrapper, router, api, pinia };
}
type Wrapper = ReturnType<typeof mount>;

// 지금 조작할 수 있는 층의 버튼: 모달이 열려 있으면 최상위 모달 층(bodyButton과 같은 기준, R1·R7), 아니면 화면.
const button = (wrapper: Wrapper, label: string) => (topModalLayer() ? [...topModalLayer()!.querySelectorAll("button")].map((item) => new DOMWrapper(item)) : wrapper.findAll("button")).find((item) => item.text() === label);
/** 서버는 첫 접수를 저장했지만 응답을 잃음(반영 후 응답 유실 흉내): 그 환자의 첫 접수 요청은 그대로 처리한 뒤 네트워크 오류를 냅니다. */
const loseFirstCreateResponse = (patientId: string) => (fake: FakeApi) => {
  const original = fake.fetcher.getMockImplementation()!;
  let lost = false;
  fake.fetcher.mockImplementation(async (input, init) => {
    const response = await original(input, init);
    if (!lost && init?.method === "POST" && String(input).endsWith(`/patients/${patientId}/consultations`)) { lost = true; throw new TypeError("synthetic lost response"); }
    return response;
  });
};
const createBodies = (api: FakeApi) => api.consultationRequests().filter((item) => item.method === "POST" && item.path.endsWith("/consultations")).map((item) => item.body as Record<string, unknown>);
const rows = (wrapper: Wrapper) => wrapper.findAll("tbody tr");

/** 합성 서버가 주의 건수를 갖도록 지정합니다. 실제 출처·개수 판단은 서버 검사 범위입니다. */
const withSafetyCounts = (api: FakeApi): void => {
  const counts: Record<string, [number | null, number | null]> = {
    "00000000-0000-4000-8000-000000000101": [null, null], "00000000-0000-4000-8000-000000000102": [2, 1],
    "00000000-0000-4000-8000-000000000201": [0, 0], "00000000-0000-4000-8000-000000000104": [1, 0],
    "00000000-0000-4000-8000-000000000304": [0, 0], "00000000-0000-4000-8000-000000000404": [3, 2],
  };
  for (const patient of api.state.patients) for (const round of patient.consultations) {
    [round.safetyFlagCount, round.unreviewedSafetyFlagCount] = counts[round.id] ?? [null, null];
  }
};
const lastSearch = (api: FakeApi) => api.consultationRequests().filter(item => item.path === "/consultations/search").at(-1)!;

describe("상담 목록(S02): 실제 API 연결", () => {
  it("관리자와 담당 시술자에게 진행 중인 카드의 삭제 버튼을 표시하고 취소 시 삭제하지 않는다", async () => {
    const { wrapper, api, router } = await openApp("/consultations", { role: "ADMIN" });
    const card = wrapper.get(".record-card:has(a[href$='/intake'])");
    const remove = card.get('[data-test="consultation-card-delete"]');
    expect(remove.element.closest("a")).toBeNull();
    expect(wrapper.find(".record-card:has(a[href$='/result']) [data-test='consultation-card-delete']").exists()).toBe(false);
    await remove.trigger("click"); await flushPromises();
    const dialog = bodyGet('[role="alertdialog"]');
    expect(dialog.get("h2").text()).toBe("상담 삭제");
    expect(dialog.attributes("aria-describedby")).toBe("consultation-delete-warning");
    expect(dialog.text()).toContain("진행 중인 모든 상담 내역이 삭제됩니다. 진행하시겠어요?");
    expect(dialog.text()).toContain("합성 환자 가");
    expect(dialog.text()).toContain("1회");
    expect(router.currentRoute.value.path).toBe("/consultations");
    await button(wrapper, "취소")!.trigger("click");
    expect(bodyFind('[role="alertdialog"]')).toBeNull();
    expect(api.consultationRequests().filter(item => item.method === "DELETE")).toHaveLength(0);
    const practitioner = await openApp("/consultations");
    expect(practitioner.wrapper.get(".record-card:has(a[href$='/intake'])").find('[data-test="consultation-card-delete"]').exists()).toBe(true);
    expect(practitioner.wrapper.find(".record-card:has(a[href$='/result']) [data-test='consultation-card-delete']").exists()).toBe(false);
  });

  it("삭제 응답을 잃으면 같은 요청으로 결과를 확인하고 선택한 회차만 목록에서 제거한다", async () => {
    const { wrapper, api } = await openApp("/consultations");
    const path = `/consultations/${ids.c101}`;
    const card = wrapper.get(`.record-card:has(a[href="${path}/intake"])`);
    await card.get('[data-test="consultation-card-delete"]').trigger("click"); await flushPromises();
    expect(bodyGet('[role="alertdialog"] [data-test="confirm"]').attributes("disabled")).toBeDefined();
    const reason = "중복 접수 확인";
    await bodyGet('[role="alertdialog"] textarea').setValue(reason);
    api.failNext("DELETE", path, { status: 0, network: true });
    await bodyGet('[role="alertdialog"] [data-test="confirm"]').trigger("click"); await flushPromises();
    expect(bodyGet('[role="alertdialog"] [role="alert"]').text()).toContain("삭제 결과를 확인하지 못했습니다");
    const client = api.find(ids.a1)!;
    const round = client.consultations.find(item => item.id === ids.c101)!;
    const practitioner = syntheticMe().user;
    api.failNext("DELETE", path, {
      status: 200,
      data: { record: {
        id: round.id, patientId: client.id, patientName: client.name, sequence: round.sequence,
        practitionerId: round.practitioner.id, practitionerName: round.practitioner.displayName,
        status: round.status, finalDecision: null, concernTypes: [], version: 2,
        createdAt: round.createdAt, updatedAt: round.createdAt, deletedAt: round.createdAt,
        deletedBy: practitioner.id, deletedByName: practitioner.displayName, deletionReason: reason,
      }, replayed: true },
      apply: () => { client.consultations = client.consultations.filter(item => item.id !== round.id); },
    });
    await button(wrapper, "같은 요청으로 결과 확인")!.trigger("click"); await flushPromises();
    const deletes = api.consultationRequests().filter(item => item.method === "DELETE");
    expect(deletes).toHaveLength(2);
    expect(deletes[0]).toMatchObject({ path, body: { version: 1, reason, idempotencyKey: expect.any(String) } });
    expect(deletes[1].body).toEqual(deletes[0].body);
    expect(bodyFind('[role="alertdialog"]')).toBeNull();
    expect(wrapper.find(`a[href="${path}/intake"]`).exists()).toBe(false);
    expect(wrapper.find(`a[href^="/consultations/${ids.c102}/"]`).exists()).toBe(true);
    expect(wrapper.text()).toContain("선택한 상담을 삭제했습니다.");
  });

  it("카드를 표시한 뒤 상담이 최종확정되면 삭제 확인을 비활성화한다", async () => {
    const { wrapper, api } = await openApp("/consultations", { role: "ADMIN" });
    const card = wrapper.get(`.record-card:has(a[href="/consultations/${ids.c101}/intake"])`);
    api.find(ids.a1)!.consultations.find(item => item.id === ids.c101)!.status = "FINALIZED";
    await card.get('[data-test="consultation-card-delete"]').trigger("click"); await flushPromises();
    const dialog = bodyGet('[role="alertdialog"]');
    expect(dialog.text()).toContain("진행 중인 상담만 이 화면에서 삭제할 수 있습니다.");
    expect(dialog.get('button[data-test="confirm"]').attributes("disabled")).toBeDefined();
    expect(api.consultationRequests().some(item => item.method === "DELETE")).toBe(false);
  });

  it("카드를 표시한 뒤 다른 담당자로 변경되면 시술자가 삭제할 수 없다", async () => {
    const { wrapper, api } = await openApp("/consultations");
    const card = wrapper.get(`.record-card:has(a[href="/consultations/${ids.c101}/intake"])`);
    api.find(ids.a1)!.consultations.find(item => item.id === ids.c101)!.practitioner = { id: ids.lee, displayName: "시술자 이" };
    await card.get('[data-test="consultation-card-delete"]').trigger("click"); await flushPromises();
    const dialog = bodyGet('[role="alertdialog"]');
    expect(dialog.text()).toContain("이 상담을 삭제할 권한이 없습니다.");
    expect(dialog.get('button[data-test="confirm"]').attributes("disabled")).toBeDefined();
    expect(api.consultationRequests().some(item => item.method === "DELETE")).toBe(false);
  });

  it("조건 검색 영역에 검색·상태·상세 필터와 적용 조건을 모은다", async () => {
    const { wrapper, api } = await openApp("/consultations", { role: "ADMIN" });
    const filters = wrapper.get('[aria-labelledby="consultation-filter-title"]');
    expect(filters.get("h2").text()).toBe("조건 검색");
    expect(filters.find("#consultation-search").exists()).toBe(true);
    expect(filters.find('.filter-chips input[value="ANALYSIS"]').exists()).toBe(true);
    expect(filters.find(".filter-more").exists()).toBe(false);
    expect(filters.find('form[role="search"] .list-filter-search-options #consultation-concern-filter').exists()).toBe(true);
    const safetyFilter = filters.get("#consultation-safety-filter");
    expect(safetyFilter.attributes()).toMatchObject({
      role: "combobox",
      "aria-describedby": "consultation-safety-help",
    });
    expect(filters.get(`#${safetyFilter.attributes("aria-labelledby")}`).text()).toBe("주의신호");
    await chooseOption(wrapper.get("#consultation-concern-filter"), "발톱");
    expect(lastSearch(api).body).toMatchObject({ concernType: "NAIL" });
    const appliedRequest = lastSearch(api);
    await chooseOption(wrapper.get("#consultation-concern-filter"), "발톱");
    expect(lastSearch(api)).toBe(appliedRequest);
    await chooseOption(safetyFilter, "미확인 있음");
    expect(lastSearch(api).body).toMatchObject({ concernType: "NAIL", safety: "UNREVIEWED" });
    expect(filters.find('[aria-label="적용한 상세 조건"]').exists()).toBe(false);
    await filters.get(".consultation-filter-reset").trigger("click"); await flushPromises();
    expect(filters.find('[aria-label="적용한 상세 조건"]').exists()).toBe(false);
    expect(lastSearch(api).body).toMatchObject({ concernType: "ALL" });
  });

  it("상태 칩 6개와 상세 필터를 함께 표시하고 미제출 검색어는 칩 선택으로 보내지 않는다", async () => {
    const { wrapper, api } = await openApp("/consultations", { role: "ADMIN" });
    expect(wrapper.findAll('.filter-chips input[type="radio"]').map(input => input.attributes("value"))).toEqual(["ALL", "INTAKE", "QUESTIONNAIRE", "VISIT", "FOOTPRINT", "ANALYSIS"]);
    expect(wrapper.findAll(".filter-chips .choice-label").map(label => label.text())).toEqual(["전체", "접수", "사전질문", "방문상담", "족문분석", "AI 종합분석"]);
    expect(wrapper.find(".list-filter-search-options #consultation-assignee-filter").exists()).toBe(true);
    expect(wrapper.find(".list-filter-search-options #consultation-concern-filter").exists()).toBe(true);
    expect(wrapper.find(".list-filter-search-options #consultation-safety-filter").exists()).toBe(true);
    await wrapper.get("#consultation-search").setValue("아직 제출하지 않은 이름");
    await wrapper.get('.filter-chips input[value="FOOTPRINT"]').setValue(); await flushPromises();
    expect(lastSearch(api).body).toMatchObject({ query: "", status: "FOOTPRINT" });
    await chooseOption(wrapper.get("#consultation-assignee-filter"), "내 담당"); await flushPromises();
    expect(wrapper.get('[aria-label="적용한 상세 조건"]').text()).toContain("담당자 · 내 담당");
  });

  it("좁은 화면에서도 상세 필터를 검색 폼 안에서 바로 적용한다", async () => {
    stubMatchMedia(true);
    const { wrapper, api } = await openApp("/consultations", { role: "ADMIN" });
    await chooseOption(wrapper.get('form[role="search"] #consultation-assignee-filter'), "내 담당"); await flushPromises();
    expect(lastSearch(api).body).toMatchObject({ assignee: "MINE" });
    expect(bodyFind('[role="dialog"]')).toBeNull();
  });

  it("상담 데이터 없음과 검색 결과 없음을 구분한다", async () => {
    const empty = await openApp("/consultations", { role: "PRACTITIONER", patients: [] });
    expect(empty.wrapper.get(".empty-panel").text()).toContain("접수된 상담이 없습니다");
    expect(empty.wrapper.get(".empty-panel").find("a, button").exists()).toBe(false);
    expect(empty.wrapper.findAll('a[href="/consultations/new"]').map(link => link.text())).toEqual(["신규 상담"]);
    const { wrapper } = await openApp("/consultations", { role: "ADMIN" });
    await wrapper.get("#consultation-search").setValue("없는 이름");
    await wrapper.get('form[role="search"]').trigger("submit"); await flushPromises();
    expect(wrapper.get(".empty-panel").text()).toContain("조건에 맞는 상담이 없습니다");
    await button(wrapper, "조건 전체 초기화")!.trigger("click"); await flushPromises();
    expect(rows(wrapper)).toHaveLength(6);
  });

  it.each([
    ["INTAKE", null, "intake", undefined], ["QUESTIONNAIRE", "ACTIVE", "intake", undefined], ["QUESTIONNAIRE", "SUBMITTED", "visit", undefined],
    ["IN_VISIT", null, "visit", undefined], ["IN_VISIT", null, "media", "FOOTPRINT"], ["IN_VISIT", null, "analysis", "ANALYSIS"], ["ANALYSIS_REVIEW", null, "analysis", undefined], ["FINALIZED", null, "result", undefined],
  ] as const)("%s/%s 행은 %s 단계로 열고 null 주의 건수는 사유를 단정하지 않는다", async (status, link, target, progressStage) => {
    const { wrapper } = await openApp("/consultations", { role: "ADMIN" }, fake => {
      const original = fake.fetcher.getMockImplementation()!;
      fake.fetcher.mockImplementation(async (input, init) => {
        const response = await original(input, init);
        if (!String(input).endsWith("/consultations/search")) return response;
        const payload = await response.json() as { data: ConsultationSearchResponse };
        const item = payload.data.consultations[0];
        return new Response(JSON.stringify({ data: { ...payload.data, consultations: [{ ...item, status, progressStage, questionnaireLink: link ? { state: link, expiresAt: "2026-12-01T00:00:00Z" } : null, safetyFlagCount: null, unreviewedSafetyFlagCount: null }] } }), { status: 200 });
      });
    });
    for (const selector of ["tbody tr", "li.record-card"]) {
      const first = wrapper.get(selector);
      expect(first.get("a.row-link").attributes("href")).toBe(`/consultations/${ids.c101}/${target}`);
      expect(first.findAll("a")).toHaveLength(1);
      if (progressStage === "FOOTPRINT") expect(first.text()).toContain("족문분석");
      expect(first.text()).toContain("판정 불가");
      expect(first.text()).not.toMatch(/원답 없음|지원하지 않는 질문지/);
    }
  });

  it("lists the organization's consultations with server permissions, link state and step links", async () => {
    const { wrapper, api } = await openApp("/consultations", { role: "ADMIN" });
    expect(wrapper.text()).not.toContain("실제 서버에 연결되어 있습니다");   // Task 5: 목록 위 개발용 안내 상자 삭제
    expect(wrapper.find(".preview-badge").exists()).toBe(false);   // 실제 연결 화면에는 개발용 배지 없음
    expect(api.consultationRequests().find((item) => item.path === "/consultations/search")).toMatchObject({ method: "POST", body: { query: "", status: "ALL", assignee: "ALL" } });
    expect(wrapper.findAll("thead th").map(cell => cell.text())).toEqual(["접수일", "고객명", "연락처", "상담유형", "상태", "질문지", "주의"]);
    expect(rows(wrapper)).toHaveLength(6);
    const first = rows(wrapper)[0];
    const cells = first.findAll("td");
    expect(cells[0].find("a").exists()).toBe(false);
    expect(cells[1].get("a.row-link strong").text()).toBe("합성 환자 가");
    expect(cells[2].text()).toBe("010-****-1201");
    expect(cells[3].text()).toBe("고객 미선택");
    expect(cells[5].text()).toBe("미발급");
    const cards = wrapper.findAll("li.record-card");
    expect(cards).toHaveLength(6);
    expect(cards[0].get(".consultation-card-thumbnail").text()).toBe("미선택");
    expect(cards[0].get(".consultation-card-identity").text()).toContain("1회");
    const details = cards[0].get(".consultation-card-details");
    expect(details.findAll("dt").map(term => term.text())).toEqual(["접수일", "연락처", "질문지", "주의신호"]);
    expect(details.findAll("dd").slice(1).map(value => value.text())).toEqual(["010-****-1201", "미발급", "판정 불가"]);
    expect(cards[0].get(".consultation-card-footer").text()).toContain("담당 시술자 김");
    expect(first.findAll("a").map((link) => link.attributes("href"))).toEqual([`/consultations/${ids.c101}/intake`]);
    // 단계별 이동: 종결 행은 최종결과로 연결합니다.
    expect(wrapper.find('tbody a.row-link[href$="/result"]').exists()).toBe(true);
  });

  it("filters by status and assignee immediately, searches by name or full phone in the body only, and keeps conditions in memory", async () => {
    const { wrapper, api, router, pinia } = await openApp("/consultations", { role: "ADMIN" });
    const practitionerId = syntheticMe().user.id;
    const search = wrapper.get("#consultation-search");
    const searchLabel = wrapper.get('label[for="consultation-search"]');
    const summary = () => wrapper.get(".result-summary strong").text();
    expect(search.attributes("placeholder")).toBe("이름 일부 또는 전화번호(전체·뒤 4자리)");
    expect(searchLabel.classes()).toContain("sr-only");
    expect(searchLabel.text()).toBe("고객 이름 또는 전화번호");
    expect(wrapper.find("#consultation-search-help").exists()).toBe(false);
    expect(summary()).toBe("최근 한달 상담 6건");
    await wrapper.get('.filter-chips input[value="ANALYSIS"]').setValue();
    await flushPromises();
    expect(rows(wrapper)).toHaveLength(4);
    expect(rows(wrapper).every(row => row.text().includes("AI 종합분석"))).toBe(true);
    await chooseOption(wrapper.get("#consultation-assignee-filter"), "시술자 김");
    await flushPromises();
    expect(rows(wrapper)).toHaveLength(2);
    await search.setValue("010-0000-1201");
    await wrapper.get("form[role=search]").trigger("submit");
    await flushPromises();
    expect(wrapper.get(".empty-panel").text()).toContain("조건에 맞는 상담이 없습니다");
    expect(summary()).toBe("최근 한달 상담 0건");
    const last = api.consultationRequests().filter((item) => item.path === "/consultations/search").at(-1)!;
    expect(last.body).toEqual({ query: "010-0000-1201", status: "ANALYSIS", assignee: practitionerId, concernType: "ALL", safety: "ALL" });
    expect(last.url).not.toContain("1201");
    expect(router.currentRoute.value.fullPath).toBe("/consultations");
    expect(useConsultationListStore(pinia)).toMatchObject({ query: "010-0000-1201", status: "ANALYSIS", assignee: practitionerId });
    expect(button(wrapper, "검색어 지우기")).toBeUndefined();
    await button(wrapper, "조건 전체 초기화")!.trigger("click");
    await flushPromises();
    expect(rows(wrapper)).toHaveLength(6);
    await search.setValue("합성 환자 가");
    await wrapper.get("form[role=search]").trigger("submit");
    await flushPromises();
    expect(rows(wrapper).length).toBeGreaterThan(0);
    expect(summary()).toBe(`최근 한달 상담 ${rows(wrapper).length}건`);
  });

  it("posts concern and safety choices immediately with server count semantics and resets all choices", async () => {
    const { wrapper, api, router, pinia } = await openApp("/consultations", { role: "ADMIN" }, withSafetyCounts);
    await chooseOption(wrapper.get("#consultation-concern-filter"), "발톱");
    expect(lastSearch(api).body).toMatchObject({ concernType: "NAIL", safety: "ALL" }); expect(rows(wrapper)).toHaveLength(3);
    expect(rows(wrapper)[0].findAll("td")[3].text()).toBe("발톱 + 통증·인솔");
    expect(wrapper.get(".consultation-card-thumbnail").text()).toBe("발톱 + 통증·인솔");
    for (const [safety, label, text] of [["NONE", "해당 없음", "주의 없음"], ["UNREVIEWED", "미확인 있음", "주의 미확인 2"], ["REVIEWED", "모두 확인", "주의 모두 확인 1"]]) {
      await chooseOption(wrapper.get("#consultation-safety-filter"), label);
      expect(lastSearch(api).body).toMatchObject({ concernType: "NAIL", safety }); expect(rows(wrapper)).toHaveLength(1); expect(rows(wrapper)[0]!.text()).toContain(text);
    }
    await chooseOption(wrapper.get("#consultation-concern-filter"), "전체");
    await chooseOption(wrapper.get("#consultation-safety-filter"), "판정 불가");
    expect(rows(wrapper)).toHaveLength(1); expect(rows(wrapper)[0]!.text()).toContain("판정 불가"); expect(rows(wrapper)[0]!.text()).not.toContain("원답 없음");   // 목록은 건수만 있어 사유를 단정하지 않음(R4)
    expect(router.currentRoute.value.fullPath).toBe("/consultations"); expect(lastSearch(api).url).not.toContain("UNAVAILABLE");
    expect(useConsultationListStore(pinia)).toMatchObject({ concernType: "ALL", safety: "UNAVAILABLE" });
    await button(wrapper, "조건 전체 초기화")!.trigger("click"); await flushPromises();
    expect(lastSearch(api).body).toEqual({ query: "", status: "ALL", assignee: "ALL", concernType: "ALL", safety: "ALL" }); expect(rows(wrapper)).toHaveLength(6);
  });

  it("renders the server's page without filtering it again in the browser", async () => {
    let originalPage: ConsultationSearchResponse;
    const { wrapper, api } = await openApp("/consultations", { role: "ADMIN" }, fake => {
      withSafetyCounts(fake); const original = fake.fetcher.getMockImplementation()!;
      fake.fetcher.mockImplementation(async (input, init) => {
        const response = await original(input, init);
        if (String(input).endsWith("/consultations/search")) originalPage = (await response.clone().json()).data;
        return response;
      });
    });
    api.failNext("POST", "/consultations/search", { status: 200, data: originalPage! });
    await chooseOption(wrapper.get("#consultation-safety-filter"), "해당 없음");
    expect(lastSearch(api).body).toMatchObject({ safety: "NONE" });
    expect(rows(wrapper)).toHaveLength(6); // 응답은 일부러 모든 행: 화면은 서버 판단을 임의로 덮지 않습니다.
  });

  it("keeps concern and safety in every cursor request and ignores a late page after filter changes", async () => {
    const { wrapper, api } = await openApp("/consultations", { role: "ADMIN", pageSize: 1 }, withSafetyCounts);
    await chooseOption(wrapper.get("#consultation-concern-filter"), "발톱");
    await button(wrapper, "더 보기")!.trigger("click"); await flushPromises();
    expect(lastSearch(api).body).toMatchObject({ concernType: "NAIL", safety: "ALL", cursor: "idx:1" }); expect(rows(wrapper)).toHaveLength(2);
    api.holdNext("POST", "/consultations/search"); await button(wrapper, "더 보기")!.trigger("click"); await flushPromises();
    expect(lastSearch(api).body).toMatchObject({ concernType: "NAIL", safety: "ALL", cursor: "idx:2" });
    await chooseOption(wrapper.get("#consultation-concern-filter"), "통증·인솔");
    expect(lastSearch(api).body).toMatchObject({ concernType: "PAIN_INSOLE", safety: "ALL" }); expect(lastSearch(api).body).not.toHaveProperty("cursor");
    api.release("POST", "/consultations/search"); await flushPromises();
    expect(rows(wrapper)).toHaveLength(1); expect(rows(wrapper)[0]!.text()).toContain("합성 환자 나");
    await chooseOption(wrapper.get("#consultation-safety-filter"), "해당 없음");
    expect(lastSearch(api).body).toMatchObject({ concernType: "PAIN_INSOLE", safety: "NONE" });
    expect(rows(wrapper)).toHaveLength(1);
    expect(wrapper.get(".consultation-card-identity").text()).toContain("2회");
    expect(wrapper.get(".consultation-card-thumbnail").text()).toBe("통증·인솔");
  });

  it("새 조건의 더 보기는 이전 페이지 대기와 독립적이고 늦은 페이지가 새 로딩을 풀지 않는다", async () => {
    const { wrapper, api } = await openApp("/consultations", { role: "ADMIN", pageSize: 1 });
    api.holdNext("POST", "/consultations/search");
    await button(wrapper, "더 보기")!.trigger("click"); await flushPromises();
    await wrapper.get('.filter-chips input[value="ANALYSIS"]').setValue(); await flushPromises();
    expect(button(wrapper, "더 보기")?.attributes("disabled")).toBeUndefined();
    expect(button(wrapper, "더 보기")).toBeDefined();
    api.holdNext("POST", "/consultations");
    await button(wrapper, "더 보기")!.trigger("click"); await flushPromises();
    api.release("POST", "/consultations/search"); await flushPromises();
    expect(rows(wrapper)).toHaveLength(1);
    expect(button(wrapper, "불러오는 중…")?.attributes("disabled")).toBeDefined();
    api.release("POST", "/consultations"); await flushPromises();
    expect(rows(wrapper)).toHaveLength(2);
    expect(lastSearch(api).body).toMatchObject({ status: "ANALYSIS", cursor: "idx:1" });
    expect(rows(wrapper).every(row => row.text().includes("AI 종합분석"))).toBe(true);
  });

  it("페이지 오류는 현재 목록을 보존하고 같은 필터와 커서로 재시도한다", async () => {
    const { wrapper, api } = await openApp("/consultations", { role: "ADMIN", pageSize: 1 });
    const first = rows(wrapper)[0].text();
    api.failNext("POST", "/consultations/search", { status: 0, network: true });
    await button(wrapper, "더 보기")!.trigger("click"); await flushPromises();
    const attempted = lastSearch(api).body;
    expect(rows(wrapper).map(row => row.text())).toEqual([first]);
    expect(wrapper.get('[role="alert"]').text()).toContain("서버 응답");
    await button(wrapper, "더 보기")!.trigger("click"); await flushPromises();
    expect(lastSearch(api).body).toEqual(attempted);
    expect(rows(wrapper)).toHaveLength(2);
  });

  it("세션 종료 뒤 늦은 검색 성공으로 검색어와 필터를 되살리지 않는다", async () => {
    const { wrapper, api, router, pinia } = await openApp("/consultations", { role: "ADMIN" });
    api.holdNext("POST", "/consultations/search");
    await wrapper.get("#consultation-search").setValue("환자 가");
    await wrapper.get('form[role="search"]').trigger("submit"); await flushPromises();
    await router.push("/logout"); await flushPromises();
    api.release(); await flushPromises();
    expect(router.currentRoute.value.path).toBe("/login");
    expect(useConsultationListStore(pinia)).toMatchObject({ query: "", status: "ALL", assignee: "ALL", concernType: "ALL", safety: "ALL" });
    expect(wrapper.find(".data-list").exists()).toBe(false);
  });

  it("restores filter choices from session memory and clears them when signing out", async () => {
    const { wrapper, api, router, pinia } = await openApp("/consultations", { role: "ADMIN" }, withSafetyCounts);
    await chooseOption(wrapper.get("#consultation-concern-filter"), "발톱");
    await chooseOption(wrapper.get("#consultation-safety-filter"), "미확인 있음");
    await router.push("/patients"); await flushPromises(); await router.push("/consultations"); await flushPromises();
    expect(wrapper.get("#consultation-concern-filter").text()).toBe("발톱");
    expect(wrapper.get("#consultation-safety-filter").text()).toBe("미확인 있음");
    expect(lastSearch(api).body).toMatchObject({ concernType: "NAIL", safety: "UNREVIEWED" });
    await router.push("/logout"); await flushPromises(); expect(useConsultationListStore(pinia)).toMatchObject({ concernType: "ALL", safety: "ALL", query: "", status: "ALL", assignee: "ALL" });
  });

  it("재시도는 실패한 조건을 재사용하고 미제출 검색어는 보내지 않는다", async () => {
    const { wrapper, api } = await openApp("/consultations", { role: "ADMIN" });
    await wrapper.get("#consultation-search").setValue("환자 가");
    api.failNext("POST", "/consultations/search", { status: 0, network: true });
    await wrapper.get('form[role="search"]').trigger("submit"); await flushPromises();
    const attempted = lastSearch(api).body;
    await wrapper.get("#consultation-search").setValue("입력 중인 다른 이름");
    await button(wrapper, "다시 시도")!.trigger("click"); await flushPromises();
    expect(lastSearch(api).body).toEqual(attempted);
    expect(rows(wrapper).length).toBeGreaterThan(0);
    expect(wrapper.get<HTMLInputElement>("#consultation-search").element.value).toBe("입력 중인 다른 이름");
  });
  it("retries a failed load, searches by the last four digits, and explains an invalid number", async () => {
    const { wrapper, api } = await openApp("/consultations", { role: "ADMIN" }, (fake) => fake.failNext("POST", "/consultations/search", { status: 0, network: true }));
    expect(wrapper.text()).toContain("목록을 가져오지 못했습니다");
    await button(wrapper, "다시 시도")!.trigger("click");
    await flushPromises();
    expect(rows(wrapper)).toHaveLength(6);
    await wrapper.get("#consultation-search").setValue("1201");
    await wrapper.get("form[role=search]").trigger("submit");
    await flushPromises();
    expect(rows(wrapper)).toHaveLength(1);
    expect(rows(wrapper)[0].text()).toContain("합성 환자 가");
    await wrapper.get("#consultation-search").setValue("120");
    await wrapper.get("form[role=search]").trigger("submit");
    await flushPromises();
    expect(wrapper.get("#consultation-search-error").text()).toContain("뒤 네 자리");
    expect(rows(wrapper)).toHaveLength(1);
    expect(api.consultationRequests().length).toBeGreaterThan(2);
  });

  it("ignores a late response from an earlier search", async () => {
    const { wrapper, api } = await openApp("/consultations", { role: "ADMIN" }, (fake) => fake.holdNext("POST", "/consultations/search"));
    await wrapper.get('.filter-chips input[value="ANALYSIS"]').setValue();
    await flushPromises();
    const analysisCount = rows(wrapper).length;
    api.release("POST", "/consultations/search");
    await flushPromises();
    expect(rows(wrapper)).toHaveLength(analysisCount);
    expect(rows(wrapper).every((row) => row.text().includes("AI 종합분석"))).toBe(true);
  });
});

describe("신규 상담 접수(S05)", () => {
  it("uses the customer search controls for names, exact numbers, and the last four digits", async () => {
    const { wrapper, api, router } = await openApp("/consultations/new", { pageSize: 1 });
    const input = wrapper.get("#intake-patient-search");
    const form = wrapper.get('form[role="search"]');
    expect(input.attributes("placeholder")).toBe("이름 일부 또는 전화번호(전체·뒤 4자리)");
    expect(wrapper.findAll("h2").some(heading => heading.text() === "고객")).toBe(false);
    expect(form.get("button[type=submit]").text()).toBe("검색");
    expect(form.get('a[href="/patients/new?from=intake"]').text()).toBe("신규 고객");

    for (const query of ["합성 환자 가", "010-0000-1201", "1201"]) {
      await input.setValue(query);
      await form.trigger("submit"); await flushPromises();
      expect(api.patientRequests().filter(item => item.path === "/patients/search").at(-1)?.body).toEqual({ query });
      const table = wrapper.get('table[aria-label="검색된 고객"]');
      expect(table.findAll("th").map(cell => cell.text())).toEqual(["등록일", "이름", "전화번호", "성별", "회차", "상담등록"]);
      const cells = table.findAll("tbody tr:first-child td");
      expect(cells.map(cell => cell.text()).slice(1)).toEqual(["합성 환자 가", "010-****-1201", "여성", "1회", "등록"]);
      expect(cells[5].get("button").attributes("type")).toBe("button");
      expect(router.currentRoute.value.fullPath).toBe("/consultations/new");
    }
    await input.setValue("120");
    await form.trigger("submit"); await flushPromises();
    expect(wrapper.get("#intake-patient-search-error").text()).toContain("뒤 네 자리");
    expect(wrapper.get('table[aria-label="검색된 고객"]').text()).toContain("합성 환자 가");

    expect(button(wrapper, "검색어 지우기")).toBeUndefined();
    await input.setValue("");
    await form.trigger("submit"); await flushPromises();
    await button(wrapper, "더 보기")!.trigger("click"); await flushPromises();
    expect(api.patientRequests().filter(item => item.path === "/patients/search").at(-1)?.body).toEqual({ query: "", cursor: "idx:1" });
    expect(wrapper.findAll('table[aria-label="검색된 고객"] tbody tr')).toHaveLength(2);
  });

  it("lets a practitioner find a patient, shows the next round and open rounds, and creates the consultation for themself", async () => {
    const { wrapper, router, api } = await openApp("/consultations/new");
    expect(wrapper.find('nav[aria-label="현재 위치"]').exists()).toBe(false);
    expect(wrapper.find('[aria-labelledby="intake-owner-title"]').exists()).toBe(false);
    expect(button(wrapper, "상담 접수")).toBeUndefined();
    await wrapper.get("#intake-patient-search").setValue("합성 환자 나");
    await wrapper.get('form[role="search"]').trigger("submit");
    await flushPromises();
    await button(wrapper, "등록")!.trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.query).toEqual({ patientId: ids.a2 });
    expect(createBodies(api)).toHaveLength(0);
    expect(wrapper.get(".candidate-row").text()).toContain("새 상담은 3회차");
    expect(wrapper.text()).toContain("진행 중인 상담이 있습니다");
    expect(wrapper.text()).toContain("2회(사전질문 · 담당 시술자 김)");
    expect(wrapper.find("#intake-assignee").exists()).toBe(false);
    await button(wrapper, "등록")!.trigger("click");
    await flushPromises();
    const create = api.consultationRequests().find((item) => item.method === "POST" && item.path === `/patients/${ids.a2}/consultations`)!;
    expect(create.body).toEqual({ expectedSequence: 3, requestKey: expect.stringMatching(/^[0-9a-f-]{36}$/) });
    expect(router.currentRoute.value.path).toMatch(/^\/consultations\/[0-9a-f-]+\/intake$/);
    expect(wrapper.text()).toContain("상담을 접수했습니다");
    expect(wrapper.get('[data-test="context-bar"] h1').text()).toBe("합성 환자 나");
    expect(wrapper.findAll('[data-test="context-bar"] dd').at(-1)?.text()).toBe("3회");
  });

  it("registers a customer with no open rounds from the row without a separate submit or cancel button", async () => {
    const { wrapper, router, api } = await openApp("/consultations/new", {}, fake => {
      fake.find(ids.a1)!.consultations[0].status = "FINALIZED";
    });
    await wrapper.get("#intake-patient-search").setValue("1201");
    await wrapper.get('form[role="search"]').trigger("submit");
    await flushPromises();
    expect(wrapper.find(".action-bar").exists()).toBe(false);
    expect(wrapper.findAll("a").some(link => link.text() === "취소")).toBe(false);
    expect(button(wrapper, "상담 접수")).toBeUndefined();
    expect(createBodies(api)).toHaveLength(0);

    const register = button(wrapper, "등록")!;
    await Promise.all([register.trigger("click"), register.trigger("click")]);
    await flushPromises();
    expect(createBodies(api)).toEqual([{ expectedSequence: 2, requestKey: expect.any(String) }]);
    expect(router.currentRoute.value.path).toMatch(/^\/consultations\/[0-9a-f-]+\/intake$/);
    expect(wrapper.text()).toContain("상담을 접수했습니다");
  });

  it("blocks administrators from a direct visit to the new intake form", async () => {
    const { wrapper, api, router } = await openApp(`/consultations/new?patientId=${ids.a1}`, { role: "ADMIN" });
    expect(router.currentRoute.value.path).toBe("/403");
    expect(wrapper.find("form.form-stack").exists()).toBe(false);
    expect(api.consultationRequests()).toHaveLength(0);
  });

  it("resends the same request key after a lost response, so the round is not created twice", async () => {
    const { wrapper, api, router } = await openApp(`/consultations/new?patientId=${ids.a1}`, {}, loseFirstCreateResponse(ids.a1));
    await button(wrapper, "등록")!.trigger("click");
    await flushPromises();
    expect(wrapper.text()).toContain("접수 결과를 확인하지 못했습니다");
    expect(wrapper.text()).not.toContain("접수하지 않았습니다");
    expect(router.currentRoute.value.path).toBe("/consultations/new");
    // 확인 전에는 보낸 요청을 고정합니다(환자 변경 불가, 같은 요청으로 다시 확인).
    expect(button(wrapper, "고객 변경")!.attributes("disabled")).toBeDefined();
    expect(wrapper.text()).toContain("확인할 요청: 합성 환자 가 · 2회차 · 시술자 김");
    await button(wrapper, "같은 요청으로 다시 확인")!.trigger("click");
    await flushPromises();
    const creates = api.consultationRequests().filter((item) => item.method === "POST" && item.path.endsWith("/consultations"));
    expect(creates).toHaveLength(2);
    expect((creates[0].body as { requestKey: string }).requestKey).toBe((creates[1].body as { requestKey: string }).requestKey);
    expect(api.find(ids.a1)!.consultations).toHaveLength(2);
    expect(wrapper.text()).toContain("이미 접수된 상담입니다");
  });

  it("keeps the result unknown when a resend is refused before the key lookup (400 for the assignee), and confirms with the same key later (re-review fix)", async () => {
    const { wrapper, api } = await openApp(`/consultations/new?patientId=${ids.a1}`, {}, loseFirstCreateResponse(ids.a1));
    await button(wrapper, "등록")!.trigger("click");
    await flushPromises();
    // 다시 확인 요청이 키 조회 전에 거부됨(예: 그사이 관리자로 승격돼 담당자 필수): 400만으로 저장 여부를 단정하지 않습니다.
    api.failNext("POST", `/patients/${ids.a1}/consultations`, { status: 400, code: "VALIDATION_ERROR", fieldErrors: { practitionerId: "담당 시술자를 선택해 주세요(합성 안내)." } });
    await button(wrapper, "같은 요청으로 다시 확인")!.trigger("click");
    await flushPromises();
    expect(wrapper.text()).toContain("접수 결과를 아직 확인하지 못했습니다");
    expect(wrapper.text()).not.toContain("접수하지 않았습니다");
    expect(button(wrapper, "같은 요청으로 다시 확인")).toBeDefined();
    expect(button(wrapper, "고객 변경")!.attributes("disabled")).toBeDefined();
    await button(wrapper, "같은 요청으로 다시 확인")!.trigger("click");
    await flushPromises();
    const bodies = createBodies(api);
    expect(bodies).toHaveLength(3);
    expect(new Set(bodies.map((body) => body.requestKey)).size).toBe(1);
    expect(api.find(ids.a1)!.consultations).toHaveLength(2);
    expect(wrapper.text()).toContain("이미 접수된 상담입니다");
  });

  it("resends the fixed request after an admin reassigned the saved round, and opens that round instead of a new one (review fix)", async () => {
    const { wrapper, api, router } = await openApp(`/consultations/new?patientId=${ids.a1}`, {}, loseFirstCreateResponse(ids.a1));
    await button(wrapper, "등록")!.trigger("click");
    await flushPromises();
    expect(wrapper.text()).toContain("접수 결과를 확인하지 못했습니다");
    // 응답을 잃은 사이 다른 관리자가 저장된 회차의 담당자를 바꿈(현재 담당자 ≠ 최초 담당자)
    const saved = api.find(ids.a1)!.consultations[0];
    expect(saved.sequence).toBe(2);
    saved.practitioner = { id: ids.lee, displayName: "시술자 이" };
    await button(wrapper, "같은 요청으로 다시 확인")!.trigger("click");
    await flushPromises();
    const bodies = createBodies(api);
    expect(bodies).toHaveLength(2);
    expect(bodies[1]).toEqual(bodies[0]);
    expect(bodies[0]).toEqual({ requestKey: expect.any(String), expectedSequence: 2 });
    expect(api.find(ids.a1)!.consultations).toHaveLength(2);
    expect(router.currentRoute.value.path).toBe(`/consultations/${saved.id}/intake`);
    expect(wrapper.text()).toContain("이미 접수된 상담입니다");
  });

  it("never claims the intake was not made when the key cannot be confirmed, and starts a new key only when asked (review fix)", async () => {
    const { wrapper, api } = await openApp(`/consultations/new?patientId=${ids.a1}`, {}, loseFirstCreateResponse(ids.a1));
    await button(wrapper, "등록")!.trigger("click");
    await flushPromises();
    // 응답을 잃은 사이 그 회차가 지워짐(T16 관리자 삭제 흉내): 같은 키 재전송은 REQUEST_KEY_REUSED
    api.find(ids.a1)!.consultations.shift();
    await button(wrapper, "같은 요청으로 다시 확인")!.trigger("click");
    await flushPromises();
    expect(wrapper.text()).toContain("이 접수 요청의 상담을 확인할 수 없습니다");
    expect(wrapper.text()).toContain("앞선 접수 요청의 결과를 확인하지 못했습니다");
    expect(wrapper.text()).not.toContain("아직 접수하지 않았습니다");
    expect(wrapper.get('a.text-link[href="/consultations"]').text()).toBe("상담현황");
    expect(button(wrapper, "등록")).toBeUndefined();
    expect(createBodies(api)).toHaveLength(2);
    await button(wrapper, "새 접수 요청 시작")!.trigger("click");
    await flushPromises();
    await button(wrapper, "등록")!.trigger("click");
    await flushPromises();
    const bodies = createBodies(api);
    expect(bodies).toHaveLength(3);
    expect(bodies[1].requestKey).toBe(bodies[0].requestKey);
    expect(bodies[2].requestKey).not.toBe(bodies[0].requestKey);
    expect(wrapper.text()).toContain("상담을 접수했습니다");
  });

  it("keeps a warning when the screen moves to another patient before an unknown intake was confirmed (review fix)", async () => {
    const { wrapper, router, api } = await openApp(`/consultations/new?patientId=${ids.a1}`, {}, loseFirstCreateResponse(ids.a1));
    await button(wrapper, "등록")!.trigger("click");
    await flushPromises();
    await router.push(`/consultations/new?patientId=${ids.a2}`);
    await flushPromises();
    expect(wrapper.text()).toContain("앞선 접수 요청의 결과를 확인하지 못했습니다");
    expect(wrapper.text()).toContain("합성 환자 가 · 2회차 · 시술자 김 요청은 접수됐을 수 있습니다");
    expect(button(wrapper, "등록")).toBeDefined();
    await button(wrapper, "등록")!.trigger("click");
    await flushPromises();
    const bodies = createBodies(api);
    expect(bodies[1].requestKey).not.toBe(bodies[0].requestKey);
    expect(bodies[1]).toMatchObject({ expectedSequence: 3 });
  });

  it("reloads the rounds and asks again when another intake was saved first (SEQUENCE_CONFLICT)", async () => {
    const { wrapper, api } = await openApp(`/consultations/new?patientId=${ids.a1}`);
    api.failNext("POST", `/patients/${ids.a1}/consultations`, { status: 409, code: "SEQUENCE_CONFLICT", apply: () => { api.find(ids.a1)!.consultations.unshift({ ...api.find(ids.a1)!.consultations[0], id: "00000000-0000-4000-8000-0000000001aa", sequence: 2 }); } });
    const firstKey = () => (api.consultationRequests().filter((item) => item.method === "POST" && item.path.endsWith("/consultations")).at(-1)!.body as { requestKey: string }).requestKey;
    await button(wrapper, "등록")!.trigger("click");
    await flushPromises();
    const used = firstKey();
    expect(wrapper.text()).toContain("그사이 이 고객의 다른 상담이 먼저 접수되었습니다");
    expect(wrapper.get(".candidate-row").text()).toContain("새 상담은 3회차");
    await button(wrapper, "등록")!.trigger("click");
    await flushPromises();
    expect(api.consultationRequests().filter((item) => item.method === "POST" && item.path.endsWith("/consultations")).at(-1)!.body).toMatchObject({ expectedSequence: 3 });
    expect(firstKey()).not.toBe(used);
  });

  // 같은 /consultations/new 경로에서 환자만 바뀌는 이동(환자 변경·주소 이동·뒤로 가기)도 처리 중 보호 대상이고,
  // 이동을 허용한 뒤 도착한 이전 환자의 접수 결과는 새 환자 화면·키·회차·담당자를 덮지 않고 원래 환자에 묶인 알림으로만 남습니다.
  const intakeA = `/patients/${ids.a1}/consultations`;
  /** 처리 중 확인이 뜨면 "결과를 보지 않고 이동"을 누릅니다(수정 전 코드에서는 확인 없이 지나가므로 같은 순서로 결함을 재현할 수 있음). */
  const leaveIfAsked = async (wrapper: Wrapper) => {
    const leave = button(wrapper, "결과를 보지 않고 이동");
    if (leave) await leave.trigger("click");
    await flushPromises();
  };
  const chooseSecondPatient = async (wrapper: Wrapper) => {
    await wrapper.get("#intake-patient-search").setValue("합성 환자 나");
    await wrapper.get('form[role="search"]').trigger("submit");
    await flushPromises();
    await button(wrapper, "등록")!.trigger("click");
    await flushPromises();
  };
  /** 환자 A 접수 요청이 처리 중일 때 환자 선택 전 주소로 이동을 확정하고 환자 B를 고릅니다. */
  const moveToSecondPatientWhilePending = async (prepare?: (fake: FakeApi) => void) => {
    const opened = await openApp(`/consultations/new?patientId=${ids.a1}`, {}, (fake) => { prepare?.(fake); fake.holdNext("POST", intakeA); });
    await button(opened.wrapper, "등록")!.trigger("click");
    await flushPromises();
    await opened.router.push("/consultations/new");
    await flushPromises();
    const asked = bodyFind('[role="dialog"]') !== null && bodyGet('[role="dialog"]').text().includes("저장 요청을 처리하는 중입니다");
    await leaveIfAsked(opened.wrapper);
    await chooseSecondPatient(opened.wrapper);
    return { ...opened, asked };
  };
  const expectSecondPatientIntact = async ({ wrapper, api, router }: Awaited<ReturnType<typeof moveToSecondPatientWhilePending>>) => {
    expect(router.currentRoute.value.fullPath).toBe(`/consultations/new?patientId=${ids.a2}`);
    expect(wrapper.get(".candidate-row").text()).toContain("합성 환자 나");
    expect(wrapper.get(".candidate-row").text()).toContain("새 상담은 3회차");
    expect(wrapper.text()).not.toContain("그사이 이 고객의 다른 상담이 먼저 접수되었습니다");
    expect(wrapper.text()).not.toContain("이 접수 요청의 상담을 확인할 수 없습니다");
    expect(button(wrapper, "새 접수 요청 시작")).toBeUndefined();
    // 화면에 보이는 환자 B와 다음 접수 요청 대상·회차가 같고, A의 요청 키를 쓰지 않습니다.
    await button(wrapper, "등록")!.trigger("click");
    await flushPromises();
    const posts = api.consultationRequests().filter((item) => item.method === "POST" && item.path.endsWith("/consultations"));
    expect(posts.at(-1)!.path).toBe(`/patients/${ids.a2}/consultations`);
    expect(posts.at(-1)!.body).toMatchObject({ expectedSequence: 3 });
    expect((posts.at(-1)!.body as { requestKey: string }).requestKey).not.toBe((posts[0].body as { requestKey: string }).requestKey);
  };

  it("asks before clearing or replacing the patient on a pending intake, and applies the result normally after staying", async () => {
    const { wrapper, api, router } = await openApp(`/consultations/new?patientId=${ids.a1}`, {}, (fake) => fake.holdNext("POST", intakeA));
    await button(wrapper, "등록")!.trigger("click");
    await flushPromises();
    await router.push("/consultations/new");
    await flushPromises();
    expect(bodyGet('[role="dialog"]').text()).toContain("저장 요청을 처리하는 중입니다");
    expect(router.currentRoute.value.query).toEqual({ patientId: ids.a1 });
    await button(wrapper, "기다리기")!.trigger("click");
    await flushPromises();
    // 다른 환자 주소로 바로 가려 해도(환자 선택·주소 변경) 같은 확인을 거칩니다.
    await router.push(`/consultations/new?patientId=${ids.a2}`).catch(() => undefined);
    await flushPromises();
    expect(bodyGet('[role="dialog"]').text()).toContain("저장 요청을 처리하는 중입니다");
    expect(router.currentRoute.value.query).toEqual({ patientId: ids.a1 });
    await button(wrapper, "기다리기")!.trigger("click");
    api.release("POST", intakeA);
    await flushPromises();
    expect(router.currentRoute.value.path).toMatch(/^\/consultations\/[0-9a-f-]+\/intake$/);
    expect(wrapper.text()).toContain("상담을 접수했습니다");
    expect(wrapper.get('[data-test="context-bar"] h1').text()).toBe("합성 환자 가");
    expect(wrapper.findAll('[data-test="context-bar"] dd').at(-1)?.text()).toBe("2회");
  });

  it("keeps an earlier patient's late success off the new patient's screen and destination, and links it instead (review fix)", async () => {
    const moved = await moveToSecondPatientWhilePending();
    expect(moved.asked).toBe(true);
    // A가 아직 처리 중이어도 B 화면은 B의 접수를 준비합니다(처리 중 표시는 A에 묶임).
    expect(button(moved.wrapper, "등록")!.attributes("disabled")).toBeUndefined();
    moved.api.release("POST", intakeA);
    await flushPromises();
    const created = moved.api.find(ids.a1)!.consultations[0];
    expect(created.sequence).toBe(2);
    expect(moved.wrapper.text()).toContain("앞선 접수 요청이 접수되었습니다");
    expect(moved.wrapper.text()).toContain("합성 환자 가 · 2회차 · 시술자 김");
    expect(moved.wrapper.find(`a[href="/consultations/${created.id}/intake"]`).exists()).toBe(true);
    await expectSecondPatientIntact(moved);
  });

  it.each([
    ["SEQUENCE_CONFLICT", { status: 409, code: "SEQUENCE_CONFLICT" as const }, "앞선 접수 요청은 접수되지 않았습니다"],
    ["REQUEST_KEY_REUSED", { status: 409, code: "REQUEST_KEY_REUSED" as const }, "앞선 접수 요청의 결과를 확인하지 못했습니다"],
    ["NETWORK_ERROR", { status: 0, network: true }, "앞선 접수 요청의 결과를 확인하지 못했습니다"],
    ["503", { status: 503, code: "INTERNAL_ERROR" as const }, "앞선 접수 요청의 결과를 확인하지 못했습니다"],
  ])("keeps an earlier patient's late %s off the new patient's key, round and assignee (review fix)", async (_label, override, notice) => {
    const moved = await moveToSecondPatientWhilePending((fake) => fake.failNext("POST", intakeA, override));
    moved.api.release("POST", intakeA);
    await flushPromises();
    expect(moved.wrapper.text()).toContain(notice);
    expect(moved.wrapper.text()).toContain("합성 환자 가 · 2회차 · 시술자 김");
    if (notice.includes("확인하지 못했습니다")) expect(moved.wrapper.get('a.text-link[href="/consultations"]').text()).toBe("상담현황");
    expect(button(moved.wrapper, "같은 요청으로 다시 확인")).toBeUndefined();
    await expectSecondPatientIntact(moved);
  });

  it("asks before going back to another patient while pending, and passes hash or unrelated query moves on the same patient (review fix)", async () => {
    const { wrapper, api, router } = await openApp(`/consultations/new?patientId=${ids.a2}`);
    await router.push(`/consultations/new?patientId=${ids.a1}`);
    await flushPromises();
    expect(wrapper.get(".candidate-row").text()).toContain("합성 환자 가");
    api.holdNext("POST", intakeA);
    await button(wrapper, "등록")!.trigger("click");
    await flushPromises();
    await router.push({ path: "/consultations/new", query: { patientId: ids.a1, from: "test" }, hash: "#main-content" });
    await flushPromises();
    expect(bodyFind('[role="dialog"]')).toBeNull();
    expect(router.currentRoute.value.hash).toBe("#main-content");
    // 뒤로 두 번(해시 이동 → 환자 A → 환자 B): 환자가 바뀌는 기록 이동이라 확인을 거칩니다.
    router.go(-2);
    await flushPromises();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await flushPromises();
    expect(bodyGet('[role="dialog"]').text()).toContain("저장 요청을 처리하는 중입니다");
    expect(router.currentRoute.value.query).toMatchObject({ patientId: ids.a1 });
    await button(wrapper, "결과를 보지 않고 이동")!.trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.query).toEqual({ patientId: ids.a2 });
    api.release("POST", intakeA);
    await flushPromises();
    expect(router.currentRoute.value.path).toBe("/consultations/new");
    expect(wrapper.get(".candidate-row").text()).toContain("합성 환자 나");
    expect(wrapper.text()).toContain("앞선 접수 요청이 접수되었습니다");
  });

  it("ignores a late patient lookup after the patient selection was cleared (review fix)", async () => {
    const { wrapper, api, router } = await openApp("/consultations/new", {}, (fake) => {
      fake.find(ids.a1)!.consultations = [];
      fake.holdNext("GET", `/patients/${ids.a1}`);
    });
    await wrapper.get("#intake-patient-search").setValue("1201");
    await wrapper.get('form[role="search"]').trigger("submit");
    await flushPromises();
    await button(wrapper, "등록")!.trigger("click");
    await flushPromises();
    expect(wrapper.text()).toContain("고객 정보와 상담 회차를 불러오고 있습니다");
    await router.push("/consultations/new");
    await flushPromises();
    expect(router.currentRoute.value.fullPath).toBe("/consultations/new");
    api.release("GET", `/patients/${ids.a1}`);
    await flushPromises();
    expect(wrapper.find(".candidate-row").exists()).toBe(false);
    expect(wrapper.find("#intake-patient-search").exists()).toBe(true);
    expect(createBodies(api)).toHaveLength(0);
  });

  it("still leaves for login when the session ends while an intake is pending (review fix regression)", async () => {
    const { wrapper, api, router } = await openApp(`/consultations/new?patientId=${ids.a1}`, {}, (fake) => {
      fake.failNext("POST", intakeA, { status: 403, code: "ACCOUNT_DISABLED" });
      fake.holdNext("POST", intakeA);
    });
    await button(wrapper, "등록")!.trigger("click");
    await flushPromises();
    api.release("POST", intakeA);
    await flushPromises();
    expect(router.currentRoute.value.path).toBe("/login");
  });

  it("asks before leaving while the intake request is pending and does not change the destination after a confirmed move", async () => {
    const { wrapper, api, router } = await openApp(`/consultations/new?patientId=${ids.a1}`, {}, (fake) => fake.holdNext("POST", `/patients/${ids.a1}/consultations`));
    await button(wrapper, "등록")!.trigger("click");
    await flushPromises();
    expect(button(wrapper, "접수 중…")).toBeDefined();
    await wrapper.get('a.nav-link[href="/patients"]').trigger("click");
    await flushPromises();
    expect(bodyGet('[role="dialog"]').text()).toContain("저장 요청을 처리하는 중입니다");
    await button(wrapper, "결과를 보지 않고 이동")!.trigger("click");
    await flushPromises();
    api.release("POST", `/patients/${ids.a1}/consultations`);
    await flushPromises();
    expect(router.currentRoute.value.path).toBe("/patients");
  });
});

describe("접수 상세(S05): 담당자·질문지 링크", () => {
  const intake = `/consultations/${ids.c101}/intake`;
  const deliveryGuide = "사전 질문지 링크를 생성 후 고객에게 전달하세요.";
  const expiryGuide = "링크 유효기간은 1달입니다. 유효기간 만료 후 새로 생성 가능합니다.";
  it("접수 첫 렌더부터 공통 정보를 확인 중으로 표시하고 실패 경고를 먼저 넣지 않는다", async () => {
    let initialText = ""; let initialStatuses: string[] = [];
    await openApp(intake, {}, fake => fake.holdNext("GET", `/consultations/${ids.c101}/work`), wrapper => {
      initialText = wrapper.text();
      initialStatuses = wrapper.get('[data-test="step-rail"]').findAll("small").map(item => item.text());
    });
    expect(initialText).not.toContain("공통 상담 정보를 확인하지 못했습니다");
    expect(initialStatuses).toEqual(Array(5).fill("확인 중"));
  });
  it.each([
    [null, false], ["ACTIVE", true], ["SUBMITTED", true], ["EXPIRED", false], ["REVOKED", false],
  ] as const)("링크 상태 %s에서 발급 버튼의 비활성 여부는 %s다", async (state, disabled) => {
    const { wrapper, api } = await openApp(intake, {}, fake => {
      if (state === "SUBMITTED") {
        fake.state.patients.flatMap(patient => patient.consultations).find(round => round.id === ids.c101)!.status = "QUESTIONNAIRE";
      }
      if (state && state !== "ACTIVE") fake.state.consultationExtras.set(ids.c101, { version: 1, updatedAt: new Date(fakeApiEpoch).toISOString(), requestKey: null, initialPractitionerId: null, links: [{
        id: "00000000-0000-4000-8000-0000000d0001", issuedAt: new Date(fakeApiEpoch).toISOString(),
        expiresAt: new Date(fakeApiEpoch + (state === "EXPIRED" ? -1 : hours(72))).toISOString(),
        revokedAt: state === "REVOKED" ? new Date(fakeApiEpoch).toISOString() : null,
        revokeReason: state === "REVOKED" ? "REVOKED_BY_STAFF" : null,
        submittedAt: state === "SUBMITTED" ? new Date(fakeApiEpoch).toISOString() : null,
        issuedById: "00000000-0000-4000-8000-000000000011",
      }] });
    });
    if (state === "ACTIVE") { await button(wrapper, "질문지 링크 발급")!.trigger("click"); await flushPromises(); }
    const card = wrapper.get(".link-card");
    expect(card.findAll("button").map(item => item.text())).toEqual(state === "ACTIVE" ? ["질문지 링크 발급", "복사"] : ["질문지 링크 발급"]);
    expect(card.get("button").element.disabled).toBe(disabled);
    expect(card.findAll("p").map(item => item.text())).toEqual(state === null ? [deliveryGuide, expiryGuide] : [expiryGuide]);
    expect(card.findAll("dl, .status-badge, a, .notice")).toHaveLength(0);
    expect(wrapper.findAll("h1")).toHaveLength(1);
    if (state === "SUBMITTED") {
      expect(wrapper.find('[data-test="step-rail"] a[href$="/questionnaire"]').exists()).toBe(false);  // 합성 링크의 상태만 제출됨이고 원답은 없다.
      expect(api.consultationRequests().filter(item => item.method === "POST" && item.path.endsWith("/questionnaire-links"))).toHaveLength(0);
    }
  });
  it.each(["IN_VISIT", "ANALYSIS_REVIEW", "FINALIZED"] as const)("%s 단계에서 접수를 다시 열면 제출한 주소와 안내가 남고 버튼은 비활성이다", async status => {
    const first = await openApp(intake);
    await button(first.wrapper, "질문지 링크 발급")!.trigger("click"); await flushPromises();
    const original = first.wrapper.get<HTMLInputElement>("#issued-link-url").element.value;
    const extra = first.api.state.consultationExtras.get(ids.c101)!;
    const link = extra.links[0]!;
    link.submittedAt = link.issuedAt;
    const tokenPath = `/consultations/${ids.c101}/questionnaire-links/${link.id}/token`;
    const { wrapper, api } = await openApp(intake, {}, fake => {
      fake.find(ids.a1)!.consultations.find(round => round.id === ids.c101)!.status = status;
      fake.state.consultationExtras.set(ids.c101, extra);
      fake.failNext("GET", tokenPath, { status: 200, data: { token: first.api.state.tokens[0] } });
    });
    const card = wrapper.get(".link-card");
    expect(card.text()).toContain(expiryGuide);
    const field = card.get<HTMLInputElement>("#issued-link-url").element;
    expect(field.value === original).toBe(true);
    expect(field.disabled).toBe(true);
    expect(button(wrapper, "질문지 링크 발급")?.element.disabled).toBe(true);
    expect(button(wrapper, "복사")?.element.disabled).toBe(true);
    expect(api.consultationRequests().some(request => request.method === "POST" && request.path.endsWith("/questionnaire-links"))).toBe(false);
  });

  it("같은 탭에서 상담을 다시 열면 이 상담의 유효한 링크를 다시 표시한다", async () => {
    const { wrapper, router, api } = await openApp(intake);
    await button(wrapper, "질문지 링크 발급")!.trigger("click"); await flushPromises();
    const url = wrapper.get<HTMLInputElement>("#issued-link-url").element.value;
    await router.push(`/consultations/${ids.c102}/intake`); await flushPromises();
    expect(wrapper.find("#issued-link-url").exists()).toBe(false);
    await router.push(intake); await flushPromises();
    expect(wrapper.get<HTMLInputElement>("#issued-link-url").element.value === url).toBe(true);
    const card = wrapper.get(".link-card");
    expect(card.get("button").element.disabled).toBe(true);
    expect(api.consultationRequests().filter(item => item.method === "POST" && item.path.endsWith("/questionnaire-links"))).toHaveLength(1);
    const link = api.state.consultationExtras.get(ids.c101)!.links[0]!;
    link.revokedAt = link.issuedAt;
    link.revokeReason = "REVOKED_BY_STAFF";
    await router.push("/consultations"); await flushPromises(); await router.push(intake); await flushPromises();
    expect(wrapper.find("#issued-link-url").exists()).toBe(false);
    expect(button(wrapper, "질문지 링크 발급")?.element.disabled).toBe(false);
  });
  it("로그아웃 후 같은 계정으로 로그인해도 이전 링크 원문은 남지 않는다", async () => {
    const { wrapper, router, pinia } = await openApp(intake);
    await button(wrapper, "질문지 링크 발급")!.trigger("click"); await flushPromises();
    expect(wrapper.find("#issued-link-url").exists()).toBe(true);
    await router.push("/logout"); await flushPromises();
    const session = useSessionStore(pinia);
    expect(await session.login(syntheticMe().user.loginId, "synthetic-pass-1")).toEqual({ ok: true });
    await router.push(intake); await flushPromises();
    expect(wrapper.find("#issued-link-url").exists()).toBe(false);
    expect(button(wrapper, "질문지 링크 발급")?.element.disabled).toBe(true);
  });
  it.each(["ADMIN", "PRACTITIONER"] as const)("담당 변경 카드는 서버 canReassign을 따라 별도로 표시한다(%s)", async role => {
    const { wrapper } = await openApp(intake, { role });
    const card = wrapper.find('section[aria-labelledby="intake-assignee-title"]');
    expect(card.exists()).toBe(role === "ADMIN");
    if (role === "ADMIN") {
      expect(card.find("#intake-reassign").exists()).toBe(true);
      expect(card.element.closest(".link-card")).toBeNull();
    }
  });
  it("공통 work 조회가 실패해도 접수 상세의 권한으로 링크를 발급하고 공통 정보를 회복한다", async () => {
    const { wrapper, api } = await openApp(intake, {}, fake => fake.failNext("GET", `/consultations/${ids.c101}/work`, { status: 503, code: "INTERNAL_ERROR" }));
    expect(wrapper.text()).toContain("공통 상담 정보를 확인하지 못했습니다");
    expect(wrapper.find(".link-card .status-badge").exists()).toBe(false);
    await button(wrapper, "질문지 링크 발급")!.trigger("click"); await flushPromises();
    expect(api.consultationRequests().filter(item => item.method === "POST" && item.path.endsWith("/questionnaire-links"))).toHaveLength(1);
    expect(wrapper.get('[data-test="step-rail"] a[href$="/intake"] small').text()).toBe("발급됨");
    expect(wrapper.text()).not.toContain("공통 상담 정보를 확인하지 못했습니다");
  });
  it.each([false, true])("발급·재발급 뒤 제출 조회가 일시 실패해도 화면을 다시 열지 않고 네 단계가 열린다 · 재발급 %s", async reissue => {
    const path = `/consultations/${ids.c101}/work`;
    const { wrapper, api } = await openApp(intake, {}, fake => {
      if (!reissue) return;
      fake.state.consultationExtras.set(ids.c101, { version: 1, updatedAt: new Date(fakeApiEpoch).toISOString(), requestKey: null, initialPractitionerId: null, links: [{
        id: "00000000-0000-4000-8000-0000000d0001", issuedAt: new Date(fakeApiEpoch - hours(100)).toISOString(),
        expiresAt: new Date(fakeApiEpoch - hours(1)).toISOString(), revokedAt: null, revokeReason: null, submittedAt: null,
        issuedById: syntheticMe().user.id,
      }] });
    });
    const rail = wrapper.get('[data-test="step-rail"]');
    expect(rail.findAll("a")).toHaveLength(1);
    await button(wrapper, "질문지 링크 발급")!.trigger("click"); await flushPromises();
    expect(api.consultationRequests().filter(request => request.path === path)).toHaveLength(2);
    expect(rail.findAll("a")).toHaveLength(1);
    api.failNext("GET", path, { status: 503, code: "INTERNAL_ERROR" });
    window.dispatchEvent(new Event("focus")); await flushPromises();
    expect(rail.findAll("a")).toHaveLength(1);
    expect(wrapper.find('[data-test="stale-work"]').exists()).toBe(true);
    const submitted = workFixture();
    submitted.consultation.id = ids.c101;
    api.failNext("GET", path, { status: 200, data: submitted });
    document.dispatchEvent(new Event("visibilitychange")); await flushPromises();
    expect(rail.findAll("a")).toHaveLength(5);
    expect(wrapper.find('[data-test="stale-work"]').exists()).toBe(false);
  });
  it.each([503, 403, 404])("접수의 첫 제출 조회가 %s이면 일시 오류만 포커스 복귀 때 자동 재시도한다", async status => {
    const path = `/consultations/${ids.c101}/work`;
    const { wrapper, api } = await openApp(intake, {}, fake => fake.failNext("GET", path, {
      status, code: status === 403 ? "FORBIDDEN" : status === 404 ? "NOT_FOUND" : "INTERNAL_ERROR",
    }));
    const rail = wrapper.get('[data-test="step-rail"]');
    expect(rail.findAll("a")).toHaveLength(1);
    const submitted = workFixture();
    submitted.consultation.id = ids.c101;
    api.failNext("GET", path, { status: 200, data: submitted });
    window.dispatchEvent(new Event("focus")); await flushPromises();
    expect(rail.findAll("a")).toHaveLength(status === 503 ? 5 : 1);
    expect(api.consultationRequests().filter(request => request.path === path)).toHaveLength(status === 503 ? 2 : 1);
  });
  it("처음 work 조회가 지연되어도 접수를 렌더하며 변경 후 재조회를 버리지 않는다", async () => {
    const path = `/consultations/${ids.c101}/work`;
    const { wrapper, api } = await openApp(intake, {}, fake => fake.holdNext("GET", path));
    expect(wrapper.get('[data-test="step-rail"]').findAll("small").map(item => item.text())).toEqual(Array(5).fill("확인 중"));
    expect(button(wrapper, "질문지 링크 발급")).toBeDefined();
    await button(wrapper, "질문지 링크 발급")!.trigger("click"); await flushPromises();
    api.release("GET", path); await flushPromises();
    expect(api.consultationRequests().filter(item => item.path === path)).toHaveLength(2);
    expect(wrapper.get('[data-test="step-rail"] a[href$="/intake"] small').text()).toBe("발급됨");
  });
  it("접수의 첫 공통 조회는 확인 중, 실패 후는 확인 불가이고 재시도로 회복한다", async () => {
    const path = `/consultations/${ids.c101}/work`;
    const { wrapper, api } = await openApp(intake, {}, fake => {
      fake.holdNext("GET", path); fake.failNext("GET", path, { status: 503, code: "INTERNAL_ERROR" });
    });
    const statuses = () => wrapper.get('[data-test="step-rail"]').findAll("small").map(item => item.text());
    expect(statuses()).toEqual(Array(5).fill("확인 중"));
    api.release("GET", path); await flushPromises();
    expect(statuses()).toEqual(Array(5).fill("확인 불가"));
    await button(wrapper, "공통 정보 다시 불러오기")!.trigger("click"); await flushPromises();
    expect(statuses().slice(0, 3)).toEqual(["발급 필요", "제출 대기", "제출 대기"]);
    expect(button(wrapper, "질문지 링크 발급")).toBeDefined();
  });
  it("work가 실패해도 접수 상세의 조회 전용 권한을 넓히지 않는다", async () => {
    const { wrapper } = await openApp(intake, { me: leeMe() }, fake => fake.failNext("GET", `/consultations/${ids.c101}/work`, { status: 503, code: "INTERNAL_ERROR" }));
    expect(wrapper.text()).toContain("조회 전용");
    expect(button(wrapper, "질문지 링크 발급")).toBeUndefined();
    expect(wrapper.find("#intake-reassign").exists()).toBe(false);
  });
  // 가짜 API와 화면 시각을 고정해 실행 날짜와 관계없이 만료를 검증합니다.
  beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"], now: fakeApiEpoch }); });
  afterEach(() => { vi.useRealTimers(); });
  const hours = (n: number) => n * 3600_000;
  const stubClipboard = () => {
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    return writeText;
  };

  it("issues a link once, shows the full link only in memory for copying, and moves the stage to questionnaire", async () => {
    const writeText = stubClipboard();
    const { wrapper, api, router } = await openApp(intake);
    const linkCard = wrapper.get(".link-card");
    expect(wrapper.find("#intake-summary-title").exists()).toBe(false);
    expect(linkCard.get("h2").text()).toBe("사전 질문지 생성");
    const guides = linkCard.findAll("p");
    expect(guides.map(item => item.text())).toEqual([deliveryGuide, expiryGuide]);
    expect(guides[1]?.element.nextElementSibling?.querySelector("button")?.textContent).toBe("질문지 링크 발급");
    const issueButton = button(wrapper, "질문지 링크 발급")!;
    expect(issueButton.element.disabled).toBe(false);
    await button(wrapper, "질문지 링크 발급")!.trigger("click");
    await flushPromises();
    const issue = api.consultationRequests().find((item) => item.path === `/consultations/${ids.c101}/questionnaire-links`)!;
    expect(issue.body).toEqual({ expectedOpenLinkId: null });
    const token = api.state.tokens[0];
    const url = (wrapper.get("#issued-link-url").element as HTMLInputElement).value;
    expect(url).toBe(`${window.location.origin}/q#${token}`);
    expect(linkCard.find(".status-badge").exists()).toBe(false);
    const row = linkCard.get(".issued-link-row");
    expect(issueButton.element.disabled).toBe(true);
    expect(issueButton.element.parentElement?.nextElementSibling).toBe(row.element.parentElement);
    await issueButton.trigger("click");
    expect(api.consultationRequests().filter(item => item.method === "POST" && item.path.endsWith("/questionnaire-links"))).toHaveLength(1);
    expect(row.get("input").attributes("aria-label")).toBe("사전 질문지 링크");
    expect(row.get("button").text()).toBe("복사");
    expect(linkCard.findAll("p").map(item => item.text())).toEqual([expiryGuide]);
    expect(wrapper.get('[data-test="step-rail"] a[href$="/intake"] small').text()).toBe("발급됨");
    await button(wrapper, "복사")!.trigger("click");
    await flushPromises();
    expect(writeText).toHaveBeenCalledWith(url);
    expect(linkCard.get(".sr-only[role=status]").text()).toBe("복사했습니다.");
    // 원문은 주소·브라우저 저장소에 남기지 않습니다.
    expect(router.currentRoute.value.fullPath).toBe(intake);
    expect(JSON.stringify({ ...window.localStorage })).not.toContain(token);
    expect(JSON.stringify({ ...window.sessionStorage })).not.toContain(token);
    // 같은 탭에서 다른 화면을 열었다 돌아와도 다시 복사할 수 있습니다.
    await router.push("/consultations");
    await flushPromises();
    await router.push(intake);
    await flushPromises();
    expect(wrapper.get<HTMLInputElement>("#issued-link-url").element.value === url).toBe(true);
    await button(wrapper, "복사")!.trigger("click"); await flushPromises();
    expect(writeText).toHaveBeenCalledTimes(2);
  });

  it("새 화면 세션에서도 유효한 링크를 서버에서 다시 받아 복사한다", async () => {
    const writeText = stubClipboard();
    const first = await openApp(intake);
    await button(first.wrapper, "질문지 링크 발급")!.trigger("click"); await flushPromises();
    const token = first.api.state.tokens[0];
    const extra = first.api.state.consultationExtras.get(ids.c101)!;
    const tokenPath = `/consultations/${ids.c101}/questionnaire-links/${extra.links[0].id}/token`;
    const reopened = await openApp(intake, {}, fake => {
      fake.state.patients = first.api.state.patients;
      fake.state.consultationExtras.set(ids.c101, extra);
      fake.failNext("GET", tokenPath, { status: 200, data: { token } });
    });
    expect(button(reopened.wrapper, "질문지 링크 발급")?.element.disabled).toBe(true);
    await button(reopened.wrapper, "복사")!.trigger("click"); await flushPromises();
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/q#${token}`);
    expect(reopened.api.consultationRequests().filter(item => item.method === "POST" && item.path.endsWith("/questionnaire-links"))).toHaveLength(0);
    expect(JSON.stringify({ ...window.sessionStorage, ...window.localStorage })).not.toContain(token);
  });

  it("화면을 열어 둔 채 만료되면 같은 버튼을 활성화하고 새 링크를 발급한다", async () => {
    vi.useRealTimers();
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"], now: fakeApiEpoch });
    const { wrapper, api } = await openApp(intake);
    await button(wrapper, "질문지 링크 발급")!.trigger("click");
    await flushPromises();
    const issueButton = button(wrapper, "질문지 링크 발급")!;
    const firstLink = api.state.consultationExtras.get(ids.c101)!.links[0]!;
    await vi.advanceTimersByTimeAsync(Date.parse(firstLink.expiresAt) - Date.now() - 1);
    expect(issueButton.element.disabled).toBe(true);
    api.state.clock = Date.parse(firstLink.expiresAt);
    await vi.advanceTimersByTimeAsync(1);
    await flushPromises();
    expect(wrapper.get(".link-card").findAll("p").map(item => item.text())).toEqual([expiryGuide]);
    expect(wrapper.find("#issued-link-url").exists()).toBe(false);
    expect(button(wrapper, "질문지 링크 발급")?.element).toBe(issueButton.element);
    expect(issueButton.element.disabled).toBe(false);
    await issueButton.trigger("click");
    await flushPromises();
    expect(api.consultationRequests().filter(item => item.path.endsWith("/questionnaire-links")).at(-1)!.body).toEqual({ expectedOpenLinkId: firstLink.id });
    expect(wrapper.get(".issued-link-row button").text()).toBe("복사");
    expect(issueButton.element.disabled).toBe(true);
  });

  it("reloads and explains when another change came first, and when the issue result is unknown it never shows a stale link", async () => {
    const { wrapper, api } = await openApp(intake);
    api.failNext("POST", `/consultations/${ids.c101}/questionnaire-links`, { status: 409, code: "VERSION_CONFLICT" });
    await button(wrapper, "질문지 링크 발급")!.trigger("click");
    await flushPromises();
    expect(wrapper.text()).toContain("다른 사용자가 먼저 링크를 발급·폐기했거나");
    // 서버가 발급한 뒤 응답을 잃어도 원문이나 새 발급 버튼을 표시하지 않습니다.
    api.failNext("POST", `/consultations/${ids.c101}/questionnaire-links`, {
      status: 0, network: true,
      // 기준 시각에 발급되어 유효기간이 남아 있는 링크입니다.
      apply: () => { api.state.consultationExtras.get(ids.c101)!.links.push({ id: "00000000-0000-4000-8000-0000000d0001", issuedAt: new Date(fakeApiEpoch).toISOString(), expiresAt: new Date(fakeApiEpoch + hours(72)).toISOString(), revokedAt: null, revokeReason: null, submittedAt: null, issuedById: "00000000-0000-4000-8000-000000000011" }); },
    });
    await button(wrapper, "질문지 링크 발급")!.trigger("click");
    await flushPromises();
    expect(wrapper.text()).toContain("발급 결과를 확인하지 못했습니다");
    expect(wrapper.find(".link-card .status-badge").exists()).toBe(false);
    expect(wrapper.find("#issued-link-url").exists()).toBe(false);
    expect(button(wrapper, "질문지 링크 발급")?.element.disabled).toBe(true);
  });

  it("shows other practitioners' consultations read-only with the reason, and no link actions", async () => {
    const { wrapper } = await openApp(intake, { me: leeMe() });
    expect(wrapper.text()).toContain("조회 전용");
    expect(wrapper.find(".link-card").exists()).toBe(false);
    expect(button(wrapper, "질문지 링크 발급")).toBeUndefined();
    expect(wrapper.find("#intake-reassign").exists()).toBe(false);
  });

  it("lets an administrator reassign with the seen version, keeps an inactive assignee visible, and reloads on conflict", async () => {
    const staff = fakeStaff().map((item) => (item.id === "00000000-0000-4000-8000-000000000011" ? { ...item, status: "INACTIVE" as const } : item));
    const { wrapper, api } = await openApp(intake, { role: "ADMIN", staff });
    expect(wrapper.get("#intake-reassign").text()).toContain("시술자 김(사용 중지)");
    await chooseOption(wrapper.get("#intake-reassign"), "시술자 이");
    api.failNext("PATCH", `/consultations/${ids.c101}`, { status: 409, code: "VERSION_CONFLICT" });
    await wrapper.get("#intake-reassign").element.closest("form")!.dispatchEvent(new Event("submit"));
    await flushPromises();
    expect(wrapper.text()).toContain("다른 변경이 먼저 반영되었습니다");
    await chooseOption(wrapper.get("#intake-reassign"), "시술자 이");
    await wrapper.get("#intake-reassign").element.closest("form")!.dispatchEvent(new Event("submit"));
    await flushPromises();
    expect(api.consultationRequests().filter((item) => item.method === "PATCH").at(-1)!.body).toEqual({ version: 1, practitionerId: ids.lee });
    expect(wrapper.text()).toContain("담당자를 바꿨습니다");
    expect(wrapper.get("#intake-reassign").text()).toContain("시술자 이(현재)");
    expect(api.find(ids.a1)?.consultations.find(item => item.id === ids.c101)?.practitioner.displayName).toBe("시술자 이");
  });

  it("tells administrators when the assignee list fails, offers a retry, and separates a real empty list (review fix)", async () => {
    const { wrapper, api } = await openApp(intake, { role: "ADMIN" }, (fake) => fake.failNext("GET", "/consultation-assignees", { status: 0, network: true }));
    expect(wrapper.text()).toContain("담당자 목록을 불러오지 못했습니다");
    expect(wrapper.text()).not.toContain("지정할 수 있는 사용 중 시술자가 없습니다");
    expect(wrapper.get("#intake-reassign").text()).toContain("시술자 김");
    expect(wrapper.get("#intake-reassign").attributes("aria-disabled")).toBe("true");
    api.failNext("GET", "/consultation-assignees", { status: 503, code: "INTERNAL_ERROR" });
    await button(wrapper, "담당자 목록 다시 불러오기")!.trigger("click");
    await flushPromises();
    expect(wrapper.text()).toContain("담당자 목록을 불러오지 못했습니다");
    await button(wrapper, "담당자 목록 다시 불러오기")!.trigger("click");
    await flushPromises();
    expect(wrapper.text()).not.toContain("담당자 목록을 불러오지 못했습니다");
    const reassign = wrapper.get("#intake-reassign");
    expect((await openOptions(reassign)).findAll('[role="option"]').map((option) => option.text())).toEqual(["시술자 김(현재)", "시술자 이"]);
    await closeOptionList(reassign);
    expect(wrapper.get("#intake-reassign").attributes("aria-disabled")).toBe("false");
    const lonely = await openApp(intake, { role: "ADMIN", staff: fakeStaff().filter((item) => item.id !== ids.lee) });
    expect(lonely.wrapper.text()).toContain("현재 담당자 외에 지정할 수 있는 사용 중 시술자가 없습니다");
    expect(lonely.wrapper.text()).not.toContain("담당자 목록을 불러오지 못했습니다");
  });

  it("loads the assignee list after the consultation itself recovers from a failed first load (review fix)", async () => {
    const { wrapper, api } = await openApp(intake, { role: "ADMIN" }, (fake) => fake.failNext("GET", `/consultations/${ids.c101}`, { status: 0, network: true }));
    // 접수 본문 자체의 실패/복구. 공통 work 조회 성공이 접수 상세의 실패를 숨기지 않습니다(F2).
    expect(wrapper.get('[data-test="step-body"]').text()).toContain("상담 정보를 불러오지 못했습니다");
    expect(wrapper.find('[data-test="context-bar"]').exists()).toBe(true);
    expect(api.consultationRequests().some((item) => item.path === "/consultation-assignees")).toBe(false);
    await button(wrapper, "다시 시도")!.trigger("click");
    await flushPromises();
    expect(api.consultationRequests().filter((item) => item.path === "/consultation-assignees")).toHaveLength(1);
    const reassign = wrapper.get("#intake-reassign");
    expect((await openOptions(reassign)).findAll('[role="option"]').map((option) => option.text())).toEqual(["시술자 김(현재)", "시술자 이"]);
    await closeOptionList(reassign);
  });

  it("ignores a late assignee response after leaving for another consultation, and does not ask practitioners for the list", async () => {
    const { wrapper, api, router } = await openApp(intake, { role: "ADMIN" }, (fake) => fake.holdNext("GET", "/consultation-assignees"));
    await router.push(`/consultations/${ids.c102}/intake`);
    await flushPromises();
    api.release("GET", "/consultation-assignees");
    await flushPromises();
    expect(wrapper.get('[data-test="context-bar"] h1').text()).toBe("합성 환자 나");
    expect(wrapper.findAll('[data-test="context-bar"] dd').at(-1)?.text()).toBe("2회");
    expect(wrapper.text()).not.toContain("담당자 목록을 불러오지 못했습니다");
    const practitioner = await openApp(intake);
    expect(practitioner.api.consultationRequests().some((item) => item.path === "/consultation-assignees")).toBe(false);
    expect(practitioner.wrapper.find("#intake-reassign").exists()).toBe(false);
  });

  it("발급 가능 단계에서 제출된 링크가 만료되면 다시 발급할 수 있다", async () => {
    const later = await openApp(`/consultations/00000000-0000-4000-8000-000000000104/intake`);
    expect(later.wrapper.find(".link-card").exists()).toBe(true);
    expect(button(later.wrapper, "질문지 링크 발급")?.element.disabled).toBe(true);
    const { wrapper, api } = await openApp(intake);
    await button(wrapper, "질문지 링크 발급")!.trigger("click");
    await flushPromises();
    // 서버 시각을 만료 시각까지 옮겨 이전에 답변을 제출한 링크도 재발급할 수 있는지 확인합니다.
    const fresh = await openApp(intake, {}, (fake) => {
      fake.state.consultationExtras.set(ids.c101, api.state.consultationExtras.get(ids.c101)!);
      fake.state.patients = api.state.patients;
      const link = fake.state.consultationExtras.get(ids.c101)!.links[0]!;
      link.submittedAt = link.issuedAt;
      fake.state.clock = Date.parse(link.expiresAt);
      vi.setSystemTime(fake.state.clock);
    });
    expect(button(fresh.wrapper, "질문지 링크 발급")?.element.disabled).toBe(false);
    await button(fresh.wrapper, "질문지 링크 발급")!.trigger("click"); await flushPromises();
    const reissued = fresh.api.consultationRequests().find(item => item.method === "POST" && item.path.endsWith("/questionnaire-links"));
    expect(reissued?.body).toEqual({ expectedOpenLinkId: null });
    expect(fresh.wrapper.get(".issued-link-row button").text()).toBe("복사");
  });

  it("브라우저 시각이 만료 시각을 지나도 서버가 활성으로 판단하면 발급을 막는다", async () => {
    const { wrapper, api, router } = await openApp(intake);
    await button(wrapper, "질문지 링크 발급")!.trigger("click");
    await flushPromises();
    const expiresAt = Date.parse(api.state.consultationExtras.get(ids.c101)!.links[0].expiresAt);
    expect(expiresAt - Date.now()).toBeGreaterThan(hours(71));
    vi.setSystemTime(expiresAt + 60_000);
    await router.push("/consultations");
    await flushPromises();
    await router.push(intake);
    await flushPromises();
    expect(button(wrapper, "질문지 링크 발급")?.element.disabled).toBe(true);
  });

  it("shows a not-found state for unknown consultations and leaves for login when the account is disabled", async () => {
    const missing = await openApp("/consultations/00000000-0000-4000-8000-0000000000ee/intake");
    expect(missing.wrapper.get("h1").text()).toBe("상담을 찾을 수 없습니다");
    const { wrapper, api, router } = await openApp(intake);
    api.failNext("POST", `/consultations/${ids.c101}/questionnaire-links`, { status: 403, code: "ACCOUNT_DISABLED" });
    await button(wrapper, "질문지 링크 발급")!.trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.path).toBe("/login");
  });
});

describe("환자 질문지 링크(T07 연결 전)", () => {
  it("runs with the real clock after the fixed-time block (the Date override does not leak)", () => {
    expect(vi.isFakeTimers()).toBe(false);
    expect(Math.abs(Date.now() - (performance.timeOrigin + performance.now()))).toBeLessThan(5_000);
  });

  // T07부터 발급 링크(/q#<토큰>)는 공개 질문지 작성 화면이 처리합니다(components/questionnaire/PublicQuestionnaire.test.ts).
  // 토큰을 경로에 넣은 주소(/q/<문자열>)는 지원하지 않는 링크로 안내하고 서버에 보내지 않습니다.
  it("shows an unsupported-link notice for tokens in the path without calling the server, while preview names keep the static preview", async () => {
    for (const path of ["/q/SyntheticToken00000000000000000000000000001", "/q/SyntheticToken00000000000000000000000000001/complete"]) {
      const { wrapper, api } = await openApp(path);
      expect(wrapper.text()).toContain("링크를 확인할 수 없습니다");
      expect(wrapper.text()).toContain("아무것도 저장되지 않습니다");
      expect(api.state.requests.some((item) => item.path.startsWith("/public"))).toBe(false);
      expect(button(wrapper, "제출하기")).toBeUndefined();
      expect(button(wrapper, "다음")).toBeUndefined();
      expect(wrapper.text()).not.toContain("SyntheticToken");
    }
    const preview = await openApp("/q/preview-active");
    expect(preview.wrapper.text()).toContain("고객 질문지 시안 · 합성 데이터");
    expect(button(preview.wrapper, "다음")).toBeDefined();
  });
});
