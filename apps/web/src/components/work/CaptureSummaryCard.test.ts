import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { createMemoryHistory, createRouter } from "vue-router";
import { afterEach, expect, it } from "vitest";
import type { WorkStepSummary } from "@outfoot/contracts";
import CaptureSummaryCard from "./CaptureSummaryCard.vue";
import { stubMatchMedia } from "../../test/media";
const mounted: VueWrapper[] = [];
afterEach(() => { mounted.splice(0).forEach(wrapper => wrapper.unmount()); });
async function open(capture: WorkStepSummary["capture"], loading = false) {
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/:pathMatch(.*)*", component: { template: "<div />" } }] });
  await router.push("/consultations/synthetic/visit");
  const wrapper = mount(CaptureSummaryCard, { props: { capture, loading, mediaPath: "/consultations/synthetic/media" }, global: { plugins: [router] } }); mounted.push(wrapper); return wrapper;
}
it.each([
  ["FILE", "FILE", "왼쪽 등록됨 · 오른쪽 등록됨"], ["FILE", "NOT_PROVIDED", "왼쪽 등록됨 · 오른쪽 미등록"], ["FILE", "CAPTURE_UNAVAILABLE", "왼쪽 등록됨 · 오른쪽 촬영 불가"],
  ["NOT_PROVIDED", "FILE", "왼쪽 미등록 · 오른쪽 등록됨"], ["NOT_PROVIDED", "NOT_PROVIDED", "왼쪽 미등록 · 오른쪽 미등록"], ["NOT_PROVIDED", "CAPTURE_UNAVAILABLE", "왼쪽 미등록 · 오른쪽 촬영 불가"],
  ["CAPTURE_UNAVAILABLE", "FILE", "왼쪽 촬영 불가 · 오른쪽 등록됨"], ["CAPTURE_UNAVAILABLE", "NOT_PROVIDED", "왼쪽 촬영 불가 · 오른쪽 미등록"], ["CAPTURE_UNAVAILABLE", "CAPTURE_UNAVAILABLE", "왼쪽 촬영 불가 · 오른쪽 촬영 불가"],
] as const)("%s/%s 등록·미제공·촬영 불가를 구분한다", async (left,right,text) => {
  const wrapper = await open({ left, right, photoCount: 0, needsQualityCheck: 1 });
  expect(wrapper.text()).toContain(text); expect(wrapper.text()).toContain("품질 확인 필요 1");
  expect(wrapper.text()).not.toContain("사용 가능"); expect(wrapper.findAll("button")).toHaveLength(0);
  expect(wrapper.get("a").attributes("href")).toBe("/consultations/synthetic/media");
});
it("확인 중·실패·미등록을 분리하고 재조회 중 이전 성공값을 보여 주지 않는다", async () => {
  const wrapper = await open({ left: "FILE", right: "FILE", photoCount: 0, needsQualityCheck: 0 }, true);
  expect(wrapper.text()).toContain("촬영 상태 확인 중"); expect(wrapper.text()).not.toContain("등록됨");
  await wrapper.setProps({ capture: null, loading: false });
  expect(wrapper.text()).toContain("촬영 상태 확인 불가"); expect(wrapper.text()).not.toContain("미등록");
  await wrapper.setProps({ capture: { left: "NOT_PROVIDED", right: "NOT_PROVIDED", photoCount: 0, needsQualityCheck: 0 } });
  expect(wrapper.text()).toContain("왼쪽 미등록 · 오른쪽 미등록"); expect(wrapper.text()).not.toContain("확인 불가");
});
it("촬영 요약의 PC는 QR과 확인 링크, 터치는 촬영 링크 하나로 바뀐다", async () => {
  const query=stubMatchMedia(false); const wrapper=await open(null);
  await wrapper.setProps({ consultationId: '00000000-0000-4000-8000-000000000102' });
  expect(wrapper.findAll('button').some(b=>b.text()==='휴대폰으로 촬영 (QR)')).toBe(true);
  expect(wrapper.get('a').text()).toBe('사진·발도장 확인 →');
  query.set(true); await flushPromises();
  expect(wrapper.findAll('button').some(b=>b.text().includes('QR'))).toBe(false);
  expect(wrapper.findAll('a')).toHaveLength(1); expect(wrapper.get('a').text()).toBe('촬영 화면 열기 →');
});
