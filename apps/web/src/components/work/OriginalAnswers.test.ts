import { createPinia, setActivePinia } from "pinia";
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { createMemoryHistory, createRouter } from "vue-router";
import PrimeVue from "primevue/config";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ConsultationSubmission, VisitRecord } from "@outfoot/contracts";
import { currentQuestionnaire, validateAnswers } from "@outfoot/questionnaire-definitions";
import OriginalAnswers from "./OriginalAnswers.vue";
import { workFixture, workId, workTime } from "../../test/workFixtures";
import { signInForTest, syntheticMe } from "../../test/session";
import { appRoot, chooseOption } from "../../test/dom";
import { assessMedia, listMedia } from "../../services/media";
import { syntheticMediaAsset, syntheticMediaList } from "../media/mediaTest";

// 실제 원답/파일 컴포넌트와 공유 질문 정의를 쓰고, 파일 조회 서비스만 대역으로 둡니다.
vi.mock("../../services/media", async original => ({ ...await original<typeof import("../../services/media")>(), listMedia: vi.fn(), assessMedia: vi.fn() }));
const mounted: VueWrapper[] = [];
const photoIds = ["00000000-0000-4000-8000-000000000901", "00000000-0000-4000-8000-000000000902"];
const base = `/consultations/${workId}`;
function submission(): ConsultationSubmission {
  return { ...workFixture().submission!, mediaIds: [...photoIds], answers: {
    C01: ["NAIL", "PAIN_INSOLE"], C02: "합성 원답 주호소", C03: "1~3개월", C04: 0,
    C05: ["출혈", "고름"], C06: ["없음"], C07: "아니오", C08: ["없음"], C09: ["항응고·항혈소판"], C10: "없음",
    C11: ["운동화"], C13: ["인솔 상담"],
    N01: ["L1"], N01_REP: "L1", N02: ["외관만"], N03: ["두꺼움"], N04: "변화 없음", N06: "아니오",
    N07: "일자", N08: ["없음"], N09: "없음", N10: ["없음"], N13: "적당",
    P01: ["왼쪽 뒤꿈치"], P02: "왼쪽 뒤꿈치", P03: "서서히", P04: ["욱신"], P05: 0, P06: ["걷기"],
    P08: ["없음"], P09: ["없음"], P10: ["없음"], P13: ["없음"], P14: "없음", P15: "운동화",
  } };
}
function visit(): VisitRecord {
  return { completionState: "DRAFT", confirmedTypes: ["NAIL", "PAIN_INSOLE"], fields: {}, additionalAnswers: {}, confirmations: {}, version: 2,
    recordedAt: workTime, recordedBy: { id: syntheticMe().user.id, displayName: "합성 확인 시술자" } };
}
async function mountAnswers(original = submission(), stored: VisitRecord | null = null) {
  const pinia = createPinia(); setActivePinia(pinia); await signInForTest(pinia);
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/:pathMatch(.*)*", component: { template: "<div />" } }] });
  await router.push(`${base}/questionnaire`); await router.isReady();
  const wrapper = mount(OriginalAnswers, { props: { submission: original, visit: stored, base }, attachTo: appRoot(), global: { plugins: [pinia, router, PrimeVue] } });
  mounted.push(wrapper); await flushPromises(); return wrapper;
}
beforeEach(() => {
  vi.mocked(assessMedia).mockReset();
  vi.mocked(listMedia).mockReset().mockResolvedValue(syntheticMediaList([
    ...photoIds.map(id => syntheticMediaAsset({ id, mediaType: "NAIL_PHOTO", toeNumber: 1, source: "QUESTIONNAIRE" })),
    syntheticMediaAsset({ id: "00000000-0000-4000-8000-000000000903", source: "STAFF" }),
  ]));
});
afterEach(() => { mounted.splice(0).forEach(wrapper => wrapper.unmount()); document.body.innerHTML = ""; });

