import { webcrypto } from "node:crypto";
import PrimeVue from "primevue/config";
import { createPinia, setActivePinia } from "pinia";
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory } from "vue-router";
import { currentQuestionnaire } from "@outfoot/questionnaire-definitions";
import QuestionnairePage from "../../pages/QuestionnairePage.vue";
import { createAppRouter } from "../../router";
import { chooseOption, closeOptionList, dropdownTrigger, openOptions } from "../../test/dom";
import { installFakePublicQuestionnaireApi, syntheticQuestionnaireToken } from "../../test/publicQuestionnaireApi";
import { openQuestionnaireDraftStore } from "../../services/questionnaireDraft";

// T07 답변 회귀에서는 확인된 빈 사진 목록을 사용합니다. 목록 실패·첨부 처리는 PublicQuestionnaire.media.test.ts에서 검증합니다.
vi.mock("../../services/media", async (original) => ({ ...await original<typeof import("../../services/media")>(), listMedia: vi.fn(async () => ({ assets: [], slots: [], canEdit: true })) }));

// 공개 질문지 작성·제출 화면(S06, T07). 서버는 가짜 공개 질문지 API(합성 데이터, 같은 공유 정의로 검증)이며,
// 실제 서버 규칙(토큰 해시·잠금·동시성·트리거)과 게이트웨이·함수 로그 확인은 api-core 테스트와 로컬 통합 검사(npm run questionnaires:check-local)에서 합니다.

const mounted: VueWrapper[] = [];
const originalScrollingElement = Object.getOwnPropertyDescriptor(document, "scrollingElement");
afterEach(() => {
  mounted.splice(0).forEach((wrapper) => wrapper.unmount()); document.body.innerHTML = "";
  if (originalScrollingElement) Object.defineProperty(document, "scrollingElement", originalScrollingElement);
  else Reflect.deleteProperty(document, "scrollingElement");
});

async function open(path = `/q#${syntheticQuestionnaireToken}`) {
  const pinia = createPinia();
  setActivePinia(pinia);
  const router = createAppRouter(createMemoryHistory());
  await router.push(path);
  await router.isReady();
  const wrapper = mount(QuestionnairePage, { attachTo: document.body, global: { plugins: [PrimeVue, pinia, router] } });
  mounted.push(wrapper);
  await flushPromises();
  return wrapper;
}
const button = (wrapper: VueWrapper, label: string) => wrapper.findAll("button").find((item) => item.text() === label);
async function click(wrapper: VueWrapper, label: string) {
  await button(wrapper, label)!.trigger("click");
  await flushPromises();
}

/** 지금 단계의 빈 칸을 첫 선택지·합성 문구로 채웁니다(새로 열리는 조건부 칸까지 두 번 반복). 숫자·한 줄 입력·토글(선택 칸)은 비워 둡니다. */
async function fillStep(wrapper: VueWrapper) {
  for (let pass = 0; pass < 3; pass += 1) {
    for (const group of wrapper.findAll("fieldset[data-field-id]")) {
      const inputs = group.findAll("input");
      if (inputs.some((input) => (input.element as HTMLInputElement).checked)) continue;
      await inputs[0].setValue(true);
    }
    for (const select of wrapper.findAll('.ui-select-field[data-field-id]')) {
      if (dropdownTrigger(select).attributes("aria-disabled") === "true") continue;
      const list = await openOptions(select);
      const choices = list.findAll('[role="option"]');
      const firstAnswer = choices[1]?.attributes("aria-label");
      if (choices[0]?.attributes("aria-selected") === "true" && firstAnswer) await chooseOption(select, firstAnswer);
      else await closeOptionList(select);
    }
    for (const area of wrapper.findAll("label[data-field-id] textarea")) {
      if ((area.element as HTMLTextAreaElement).value === "") await area.setValue("합성 답변 문구");
    }
    await flushPromises();
  }
}
/** 상담 유형 선택 → 모든 단계 채우기 → 답변 확인까지 갑니다. */
async function fillAll(wrapper: VueWrapper, type: "NAIL" | "PAIN_INSOLE" | "BOTH") {
  await wrapper.get(`[data-question-id="C01"] input[value="${type}"]`).setValue(true);
  for (let guard = 0; guard < 20 && button(wrapper, "다음"); guard += 1) {
    await fillStep(wrapper);
    await click(wrapper, "다음");
  }
}
const submits = (api: ReturnType<typeof installFakePublicQuestionnaireApi>) => api.state.requests.filter((item) => item.path === "/public/questionnaire/submit");

it("이전 회차 답변을 채우고 수정한 내용을 이번 회차의 첫 제출로 보낸다", async () => {
  const initialAnswers = { C01: ["PAIN_INSOLE"], C02: "이전 회차의 합성 답변", C04: 0 };
  const api = installFakePublicQuestionnaireApi({ initialAnswers });
  const wrapper = await open();
  expect(wrapper.get<HTMLInputElement>('#answer-C01 input[value="PAIN_INSOLE"]').element.checked).toBe(true);
  expect(wrapper.get<HTMLTextAreaElement>("#answer-C02").element.value).toBe(initialAnswers.C02);
  expect(wrapper.text()).toContain("이전 회차 답변을 불러왔습니다");
  const leave = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(leave);
  expect(leave.defaultPrevented).toBe(false);
  expect(submits(api)).toHaveLength(0);
  await wrapper.get("#answer-C02").setValue("이번 회차의 합성 답변");
  await fillAll(wrapper, "PAIN_INSOLE");
  await click(wrapper, "제출하기");
  expect(wrapper.get("h1").text()).toBe("답변이 접수되었습니다");
  expect(submits(api)[0]?.body).toMatchObject({ answers: { C02: "이번 회차의 합성 답변", C04: 0 }, mediaIds: [] });
  expect(submits(api)[0]?.body).not.toHaveProperty("expectedSubmissionVersion");
  expect(initialAnswers.C02).toBe("이전 회차의 합성 답변");
});

it("reopens saved answers and replaces them on a deliberate second submission", async () => {
  const api = installFakePublicQuestionnaireApi();
  const first = await open();
  await fillAll(first, "NAIL");
  await click(first, "제출하기");
  expect(first.get("h1").text()).toBe("답변이 접수되었습니다");

  const reopened = await open();
  await click(reopened, "답변 수정");
  expect(reopened.get("time").attributes("datetime")).toBe("2026-10-10T00:00:00.000Z");
  for (let index = 0; index < 10 && !reopened.find("#answer-C02").exists(); index++) await click(reopened, "다음");
  const complaint = reopened.get<HTMLTextAreaElement>("#answer-C02");
  expect(complaint.element.value).toBe("합성 답변 문구");
  await complaint.setValue("변경한 합성 답변");
  for (let index = 0; index < 20 && button(reopened, "다음"); index++) await click(reopened, "다음");
  await click(reopened, "제출하기");
  expect(reopened.get("h1").text()).toBe("답변이 접수되었습니다");
  expect(submits(api)[1]!.body).toMatchObject({ expectedSubmissionVersion: 1, answers: { C02: "변경한 합성 답변" } });
  expect(submits(api)[1]!.body?.submissionKey).not.toBe(submits(api)[0]!.body?.submissionKey);
  expect(api.state.submission).toMatchObject({ version: 2, answers: { C02: "변경한 합성 답변" } });
});

