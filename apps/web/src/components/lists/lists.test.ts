/* eslint-disable vue/one-component-per-file -- 공통 목록/필터를 실제 소비하는 테스트 호스트입니다. */
import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import { defineComponent, ref } from "vue";
import { createMemoryHistory, createRouter } from "vue-router";
import { appRoot, bodyFind, bodyGet } from "../../test/dom";
import { stubMatchMedia } from "../../test/media";
import FilterBar from "./FilterBar.vue";
import DataList from "./DataList.vue";

const mounted: Array<ReturnType<typeof mount>> = [];
afterEach(() => { mounted.splice(0).forEach(wrapper => wrapper.unmount()); document.body.innerHTML = ""; });
function openFilter(moreLayout: "responsive" | "inline" = "responsive") {
  const submit = vi.fn();
  const Host = defineComponent({
    components: { FilterBar },
    setup: () => ({ query: ref(""), chip: ref("ALL"), moreLayout, submit, chips: [{ value: "ALL", label: "전체" }, { value: "INTAKE", label: "접수" }] }),
    template: `<FilterBar v-model:query="query" v-model:chip="chip" :chips="chips" :more-count="2" :more-layout="moreLayout" @submit="submit">
      <template #more><label for="extra">담당자<select id="extra"><option>전체</option><option>내 담당</option></select></label></template>
    </FilterBar>`,
  });
  const wrapper = mount(Host, { attachTo: appRoot() }); mounted.push(wrapper);
  return { wrapper, submit };
}

describe("목록 공통 필터", () => {
  it("관리 화면은 검색 도움말·분류 제목을 지정하고 감사 화면은 자유 검색을 숨긴다", async () => {
    const wrapper = mount(FilterBar, { props: { query: "", label: "이름·로그인 아이디", help: "이름이나 아이디로 찾습니다.", chipLegend: "사용 상태", chips: [{ value: "ALL", label: "전체" }], moreLayout: "inline" } }); mounted.push(wrapper);
    expect(wrapper.text()).toContain("이름이나 아이디로 찾습니다."); expect(wrapper.text()).toContain("사용 상태");
    expect(wrapper.text()).not.toContain("전화번호는 전체");
    await wrapper.setProps({ showSearch: false }); expect(wrapper.find('input[type="search"]').exists()).toBe(false);
    await wrapper.setProps({ disabled: true }); expect(wrapper.get('fieldset').attributes('disabled')).toBeDefined();
  });
  it("검색은 제출할 때 보내고 상태 칩은 선택 즉시 현재 값으로 한 번 제출한다", async () => {
    stubMatchMedia(false);
    const { wrapper, submit } = openFilter();
    await wrapper.get('input[type="search"]').setValue("합성 환자");
    expect(submit).not.toHaveBeenCalled();
    await wrapper.get("form").trigger("submit");
    expect(submit).toHaveBeenLastCalledWith("search");
    await wrapper.get('input[value="INTAKE"]').setValue();
    expect(wrapper.vm.chip).toBe("INTAKE");
    expect(wrapper.vm.query).toBe("합성 환자");
    expect(submit).toHaveBeenCalledTimes(2);
    expect(submit).toHaveBeenLastCalledWith("chip");
    expect(wrapper.get("summary").text()).toBe("필터 더보기 (2)");
  });
  it("넓은 화면은 폼 안의 접힘 영역을 열고 패널을 만들지 않는다", async () => {
    stubMatchMedia(false);
    const { wrapper } = openFilter();
    await wrapper.get("summary").trigger("click"); await flushPromises();
    expect(wrapper.get<HTMLDetailsElement>("details").element.open).toBe(true);
    expect(wrapper.find("form details #extra").exists()).toBe(true);
    expect(bodyFind('[role="dialog"]')).toBeNull();
  });
  it("좁은 화면도 inline이면 접힘 영역을 열며 Teleport 패널을 만들지 않는다", async () => {
    stubMatchMedia(true);
    const { wrapper } = openFilter("inline");
    await wrapper.get("summary").trigger("click"); await flushPromises();
    expect(wrapper.get<HTMLDetailsElement>("details").element.open).toBe(true);
    expect(wrapper.find("form details #extra").exists()).toBe(true);
    expect(bodyFind('[role="dialog"]')).toBeNull();
    expect(document.querySelectorAll("#extra")).toHaveLength(1);
  });
  it("좁은 화면은 공통 아래 패널로 초점을 옮기고 Tab·Escape·초점 복귀를 보존한다", async () => {
    stubMatchMedia(true);
    const { wrapper } = openFilter();
    const opener = wrapper.get<HTMLElement>("summary"); opener.element.focus();
    await opener.trigger("click"); await flushPromises();
    const panel = bodyGet('[role="dialog"]');
    expect(panel.classes()).toContain("side-panel--bottom");
    expect(panel.element.closest("#modal-root")).not.toBeNull();
    expect(document.activeElement).toBe(panel.element);
    expect(appRoot().hasAttribute("inert")).toBe(true);
    expect(wrapper.get<HTMLDetailsElement>("details").element.open).toBe(false);
    expect(document.querySelectorAll("#extra")).toHaveLength(1);
    (bodyGet("#extra").element as HTMLElement).focus();
    await panel.trigger("keydown", { key: "Tab" });
    expect(document.activeElement?.textContent).toBe("닫기");
    await panel.trigger("keydown", { key: "Escape" }); await flushPromises();
    expect(bodyFind('[role="dialog"]')).toBeNull();
    expect(appRoot().hasAttribute("inert")).toBe(false);
    expect(document.activeElement).toBe(opener.element);
  });
  it("폭 전환과 열린 채 제거 시 모달·inert를 남기지 않는다", async () => {
    const media = stubMatchMedia(true);
    const { wrapper } = openFilter();
    const opener = wrapper.get<HTMLElement>("summary"); opener.element.focus();
    await opener.trigger("click"); await flushPromises();
    media.set(false); await flushPromises();
    expect(bodyFind('[role="dialog"]')).toBeNull();
    expect(appRoot().hasAttribute("inert")).toBe(false);
    expect(document.activeElement).toBe(opener.element);
    expect(wrapper.find("form details #extra").exists()).toBe(true);
    media.set(true); await flushPromises();
    await opener.trigger("click"); await flushPromises();
    wrapper.unmount(); mounted.splice(mounted.indexOf(wrapper), 1); await flushPromises();
    expect(bodyFind('[role="dialog"]')).toBeNull();
    expect(appRoot().hasAttribute("inert")).toBe(false);
  });
});