describe("사전답변 읽기 전용 재구성", () => {
  it("원답의 주의 후보만 모으고 방문에서 바뀐 값으로 후보를 추가하거나 없애지 않는다", async () => {
    const original = submission(); const stored = visit();
    expect(validateAnswers(currentQuestionnaire, original.answers).ok).toBe(true);
    stored.confirmations.C05 = { status: "CONFIRMED", value: ["없음"], reason: "합성 방문 정정", note: "별도 확인 메모" };
    stored.confirmations.C06 = { status: "CONFIRMED", value: ["색 변화"], reason: "합성 방문 추가 확인", note: "별도 메모" };
    const before = JSON.stringify({ original, stored });
    const wrapper = await mountAnswers(original, stored);
    expect(wrapper.find('[data-test="to-confirm"]').exists()).toBe(true);
    const top = wrapper.get('[data-test="to-confirm"]');
    expect(top.get("h3").text()).toBe("원답 기반 확인 후보 2 · 미확인 1"); expect(top.text()).toContain("진단이 아닙니다");
    expect(top.findAll("li")[0]!.text()).toContain("확인됨");
    expect(top.findAll("li")[1]!.text()).toContain("미확인");
    expect(top.text()).toContain("출혈, 고름"); expect(top.text()).not.toContain("색 변화");
    expect(wrapper.findAll('a[href*="#confirmation-"]').map(link => link.attributes("href"))).toEqual([`${base}/visit#confirmation-C05`, `${base}/visit#confirmation-C09`]);
    expect(wrapper.get('[data-field-id="C05"] .original-value').text()).toBe("출혈, 고름");
    expect(wrapper.get('[data-field-id="C05"] .confirmed-value').text()).toContain("방문 확인값: 없음");
    expect(JSON.stringify({ original, stored })).toBe(before);
  });
  it("저장된 확인 상태가 바뀌면 원답 후보를 유지하고 항목 상태와 미확인 수를 갱신한다", async () => {
    const original = submission(); const stored = visit();
    stored.confirmations.C05 = { status: "CONFIRMED", value: ["출혈", "고름"], reason: "", note: "합성 확인 메모" };
    stored.confirmations.C09 = { status: "UNCONFIRMED", reason: "", note: "확인 전 합성 메모" };
    const confirmed = { ...stored, confirmations: { ...stored.confirmations,
      C09: { status: "CONFIRMED" as const, value: ["항응고·항혈소판"], reason: "", note: "합성 확인 메모" },
    } };
    const before = JSON.stringify({ original, stored, confirmed });
    const wrapper = await mountAnswers(original, stored); const top = wrapper.get('[data-test="to-confirm"]');
    expect(top.get("h3").text()).toBe("원답 기반 확인 후보 2 · 미확인 1");
    expect(top.findAll("li")[0]!.text()).toContain("확인됨");
    expect(top.findAll("li")[1]!.text()).toContain("미확인");
    await wrapper.setProps({ visit: confirmed });
    expect(top.get("h3").text()).toBe("원답 기반 확인 후보 2 · 미확인 0");
    expect(top.findAll("li").every(item => item.text().includes("확인됨"))).toBe(true);
    await wrapper.setProps({ visit: null });
    expect(top.get("h3").text()).toBe("원답 기반 확인 후보 2 · 미확인 2");
    expect(top.findAll("li").every(item => item.text().includes("미확인"))).toBe(true);
    expect(top.findAll("a").map(link => link.attributes("href"))).toEqual([`${base}/visit#confirmation-C05`, `${base}/visit#confirmation-C09`]);
    expect(JSON.stringify({ original, stored, confirmed })).toBe(before);
  });
  it("보이는 칸만 묶음별로 접고 첫 묶음만 펼치며 코드와 버전은 보조 정보로 둔다", async () => {
    const wrapper = await mountAnswers(); const groups = wrapper.findAll<HTMLDetailsElement>("details.answer-group");
    // 이 합성 응답에서 상세 조건은 닫힘: 공통13, 발톱13(N05 제외·N01_REP 포함), 통증17(P12 세 칸).
    expect(groups.map(group => group.get("summary").text())).toEqual(["공통 답변 13", "발톱 답변 13", "통증·인솔 답변 17", "고객 첨부 사진 2"]);
    expect(groups.map(group => group.element.open)).toEqual([true, false, false, false]);
    expect(wrapper.get('[data-field-id="C04"] .original-value').text()).toBe("0");
    expect(wrapper.get('[data-field-id="C04"] dt .field-code').text()).toBe("C04");
    expect(wrapper.get('details[data-tech]').element.hasAttribute("open")).toBe(false);
    expect(wrapper.get('details[data-tech]').text()).toContain(currentQuestionnaire.version);
    expect(wrapper.text()).toContain("원답은 수정하지 않습니다");
    expect(groups.slice(0, 3).flatMap(group => group.findAll('input, textarea, [role="combobox"]'))).toHaveLength(0);
  });
  it("첨부 ID의 원본 변경은 막고 품질 기록만 별도로 연결한다", async () => {
    const wrapper = await mountAnswers();
    expect(wrapper.findAll("details.answer-group")).toHaveLength(4);
    const photos = wrapper.findAll("details.answer-group").at(-1)!;
    expect(photos.get("summary").text()).toBe("고객 첨부 사진 2");
    expect(listMedia).toHaveBeenCalledWith({ kind: "staff", consultationId: workId });
    expect(photos.findAll(".media-card")).toHaveLength(2);
    expect(photos.findAll("button").filter(button => button.text() === "사진 보기")).toHaveLength(2);
    expect(photos.findAll('[data-test="remove"], input[type="file"]')).toHaveLength(0);
    expect(photos.findAll('button').some(button => button.text() === '다른 파일로 교체')).toBe(false);
    expect(photos.findAll('button').filter(button => button.text() === '품질 확인 기록 저장')).toHaveLength(2);
  });
  it("원답에 후보가 없으면 확인 링크를 만들지 않고 정상 판정으로 바꾸지 않는다", async () => {
    const original = submission(); original.answers.C05 = ["없음"]; original.answers.C09 = ["없음"]; original.mediaIds = [];
    const wrapper = await mountAnswers(original);
    expect(wrapper.find('[data-test="to-confirm"]').exists()).toBe(true);
    expect(wrapper.get('[data-test="to-confirm"] h3').text()).toBe("원답 기반 확인 후보 0 · 미확인 0");
    expect(wrapper.findAll('a[href*="#confirmation-"]')).toHaveLength(0);
    expect(wrapper.text()).not.toContain("정상 판정");
    expect(wrapper.text()).toContain("질문지에 첨부한 사진이 없습니다"); expect(listMedia).not.toHaveBeenCalled();
  });
  it("미지원 정의는 원답을 현재 정의로 재해석하거나 후보 0으로 표시하지 않는다", async () => {
    const original = submission(); original.definitionVersion = "unsupported-synthetic";
    const wrapper = await mountAnswers(original);
    expect(wrapper.text()).toContain("이 질문지 버전을 표시할 수 없습니다");
    expect(wrapper.find('[data-test="to-confirm"]').exists()).toBe(false);
    expect(wrapper.find(".original-value").exists()).toBe(false); expect(listMedia).not.toHaveBeenCalled();
  });
  it("원답에는 없던 추가 유형과 정정 후 확인값도 별도 이력으로 보존한다", async () => {
    const original = submission(); original.answers = { ...workFixture().submission!.answers, C01: ["NAIL"] };
    const stored = visit(); stored.additionalAnswers = { P08: ["열감"] };
    stored.confirmations.C07 = { status: "CONFIRMED", value: "예", reason: "합성 방문 정정", note: "확인 메모" };
    stored.confirmations.C07_DETAIL = { status: "CONFIRMED", value: "합성 부위와 시기", reason: "정정 후 추가", note: "추가 메모", confirmedAt: workTime, confirmedBy: stored.recordedBy };
    const wrapper = await mountAnswers(original, stored);
    expect(wrapper.text()).toContain("저장된 추가 유형 방문 답변 · 원답과 별도 기록"); expect(wrapper.text()).toContain("열감");
    expect(wrapper.text()).toContain("정정 후 추가 확인 항목"); expect(wrapper.text()).toContain("합성 부위와 시기"); expect(wrapper.text()).toContain("합성 확인 시술자");
    expect(wrapper.find('[data-test="to-confirm"]').exists()).toBe(true);
    const top = wrapper.get('[data-test="to-confirm"]');
    expect(top.find('a[href$="#confirmation-P08"]').exists()).toBe(false);
    expect(top.find('a[href$="#confirmation-C07"]').exists()).toBe(false);
    expect(top.text()).not.toContain("합성 부위와 시기");
  });
});