describe("공개 질문지 임시저장", () => {
  const expiresAt = "2099-10-10T00:00:00.000Z";
  const data = () => JSON.stringify(window.localStorage);
  const reopen = async (path?: string) => {
    mounted.pop()!.unmount();
    const wrapper = await open(path);
    await vi.waitFor(() => expect(wrapper.get("h1").text()).not.toBe("질문지를 불러오고 있습니다"));
    return wrapper;
  };
  const waitForSave = async (previous = "{}") => {
    await vi.waitFor(() => expect(data()).not.toBe(previous));
  };
  it("이번 회차 임시본에서 지운 답을 이전 회차 값으로 다시 채우지 않는다", async () => {
    vi.stubGlobal("crypto", webcrypto);
    installFakePublicQuestionnaireApi({ expiresAt, initialAnswers: { C01: ["NAIL"], C02: "이전 회차의 합성 답변" } });
    const store = await openQuestionnaireDraftStore(syntheticQuestionnaireToken);
    expect(await store?.save({
      definitionVersion: currentQuestionnaire.version, submissionVersion: null, answers: { C01: ["PAIN_INSOLE"] },
      step: "C01", returnToReview: false, mediaOpened: false, excludedPhotoIds: [],
    }, expiresAt, () => true)).toBe(true);
    const wrapper = await open();
    await vi.waitFor(() => expect(wrapper.get("h1").text()).toBe("상담 내용"));
    expect(wrapper.get<HTMLInputElement>('#answer-C01 input[value="PAIN_INSOLE"]').element.checked).toBe(true);
    expect(wrapper.get<HTMLTextAreaElement>("#answer-C02").element.value).toBe("");
    expect(wrapper.text()).not.toContain("이전 회차 답변을 불러왔습니다");
  });
  it("restores answers and the last step after closing and opening the same link, without storing plaintext", async () => {
    vi.stubGlobal("crypto", webcrypto);
    const api = installFakePublicQuestionnaireApi({ expiresAt });
    let wrapper = await open();
    await vi.waitFor(() => expect(wrapper.get("h1").text()).toBe("상담 내용"));
    await wrapper.get('[data-question-id="C01"] input[value="PAIN_INSOLE"]').setValue(true);
    for (let i = 0; i < 10 && !wrapper.find("#answer-C02").exists(); i++) await click(wrapper, "다음");
    await waitForSave();
    const previous = data();
    const step = wrapper.get("h1").text();
    await wrapper.get("#answer-C02").setValue("복원 검증용 합성 메모");
    await waitForSave(previous);
    expect(data()).not.toContain(syntheticQuestionnaireToken);
    expect(data()).not.toContain("복원 검증용 합성 메모");
    expect(window.sessionStorage.length).toBe(0);
    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
    wrapper = await reopen();
    expect(wrapper.get("h1").text()).toBe(step);
    expect(wrapper.get<HTMLTextAreaElement>("#answer-C02").element.value).toBe("복원 검증용 합성 메모");
    expect(submits(api)).toHaveLength(0);

    const otherToken = "OtherSyntheticToken000000000000000000000001";
    installFakePublicQuestionnaireApi({ token: otherToken, expiresAt });
    wrapper = await reopen(`/q#${otherToken}`);
    expect(wrapper.get("h1").text()).toBe("상담 내용");
    expect(wrapper.get<HTMLTextAreaElement>("#answer-C02").element.value).toBe("");
  });
  it("restores the same section from a draft saved when the 안내 step still existed", async () => {
    vi.stubGlobal("crypto", webcrypto);
    installFakePublicQuestionnaireApi({ expiresAt });
    const store = await openQuestionnaireDraftStore(syntheticQuestionnaireToken);
    expect(await store?.save({
      definitionVersion: currentQuestionnaire.version,
      submissionVersion: null,
      answers: { C01: ["NAIL"], C02: "이전 단계에서 입력한 합성 답변" },
      step: 2,
      returnToReview: false,
      mediaOpened: false,
      excludedPhotoIds: [],
    }, expiresAt, () => true)).toBe(true);
    const wrapper = await open();
    await vi.waitFor(() => expect(wrapper.get("h1").text()).toBe("안전 확인"));
    expect(wrapper.get(".eyebrow").text()).toBe("2 / 8 단계");
    await click(wrapper, "이전");
    expect(wrapper.get<HTMLTextAreaElement>("#answer-C02").element.value).toBe("이전 단계에서 입력한 합성 답변");
  });
  it("restores a draft for the same submitted revision and removes it after resubmission", async () => {
    vi.stubGlobal("crypto", webcrypto);
    const api = installFakePublicQuestionnaireApi({ expiresAt });
    let wrapper = await open();
    await vi.waitFor(() => expect(wrapper.get("h1").text()).toBe("상담 내용"));
    await fillAll(wrapper, "PAIN_INSOLE");
    await click(wrapper, "제출하기");
    expect(data()).toBe("{}");
    wrapper = await reopen();
    await click(wrapper, "답변 수정");
    for (let i = 0; i < 10 && !wrapper.find("#answer-C02").exists(); i++) await click(wrapper, "다음");
    await wrapper.get("#answer-C02").setValue("아직 제출하지 않은 수정");
    await waitForSave();
    wrapper = await reopen();
    expect(wrapper.get<HTMLTextAreaElement>("#answer-C02").element.value).toBe("아직 제출하지 않은 수정");
    for (let i = 0; i < 20 && button(wrapper, "다음"); i++) await click(wrapper, "다음");
    await click(wrapper, "제출하기");
    expect(submits(api)[1]?.body).toMatchObject({ expectedSubmissionVersion: 1, answers: { C02: "아직 제출하지 않은 수정" } });
    expect(data()).toBe("{}");
  });
  it.each(["EXPIRED", "REVOKED", "SUBMITTED"] as const)("discards an initial draft when the link is %s", async state => {
    vi.stubGlobal("crypto", webcrypto);
    const api = installFakePublicQuestionnaireApi({ expiresAt });
    let wrapper = await open();
    await vi.waitFor(() => expect(wrapper.get("h1").text()).toBe("상담 내용"));
    await wrapper.get('[data-question-id="C01"] input[value="NAIL"]').setValue(true);
    await waitForSave();
    if (state === "SUBMITTED") api.acceptSubmission("synthetic-key", { C01: ["PAIN_INSOLE"] });
    else api.state.linkState = state;
    wrapper = await reopen();
    expect(data()).toBe("{}");
    expect(wrapper.find("#answer-C01").exists()).toBe(false);
    if (state === "SUBMITTED") {
      await click(wrapper, "답변 수정");
      expect(wrapper.get<HTMLInputElement>('#answer-C01 input[value="PAIN_INSOLE"]').element.checked).toBe(true);
    }
  });
});

