import { createPinia, setActivePinia } from "pinia";
import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import { createMemoryHistory } from "vue-router";
import ConsultationsPage from "./ConsultationsPage.vue";
import { createAppRouter } from "../router";
import { signInForTest } from "../test/session";

const mounted: Array<ReturnType<typeof mount>> = [];
afterEach(() => { mounted.forEach((wrapper) => wrapper.unmount()); mounted.length = 0; document.body.innerHTML = ""; });

async function open(component: Parameters<typeof mount>[0], path: string) {
  const pinia = createPinia();
  setActivePinia(pinia);
  await signInForTest(pinia);
  const router = createAppRouter(createMemoryHistory());
  await router.push(path);
  await router.isReady();
  const wrapper = mount(component, { attachTo: document.body, global: { plugins: [pinia, router] } });
  mounted.push(wrapper);
  return { wrapper, router };
}

const rowCount = (wrapper: ReturnType<typeof mount>) => wrapper.findAll("tbody tr").length;

describe("consultation list filters", () => {
  it("stores filters in the address and restores them when the list opens again", async () => {
    const { wrapper, router } = await open(ConsultationsPage, "/consultations");
    await wrapper.get(".filter-bar label:nth-child(3) select").setValue("시술자 이");
    await flushPromises();
    expect(router.currentRoute.value.query).toEqual({ owner: "시술자 이" });
    expect(rowCount(wrapper)).toBe(3);

    const reopened = await open(ConsultationsPage, router.currentRoute.value.fullPath);
    expect((reopened.wrapper.get(".filter-bar label:nth-child(3) select").element as HTMLSelectElement).value).toBe("시술자 이");
    expect(rowCount(reopened.wrapper)).toBe(3);
    expect(reopened.wrapper.get(".applied-filters").text()).toContain("담당자: 시술자 이");
  });

  it("shows my consultations and resets every condition at once", async () => {
    const { wrapper, router } = await open(ConsultationsPage, "/consultations?owner=MINE&safety=없음&q=합성");
    expect(wrapper.get(".applied-filters").text()).toContain("담당자: 내 담당 (시술자 김)");
    expect(wrapper.get("details.more-filters").attributes("open")).toBeDefined();
    expect(rowCount(wrapper)).toBe(1);
    await wrapper.get(".result-summary button").trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.query).toEqual({});
    expect(rowCount(wrapper)).toBe(8);
  });

  it("separates no matching results from having no records", async () => {
    const { wrapper } = await open(ConsultationsPage, "/consultations?q=없는환자");
    expect(wrapper.get(".empty-panel").text()).toContain("조건에 맞는 상담이 없습니다");
    const empty = await open(ConsultationsPage, "/consultations");
    await empty.wrapper.get("details.preview-tools select").setValue("EMPTY");
    expect(empty.wrapper.get(".empty-panel").text()).toContain("등록된 상담이 없는 상태 예시");
  });
});

// 환자 목록(T05부터 실제 API)의 검색어 기억·상세에서 돌아오기는 URL이 아니라 메모리 스토어를 쓰므로
// components/patients/PatientsPage.test.ts에서 가짜 환자 API로 확인합니다.