it("②에서 제출 원본은 그대로 두고 허용된 품질 개정만 저장한다", async () => {
  const original = submission(); const before = JSON.stringify(original);
  const asset = syntheticMediaAsset({ id: photoIds[0], source: "QUESTIONNAIRE", mediaType: "NAIL_PHOTO" });
  const updated = { ...asset, assessment: { version: 1, quality: "USABLE" as const, reason: "합성 품질 확인", recordedAt: workTime } };
  vi.mocked(assessMedia).mockResolvedValue(updated);
  const wrapper = await mountAnswers(original);
  const card = wrapper.get(`[data-media-id="${asset.id}"]`);
  await chooseOption(card.get('[role="combobox"]'), '사용 가능');
  await card.get('textarea').setValue('합성 품질 확인');
  vi.mocked(listMedia).mockResolvedValue(syntheticMediaList([updated]));
  await card.findAll('button').find(button => button.text() === '품질 확인 기록 저장')!.trigger('click'); await flushPromises();
  expect(assessMedia).toHaveBeenCalledWith(asset.id, { version: 0, quality: 'USABLE', reason: '합성 품질 확인' });
  expect(card.text()).toContain('사용 가능'); expect(card.find('[data-test="remove"]').exists()).toBe(false);
  expect(wrapper.findAll('input[type="file"]')).toHaveLength(0);
  expect(JSON.stringify(original)).toBe(before); expect(wrapper.text()).toContain('원답은 수정하지 않습니다');
});
