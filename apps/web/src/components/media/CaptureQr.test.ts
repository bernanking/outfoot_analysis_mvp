import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { createMemoryHistory, createRouter } from "vue-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import SummaryPanel from "../workspace/SummaryPanel.vue";
import { workFixture } from "../../test/workFixtures";
import { appRoot, bodyButton, bodyFind, bodyGet } from "../../test/dom";
import { stubMatchMedia } from "../../test/media";

const { encode } = vi.hoisted(() => ({ encode: vi.fn<(text: string, options: { width: number; margin: number }) => Promise<string>>() }));
vi.mock("qrcode", () => ({ default: { toDataURL: encode } }));
const mounted: VueWrapper[] = [];
const id = "00000000-0000-4000-8000-000000000102";
const deferred = () => { let resolve!: (value: string) => void; const promise = new Promise<string>(yes => { resolve = yes; }); return { promise, resolve }; };
beforeEach(() => {
  vi.resetAllMocks(); stubMatchMedia(false);
  // QR 부호화만 대체하며 화면·패널·생성 수명은 실제 컴포넌트로 검사합니다.
  encode.mockImplementation(async text => `data:image/png;base64,${btoa(String(text))}`);
});
afterEach(() => { mounted.splice(0).forEach(w => w.unmount()); document.body.innerHTML = ""; });
async function openSummary() {
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/:pathMatch(.*)*", component: { template: "<div />" } }] });
  await router.push(`/consultations/${id}/visit`);
  const wrapper = mount(SummaryPanel, { attachTo: appRoot(), props: { work: workFixture(), capture: { left: "FILE", right: "NOT_PROVIDED", photoCount: 0, needsQualityCheck: 0 }, captureLoading: false }, global: { plugins: [router] } });
  mounted.push(wrapper); return wrapper;
}
function qrButton(wrapper: VueWrapper) { return wrapper.findAll('button').find(b => b.text() === '휴대폰으로 촬영 (QR)'); }
it("PC 요약에서 주소만 담은 QR과 로그인 안내를 열고 닫는다", async () => {
  const wrapper = await openSummary(); expect(qrButton(wrapper)).toBeDefined();
  await qrButton(wrapper)!.trigger('click'); await flushPromises();
  const url = `${window.location.origin}/capture/${id}`;
  const panel = bodyGet('[role="dialog"]');
  expect(panel.text()).toContain("QR만으로는 열리지 않고 로그인이 필요합니다");
  expect(panel.text()).toContain(url);
  expect(atob(panel.get('img').attributes('src')!.split(',')[1]!)).toBe(url);
  expect(encode).toHaveBeenCalledExactlyOnceWith(url, expect.objectContaining({ width: 240 }));
  await bodyButton('닫기').trigger('click'); await flushPromises();
  expect(bodyFind('[role="dialog"]')).toBeNull();
});
it("터치 요약은 QR 없이 ④ 링크와 좌우 등록 상태를 보여 준다", async () => {
  stubMatchMedia(true); const wrapper = await openSummary();
  expect(qrButton(wrapper)).toBeUndefined();
  expect(wrapper.text()).toContain('왼쪽 등록됨 · 오른쪽 미등록');
  const link = wrapper.findAll('a').find(a => a.text() === '사진·발도장으로 이동 →');
  expect(link?.attributes('href')).toBe(`/consultations/${id}/media`);
  expect(encode).not.toHaveBeenCalled();
  await wrapper.setProps({ capture: null }); expect(wrapper.text()).toContain('촬영 상태 확인 불가');
});
it("닫힌 QR의 늦은 생성 결과를 버리고 다음 열기에는 새 요청 결과만 표시한다", async () => {
  const first=deferred(), second=deferred(); encode.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
  const wrapper=await openSummary(); expect(qrButton(wrapper)).toBeDefined();
  await qrButton(wrapper)!.trigger('click'); await flushPromises();
  await bodyButton('닫기').trigger('click'); await flushPromises();
  await qrButton(wrapper)!.trigger('click'); await flushPromises();
  first.resolve('data:image/png;base64,old'); await flushPromises(); expect(bodyFind('[role="dialog"] img')).toBeNull();
  second.resolve('data:image/png;base64,new'); await flushPromises(); expect(bodyGet('[role="dialog"] img').attributes('src')).toBe('data:image/png;base64,new');
});
it("상담이 바뀌거나 터치로 전환되면 이전 QR과 늦은 응답을 남기지 않는다", async () => {
  const query=stubMatchMedia(false), pending=deferred(); encode.mockReturnValueOnce(pending.promise);
  const wrapper=await openSummary(); expect(qrButton(wrapper)).toBeDefined(); await qrButton(wrapper)!.trigger('click'); await flushPromises();
  const next=workFixture(); next.consultation.id='00000000-0000-4000-8000-000000000199';
  await wrapper.setProps({work:next}); pending.resolve('data:image/png;base64,old'); await flushPromises(); expect(bodyFind('[role="dialog"]')).toBeNull();
  await qrButton(wrapper)!.trigger('click'); await flushPromises(); expect(bodyGet('[role="dialog"]').text()).toContain('/capture/00000000-0000-4000-8000-000000000199');
  query.set(true); await flushPromises(); expect(bodyFind('[role="dialog"]')).toBeNull(); expect(qrButton(wrapper)).toBeUndefined();
});
it("QR 생성 실패는 원문 오류 없이 재시도할 수 있다", async () => {
  encode.mockRejectedValueOnce(new Error('private diagnostic'));
  const wrapper=await openSummary(); expect(qrButton(wrapper)).toBeDefined(); await qrButton(wrapper)!.trigger('click'); await flushPromises();
  expect(bodyGet('[role="dialog"]').text()).toContain('QR 코드를 만들지 못했습니다'); expect(bodyGet('[role="dialog"]').text()).not.toContain('private diagnostic');
  await bodyButton('QR 다시 만들기').trigger('click'); await flushPromises(); expect(bodyFind('[role="dialog"] img')).not.toBeNull();
});