async function openList(cards = true) {
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/:pathMatch(.*)*", component: { template: "<p>도착</p>" } }] });
  await router.push("/"); await router.isReady();
  const Host = defineComponent({
    components: { DataList },
    setup: () => ({ cards, rows: [{ id: "1", name: "합성 환자 다", type: "발톱" }, { id: "2", name: "합성 환자 라", type: "통증" }], columns: [{ key: "name", label: "환자" }, { key: "type", label: "유형", class: "compact" }], rowTo: (row: { id: string }) => `/row/${row.id}`, nextAction: (row: { id: string }) => row.id === "1" ? { label: "다음: 방문상담", to: "/next/1" } : null }),
    template: `<DataList :rows="rows" :columns="columns" :row-to="rowTo" :next-action="nextAction" :cards="cards" label="합성 목록"><template #card="{ row }"><strong>{{ row.name }}</strong><span>{{ row.type }}</span></template></DataList>`,
  });
  const wrapper = mount(Host, { attachTo: appRoot(), global: { plugins: [router] } }); mounted.push(wrapper);
  return { wrapper, router };
}
describe("목록 공통 행과 카드", () => {
  it("선택적 첫 칸은 실제 버튼 또는 정적 내용이며 행 메뉴와 독립적이고 이동을 만들지 않는다", async () => {
    const action = vi.fn(), menu = vi.fn();
    const Host = defineComponent({ components: { DataList }, setup: () => ({ action, menu, rows: [{ id: "1", name: "합성 계정" }, { id: "2", name: "합성 삭제 기록" }], columns: [{ key: "name", label: "대상" }, { key: "actions", label: "행동" }] }),
      template: `<DataList :rows="rows" :columns="columns" :cards="false"><template #primary="{ row }"><button v-if="row.id==='1'" type="button" @click="action(row.id)">{{ row.name }}</button><span v-else>{{ row.name }}</span></template><template #cell-actions="{ row }"><button @click="menu(row.id)">메뉴</button></template></DataList>` });
    const wrapper = mount(Host); mounted.push(wrapper);
    expect(wrapper.findAll('tbody tr')).toHaveLength(2); expect(wrapper.find('a, tr[tabindex], tr[role="button"], .row-link').exists()).toBe(false);
    await wrapper.get('tbody tr button').trigger('click'); expect(action).toHaveBeenCalledExactlyOnceWith("1");
    await wrapper.findAll('tbody tr')[1].get('button').trigger('click'); expect(menu).toHaveBeenCalledExactlyOnceWith("2");
    expect(wrapper.findAll('tbody tr')[1].text()).toContain("합성 삭제 기록");
  });
  it.each(["tbody tr", "li.record-card"])("%s의 본문 링크와 다음 행동을 독립된 링크로 연다", async selector => {
    const { wrapper, router } = await openList();
    const row = wrapper.findAll(selector)[0];
    expect(row.findAll("a")).toHaveLength(2);
    expect(row.find("a a, a button").exists()).toBe(false);
    const link = row.get<HTMLAnchorElement>("a.row-link");
    link.element.focus(); expect(document.activeElement).toBe(link.element);
    expect(link.attributes("href")).toBe("/row/1");
    await link.trigger("click"); await flushPromises(); expect(router.currentRoute.value.path).toBe("/row/1");
    const next = row.get<HTMLAnchorElement>("a.next-action");
    next.element.focus(); expect(document.activeElement).toBe(next.element);
    await next.trigger("click"); await flushPromises(); expect(router.currentRoute.value.path).toBe("/next/1");
    expect(wrapper.findAll(selector)[1].find(".next-action").exists()).toBe(false);
    expect(row.find(".primary-link, .primary-button").exists()).toBe(false);
  });
  it("cards=false는 작은 화면에도 모든 열의 표를 유지하고 카드를 만들지 않는다", async () => {
    stubMatchMedia(true);
    const { wrapper } = await openList(false);
    expect(wrapper.find("ul.record-cards").exists()).toBe(false);
    expect(wrapper.find("div.table-scroll > table.data-table").exists()).toBe(true);
    expect(wrapper.find(".desktop-only, .mobile-only").exists()).toBe(false);
    expect(wrapper.findAll("tbody tr")[0].findAll("td")).toHaveLength(3);
    expect(wrapper.findAll("tbody tr")[0].text()).toContain("발톱");
  });
});
