import PrimeVue from "primevue/config";
import { createPinia, setActivePinia } from "pinia";
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { createMemoryHistory } from "vue-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import QuestionnairePage from "../../pages/QuestionnairePage.vue";
import { createAppRouter } from "../../router";
import { installFakePublicQuestionnaireApi, syntheticQuestionnaireToken } from "../../test/publicQuestionnaireApi";
import { syntheticMediaAsset, syntheticMediaList, syntheticUploadBody } from "../media/mediaTest";
import * as media from "../../services/media";
import { appRoot, bodyFind, bodyGet, chooseOption, closeOptionList, dropdownTrigger, openOptions } from "../../test/dom";
import { ApiError } from "../../services/http";
import type { MediaListResponse } from "@outfoot/contracts";

vi.mock("../../services/media", async (original) => ({ ...await original<typeof import("../../services/media")>(), listMedia: vi.fn(), removeMedia: vi.fn(), completeMediaUpload: vi.fn(), prepareMediaUpload: vi.fn(), requestMediaUpload: vi.fn(), putMediaFile: vi.fn(), fetchMediaBlob: vi.fn() }));
const mounted: VueWrapper[] = [];
const list = vi.mocked(media.listMedia);
beforeEach(() => {
  vi.resetAllMocks();
  list.mockResolvedValue(syntheticMediaList([syntheticMediaAsset({ source: "QUESTIONNAIRE" })]));
  vi.mocked(media.fetchMediaBlob).mockResolvedValue(new Blob(["synthetic"], { type: "image/png" }));
  vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: vi.fn(() => "blob:synthetic-preview"), revokeObjectURL: vi.fn() }));
});
afterEach(() => { mounted.splice(0).forEach(wrapper => wrapper.unmount()); document.body.innerHTML = ""; });
const button = (wrapper: VueWrapper, label: string) => wrapper.findAll("button").find(item => item.text() === label)!;
async function click(wrapper: VueWrapper, label: string) { await button(wrapper, label).trigger("click"); await flushPromises(); }
async function open() {
  const pinia = createPinia(); setActivePinia(pinia); const router = createAppRouter(createMemoryHistory()); await router.push(`/q#${syntheticQuestionnaireToken}`); await router.isReady();
  const wrapper = mount(QuestionnairePage, { attachTo: appRoot(), global: { plugins: [PrimeVue, pinia, router] } }); mounted.push(wrapper); await flushPromises(); return wrapper;
}
async function fillStep(wrapper: VueWrapper) {
  for (let pass = 0; pass < 3; pass++) {
    for (const group of wrapper.findAll("fieldset[data-field-id]")) { const inputs = group.findAll("input"); if (!inputs.some(input => (input.element as HTMLInputElement).checked)) await inputs[0]!.setValue(true); }
    for (const select of wrapper.findAll('.ui-select-field[data-field-id]')) {
      if (dropdownTrigger(select).attributes("aria-disabled") === "true") continue;
      const list = await openOptions(select);
      const choices = list.findAll('[role="option"]');
      const firstAnswer = choices[1]?.attributes("aria-label");
      if (choices[0]?.attributes("aria-selected") === "true" && firstAnswer) await chooseOption(select, firstAnswer);
      else await closeOptionList(select);
    }
    for (const area of wrapper.findAll("label[data-field-id] textarea")) if (!(area.element as HTMLTextAreaElement).value) await area.setValue("합성 답변");
    await flushPromises();
  }
}
async function fillToReview(wrapper: VueWrapper, initial = true) {
  if (initial) { await click(wrapper, "다음"); await wrapper.get('[data-question-id="C01"] input[value="NAIL"]').setValue(true); }
  for (let step = 0; step < 20 && button(wrapper, "다음"); step++) { await fillStep(wrapper); await click(wrapper, "다음"); }
}
const submits = (api: ReturnType<typeof installFakePublicQuestionnaireApi>) => api.state.requests.filter(request => request.path === "/public/questionnaire/submit");