describe("공개 질문지 열기(T07)", () => {
  it("reads the token only from the address fragment, sends it in the body without staff authorization, and opens the consultation step", async () => {
    const api = installFakePublicQuestionnaireApi();
    const wrapper = await open();
    expect(wrapper.get("h1").text()).toBe("상담 내용");
    expect(wrapper.get(".preview-pill").text()).toBe("고객 사전질문지");
    expect(wrapper.text()).not.toContain("시험 운영 중 · 안내 문구 확정 전");
    expect(wrapper.text()).not.toContain("동의합니다");
    const [request] = api.state.requests;
    expect(request.path).toBe("/public/questionnaire/open");
    expect(request.url).not.toContain(syntheticQuestionnaireToken);
    expect(request.body).toEqual({ token: syntheticQuestionnaireToken });
    expect(request.authorization).toBeNull();
    expect(wrapper.text()).not.toContain(syntheticQuestionnaireToken);
    expect(JSON.stringify({ ...window.localStorage, ...window.sessionStorage })).not.toContain(syntheticQuestionnaireToken);
  });

  it("starts over for another link opened in the same tab (only the fragment changes)", async () => {
    const api = installFakePublicQuestionnaireApi({ state: "SUBMITTED" });
    const pinia = createPinia();
    setActivePinia(pinia);
    const router = createAppRouter(createMemoryHistory());
    await router.push(`/q#${syntheticQuestionnaireToken}`);
    await router.isReady();
    const wrapper = mount(QuestionnairePage, { attachTo: document.body, global: { plugins: [PrimeVue, pinia, router] } });
    mounted.push(wrapper);
    await flushPromises();
    expect(wrapper.get("h1").text()).toBe("이미 제출한 질문지입니다");
    await router.push("/q#OtherSyntheticToken000000000000000000000001");
    await flushPromises();
    // 새 토큰으로 다시 확인합니다(가짜 서버는 모르는 토큰이라 404).
    expect(api.state.requests.map((item) => item.body?.token)).toEqual([syntheticQuestionnaireToken, "OtherSyntheticToken000000000000000000000001"]);
    expect(wrapper.get("h1").text()).toBe("링크를 확인할 수 없습니다");
  });

  it("refuses a missing or malformed token without calling the server", async () => {
    for (const path of ["/q", "/q#too-short", "/q#"]) {
      const api = installFakePublicQuestionnaireApi();
      const wrapper = await open(path);
      expect(wrapper.get("h1").text()).toBe("링크를 확인할 수 없습니다");
      expect(api.state.requests).toHaveLength(0);
    }
  });

  it.each([
    [{ state: "SUBMITTED" as const }, "이미 제출한 질문지입니다", "다시 작성할 필요가 없습니다"],
    [{ state: "EXPIRED" as const }, "링크 사용 기간이 지났습니다", "새 링크를 요청"],
    [{ state: "REVOKED" as const, revokeReason: "REISSUED" as const }, "사용할 수 없는 링크입니다", "가장 최근에 받은 링크"],
    [{ state: "REVOKED" as const, revokeReason: "REVOKED_BY_STAFF" as const }, "사용할 수 없는 링크입니다", "상담 기관에 문의"],
    [{ state: "CLOSED" as const }, "이 링크로는 작성할 수 없습니다", "방문하실 때 담당자에게"],
    [{ definitionVersion: "v9-unknown" }, "질문지가 새로 바뀌었습니다", "새로 고친 뒤"],
  ])("shows a closed state without a form: %o", async (options, heading, guide) => {
    installFakePublicQuestionnaireApi(options);
    const wrapper = await open();
    expect(wrapper.get("h1").text()).toBe(heading);
    expect(wrapper.text().split(heading)).toHaveLength(2);
    expect(wrapper.text()).toContain(guide);
    expect(wrapper.find(".question-card").exists()).toBe(false);
    expect(button(wrapper, "제출하기")).toBeUndefined();
  });

  it("treats an unknown token as not found and retries a failed load", async () => {
    const api = installFakePublicQuestionnaireApi();
    api.failNext("/public/questionnaire/open", { status: 404, code: "NOT_FOUND" });
    const missing = await open();
    expect(missing.get("h1").text()).toBe("링크를 확인할 수 없습니다");
    const retry = installFakePublicQuestionnaireApi();
    retry.failNext("/public/questionnaire/open", { status: 0, network: true });
    const wrapper = await open();
    expect(wrapper.get("h1").text()).toBe("질문지를 불러오지 못했습니다");
    expect(wrapper.text()).toContain("인터넷 연결을 확인");
    await click(wrapper, "다시 시도");
    expect(wrapper.get("h1").text()).toBe("상담 내용");
  });
});

