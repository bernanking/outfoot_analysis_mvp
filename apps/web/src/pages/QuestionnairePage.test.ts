import PrimeVue from "primevue/config";
import { createPinia, setActivePinia } from "pinia";
import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory } from "vue-router";
import QuestionnairePage from "./QuestionnairePage.vue";
import { createAppRouter } from "../router";
import { chooseOption, dropdownTrigger } from "../test/dom";

const mounted: Array<ReturnType<typeof mount>> = [];
afterEach(() => { mounted.forEach((wrapper) => wrapper.unmount()); mounted.length = 0; document.body.innerHTML = ""; });

async function open(path = "/q/preview-active") {
  const pinia = createPinia();
  setActivePinia(pinia);
  const router = createAppRouter(createMemoryHistory());
  await router.push(path);
  await router.isReady();
  const wrapper = mount(QuestionnairePage, { attachTo: document.body, global: { plugins: [PrimeVue, pinia, router] } });
  mounted.push(wrapper);
  return wrapper;
}

async function next(wrapper: ReturnType<typeof mount>) {
  await wrapper.get("button.primary-button").trigger("click");
  await flushPromises();
}

it("시안도 선택 문항 표시와 N01 도움말 연결을 실제 질문지와 맞춘다", async () => {
  const wrapper = await open(); await chooseType(wrapper, "BOTH");
  const seen = new Set<string>();
  for (let i = 0; i < 20 && wrapper.findAll("button").some(button => button.text() === "다음"); i++) {
    for (const id of ["C09", "C12", "N11", "N12", "P11"]) {
      const field = wrapper.find(`[data-field-id="${id}"]`);
      if (field.exists()) { seen.add(id); expect(field.get("legend").text()).toContain("선택"); }
    }
    if (wrapper.find("#answer-N01").exists()) {
      const group = wrapper.get("#answer-N01");
      expect(group.attributes("aria-describedby") ?? "").toContain("answer-N01-help");
      expect(wrapper.get("#answer-N01-help").element.compareDocumentPosition(group.get("input").element) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    await next(wrapper);
  }
  expect([...seen].sort()).toEqual(["C09", "C12", "N11", "N12", "P11"]);
});

async function chooseType(wrapper: ReturnType<typeof mount>, type: string) {
  await wrapper.get(`[data-question-id="C01"] input[value="${type}"]`).setValue(true);
}

function question(wrapper: ReturnType<typeof mount>, id: string) {
  const match = wrapper.find(`.question-card[data-question-id="${id}"]`);
  expect(match.exists(), `${id} should be visible`).toBe(true);
  return match;
}

async function goTo(wrapper: ReturnType<typeof mount>, title: string) {
  for (let guard = 0; guard < 20 && wrapper.get("h1").text() !== title; guard += 1) await next(wrapper);
  expect(wrapper.get("h1").text()).toBe(title);
}

const common = ["상담 내용", "안전 확인", "생활과 목표"];
const nailSteps = ["발톱 상태", "발톱 통증과 관리", "발톱 주변과 신발"];
const painSteps = ["불편 부위와 느낌", "생활 속 불편", "신발과 인솔"];

describe("questionnaire preview", () => {
  it.each([
    ["NAIL", [...common, ...nailSteps, "상담 부위 사진", "답변 확인"]],
    ["PAIN_INSOLE", [...common, ...painSteps, "답변 확인"]],
    ["BOTH", [...common, ...nailSteps, ...painSteps, "상담 부위 사진", "답변 확인"]],
  ])("splits the %s questionnaire into short steps with common steps once", async (type, expected) => {
    const wrapper = await open();
    const headings = [wrapper.get("h1").text()];
    await chooseType(wrapper, type as string);
    expect(wrapper.get("progress").attributes("max")).toBe(String(expected.length));
    while (wrapper.get(".questionnaire-actions .primary-button").text() === "다음") {
      await next(wrapper);
      headings.push(wrapper.get("h1").text());
    }
    expect(headings).toEqual(expected);
    expect(headings.filter((heading) => heading === "안전 확인")).toHaveLength(1);
    expect(wrapper.get(".questionnaire-actions .primary-button").text()).toBe("제출하기");
  });

  it("does not show a total step count before the type is chosen", async () => {
    const wrapper = await open();
    expect(wrapper.get(".eyebrow").text()).toBe("1단계");
    expect(wrapper.find("progress").exists()).toBe(false);
    await chooseType(wrapper, "NAIL");
    expect(wrapper.get(".eyebrow").text()).toBe("1 / 8 단계");
    expect(wrapper.text()).toContain("질문 3단계가 이어집니다");
  });

  it("hides question codes and internal condition notes from patients", async () => {
    const wrapper = await open();
    await chooseType(wrapper, "BOTH");
    for (const title of ["상담 내용", "안전 확인", "발톱 상태", "불편 부위와 느낌", "신발과 인솔"]) {
      await goTo(wrapper, title);
      expect(wrapper.findAll(".question-card").length).toBeGreaterThan(0);
      expect(wrapper.text()).not.toMatch(/\b[CNP]\d{2}\b/);
      expect(wrapper.text()).not.toContain("확인하는 문항입니다");
      expect(wrapper.text()).not.toContain("확정 전");
    }
  });

  it("reveals N05 only after N02 pain is chosen", async () => {
    const wrapper = await open();
    await chooseType(wrapper, "NAIL");
    await goTo(wrapper, "발톱 상태");
    const n02 = question(wrapper, "N02");
    await n02.findAll("label").find((label) => label.text().includes("통증"))!.get("input").setValue(true);
    await next(wrapper);
    expect(wrapper.find('.question-card[data-question-id="N05"]').exists()).toBe(true);
    await wrapper.get(".questionnaire-actions .secondary-button").trigger("click");
    await flushPromises();
    await question(wrapper, "N02").findAll("label").find((label) => label.text().includes("통증"))!.get("input").setValue(false);
    await next(wrapper);
    expect(wrapper.find('.question-card[data-question-id="N05"]').exists()).toBe(false);
  });

  it("reveals P15 only after C13 insole goal and clears P02 when P01 changes", async () => {
    const wrapper = await open();
    await chooseType(wrapper, "PAIN_INSOLE");
    await goTo(wrapper, "생활과 목표");
    const c13 = question(wrapper, "C13");
    await c13.findAll("label").find((label) => label.text().includes("인솔 상담"))!.get("input").setValue(true);
    await next(wrapper);
    const p01 = question(wrapper, "P01");
    const left = p01.findAll("label").find((label) => label.text().includes("왼쪽 발가락"))!.get("input");
    await left.setValue(true);
    const representative = question(wrapper, "P02");
    await chooseOption(representative, "왼쪽 발가락");
    await left.setValue(false);
    expect(dropdownTrigger(representative).attributes("aria-disabled")).toBe("true");
    expect(dropdownTrigger(representative).text()).toBe("먼저 불편 부위를 선택하세요");
    await left.setValue(true);
    expect(dropdownTrigger(representative).text()).toBe("선택하세요");
    await goTo(wrapper, "신발과 인솔");
    expect(wrapper.find('.question-card[data-question-id="P15"]').exists()).toBe(true);
  });

  it("shows detail inputs only for related answers and uses radios for short choices", async () => {
    const wrapper = await open();
    await chooseType(wrapper, "NAIL");
    await next(wrapper);
    const c07 = question(wrapper, "C07");
    expect(c07.findAll('input[type="radio"]')).toHaveLength(3);
    expect(c07.text()).not.toContain("다친 시기와 부위");
    await c07.get('input[value="예"]').setValue(true);
    expect(question(wrapper, "C07").text()).toContain("다친 시기와 부위");
    await question(wrapper, "C07").get('input[value="아니오"]').setValue(true);
    expect(question(wrapper, "C07").text()).not.toContain("다친 시기와 부위");
  });

  it("reviews answers by step, edits a step, and returns to the review", async () => {
    const wrapper = await open();
    await chooseType(wrapper, "PAIN_INSOLE");
    await next(wrapper);
    await question(wrapper, "C05").findAll("label").find((label) => label.text().trim() === "없음")!.get("input").setValue(true);
    await goTo(wrapper, "답변 확인");
    const safety = wrapper.findAll(".review-section").find((section) => section.text().includes("안전 확인"))!;
    expect(safety.get('[data-question-id="C05"] dd').text()).toBe("없음");
    expect(wrapper.text()).toContain("아직 답하지 않은 필수 질문이 있습니다");
    await safety.get("button").trigger("click");
    await flushPromises();
    expect(wrapper.get("h1").text()).toBe("안전 확인");
    expect(document.activeElement).toBe(wrapper.get("h1").element);
    await wrapper.findAll(".questionnaire-actions button").find((button) => button.text() === "답변 확인으로")!.trigger("click");
    await flushPromises();
    expect(wrapper.get("h1").text()).toBe("답변 확인");
  });

  it("shows the type, supplementary answers and details on the review step (R4)", async () => {
    const wrapper = await open();
    await chooseType(wrapper, "BOTH");
    await goTo(wrapper, "안전 확인");
    await question(wrapper, "C07").get('input[value="예"]').setValue(true);
    await question(wrapper, "C07").get("textarea").setValue("합성 설명: 지난주 계단");
    await goTo(wrapper, "발톱 상태");
    const n01 = question(wrapper, "N01");
    await n01.get('input[value="L1"]').setValue(true);
    await n01.get('input[value="R2"]').setValue(true);
    await chooseOption(n01, "R2 · 오른쪽 둘째");
    await goTo(wrapper, "신발과 인솔");
    await question(wrapper, "P11").findAll("label").find((label) => label.text().trim() === "걷기")!.get("input").setValue(true);
    await question(wrapper, "P11").get('input[type="number"]').setValue("3");
    await goTo(wrapper, "답변 확인");

    const answer = (id: string) => wrapper.find(`.review-list [data-question-id="${id}"] dd`);
    expect(answer("C01").text()).toBe("발톱 + 통증·인솔");
    expect(answer("C07").text()).toBe("예");
    expect(answer("C07_DETAIL").text()).toBe("합성 설명: 지난주 계단");
    expect(answer("N01").text()).toBe("L1 · 왼쪽 엄지, R2 · 오른쪽 둘째");
    expect(answer("N01_REP").text()).toBe("R2 · 오른쪽 둘째");
    expect(answer("P11").text()).toBe("걷기");
    expect(answer("P11_WEEKLY").text()).toBe("주 3회");

    // 조건을 해제하면 상세 답변 줄이 사라지고, 수정한 값이 확인 화면에 반영됩니다.
    const safety = wrapper.findAll(".review-section").find((section) => section.text().includes("안전 확인"))!;
    await safety.get("button").trigger("click");
    await flushPromises();
    await question(wrapper, "C07").get('input[value="아니오"]').setValue(true);
    await wrapper.findAll(".questionnaire-actions button").find((button) => button.text() === "답변 확인으로")!.trigger("click");
    await flushPromises();
    expect(answer("C07").text()).toBe("아니오");
    expect(answer("C07_DETAIL").exists()).toBe(false);
  });

  it("tells an empty weekly count apart from 0 on the review step (P2-2)", async () => {
    const wrapper = await open();
    await chooseType(wrapper, "PAIN_INSOLE");
    await goTo(wrapper, "신발과 인솔");
    const weeklyInput = () => question(wrapper, "P11").get<HTMLInputElement>('input[type="number"]');
    const weekly = () => wrapper.get('.review-list [data-question-id="P11_WEEKLY"] dd').text();
    const backToEdit = async () => {
      const section = wrapper.findAll(".review-section").find((item) => item.text().includes("신발과 인솔"))!;
      await section.get("button").trigger("click");
      await flushPromises();
    };
    const backToReview = async () => {
      await wrapper.findAll(".questionnaire-actions button").find((button) => button.text() === "답변 확인으로")!.trigger("click");
      await flushPromises();
    };

    await goTo(wrapper, "답변 확인");
    expect(weekly()).toBe("미응답");

    await backToEdit();
    await weeklyInput().setValue("0");
    await backToReview();
    expect(weekly()).toBe("주 0회");

    await backToEdit();
    expect(weeklyInput().element.value).toBe("0");
    await weeklyInput().setValue("3");
    await backToReview();
    expect(weekly()).toBe("주 3회");

    await backToEdit();
    await weeklyInput().setValue("");
    await backToReview();
    expect(weekly()).toBe("미응답");
  });

  it("shows C01 error only after Next and focuses each new step", async () => {
    const wrapper = await open();
    expect(wrapper.get("h1").text()).toBe("상담 내용");
    expect(wrapper.find("#answer-C01-error").exists()).toBe(false);
    await next(wrapper);
    expect(wrapper.get("#answer-C01-error").text()).toContain("선택해 주세요");
    expect(document.activeElement).toBe(wrapper.get('#answer-C01 input[value="NAIL"]').element);
    await wrapper.get('input[value="NAIL"]').setValue(true);
    expect(wrapper.find("#answer-C01-error").exists()).toBe(false);
    await next(wrapper);
    expect(wrapper.get("h1").text()).toBe("안전 확인");
    expect(document.activeElement).toBe(wrapper.get("h1").element);
  });

  it.each([
    ["expired", "링크 사용 기간이 지났습니다", "새 링크를 요청"],
    ["revoked", "사용할 수 없는 링크입니다", "가장 최근에 받은 링크"],
    ["submitted", "이미 제출한 질문지입니다", "다시 작성할 필요가 없습니다"],
  ])("explains the %s link state and the next step without a form", async (token, heading, guide) => {
    const wrapper = await open(`/q/preview-${token}`);
    expect(wrapper.get("h1").text()).toBe(heading);
    expect(wrapper.text().split(heading)).toHaveLength(2);
    expect(wrapper.text()).toContain(guide);
    expect(wrapper.find(".question-card").exists()).toBe(false);
    expect(wrapper.find("button.primary-button").exists()).toBe(false);
    expect(wrapper.find('a[href^="/consultations"], a[href="/login"]').exists()).toBe(false);
  });

  it("confirms receipt on the complete screen without asking to rewrite", async () => {
    const wrapper = await open("/q/preview-active/complete");
    expect(wrapper.get("h1").text()).toBe("답변이 접수되었습니다");
    expect(wrapper.text()).toContain("다시 작성하지 않아도 되며");
    expect(wrapper.text()).toContain("실제로 제출되지 않았습니다");
  });
});


describe("Task20 합성 시안 공통 입력", () => {
  it("실제 전송 없이 유형 카드·점수 변경·첫 미응답 이동을 제공한다", async () => {
    const fetcher = vi.fn(); vi.stubGlobal("fetch", fetcher);
    const wrapper = await open();
    expect(wrapper.get("h1").text()).toBe("상담 내용");
    expect(wrapper.text()).not.toContain("작성 안내");
    expect(wrapper.findAll("button").some(item => item.text() === "이전")).toBe(false);
    await chooseType(wrapper, "NAIL");
    expect(wrapper.findAll('[data-question-id="C01"] .choice-cards > label')).toHaveLength(3);
    expect(question(wrapper, "C04").findAll(".score-button")).toHaveLength(11);
    await question(wrapper, "C04").get('input[value="0"]').setValue(true);
    await goTo(wrapper, "답변 확인");
    expect(wrapper.get('[data-question-id="C04"] dd').text()).toBe("0");
    await wrapper.get('[data-test="first-missing"]').trigger("click"); await flushPromises();
    expect(wrapper.get("h1").text()).toBe("상담 내용");
    expect(question(wrapper, "C04").find('button').exists()).toBe(false);
    await question(wrapper, "C04").get('input[value="4"]').setValue(true);
    await wrapper.findAll("button").find(item => item.text() === "답변 확인으로")!.trigger("click"); await flushPromises();
    expect(wrapper.get('[data-question-id="C04"] dd').text()).toBe("4");
    expect(fetcher).not.toHaveBeenCalled();
  });
});

it.each([["C04", "상담 내용"], ["P05", "불편 부위와 느낌"]])("시안 %s 점수 설명은 입력과 연결된 눈금 한 번만 표시한다", async (id, heading) => {
  const wrapper = await open(); await chooseType(wrapper, "PAIN_INSOLE"); await goTo(wrapper, heading);
  const card = question(wrapper, id);
  expect(card.findAll("p")).toHaveLength(1);
  expect(card.get("p").text()).toBe("0 불편 없음 · 10 가장 심함");
  expect(card.get("fieldset").attributes("aria-describedby")).toBe(card.get("p").attributes("id"));
});