describe("T09 공개 질문지 사진 첨부 · 가짜 API", () => {
  it("keeps submission blocked across an old list, upload retry and failed post-change list, then submits the verified photo", async () => {
    list.mockResolvedValue(syntheticMediaList());
    vi.mocked(media.prepareMediaUpload).mockResolvedValue(syntheticUploadBody());
    vi.mocked(media.requestMediaUpload).mockRejectedValueOnce(new ApiError(0, "NETWORK_ERROR")).mockResolvedValue({ asset: syntheticMediaAsset({ status: "PENDING" }), uploadUrl: "https://storage.example.test/synthetic", expiresAt: "2026-10-13T01:00:00.000Z" });
    vi.mocked(media.putMediaFile).mockResolvedValue();
    vi.mocked(media.completeMediaUpload).mockResolvedValue(syntheticMediaAsset({ source: "QUESTIONNAIRE" }));
    const api = installFakePublicQuestionnaireApi(); const wrapper = await open(); await fillToReview(wrapper); await click(wrapper, "이전");
    const file = new File(["synthetic"], "synthetic.png", { type: "image/png" });
    Object.defineProperty(wrapper.get('input[type="file"]').element, "files", { value: [file], configurable: true });
    await wrapper.get('input[type="file"]').trigger("change"); await click(wrapper, "파일 올리기");
    let resolveOld!: (value: MediaListResponse) => void;
    list.mockImplementationOnce(() => new Promise(resolve => { resolveOld = resolve; }));
    await click(wrapper, "파일 목록 다시 확인"); await click(wrapper, "같은 파일 요청 다시 확인");
    expect(media.requestMediaUpload).toHaveBeenCalledOnce();
    await click(wrapper, "다음"); await click(wrapper, "제출하기"); expect(submits(api)).toHaveLength(0);
    resolveOld(syntheticMediaList()); await flushPromises();
    expect(button(wrapper, "제출하기").attributes("disabled")).toBeDefined();
    await click(wrapper, "이전");
    let rejectFresh!: (error: Error) => void;
    list.mockImplementationOnce(() => new Promise((_resolve, reject) => { rejectFresh = reject; }));
    await click(wrapper, "같은 파일 요청 다시 확인"); await click(wrapper, "다음");
    expect(media.requestMediaUpload).toHaveBeenCalledTimes(2);
    expect(vi.mocked(media.requestMediaUpload).mock.calls[1]![1]).toEqual(vi.mocked(media.requestMediaUpload).mock.calls[0]![1]);
    expect(media.putMediaFile).toHaveBeenCalledWith(expect.any(String), file, expect.any(AbortSignal));
    expect(wrapper.text()).toContain("제출할 사진 1장");
    expect(button(wrapper, "제출하기").attributes("disabled")).toBeDefined();
    rejectFresh(new ApiError(0, "NETWORK_ERROR")); await flushPromises();
    await click(wrapper, "제출하기"); expect(submits(api)).toHaveLength(0);
    await click(wrapper, "이전"); list.mockResolvedValue(syntheticMediaList([syntheticMediaAsset({ source: "QUESTIONNAIRE" })]));
    await click(wrapper, "파일 목록 다시 확인"); await click(wrapper, "다음"); await click(wrapper, "제출하기");
    expect(submits(api)).toHaveLength(1); expect(submits(api)[0]!.body!.mediaIds).toEqual([syntheticMediaAsset().id]);
  });
  it("loads only when the photo step is opened and freezes ready attachment IDs with the unknown submission", async () => {
    const api = installFakePublicQuestionnaireApi(); const wrapper = await open(); expect(list).not.toHaveBeenCalled();
    await fillToReview(wrapper); expect(list).toHaveBeenCalledWith({ kind: "public", token: syntheticQuestionnaireToken }); expect(list).toHaveBeenCalledOnce();
    expect(wrapper.text()).toContain("제출할 사진 1장");
    api.failNext("/public/questionnaire/submit", { status: 0, network: true }); await click(wrapper, "제출하기");
    expect(submits(api)[0]!.body!.mediaIds).toEqual([syntheticMediaAsset().id]);
    expect(wrapper.get('.media-card input[type="checkbox"]').attributes("disabled")).toBeDefined();
    expect(button(wrapper, "파일 목록 다시 확인").attributes("disabled")).toBeDefined();
    await click(wrapper, "같은 답변으로 다시 확인"); expect(submits(api)[1]!.body).toEqual(submits(api)[0]!.body); expect(wrapper.text()).toContain("답변이 접수되었습니다");
    const event = new Event("beforeunload", { cancelable: true }); window.dispatchEvent(event); expect(event.defaultPrevented).toBe(false);
  });
  it("blocks submission for a pending file until the current list confirms completion", async () => {
    list.mockResolvedValue(syntheticMediaList([syntheticMediaAsset({ source: "QUESTIONNAIRE", status: "PENDING" })]));
    const api = installFakePublicQuestionnaireApi(); const wrapper = await open(); await fillToReview(wrapper);
    expect(button(wrapper, "제출하기").attributes("disabled")).toBeDefined(); expect(wrapper.text()).toContain("사진 처리를 확인한 뒤 제출"); expect(submits(api)).toHaveLength(0);
    await click(wrapper, "이전"); list.mockResolvedValue(syntheticMediaList([syntheticMediaAsset({ source: "QUESTIONNAIRE" })])); await click(wrapper, "파일 목록 다시 확인"); await click(wrapper, "다음");
    expect(button(wrapper, "제출하기").attributes("disabled")).toBeUndefined(); await click(wrapper, "제출하기"); expect(submits(api)[0]!.body!.mediaIds).toEqual([syntheticMediaAsset().id]);
  });
  it("blocks the first pending or failed photo list and attaches existing ready photos after retry", async () => {
    let rejectList!: (error: Error) => void;
    list.mockImplementationOnce(() => new Promise((_resolve, reject) => { rejectList = reject; }));
    const api = installFakePublicQuestionnaireApi(); const wrapper = await open(); await fillToReview(wrapper);
    expect(button(wrapper, "제출하기").attributes("disabled")).toBeDefined();
    await click(wrapper, "제출하기"); expect(submits(api)).toHaveLength(0);
    rejectList(new Error("synthetic list failure")); await flushPromises();
    expect(button(wrapper, "제출하기").attributes("disabled")).toBeDefined();
    await click(wrapper, "제출하기"); expect(submits(api)).toHaveLength(0);
    await click(wrapper, "이전"); expect(wrapper.text()).toContain("파일 목록을 확인하지 못했습니다");
    await click(wrapper, "파일 목록 다시 확인"); await click(wrapper, "다음");
    expect(button(wrapper, "제출하기").attributes("disabled")).toBeUndefined();
    await click(wrapper, "제출하기");
    expect(submits(api)[0]!.body!.mediaIds).toEqual([syntheticMediaAsset().id]);
  });
  it("allows a pain-only submission with no photos attached", async () => {
    list.mockResolvedValue(syntheticMediaList());
    const api = installFakePublicQuestionnaireApi(); const wrapper = await open();
    await click(wrapper, "다음"); await wrapper.get('[data-question-id="C01"] input[value="PAIN_INSOLE"]').setValue(true);
    await fillToReview(wrapper, false);
    expect(list).toHaveBeenCalledOnce(); expect(button(wrapper, "제출하기").attributes("disabled")).toBeUndefined();
    await click(wrapper, "제출하기"); expect(submits(api)[0]!.body!.mediaIds).toEqual([]);
  });
  it("sends no attachment when a ready photo is deselected, without deleting it", async () => {
    const api = installFakePublicQuestionnaireApi(); const wrapper = await open(); await fillToReview(wrapper); await click(wrapper, "이전");
    await wrapper.get('.media-card input[type="checkbox"]').setValue(false); await click(wrapper, "다음"); await click(wrapper, "제출하기");
    expect(submits(api)[0]!.body!.mediaIds).toEqual([]); expect(media.removeMedia).not.toHaveBeenCalled();
  });
  it("preserves uploaded photos when the concern type changes", async () => {
    const api = installFakePublicQuestionnaireApi(); const wrapper = await open(); await fillToReview(wrapper);
    await wrapper.findAll(".review-section button")[0]!.trigger("click"); await flushPromises();
    await wrapper.get('[data-question-id="C01"] input[value="PAIN_INSOLE"]').setValue(true); await flushPromises();
    expect(wrapper.find(".media-panel").isVisible()).toBe(false);
    await fillToReview(wrapper, false); await click(wrapper, "제출하기");
    expect(submits(api)[0]!.body!.mediaIds).toEqual([syntheticMediaAsset().id]); expect(media.removeMedia).not.toHaveBeenCalled();
    expect((submits(api)[0]!.body!.answers as Record<string, unknown>).C01).toEqual(["PAIN_INSOLE"]);
  });
});