describe("공개 질문지 작성·제출(T07)", () => {
  it("follows the chosen type, reviews every answer with option labels, and submits the cleaned answers once", async () => {
    const api = installFakePublicQuestionnaireApi();
    const wrapper = await open();
    await click(wrapper, "다음");
    expect(wrapper.text()).toContain("상담 유형을 선택해 주세요.");
    expect(wrapper.text()).not.toContain("1 /");
    await fillAll(wrapper, "NAIL");
    expect(wrapper.get("h1").text()).toBe("답변 확인");
    expect(wrapper.text()).toContain("8 / 8 단계");
    expect(wrapper.text()).not.toContain("아직 답하지 않은 필수 질문이 있습니다");
    expect(wrapper.get('[data-question-id="N01"] dd').text()).toBe("L1 · 왼쪽 엄지");
    expect(wrapper.text()).not.toMatch(/\bC0\d\b|\bN0\d\b/);
    await click(wrapper, "제출하기");
    expect(wrapper.get("h1").text()).toBe("답변이 접수되었습니다");
    expect(document.activeElement).toBe(wrapper.get("h1").element);
    const [request] = submits(api);
    expect(request.body).toMatchObject({ token: syntheticQuestionnaireToken, definitionVersion: currentQuestionnaire.version, answers: { C01: ["NAIL"], N01: ["L1"] }, mediaIds: [] });
    expect(request.body!.submissionKey).toMatch(/^[0-9a-f-]{36}$/);
    expect(request.authorization).toBeNull();
    expect(api.state.submission?.answers.N01).toEqual(["L1"]);
    expect(JSON.stringify({ ...window.localStorage, ...window.sessionStorage })).not.toContain("합성 답변 문구");
  });

  it("drops answers hidden by a later type change before submitting", async () => {
    const api = installFakePublicQuestionnaireApi();
    const wrapper = await open();
    await fillAll(wrapper, "BOTH");
    // 상담 내용 단계로 돌아가 발톱만 남기면 통증·인솔 답은 보내지 않습니다.
    await wrapper.findAll(".review-section button")[0].trigger("click");
    await flushPromises();
    await wrapper.get('[data-question-id="C01"] input[value="NAIL"]').setValue(true);
    await click(wrapper, "답변 확인으로");
    expect(wrapper.text()).not.toContain("불편 부위와 느낌");
    await click(wrapper, "제출하기");
    const body = submits(api)[0].body!;
    expect(Object.keys(body.answers as object).some((key) => key.startsWith("P"))).toBe(false);
    expect((body.answers as Record<string, unknown>).C01).toEqual(["NAIL"]);
  });

  it("blocks submitting with missing required answers on the review step and sends nothing", async () => {
    const api = installFakePublicQuestionnaireApi();
    const wrapper = await open();
    await wrapper.get('[data-question-id="C01"] input[value="NAIL"]').setValue(true);
    for (let guard = 0; guard < 20 && button(wrapper, "다음"); guard += 1) await click(wrapper, "다음");
    expect(wrapper.text()).toContain("아직 답하지 않은 필수 질문이 있습니다");
    await click(wrapper, "제출하기");
    expect(wrapper.text()).toContain("답하지 않았거나 확인할 질문이 있습니다");
    expect(submits(api)).toHaveLength(0);
  });

  it("shows server field errors by question and resubmits with the same submission key after fixing them", async () => {
    const api = installFakePublicQuestionnaireApi();
    const wrapper = await open();
    await fillAll(wrapper, "NAIL");
    api.failNext("/public/questionnaire/submit", { status: 400, code: "VALIDATION_ERROR", fieldErrors: { C03: "선택할 수 없는 값입니다." } });
    await click(wrapper, "제출하기");
    expect(wrapper.text()).toContain("제출하지 않았습니다");
    expect(wrapper.get('[data-question-id="C03"]').text()).toContain("선택할 수 없는 값입니다.");
    await click(wrapper, "제출하기");
    expect(wrapper.get("h1").text()).toBe("답변이 접수되었습니다");
    const keys = submits(api).map((item) => item.body!.submissionKey);
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBe(keys[1]);
  });

  it("keeps the answers fixed after an unknown submit result and confirms with the same key and answers", async () => {
    const api = installFakePublicQuestionnaireApi();
    const wrapper = await open();
    await fillAll(wrapper, "NAIL");
    // 서버는 저장했지만 응답을 잃음
    api.failNext("/public/questionnaire/submit", { status: 0, network: true, apply: () => api.acceptSubmission(String(submitsLast(api)?.body?.submissionKey), {}) });
    await click(wrapper, "제출하기");
    expect(wrapper.text()).toContain("제출 결과를 확인하지 못했습니다");
    expect(wrapper.text()).not.toContain("제출하지 않았습니다");
    expect(wrapper.findAll(".review-section button").every((item) => item.attributes("disabled") !== undefined)).toBe(true);
    await click(wrapper, "같은 답변으로 다시 확인");
    expect(wrapper.get("h1").text()).toBe("답변이 접수되었습니다");
    expect(wrapper.text()).toContain("앞서 보낸 답변이 이미 접수되어 있었습니다");
    const [first, second] = submits(api);
    expect(second.body).toEqual(first.body);
  });

  it.each<Parameters<ReturnType<typeof installFakePublicQuestionnaireApi>["failNext"]>[1]>([
    { status: 500, code: "CONFIG_INVALID" },
    { status: 400, code: "VALIDATION_ERROR" as const, fieldErrors: { _body: "요청 형식을 확인해 주세요." } },
    { status: 400, code: "VALIDATION_ERROR" as const, fieldErrors: { C03: "선택할 수 없는 값입니다." } },
    { status: 403, code: "ORIGIN_NOT_ALLOWED" as const },
    { status: 404, code: "NOT_FOUND" as const },
    { status: 405, code: "METHOD_NOT_ALLOWED" as const },
    { status: 503, code: "INTERNAL_ERROR" as const },
    { status: 502 },
    { status: 409, code: "QUESTIONNAIRE_CONCERN_CONFLICT" as const },
  ])("keeps a stored but unconfirmed submission unknown when confirmation is refused: %o", async (refusal) => {
    const api = installFakePublicQuestionnaireApi();
    const wrapper = await open();
    await fillAll(wrapper, "NAIL");
    // 저장 → 응답 유실 → 재확인 거부 → 같은 요청의 저장 확인 순서를 제어합니다.
    api.holdNext("/public/questionnaire/submit");
    api.failNext("/public/questionnaire/submit", {
      status: 0, network: true,
      apply: () => {
        const sent = submitsLast(api)!.body!;
        api.acceptSubmission(String(sent.submissionKey), structuredClone(sent.answers as Record<string, unknown>));
      },
    });
    await click(wrapper, "제출하기");
    expect(button(wrapper, "제출 중…")!.attributes("disabled")).toBeDefined();
    expect(api.state.submission).toBeNull();
    api.release("/public/questionnaire/submit");
    await flushPromises();
    const savedSubmission = api.state.submission;
    expect(savedSubmission).not.toBeNull();
    expect(wrapper.text()).toContain("제출 결과를 확인하지 못했습니다");

    api.holdNext("/public/questionnaire/submit");
    api.failNext("/public/questionnaire/submit", refusal);
    await click(wrapper, "같은 답변으로 다시 확인");
    expect(submits(api)).toHaveLength(2);
    expect(button(wrapper, "제출 중…")!.attributes("disabled")).toBeDefined();
    api.release("/public/questionnaire/submit");
    await flushPromises();

    expect(wrapper.get("h1").text()).toBe("답변 확인");
    expect(wrapper.text()).toContain("제출 결과를 확인하지 못했습니다");
    expect(wrapper.text()).not.toContain("제출하지 않았습니다");
    expect(wrapper.text()).not.toContain("선택할 수 없는 값입니다.");
    expect(wrapper.findAll(".review-section button").every((item) => item.attributes("disabled") !== undefined)).toBe(true);
    expect(button(wrapper, "이전")!.attributes("disabled")).toBeDefined();
    expect(button(wrapper, "제출하기")).toBeUndefined();
    expect(button(wrapper, "같은 답변으로 다시 확인")!.attributes("disabled")).toBeUndefined();
    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);

    await click(wrapper, "같은 답변으로 다시 확인");
    expect(wrapper.get("h1").text()).toBe("답변이 접수되었습니다");
    expect(wrapper.text()).toContain("앞서 보낸 답변이 이미 접수되어 있었습니다");
    expect(submits(api)).toHaveLength(3);
    expect(submits(api).every((item) => JSON.stringify(item.body) === JSON.stringify(submits(api)[0].body))).toBe(true);
    expect(api.state.submission).toBe(savedSubmission);
  });

  it.each([
    { status: 500, code: "CONFIG_INVALID" as const },
    { status: 403, code: "ORIGIN_NOT_ALLOWED" as const },
    { status: 405, code: "METHOD_NOT_ALLOWED" as const },
    { status: 409, code: "QUESTIONNAIRE_CONCERN_CONFLICT" as const },
  ])("does not lock answers when the first submission is refused before storage: %o", async (refusal) => {
    const api = installFakePublicQuestionnaireApi();
    const wrapper = await open();
    await fillAll(wrapper, "NAIL");
    api.failNext("/public/questionnaire/submit", refusal);
    await click(wrapper, "제출하기");
    expect(api.state.submission).toBeNull();
    expect(wrapper.text()).toContain("제출하지 않았습니다");
    if (refusal.code === "QUESTIONNAIRE_CONCERN_CONFLICT") expect(wrapper.text()).toContain("상담 기관에 문의해 주세요.");
    expect(wrapper.findAll(".review-section button").every((item) => item.attributes("disabled") === undefined)).toBe(true);
    expect(button(wrapper, "같은 답변으로 다시 확인")).toBeUndefined();
    await click(wrapper, "제출하기");
    expect(wrapper.get("h1").text()).toBe("답변이 접수되었습니다");
    expect(submits(api)[1].body).toEqual(submits(api)[0].body);
  });

  it.each([
    ["QUESTIONNAIRE_ALREADY_SUBMITTED" as const, "이미 제출한 질문지입니다"],
    ["QUESTIONNAIRE_EXPIRED" as const, "링크 사용 기간이 지났습니다"],
    ["QUESTIONNAIRE_REVOKED" as const, "사용할 수 없는 링크입니다"],
    ["QUESTIONNAIRE_CLOSED" as const, "이 링크로는 작성할 수 없습니다"],
    ["QUESTIONNAIRE_VERSION_MISMATCH" as const, "질문지가 새로 바뀌었습니다"],
  ])("keeps the confirmed questionnaire state after an unknown request: %s", async (code, heading) => {
    const api = installFakePublicQuestionnaireApi();
    const wrapper = await open();
    await fillAll(wrapper, "NAIL");
    // 첫 요청은 응답 유실만 흉내 내고 저장하지 않습니다. 재확인은 서버가 판정한 링크 상태입니다.
    api.failNext("/public/questionnaire/submit", { status: 0, network: true });
    await click(wrapper, "제출하기");
    api.failNext("/public/questionnaire/submit", { status: 409, code });
    await click(wrapper, "같은 답변으로 다시 확인");
    expect(wrapper.get("h1").text()).toBe(heading);
    expect(wrapper.text()).not.toContain("답변이 접수되었습니다");
    expect(wrapper.find(".review-section").exists()).toBe(false);
    expect(submits(api)[1].body).toEqual(submits(api)[0].body);
    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
  });

  it.each([
    ["QUESTIONNAIRE_ALREADY_SUBMITTED" as const, "이미 제출한 질문지입니다"],
    ["QUESTIONNAIRE_EXPIRED" as const, "링크 사용 기간이 지났습니다"],
    ["QUESTIONNAIRE_REVOKED" as const, "사용할 수 없는 링크입니다"],
    ["QUESTIONNAIRE_VERSION_MISMATCH" as const, "질문지가 새로 바뀌었습니다"],
  ])("explains a %s refusal at submit time without claiming success", async (code, heading) => {
    const api = installFakePublicQuestionnaireApi();
    const wrapper = await open();
    await fillAll(wrapper, "NAIL");
    api.failNext("/public/questionnaire/submit", { status: 409, code });
    await click(wrapper, "제출하기");
    expect(wrapper.get("h1").text()).toBe(heading);
    expect(wrapper.text()).not.toContain("답변이 접수되었습니다");
  });

  it("asks the browser before closing while answers are entered", async () => {
    installFakePublicQuestionnaireApi();
    const wrapper = await open();
    await wrapper.get('[data-question-id="C01"] input[value="NAIL"]').setValue(true);
    await flushPromises();
    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    void wrapper;
  });
});

