import { webcrypto } from "node:crypto";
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

vi.mock("../../services/media", async (original) => ({ ...await original<typeof import("../../services/media")>(), listMedia: vi.fn(), removeMedia: vi.fn(), completeMediaUpload: vi.fn(), prepareMediaUpload: vi.fn(), requestMediaUpload: vi.fn(), putMediaFile: vi.fn(), fetchMediaBlob: vi.fn() }));
vi.mock("../../services/questionnairePhoto", async importOriginal => ({
  ...await importOriginal<typeof import("../../services/questionnairePhoto")>(),
  prepareQuestionnairePhoto: async (file: File) => file,
}));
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
  if (initial) await wrapper.get('[data-question-id="C01"] input[value="NAIL"]').setValue(true);
  for (let step = 0; step < 20 && button(wrapper, "다음"); step++) { await fillStep(wrapper); await click(wrapper, "다음"); }
}
const submits = (api: ReturnType<typeof installFakePublicQuestionnaireApi>) => api.state.requests.filter(request => request.path === "/public/questionnaire/submit");

describe("T09 공개 질문지 사진 첨부 · 가짜 API", () => {
  it("restores uploaded photos from the same questionnaire link after remount and submits their IDs", async () => {
    const photo = syntheticMediaAsset({ source: "QUESTIONNAIRE" });
    list.mockResolvedValue(syntheticMediaList());
    vi.mocked(media.prepareMediaUpload).mockResolvedValue(syntheticUploadBody());
    vi.mocked(media.requestMediaUpload).mockResolvedValue({ asset: { ...photo, status: "PENDING" }, uploadUrl: "https://storage.example.test/synthetic", expiresAt: "2026-10-13T01:00:00.000Z" });
    vi.mocked(media.putMediaFile).mockResolvedValue();
    vi.mocked(media.completeMediaUpload).mockImplementation(async () => {
      list.mockResolvedValue(syntheticMediaList([photo]));
      return photo;
    });
    const api = installFakePublicQuestionnaireApi(); const wrapper = await open();
    await fillToReview(wrapper); await click(wrapper, "이전");
    const file = new File(["synthetic"], "synthetic.png", { type: "image/png" });
    await click(wrapper, "이미지 업로드");
    const gallery = bodyGet('[data-test="public-gallery-input"]');
    Object.defineProperty(gallery.element, "files", { value: [file], configurable: true });
    await gallery.trigger("change"); await flushPromises();
    expect(wrapper.findAll('[data-media-id]')).toHaveLength(1);
    mounted.pop()!.unmount();
    const reopened = await open(); await fillToReview(reopened);
    expect(reopened.text()).toContain("제출할 사진 1장");
    expect(media.putMediaFile).toHaveBeenCalledOnce();
    await click(reopened, "제출하기"); expect(submits(api)[0]!.body!.mediaIds).toEqual([photo.id]);
  });
  it("restores the review step and a submitted photo removed during revision", async () => {
    vi.stubGlobal("crypto", webcrypto);
    const photo = syntheticMediaAsset({ source: "QUESTIONNAIRE" });
    const other = syntheticMediaAsset({ source: "QUESTIONNAIRE", id: "00000000-0000-4000-8000-000000000902" });
    list.mockResolvedValue(syntheticMediaList([photo, other]));
    const api = installFakePublicQuestionnaireApi({ expiresAt: "2099-10-10T00:00:00.000Z" });
    const first = await open(); await fillToReview(first); await click(first, "제출하기");
    expect(api.state.submission?.mediaIds).toEqual([photo.id, other.id]);
    mounted.pop()!.unmount();
    const editing = await open(); await click(editing, "답변 수정");
    await fillToReview(editing, false); await click(editing, "이전");
    await editing.get(`[data-media-id="${photo.id}"] [data-test="remove"]`).trigger("click");
    await click(editing, "다음");
    await vi.waitFor(() => {
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(false);
    });
    mounted.pop()!.unmount();
    const reopened = await open();
    await vi.waitFor(() => expect(reopened.get("h1").text()).toBe("답변 확인"));
    await vi.waitFor(() => expect(reopened.text()).toContain("제출할 사진 1장"));
    expect(reopened.find(`[data-media-id="${photo.id}"]`).exists()).toBe(false);
    expect(reopened.find(`[data-media-id="${other.id}"]`).exists()).toBe(true);
  });
  it("loads only when the photo step is opened and freezes ready attachment IDs with the unknown submission", async () => {
    const api = installFakePublicQuestionnaireApi(); const wrapper = await open(); expect(list).not.toHaveBeenCalled();
    await fillToReview(wrapper); expect(list).toHaveBeenCalledWith({ kind: "public", token: syntheticQuestionnaireToken }); expect(list).toHaveBeenCalledOnce();
    expect(wrapper.text()).toContain("제출할 사진 1장");
    api.failNext("/public/questionnaire/submit", { status: 0, network: true }); await click(wrapper, "제출하기");
    expect(submits(api)[0]!.body!.mediaIds).toEqual([syntheticMediaAsset().id]);
    expect(wrapper.get('.media-card [data-test="remove"]').attributes("disabled")).toBeDefined();
    expect(button(wrapper, "이미지 업로드").attributes("disabled")).toBeDefined();
    await click(wrapper, "같은 답변으로 다시 확인"); expect(submits(api)[1]!.body).toEqual(submits(api)[0]!.body); expect(wrapper.text()).toContain("답변이 접수되었습니다");
    const event = new Event("beforeunload", { cancelable: true }); window.dispatchEvent(event); expect(event.defaultPrevented).toBe(false);
  });
  it("removes a submitted photo from the gallery without a prompt and applies the change on resubmission", async () => {
    const photo = syntheticMediaAsset({ source: "QUESTIONNAIRE" });
    const api = installFakePublicQuestionnaireApi();
    const first = await open(); await fillToReview(first); await click(first, "제출하기");
    expect(api.state.submission?.mediaIds).toEqual([photo.id]);

    const editing = await open(); await click(editing, "답변 수정");
    await fillToReview(editing, false); await click(editing, "이전");
    const preview = editing.get(".media-card img");
    await preview.trigger("click"); await flushPromises();
    expect(bodyFind('[role="dialog"]')).toBeNull();
    expect(preview.element.closest("button")).toBeNull();
    expect(button(editing, "이미지 업로드").attributes("disabled")).toBeUndefined();
    await editing.get('[data-media-id] [data-test="remove"]').trigger("click"); await flushPromises();
    expect(bodyFind('[role="alertdialog"]')).toBeNull();
    expect(editing.find(`[data-media-id="${photo.id}"]`).exists()).toBe(false);
    expect(media.removeMedia).not.toHaveBeenCalled();
    expect(api.state.submission?.mediaIds).toEqual([photo.id]);
    await click(editing, "다음"); await click(editing, "제출하기");
    expect(submits(api).at(-1)?.body).toMatchObject({ expectedSubmissionVersion: 1, revisionMediaIds: [] });
    expect(api.state.submission?.mediaIds).toEqual([]);
  });
  it("recovers a pending photo that reached storage before a refresh", async () => {
    const photo = syntheticMediaAsset({ source: "QUESTIONNAIRE" });
    list.mockResolvedValue(syntheticMediaList([{ ...photo, status: "PENDING" }]));
    vi.mocked(media.completeMediaUpload).mockResolvedValue(photo);
    const api = installFakePublicQuestionnaireApi(); const wrapper = await open(); await fillToReview(wrapper);
    expect(media.completeMediaUpload).toHaveBeenCalledExactlyOnceWith({ kind: "public", token: syntheticQuestionnaireToken }, photo.id);
    expect(media.putMediaFile).not.toHaveBeenCalled();
    expect(button(wrapper, "제출하기").attributes("disabled")).toBeUndefined();
    await click(wrapper, "제출하기"); expect(submits(api)[0]!.body!.mediaIds).toEqual([photo.id]);
  });
  it("blocks the first pending or failed photo list and attaches existing ready photos after retry", async () => {
    let rejectList!: (error: Error) => void;
    list.mockImplementationOnce(() => new Promise((_resolve, reject) => { rejectList = reject; }));
    list.mockRejectedValue(new ApiError(0, "NETWORK_ERROR"));
    const api = installFakePublicQuestionnaireApi(); const wrapper = await open(); await fillToReview(wrapper);
    expect(button(wrapper, "제출하기").attributes("disabled")).toBeDefined();
    await click(wrapper, "제출하기"); expect(submits(api)).toHaveLength(0);
    rejectList(new ApiError(0, "NETWORK_ERROR")); await flushPromises();
    expect(button(wrapper, "제출하기").attributes("disabled")).toBeDefined();
    await click(wrapper, "제출하기"); expect(submits(api)).toHaveLength(0);
    await click(wrapper, "이전"); expect(wrapper.text()).toContain("파일 목록을 확인하지 못했습니다");
    const photo = syntheticMediaAsset({ source: "QUESTIONNAIRE" });
    list.mockResolvedValue(syntheticMediaList([photo]));
    window.dispatchEvent(new Event("online")); await flushPromises(); await click(wrapper, "다음");
    expect(button(wrapper, "제출하기").attributes("disabled")).toBeUndefined();
    await click(wrapper, "제출하기");
    expect(submits(api)[0]!.body!.mediaIds).toEqual([syntheticMediaAsset().id]);
  });
  it("allows a pain-only submission with no photos attached", async () => {
    list.mockResolvedValue(syntheticMediaList());
    const api = installFakePublicQuestionnaireApi(); const wrapper = await open();
    await wrapper.get('[data-question-id="C01"] input[value="PAIN_INSOLE"]').setValue(true);
    await fillToReview(wrapper, false);
    expect(list).not.toHaveBeenCalled(); expect(wrapper.find(".media-panel").exists()).toBe(false);
    expect(button(wrapper, "제출하기").attributes("disabled")).toBeUndefined();
    await click(wrapper, "제출하기"); expect(submits(api)[0]!.body!.mediaIds).toEqual([]);
  });
  it("automatically attaches a registered photo without a checkbox", async () => {
    const api = installFakePublicQuestionnaireApi(); const wrapper = await open(); await fillToReview(wrapper); await click(wrapper, "이전");
    expect(wrapper.find('.media-card input[type="checkbox"]').exists()).toBe(false);
    await click(wrapper, "다음"); await click(wrapper, "제출하기");
    expect(submits(api)[0]!.body!.mediaIds).toEqual([syntheticMediaAsset().id]);
  });
  it("excludes previously uploaded photos when the nail concern is removed", async () => {
    const api = installFakePublicQuestionnaireApi(); const wrapper = await open(); await fillToReview(wrapper);
    await wrapper.findAll(".review-section button")[0]!.trigger("click"); await flushPromises();
    await wrapper.get('[data-question-id="C01"] input[value="PAIN_INSOLE"]').setValue(true); await flushPromises();
    expect(wrapper.find(".media-panel").exists()).toBe(false);
    await fillToReview(wrapper, false); await click(wrapper, "제출하기");
    expect(submits(api)[0]!.body!.mediaIds).toEqual([]); expect(media.removeMedia).not.toHaveBeenCalled();
    expect((submits(api)[0]!.body!.answers as Record<string, unknown>).C01).toEqual(["PAIN_INSOLE"]);
  });
});


it("처음 작성하는 공개 설문지에서 ×를 누르면 확인창 없이 등록 사진을 삭제한다", async () => {
  const photo = syntheticMediaAsset({ source: "QUESTIONNAIRE" });
  vi.mocked(media.removeMedia).mockImplementation(async () => {
    list.mockResolvedValue(syntheticMediaList());
    return { ...photo, status: "REMOVED" };
  });
  installFakePublicQuestionnaireApi();
  const wrapper = await open(); await fillToReview(wrapper); await click(wrapper, "이전");
  const opener = wrapper.get<HTMLButtonElement>('[data-test="remove"]');
  opener.element.focus();
  await opener.trigger("click"); await flushPromises();
  expect(bodyFind('[role="alertdialog"]')).toBeNull();
  expect(media.removeMedia).toHaveBeenCalledExactlyOnceWith({ kind: "public", token: syntheticQuestionnaireToken }, { id: photo.id, version: photo.version });
  expect(wrapper.text()).toContain("등록된 파일이 없습니다.");
  expect(document.activeElement).toBe(button(wrapper, "이미지 업로드").element);
});