it("공개 사진 삭제는 공통 확인 창에서 취소 초점·Tab·Escape·호출자 복귀를 유지한다", async () => {
  installFakePublicQuestionnaireApi(); const wrapper = await open();
  await click(wrapper, "다음"); await wrapper.get('[data-question-id="C01"] input[value="NAIL"]').setValue(true);
  for (let i = 0; i < 20 && wrapper.get("h1").text() !== "상담 부위 사진"; i++) await click(wrapper, "다음");
  expect(wrapper.get("h1").text()).toBe("상담 부위 사진");
  expect(wrapper.text()).toContain("최대 4장");
  expect(wrapper.text()).toContain("질문지 제출에 첨부");
  const opener = wrapper.get<HTMLButtonElement>('[data-test="remove"]'); opener.element.focus();
  await opener.trigger("click"); await flushPromises();
  const dialog = bodyGet('[role="alertdialog"]');
  expect(dialog.text()).toContain("이 사진은 질문지에 첨부되지 않습니다.");
  expect(document.activeElement?.textContent).toBe("취소");
  expect(appRoot().hasAttribute("inert")).toBe(true);
  await dialog.trigger("keydown", { key: "Tab", shiftKey: true });
  expect(document.activeElement).toBe(dialog.get('[data-test="confirm"]').element);
  await dialog.trigger("keydown", { key: "Escape" }); await flushPromises();
  expect(bodyFind('[role="alertdialog"]')).toBeNull();
  expect(appRoot().hasAttribute("inert")).toBe(false);
  expect(document.activeElement).toBe(opener.element);
  expect(media.removeMedia).not.toHaveBeenCalled();
});
