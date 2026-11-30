import { createPinia, setActivePinia } from "pinia";
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { createMemoryHistory, createRouter } from "vue-router";
import PrimeVue from "primevue/config";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ConsultationSubmission, VisitRecord } from "@outfoot/contracts";
import { currentQuestionnaire } from "@outfoot/questionnaire-definitions";
import OriginalAnswers from "./OriginalAnswers.vue";
import { workFixture, workId, workTime } from "../../test/workFixtures";
import { signInForTest, syntheticMe } from "../../test/session";
import { appRoot } from "../../test/dom";
import { fetchMediaBlob, listMedia } from "../../services/media";
import { syntheticMediaAsset, syntheticMediaList } from "../media/mediaTest";

// 실제 원답/파일 컴포넌트와 공유 질문 정의를 쓰고, 파일 조회 서비스만 대역으로 둡니다.
vi.mock("../../services/media", async original => ({ ...await original<typeof import("../../services/media")>(), listMedia: vi.fn(), fetchMediaBlob: vi.fn() }));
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
  vi.mocked(fetchMediaBlob).mockReset().mockResolvedValue(new Blob(["synthetic photo"], { type: "image/png" }));
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:synthetic-submission-photo");
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
  vi.mocked(listMedia).mockReset().mockResolvedValue(syntheticMediaList([
    ...photoIds.map(id => syntheticMediaAsset({ id, mediaType: "NAIL_PHOTO", toeNumber: 1, source: "QUESTIONNAIRE" })),
    syntheticMediaAsset({ id: "00000000-0000-4000-8000-000000000903", source: "STAFF" }),
  ]));
});
afterEach(() => { mounted.splice(0).forEach(wrapper => wrapper.unmount()); document.body.innerHTML = ""; vi.restoreAllMocks(); });

describe("사전답변 읽기 전용 재구성", () => {
  it("고객의 답변 확인과 같은 순서의 카드를 모두 펼쳐 원답을 읽기 전용으로 표시한다", async () => {
    const wrapper = await mountAnswers();
    const cards = wrapper.findAll(".review-section");
    expect(cards.map(card => card.get("h2").text())).toEqual([
      "상담 내용", "안전 확인", "생활과 목표", "발톱 상태", "발톱 통증과 관리",
      "발톱 주변과 신발", "불편 부위와 느낌", "생활 속 불편", "신발과 인솔",
    ]);
    expect(wrapper.find('[data-field-id="N05"]').exists()).toBe(false);
    expect(wrapper.get('[data-field-id="C04"] .original-value').text()).toBe("0");
    expect(wrapper.get('[data-field-id="N01_REP"]').classes()).toContain("review-sub");
    expect(wrapper.get('[data-field-id="N01_REP"] .original-value').text()).toBe("L1 · 왼쪽 엄지");
    expect(wrapper.get('details[data-tech]').element.hasAttribute("open")).toBe(false);
    expect(wrapper.get('details[data-tech]').text()).toContain(currentQuestionnaire.version);
    expect(wrapper.text()).toContain("원답은 수정하지 않습니다");
    expect(cards.flatMap(card => card.findAll('button, input, textarea, [role="combobox"]'))).toHaveLength(0);
  });
  it("첨부된 고객 사진의 이미지와 슬라이드 화살표만 표시한다", async () => {
    const original = submission();
    const before = JSON.stringify(original);
    const wrapper = await mountAnswers(original);
    const photos = wrapper.get('[aria-label="고객 첨부 사진"]');
    expect(photos.get("h2").text()).toBe("고객 첨부 사진");
    expect(photos.find("details").exists()).toBe(false);
    const access = { kind: "staff", consultationId: workId };
    expect(listMedia).toHaveBeenCalledWith(access);
    expect(photos.findAll("img").map(img => img.attributes("alt"))).toEqual(["고객 첨부 사진 1", "고객 첨부 사진 2"]);
    expect(vi.mocked(fetchMediaBlob).mock.calls.map(([scope, id]) => [scope, id])).toEqual(photoIds.map(id => [access, id]));
    expect(photos.findAll("button").map(button => button.attributes("aria-label"))).toEqual(["이전 사진", "다음 사진"]);
    expect(photos.findAll('input, textarea, [role="combobox"]')).toHaveLength(0);
    expect(photos.text()).not.toContain("사진 안내");
    expect(photos.text()).not.toContain("품질 확인");
    expect(JSON.stringify(original)).toBe(before);
  });
  it("원답에 후보가 없으면 확인 링크를 만들지 않고 정상 판정으로 바꾸지 않는다", async () => {
    const original = submission(); original.answers.C05 = ["없음"]; original.answers.C09 = ["없음"]; original.mediaIds = [];
    const wrapper = await mountAnswers(original);
    expect(wrapper.find('[data-test="to-confirm"]').exists()).toBe(false);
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
    expect(wrapper.find('[data-test="to-confirm"]').exists()).toBe(false);
  });
});