const submitsLast = (api: ReturnType<typeof installFakePublicQuestionnaireApi>) => api.state.requests.filter((item) => item.path === "/public/questionnaire/submit").at(-1);


describe("Task20 공개 질문지 재배치", () => {
  async function content(type: "NAIL" | "PAIN_INSOLE" | "BOTH" = "NAIL") {
    const api = installFakePublicQuestionnaireApi();
    const wrapper = await open();
    await wrapper.get(`input[value="${type}"]`).setValue(true);
    return { api, wrapper };
  }
  async function goTo(wrapper: VueWrapper, heading: string) {
    for (let i = 0; i < 20 && wrapper.get("h1").text() !== heading; i++) await click(wrapper, "다음");
    expect(wrapper.get("h1").text()).toBe(heading);
  }
  it("P12 입력을 legend로 이름 붙이고 원문 도움말을 세 입력에 연결한다", async () => {
    const { wrapper } = await content("PAIN_INSOLE");
    for (let i = 0; i < 20 && !wrapper.find('[data-question-id="P12"]').exists(); i++) await click(wrapper, "다음");
    const card = wrapper.get('[data-question-id="P12"]');
    const group = card.get("fieldset.choice-fieldset");
    expect(group.get("legend").text()).toBe("신발 사이즈·알고 있는 발길이 선택");
    expect(card.find("h2, h3, h4, h5, h6").exists()).toBe(false);
    expect(group.get("#answer-P12-help").text()).toBe("알고 있을 때만 적어 주세요. 실제 측정한 값으로 쓰지 않습니다.");
    expect(group.findAll("input")).toHaveLength(3);
    for (const input of card.findAll("input")) expect(input.attributes("aria-describedby")).toContain("answer-P12-help");
    expect(group.get("legend").element.compareDocumentPosition(group.get("#answer-P12-help").element) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(card.get("#answer-P12-help").element.compareDocumentPosition(card.get("input").element) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
  it.each(["NAIL", "PAIN_INSOLE", "BOTH"] as const)("%s 전 단계의 빈/응답 상태에 중복 ID·끊긴 접근성 참조·문항 제목이 없다", async type => {
    const { wrapper, api } = await content(type);
    const seen = new Set<string>();
    const audit = () => {
      const ids = wrapper.findAll("[id]").map(element => element.attributes("id"));
      expect(ids.length).toBe(new Set(ids).size);
      for (const element of wrapper.findAll("[aria-describedby], [aria-labelledby]")) {
        for (const attribute of ["aria-describedby", "aria-labelledby"]) {
          for (const id of (element.attributes(attribute) ?? "").split(/\s+/).filter(Boolean)) expect(ids, `${attribute}: ${id}`).toContain(id);
        }
      }
      expect(wrapper.find(".question-card :is(h2, h3, h4, h5, h6)").exists()).toBe(false);
    };
    for (let guard = 0; guard < 20; guard++) {
      seen.add(wrapper.get("h1").text());
      audit(); await fillStep(wrapper); audit();
      if (!button(wrapper, "다음")) break;
      await click(wrapper, "다음");
    }
    expect(seen.has("답변 확인")).toBe(true);
    expect(submits(api)).toHaveLength(0);
  });
  it("선택 문항의 묶음도 선택 표시를 제공하고 필수와 혼동하지 않는다", async () => {
    const { wrapper } = await content("BOTH"); const seen = new Set<string>();
    for (let i = 0; i < 20 && button(wrapper, "다음"); i++) {
      for (const id of ["C09", "C12", "N11", "N12", "P11"]) {
        const field = wrapper.find(`[data-field-id="${id}"]`);
        if (!field.exists()) continue;
        seen.add(id); expect(field.get("legend").text()).toContain("선택"); expect(field.get("legend").text()).not.toContain("필수");
      }
      await click(wrapper, "다음");
    }
    expect([...seen].sort()).toEqual(["C09", "C12", "N11", "N12", "P11"]);
  });
  it("N01 원문 도움말을 선택지 앞에 두고 묶음과 대표 선택 상자에 연결한다", async () => {
    const { wrapper } = await content(); await goTo(wrapper, "발톱 상태");
    const group = wrapper.get("#answer-N01"), help = wrapper.get("#answer-N01-help");
    expect(group.attributes("aria-describedby")).toContain("answer-N01-help");
    expect(help.text()).toBe(currentQuestionnaire.questions.find(question => question.id === "N01")!.help);
    expect(help.element.compareDocumentPosition(group.get("input").element) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await group.get('input[value="L1"]').setValue(true);
    expect(wrapper.get("#answer-N01_REP").attributes("aria-describedby")).toContain("answer-N01-help");
  });
  it("상담 내용부터 시작하고 제목 바로 아래에 유효기간만 표시한다", async () => {
    installFakePublicQuestionnaireApi(); const wrapper = await open();
    const title = wrapper.get("h1");
    expect(title.text()).toBe("상담 내용");
    expect(wrapper.get(".eyebrow").text()).toBe("1단계");
    const expiresAt = wrapper.get("time");
    expect(title.element.nextElementSibling).toBe(expiresAt.element.parentElement);
    expect(expiresAt.attributes("datetime")).toBe("2026-10-10T00:00:00.000Z");
    expect(expiresAt.element.parentElement?.textContent?.trim()).toMatch(/^유효기간 .+까지 · 수정 가능$/);
    expect(wrapper.text()).not.toContain("작성 안내");
    expect(wrapper.text()).not.toContain("이 브라우저에 자동 저장됩니다");
    expect(button(wrapper, "이전")).toBeUndefined();
    expect(wrapper.get(".questionnaire-body").attributes("aria-live")).toBeUndefined();
    await wrapper.get('[data-question-id="C01"] input[value="NAIL"]').setValue(true);
    expect(wrapper.get(".eyebrow").text()).toBe("1 / 8 단계");
    await click(wrapper, "다음");
    expect(wrapper.get("h1").text()).toBe("안전 확인");
    expect(button(wrapper, "이전")).toBeDefined();
    expect(wrapper.find("time").exists()).toBe(false);
  });
  it("상담 유형은 바깥 카드 안에 제목과 설명이 있는 세 선택 카드다", async () => {
    const { wrapper } = await content(); const card = wrapper.get('[data-question-id="C01"]');
    expect(card.element.tagName).toBe("DIV");
    expect(card.findAll(".choice-cards > .checkbox-row")).toHaveLength(3);
    expect(card.text()).toContain("발톱 질문 3단계");
    expect(card.text()).toContain("통증·인솔 질문 3단계");
    expect(card.text()).toContain("공통 질문은 한 번만");
    expect(card.get("fieldset > legend").text()).toContain("상담받고 싶은 내용");
  });
  it("점수 0은 응답이며 다른 점수로 바꿀 수 있다", async () => {
    const { wrapper } = await content(); const score = wrapper.get('[data-field-id="C04"]');
    expect(score.findAll(".score-button")).toHaveLength(11);
    expect(score.text()).toContain("0 불편 없음 · 10 가장 심함");
    await score.get('input[value="0"]').setValue(true);
    await goTo(wrapper, "답변 확인");
    expect(wrapper.get('[data-question-id="C04"] dd').text()).toBe("0");
    await wrapper.findAll(".review-section button")[0].trigger("click"); await flushPromises();
    expect(wrapper.get<HTMLInputElement>('[data-field-id="C04"] input[value="0"]').element.checked).toBe(true);
    const editScore = wrapper.get('[data-field-id="C04"]');
    expect(editScore.find('button').exists()).toBe(false);
    await editScore.get('input[value="4"]').setValue(true);
    await click(wrapper, "답변 확인으로");
    expect(wrapper.get('[data-question-id="C04"] dd').text()).toBe("4");
  });
  it("발톱 좌우 코드와 대표 발톱 동적 select를 보존해 제출한다", async () => {
    const { wrapper, api } = await content(); await fillStep(wrapper);
    await click(wrapper, "다음"); await fillStep(wrapper); await click(wrapper, "다음"); await fillStep(wrapper); await click(wrapper, "다음");
    const toes = wrapper.get('[data-field-id="N01"]');
    expect(toes.findAll(".toe-side legend").map(item => item.text())).toEqual(["왼발", "오른발"]);
    expect(toes.findAll("input").map(item => item.attributes("value"))).toEqual(["L1","L2","L3","L4","L5","R1","R2","R3","R4","R5"]);
    await toes.get('input[value="L1"]').setValue(true); await toes.get('input[value="R2"]').setValue(true);
    const rep = wrapper.get("#answer-N01_REP");
    const choices = await openOptions(rep);
    expect(choices.findAll('[role="option"]').map(item => item.attributes("aria-label"))).toEqual(["선택하세요", "L1 · 왼쪽 엄지", "R2 · 오른쪽 둘째"]);
    await chooseOption(rep, "R2 · 오른쪽 둘째");
    for (let i = 0; i < 20 && button(wrapper, "다음"); i++) { await fillStep(wrapper); await click(wrapper, "다음"); }
    await click(wrapper, "제출하기");
    expect(submits(api)[0].body?.answers).toMatchObject({ N01: ["L1", "R2"], N01_REP: "R2", C04: 0 });
  });
  it("필수 미응답을 글자와 묶음별 수로 알리고 첫 미응답 단계로 초점을 옮긴다", async () => {
    const { wrapper } = await content(); await goTo(wrapper, "답변 확인");
    const section = wrapper.findAll(".review-section")[0];
    expect(section.get(".review-missing").text()).toBe("필수 · 미응답");
    expect(section.text()).toContain(`필수 미응답 ${section.findAll("dd.review-missing").length}`);
    await wrapper.get('[data-test="first-missing"]').trigger("click"); await flushPromises();
    expect(wrapper.get("h1").text()).toBe("상담 내용");
    expect(document.activeElement).toBe(wrapper.get("h1").element);
  });
  it.each([
    ["C02", "textarea", "상담 내용"], ["C03", "fieldset", "상담 내용"], ["C04", "fieldset", "상담 내용"],
    ["N01", "fieldset", "발톱 상태"], ["N01_REP", "combobox", "발톱 상태"],
  ])("서버 오류 %s를 입력과 연결하고 수정하면 해제한다", async (id, tag, heading) => {
    const api = installFakePublicQuestionnaireApi(); const wrapper = await open(); await fillAll(wrapper, "NAIL");
    api.failNext("/public/questionnaire/submit", { status: 400, code: "VALIDATION_ERROR", fieldErrors: { [id]: "합성 입력 확인" } });
    await click(wrapper, "제출하기");
    expect(wrapper.get("h1").element.nextElementSibling?.textContent).toContain("제출하지 않았습니다");
    const section = wrapper.findAll(".review-section").find(item => item.get("h2").text() === heading)!;
    await section.get("button").trigger("click"); await flushPromises();
    const input = wrapper.get(`#answer-${id}`);
    if (tag === "combobox") expect(input.attributes("role")).toBe("combobox");
    else expect(input.element.tagName).toBe(tag.toUpperCase());
    expect(input.attributes("aria-invalid")).toBe("true");
    expect(input.attributes("aria-describedby")).toContain(`answer-${id}-error`);
    expect(wrapper.get(`#answer-${id}-error`).text()).toBe("합성 입력 확인");
    if (tag === "textarea") await input.setValue("합성 수정");
    else if (tag === "combobox") await chooseOption(input, "선택하세요");
    else await input.findAll("input")[1].setValue(true);
    expect(wrapper.find(`#answer-${id}-error`).exists()).toBe(false);
  });
});


it("공통 복수 칩의 없음 배타 선택과 P02 동적 드롭다운·두 점수의 독립 값을 보존한다", async () => {
  installFakePublicQuestionnaireApi(); const wrapper = await open();
  await wrapper.get('[data-question-id="C01"] input[value="PAIN_INSOLE"]').setValue(true);
  await wrapper.get('#answer-C04 input[value="0"]').setValue(true);
  await click(wrapper, "다음");
  const safety = wrapper.get('[data-field-id="C05"]');
  await safety.get('input[value="없음"]').setValue(true); await safety.get('input[value="출혈"]').setValue(true);
  expect(safety.findAll("input:checked").map(item => item.attributes("value"))).toEqual(["출혈"]);
  await safety.get('input[value="없음"]').setValue(true);
  expect(safety.findAll("input:checked").map(item => item.attributes("value"))).toEqual(["없음"]);
  for (let i = 0; i < 20 && wrapper.get("h1").text() !== "불편 부위와 느낌"; i++) await click(wrapper, "다음");
  const representative = wrapper.get("#answer-P02");
  expect(representative.attributes("role")).toBe("combobox");
  expect(representative.attributes("aria-required")).toBe("true");
  expect(representative.attributes("aria-disabled")).toBe("true");
  await wrapper.get('#answer-P01 input[value="왼쪽 발가락"]').setValue(true);
  const choices = await openOptions(representative);
  expect(representative.text()).toBe("선택하세요");
  expect(choices.get('[role="option"][aria-selected="true"]').attributes("aria-label")).toBe("선택하세요");
  expect(choices.findAll('[role="option"]').map(item => item.attributes("aria-label"))).toEqual(["선택하세요", "왼쪽 발가락"]);
  await chooseOption(representative, "왼쪽 발가락");
  await wrapper.get('#answer-P01 input[value="왼쪽 발가락"]').setValue(false);
  expect(representative.attributes("aria-disabled")).toBe("true");
  expect(representative.text()).toBe("먼저 위 질문에 답해 주세요");
  await wrapper.get('#answer-P05 input[value="8"]').setValue(true);
  for (let i = 0; i < 20 && button(wrapper, "다음"); i++) await click(wrapper, "다음");
  expect(wrapper.get('[data-question-id="C04"] dd').text()).toBe("0");
  expect(wrapper.get('[data-question-id="P05"] dd').text()).toBe("8");
  // 기존 공개 화면은 종속 선택을 자동 삭제하지 않고 공유 검증의 잘못된 선택 오류를 표시합니다.
  expect(wrapper.get('[data-question-id="P02"] dd').text()).toContain("선택할 수 없는 값입니다.");
});

describe("Task20 검토 보완: 서버 응답 뒤 초점과 안내", () => {
  // jsdom에서는 실제 배치를 측정하지 않고 스크롤 요청만 확인합니다(Task23 실제 기기 검수 별도).
  function trackScroll() {
    const scrollTo = vi.fn();
    Object.defineProperty(document, "scrollingElement", { configurable: true, value: { scrollTo } });
    return scrollTo;
  }
  function focusButton(wrapper: VueWrapper, label: string) {
    const target = button(wrapper, label)!;
    target.element.focus();
    expect(document.activeElement).toBe(target.element);
  }
  function expectHeading(wrapper: VueWrapper, heading: string, scrollTo: ReturnType<typeof vi.fn>) {
    expect(wrapper.get("h1").text()).toBe(heading);
    expect(document.activeElement).toBe(wrapper.get("h1").element);
    expect(wrapper.get("h1").attributes("tabindex")).toBe("-1");
    expect(scrollTo).toHaveBeenCalledExactlyOnceWith({ top: 0, behavior: "instant" });
    expect(wrapper.get(".questionnaire-body").attributes("aria-live")).toBeUndefined();
  }

  it.each<Parameters<ReturnType<typeof installFakePublicQuestionnaireApi>["failNext"]>[1]>([
    { status: 400, code: "VALIDATION_ERROR", fieldErrors: { C03: "합성 확인 오류" } },
    { status: 0, network: true },
    { status: 409, code: "QUESTIONNAIRE_CONCERN_CONFLICT" },
    { status: 500, code: "CONFIG_INVALID" },
  ])("제출 오류 뒤 제목으로 이동하고 바로 다음 안내를 표시한다: %o", async (failure) => {
    const api = installFakePublicQuestionnaireApi(); const wrapper = await open();
    await fillAll(wrapper, "NAIL");
    const scrollTo = trackScroll(); focusButton(wrapper, "제출하기");
    api.failNext("/public/questionnaire/submit", failure);
    await click(wrapper, "제출하기");
    expectHeading(wrapper, "답변 확인", scrollTo);
    const notice = wrapper.get("h1").element.nextElementSibling!;
    expect(notice.textContent).toContain(failure.network ? "제출 결과를 확인하지 못했습니다" : "제출하지 않았습니다");
    expect(notice.getAttribute("role")).toBe(failure.code === "VALIDATION_ERROR" ? "status" : "alert");
    if (failure.network) {
      expect(button(wrapper, "같은 답변으로 다시 확인")).toBeDefined();
      expect(button(wrapper, "이전")!.attributes("disabled")).toBeDefined();
      expect(wrapper.findAll(".review-section button").every(item => item.attributes("disabled") !== undefined)).toBe(true);
    }
    await click(wrapper, failure.network ? "같은 답변으로 다시 확인" : "제출하기");
    expect(submits(api)).toHaveLength(2);
    expect(submits(api)[1].body).toEqual(submits(api)[0].body);
    expect(document.activeElement).toBe(wrapper.get("h1").element);
    expect(wrapper.get("h1").text()).toBe("답변이 접수되었습니다");
  });

  it.each([
    ["QUESTIONNAIRE_ALREADY_SUBMITTED", "이미 제출한 질문지입니다"],
    ["QUESTIONNAIRE_EXPIRED", "링크 사용 기간이 지났습니다"],
    ["QUESTIONNAIRE_REVOKED", "사용할 수 없는 링크입니다"],
    ["QUESTIONNAIRE_CLOSED", "이 링크로는 작성할 수 없습니다"],
    ["QUESTIONNAIRE_VERSION_MISMATCH", "질문지가 새로 바뀌었습니다"],
    ["NOT_FOUND", "링크를 확인할 수 없습니다"],
  ] as const)("제출 뒤 %s 상태 화면의 제목에 초점을 둔다", async (code, heading) => {
    const api = installFakePublicQuestionnaireApi(); const wrapper = await open();
    await fillAll(wrapper, "NAIL");
    const scrollTo = trackScroll(); focusButton(wrapper, "제출하기");
    api.failNext("/public/questionnaire/submit", { status: code === "NOT_FOUND" ? 404 : 409, code });
    await click(wrapper, "제출하기");
    expectHeading(wrapper, heading, scrollTo);
    expect(button(wrapper, "제출하기")).toBeUndefined();
  });

  it.each([
    ["OPEN", "상담 내용"], ["SUBMITTED", "이미 제출한 질문지입니다"],
    ["EXPIRED", "링크 사용 기간이 지났습니다"], ["VERSION", "질문지가 새로 바뀌었습니다"],
    ["NOT_FOUND", "링크를 확인할 수 없습니다"], ["NETWORK", "질문지를 불러오지 못했습니다"],
  ] as const)("첫 열기에서는 초점을 유지하고 다시 시도한 %s 결과의 제목으로 이동한다", async (result, heading) => {
    const api = installFakePublicQuestionnaireApi(); const scrollTo = trackScroll();
    api.failNext("/public/questionnaire/open", { status: 0, network: true });
    const wrapper = await open();
    expect(wrapper.get("h1").text()).toBe("질문지를 불러오지 못했습니다");
    expect(document.activeElement).toBe(document.body);
    expect(scrollTo).not.toHaveBeenCalled();
    if (result === "VERSION") api.state.definitionVersion = "v9-unknown";
    else if (result === "NOT_FOUND") api.failNext("/public/questionnaire/open", { status: 404, code: "NOT_FOUND" });
    else if (result === "NETWORK") api.failNext("/public/questionnaire/open", { status: 0, network: true });
    else api.state.linkState = result;
    focusButton(wrapper, "다시 시도");
    api.holdNext("/public/questionnaire/open");
    await click(wrapper, "다시 시도");
    expect(wrapper.get("h1").text()).toBe("질문지를 불러오고 있습니다");
    expect(scrollTo).not.toHaveBeenCalled();
    api.release("/public/questionnaire/open"); await flushPromises();
    expectHeading(wrapper, heading, scrollTo);
  });

  it("재시도 응답 전에 화면을 떠나면 늦은 응답으로 초점·스크롤을 옮기지 않는다", async () => {
    const api = installFakePublicQuestionnaireApi();
    api.failNext("/public/questionnaire/open", { status: 0, network: true });
    const wrapper = await open(); const scrollTo = trackScroll();
    api.holdNext("/public/questionnaire/open");
    await click(wrapper, "다시 시도");
    wrapper.unmount(); mounted.splice(mounted.indexOf(wrapper), 1);
    const outside = document.createElement("button"); document.body.append(outside); outside.focus();
    api.release("/public/questionnaire/open"); await flushPromises();
    expect(document.activeElement).toBe(outside);
    expect(scrollTo).not.toHaveBeenCalled();
  });
});

it.each([["C04", "상담 내용"], ["P05", "불편 부위와 느낌"]])("실제 %s 점수 설명은 입력과 연결된 눈금 한 번만 표시한다", async (id, heading) => {
  installFakePublicQuestionnaireApi(); const wrapper = await open();
  await wrapper.get('input[value="PAIN_INSOLE"]').setValue(true);
  for (let i = 0; i < 20 && wrapper.get("h1").text() !== heading; i++) await click(wrapper, "다음");
  const card = wrapper.get(`[data-question-id="${id}"]`);
  expect(card.findAll("p")).toHaveLength(1);
  expect(card.get("p").text()).toBe("0 불편 없음 · 10 가장 심함");
  expect(card.get("fieldset").attributes("aria-describedby")).toBe(card.get("p").attributes("id"));
});
