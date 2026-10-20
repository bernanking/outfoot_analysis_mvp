import { createPinia, setActivePinia } from "pinia";
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { createMemoryHistory, createRouter, RouterView } from "vue-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ref } from "vue";
import type { MediaAsset, MediaListResponse } from "@outfoot/contracts";
import MediaPanel from "./MediaPanel.vue";
import { syntheticMediaAsset, syntheticMediaConsultationId, syntheticMediaList, syntheticUploadBody } from "./mediaTest";
import * as media from "../../services/media";
import { ApiError } from "../../services/http";
import { signInForTest } from "../../test/session";
import { useSessionStore } from "../../stores/session";

vi.mock("../../services/media", () => ({ listMedia: vi.fn(), requestMediaUpload: vi.fn(), completeMediaUpload: vi.fn(), prepareMediaUpload: vi.fn(), putMediaFile: vi.fn(), transferMediaFile: vi.fn(), removeMedia: vi.fn(), assessMedia: vi.fn(), saveMediaSlot: vi.fn(), fetchMediaBlob: vi.fn() }));
const api = vi.mocked(media);
const mounted: VueWrapper[] = [];
const access = { kind: "staff" as const, consultationId: syntheticMediaConsultationId };
const button = (wrapper: VueWrapper, label: string) => wrapper.findAll("button").find(item => item.text() === label)!;
const deferred = <T,>() => { let resolve!: (value: T) => void; let reject!: (error: unknown) => void; const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
beforeEach(() => {
  vi.resetAllMocks(); api.listMedia.mockResolvedValue(syntheticMediaList()); api.prepareMediaUpload.mockResolvedValue(syntheticUploadBody());
  api.requestMediaUpload.mockResolvedValue({ asset: syntheticMediaAsset({ status: "PENDING" }), uploadUrl: "https://storage.example.test/synthetic", expiresAt: "2026-10-13T01:00:00.000Z" });
  api.putMediaFile.mockResolvedValue(); api.completeMediaUpload.mockResolvedValue(syntheticMediaAsset());
  vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: vi.fn(() => "blob:synthetic-preview"), revokeObjectURL: vi.fn() }));
});
afterEach(() => { mounted.splice(0).forEach(wrapper => wrapper.unmount()); document.body.innerHTML = ""; });
async function open(props: Partial<InstanceType<typeof MediaPanel>["$props"]> = {}) {
  const pinia = createPinia(); setActivePinia(pinia); const auth = await signInForTest(pinia);
  const selected = ref({ access, ...props });
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/media", component: { components: { MediaPanel }, setup: () => ({ selected }), template: "<MediaPanel v-bind='selected' />" } }, { path: "/away", component: { template: "<p>다른 화면</p>" } }] });
  await router.push("/media"); await router.isReady();
  const wrapper = mount({ components: { RouterView }, template: "<RouterView />" }, { attachTo: document.body, global: { plugins: [pinia, router] } }); mounted.push(wrapper); await flushPromises();
  return { wrapper, router, pinia, auth, selected, panel: () => wrapper.getComponent(MediaPanel) };
}
async function choose(wrapper: VueWrapper) {
  const file = new File(["synthetic image"], "private-name.png", { type: "image/png" });
  Object.defineProperty(wrapper.get('input[type="file"]').element, "files", { value: [file], configurable: true });
  await wrapper.get('input[type="file"]').trigger("change"); return file;
}
async function upload(wrapper: VueWrapper) { const file = await choose(wrapper); await button(wrapper, "파일 올리기").trigger("click"); await flushPromises(); return file; }

describe("T09 파일 화면 · 가짜 업무 API", () => {
  it("Node 전송을 직접 저장소 PUT과 구분하고 상담 전환 시 취소한다", async () => {
    const gate=deferred<void>();api.transferMediaFile.mockReturnValue(gate.promise);
    api.requestMediaUpload.mockResolvedValue({asset:syntheticMediaAsset({status:"PENDING"}),uploadUrl:"http://localhost/api/v1/media/transfer",expiresAt:"2026-10-17T01:00:00.000Z",transport:"NODE_JSON"});
    const {wrapper,selected}=await open();await upload(wrapper);
    expect(api.putMediaFile).not.toHaveBeenCalled();expect(api.transferMediaFile).toHaveBeenCalledOnce();
    const signal=api.transferMediaFile.mock.calls[0]![3]!;expect(signal.aborted).toBe(false);
    selected.value={access:{kind:"staff",consultationId:"00000000-0000-4000-8000-000000000099"}};await flushPromises();
    expect(signal.aborted).toBe(true);gate.resolve();await flushPromises();expect(api.completeMediaUpload).not.toHaveBeenCalled();
  });
  it("separates file status, quality, missing and capture-unavailable and honors readonly permissions", async () => {
    api.listMedia.mockResolvedValue(syntheticMediaList([syntheticMediaAsset()], false));
    const { wrapper } = await open({ footprintRequired: true });
    expect(wrapper.text()).toContain("좌우 발도장 · 기본 필요"); expect(wrapper.text()).toContain("미제공"); expect(wrapper.text()).toContain("촬영 불가");
    expect(wrapper.text()).toContain("파일 등록 완료 · 품질 확인 필요"); expect(wrapper.text()).toContain("조회 전용");
    expect(wrapper.find('input[type="file"]').exists()).toBe(false); expect(button(wrapper, "파일 삭제")).toBeUndefined(); expect(button(wrapper, "사진 보기")).toBeDefined();
  });
  it("waits for verified completion before reporting ready and keeps file names out of reservation requests", async () => {
    const finished = deferred<MediaAsset>(); api.completeMediaUpload.mockReturnValue(finished.promise);
    const { wrapper, panel } = await open(); const file = await upload(wrapper);
    expect(api.requestMediaUpload).toHaveBeenCalledWith(access, syntheticUploadBody());
    expect(api.putMediaFile).toHaveBeenCalledWith("https://storage.example.test/synthetic", file, expect.any(AbortSignal));
    expect(JSON.stringify(api.requestMediaUpload.mock.calls)).not.toContain(file.name);
    expect(panel().emitted("state")!.at(-1)![0]).toMatchObject({ busy: true, unresolved: true, readyIds: [] });
    api.listMedia.mockResolvedValue(syntheticMediaList([syntheticMediaAsset()])); finished.resolve(syntheticMediaAsset()); await flushPromises();
    expect(panel().emitted("state")!.at(-1)![0]).toMatchObject({ busy: false, unresolved: false, readyIds: [syntheticMediaAsset().id] });
    expect(wrapper.text()).toContain("파일 처리 결과를 확인했습니다");
  });
  it("retries an unknown reservation with the same request key and original File", async () => {
    api.requestMediaUpload.mockRejectedValueOnce(new ApiError(0, "NETWORK_ERROR"));
    const { wrapper } = await open(); const file = await upload(wrapper);
    expect(wrapper.text()).toContain("파일 처리 결과 확인 필요"); expect(wrapper.get("fieldset.media-upload").attributes("disabled")).toBeDefined();
    await button(wrapper, "같은 파일 요청 다시 확인").trigger("click"); await flushPromises();
    expect(api.requestMediaUpload.mock.calls[0]![1]).toEqual(api.requestMediaUpload.mock.calls[1]![1]); expect(api.prepareMediaUpload).toHaveBeenCalledOnce();
    expect(api.putMediaFile).toHaveBeenCalledWith(expect.any(String), file, expect.any(AbortSignal));
  });
  it("checks completion after an unknown PUT without uploading the object again", async () => {
    api.putMediaFile.mockRejectedValueOnce(new ApiError(0, "NETWORK_ERROR"));
    const { wrapper } = await open(); await upload(wrapper);
    expect(api.completeMediaUpload).not.toHaveBeenCalled();
    await button(wrapper, "같은 파일 요청 다시 확인").trigger("click"); await flushPromises();
    expect(api.putMediaFile).toHaveBeenCalledOnce(); expect(api.completeMediaUpload).toHaveBeenCalledWith(access, syntheticMediaAsset().id);
  });
  it.each(["reserve", "put"] as const)("serializes a list reload and an unknown %s retry, then requires a post-change list", async stage => {
    if (stage === "reserve") api.requestMediaUpload.mockRejectedValueOnce(new ApiError(0, "NETWORK_ERROR"));
    else api.putMediaFile.mockRejectedValueOnce(new ApiError(0, "NETWORK_ERROR"));
    const { wrapper, panel } = await open({ access: { kind: "public", token: "SyntheticPublicMediaToken" } });
    const file = await upload(wrapper);
    const oldList = deferred<MediaListResponse>(); api.listMedia.mockReturnValueOnce(oldList.promise);
    await button(wrapper, "파일 목록 다시 확인").trigger("click"); await flushPromises();
    const reservations = api.requestMediaUpload.mock.calls.length;
    expect(button(wrapper, "같은 파일 요청 다시 확인").attributes("disabled")).toBeDefined();
    await button(wrapper, "같은 파일 요청 다시 확인").trigger("click");
    if (stage === "put") {
      expect(button(wrapper, "같은 파일 다시 전송").attributes("disabled")).toBeDefined();
      await button(wrapper, "같은 파일 다시 전송").trigger("click");
    }
    await flushPromises(); expect(api.requestMediaUpload).toHaveBeenCalledTimes(reservations); expect(api.completeMediaUpload).not.toHaveBeenCalled();
    oldList.resolve(syntheticMediaList()); await flushPromises();
    expect(panel().emitted("state")!.at(-1)![0]).toMatchObject({ unresolved: true });
    const freshList = deferred<MediaListResponse>(); api.listMedia.mockReturnValueOnce(freshList.promise);
    await button(wrapper, stage === "put" ? "같은 파일 다시 전송" : "같은 파일 요청 다시 확인").trigger("click"); await flushPromises();
    expect(api.requestMediaUpload.mock.calls[1]![1]).toEqual(api.requestMediaUpload.mock.calls[0]![1]);
    expect(api.prepareMediaUpload).toHaveBeenCalledOnce(); expect(api.putMediaFile).toHaveBeenLastCalledWith(expect.any(String), file, expect.any(AbortSignal));
    expect(panel().emitted("state")!.at(-1)![0]).toMatchObject({ readyIds: [syntheticMediaAsset().id], busy: true, unresolved: true });
    freshList.resolve(syntheticMediaList([syntheticMediaAsset()])); await flushPromises();
    expect(panel().emitted("state")!.at(-1)![0]).toMatchObject({ readyIds: [syntheticMediaAsset().id], busy: false, unresolved: false });
  });
  it("keeps an unknown request frozen across a failed reload and requires explicit restart after a current list", async () => {
    api.completeMediaUpload.mockRejectedValueOnce(new ApiError(0, "NETWORK_ERROR"));
    const { wrapper } = await open(); await upload(wrapper);
    api.listMedia.mockRejectedValueOnce(new ApiError(0, "NETWORK_ERROR")); await button(wrapper, "파일 목록 다시 확인").trigger("click"); await flushPromises();
    expect(button(wrapper, "현재 목록으로 새 작업 시작").attributes("disabled")).toBeDefined();
    api.listMedia.mockResolvedValue(syntheticMediaList([syntheticMediaAsset()], false)); await button(wrapper, "파일 목록 다시 확인").trigger("click"); await flushPromises();
    expect(wrapper.text()).toContain("파일 처리 결과 확인 필요"); await button(wrapper, "현재 목록으로 새 작업 시작").trigger("click"); await flushPromises();
    expect(wrapper.find('input[type="file"]').exists()).toBe(false); expect(wrapper.text()).toContain("조회 전용");
  });
  it("preserves verified uploads and keeps public submission blocked when the following list refresh fails", async () => {
    const { wrapper, panel } = await open({ access: { kind: "public", token: "SyntheticPublicMediaToken" } });
    api.listMedia.mockRejectedValueOnce(new ApiError(0, "NETWORK_ERROR")); await upload(wrapper);
    expect(api.completeMediaUpload).toHaveBeenCalledOnce(); expect(wrapper.text()).toContain("파일 목록을 확인하지 못했습니다");
    expect(panel().emitted("state")!.at(-1)![0]).toMatchObject({ readyIds: [syntheticMediaAsset().id], busy: false, unresolved: true });
    api.listMedia.mockResolvedValue(syntheticMediaList([syntheticMediaAsset()])); await button(wrapper, "파일 목록 다시 확인").trigger("click"); await flushPromises();
    expect(panel().emitted("state")!.at(-1)![0]).toMatchObject({ readyIds: [syntheticMediaAsset().id], unresolved: false });
  });
  it("keeps removed attachments out of ready IDs and blocks submission after an unsuccessful refresh", async () => {
    api.listMedia.mockResolvedValue(syntheticMediaList([syntheticMediaAsset({ source: "QUESTIONNAIRE" })])); api.removeMedia.mockResolvedValue(syntheticMediaAsset({ source: "QUESTIONNAIRE", status: "REMOVED" }));
    const { wrapper, panel } = await open({ access: { kind: "public", token: "SyntheticPublicMediaToken" } });
    api.listMedia.mockRejectedValueOnce(new ApiError(0, "NETWORK_ERROR")); await button(wrapper, "파일 삭제").trigger("click"); await flushPromises();
    expect(panel().emitted("state")!.at(-1)![0]).toMatchObject({ readyIds: [], unresolved: true });
  });
  it("uses current assessment and slot versions and requires unavailability reasons", async () => {
    api.listMedia.mockResolvedValue(syntheticMediaList([syntheticMediaAsset()])); api.assessMedia.mockResolvedValue(syntheticMediaAsset()); api.saveMediaSlot.mockResolvedValue(syntheticMediaList().slots[0]!);
    const { wrapper } = await open(); const card = wrapper.get(".media-card");
    await card.get("select").setValue("UNUSABLE"); await button(wrapper, "품질 확인 기록 저장").trigger("click"); expect(api.assessMedia).not.toHaveBeenCalled();
    await card.get("textarea").setValue("합성 흐림"); await button(wrapper, "품질 확인 기록 저장").trigger("click"); await flushPromises();
    expect(api.assessMedia).toHaveBeenCalledWith(syntheticMediaAsset().id, { version: 0, quality: "UNUSABLE", reason: "합성 흐림" });
    const left = wrapper.get(".media-slots .reference-box"); await left.get("select").setValue("CAPTURE_UNAVAILABLE"); await button(wrapper, "왼쪽 상태 저장").trigger("click"); expect(api.saveMediaSlot).not.toHaveBeenCalled();
    await left.get("textarea").setValue("합성 촬영 불가"); await button(wrapper, "왼쪽 상태 저장").trigger("click"); await flushPromises();
    expect(api.saveMediaSlot).toHaveBeenCalledWith(syntheticMediaConsultationId, "LEFT", { version: 0, state: "CAPTURE_UNAVAILABLE", reason: "합성 촬영 불가" });
  });
  it("limits public types, exposes only selected ready IDs and blocks pending attachments", async () => {
    const asset = syntheticMediaAsset({ source: "QUESTIONNAIRE" }); api.listMedia.mockResolvedValue(syntheticMediaList([asset]));
    const { wrapper, panel, selected } = await open({ access: { kind: "public", token: "SyntheticPublicMediaToken" } });
    expect(wrapper.find('option[value="FOOTPRINT"]').exists()).toBe(false); expect(wrapper.find(".media-slots").exists()).toBe(false);
    expect(panel().emitted("state")!.at(-1)![0]).toMatchObject({ readyIds: [asset.id], unresolved: false });
    await wrapper.get('.media-card input[type="checkbox"]').setValue(false); expect(panel().emitted("state")!.at(-1)![0]).toMatchObject({ readyIds: [] });
    selected.value = { ...selected.value }; await flushPromises(); expect(api.listMedia).toHaveBeenCalledOnce();
    api.listMedia.mockResolvedValue(syntheticMediaList([syntheticMediaAsset({ status: "PENDING" })])); await button(wrapper, "파일 목록 다시 확인").trigger("click"); await flushPromises();
    expect(panel().emitted("state")!.at(-1)![0]).toMatchObject({ unresolved: true, readyIds: [] });
  });
  it("shows only submitted attachment IDs in readonly original answers", async () => {
    api.listMedia.mockResolvedValue(syntheticMediaList([syntheticMediaAsset(), syntheticMediaAsset({ id: "00000000-0000-4000-8000-000000000902" })]));
    const { wrapper } = await open({ readonlyIds: [syntheticMediaAsset().id] }); expect(wrapper.findAll(".media-card")).toHaveLength(1); expect(wrapper.find('input[type="file"]').exists()).toBe(false);
  });
  it("preserves questionnaire originals in staff views while allowing separate quality records", async () => {
    api.listMedia.mockResolvedValue(syntheticMediaList([syntheticMediaAsset({ source: "QUESTIONNAIRE" })]));
    const { wrapper } = await open();
    expect(wrapper.text()).toContain("제출 원본 사진은 보존");
    expect(button(wrapper, "다른 파일로 교체")).toBeUndefined(); expect(button(wrapper, "파일 삭제")).toBeUndefined();
    expect(button(wrapper, "사진 보기")).toBeDefined(); expect(button(wrapper, "품질 확인 기록 저장")).toBeDefined();
  });
  it("guards unsaved quality and slot reasons and preserves their input and original versions across reload", async () => {
    api.listMedia.mockResolvedValue(syntheticMediaList([syntheticMediaAsset()]));
    const { wrapper, router } = await open();
    await wrapper.get(".media-card textarea").setValue("작성 중인 품질 메모");
    await wrapper.get(".media-slots .reference-box textarea").setValue("작성 중인 촬영 메모");
    const event = new Event("beforeunload", { cancelable: true }); window.dispatchEvent(event); expect(event.defaultPrevented).toBe(true);
    await router.push("/away"); await flushPromises(); expect(router.currentRoute.value.path).toBe("/media"); expect(wrapper.text()).toContain("확인하지 않은 파일 작업"); await button(wrapper, "계속 작성").trigger("click");
    const latest = syntheticMediaList([syntheticMediaAsset({ assessment: { version: 3, quality: "USABLE", reason: "다른 직원 기록", recordedAt: "2026-10-13T01:00:00.000Z" } })]); latest.slots[0]!.version = 4; latest.slots[0]!.reason = "다른 직원 촬영 사유"; api.listMedia.mockResolvedValue(latest);
    await button(wrapper, "파일 목록 다시 확인").trigger("click"); await flushPromises();
    expect((wrapper.get(".media-card textarea").element as HTMLTextAreaElement).value).toBe("작성 중인 품질 메모");
    expect((wrapper.get(".media-slots .reference-box textarea").element as HTMLTextAreaElement).value).toBe("작성 중인 촬영 메모");
    api.assessMedia.mockRejectedValueOnce(new ApiError(409, "VERSION_CONFLICT")); await button(wrapper, "품질 확인 기록 저장").trigger("click"); await flushPromises();
    expect(api.assessMedia).toHaveBeenCalledWith(syntheticMediaAsset().id, { version: 0, quality: "NEEDS_REVIEW", reason: "작성 중인 품질 메모" });
    await button(wrapper, "파일 목록 다시 확인").trigger("click"); await flushPromises(); await button(wrapper, "현재 목록으로 새 작업 시작").trigger("click");
    expect((wrapper.get(".media-card textarea").element as HTMLTextAreaElement).value).toBe("다른 직원 기록");
    expect((wrapper.get(".media-slots .reference-box textarea").element as HTMLTextAreaElement).value).toBe("다른 직원 촬영 사유");
  });
  it("keeps preview rotation local and revokes object URLs on close and session end", async () => {
    api.listMedia.mockResolvedValue(syntheticMediaList([syntheticMediaAsset()])); api.fetchMediaBlob.mockResolvedValue(new Blob(["synthetic"], { type: "image/png" }));
    const { wrapper, pinia, auth } = await open(); await button(wrapper, "사진 보기").trigger("click"); await flushPromises();
    await button(wrapper, "90도 회전").trigger("click"); expect(wrapper.get(".media-viewer img").attributes("style")).toContain("rotate(90deg)");
    expect(api.assessMedia).not.toHaveBeenCalled(); await button(wrapper, "닫기").trigger("click"); expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:synthetic-preview");
    await button(wrapper, "사진 보기").trigger("click"); await flushPromises(); useSessionStore(pinia).expire("ACCOUNT_DISABLED", auth.stored()!.accessToken); await flushPromises();
    expect(wrapper.find(".media-panel").exists()).toBe(false); expect(URL.revokeObjectURL).toHaveBeenCalledTimes(2);
  });
  it('aborts an outstanding image download when the session ends and ignores its late bytes',async()=>{
    api.listMedia.mockResolvedValue(syntheticMediaList([syntheticMediaAsset()]));
    const slow=deferred<Blob>();api.fetchMediaBlob.mockReturnValue(slow.promise);
    const {wrapper,pinia,auth}=await open();await button(wrapper,'사진 보기').trigger('click');await flushPromises();
    const signal=(api.fetchMediaBlob.mock.calls[0] as unknown as [unknown,unknown,AbortSignal])[2];
    expect(signal).toBeInstanceOf(AbortSignal);
    useSessionStore(pinia).expire('ACCOUNT_DISABLED',auth.stored()!.accessToken);await flushPromises();expect(signal.aborted).toBe(true);
    slow.resolve(new Blob(['synthetic']));await flushPromises();expect(wrapper.find('.media-viewer').exists()).toBe(false);
  });
  it("ignores late upload results after approved busy navigation and clears private state on forced session end", async () => {
    const completed = deferred<MediaAsset>(); api.completeMediaUpload.mockReturnValue(completed.promise);
    const { wrapper, router } = await open(); await upload(wrapper); await router.push("/away"); await flushPromises();
    expect(wrapper.text()).toContain("저장 요청을 처리하는 중"); await button(wrapper, "결과를 보지 않고 이동").trigger("click"); await flushPromises();
    completed.resolve(syntheticMediaAsset()); await flushPromises(); expect(router.currentRoute.value.path).toBe("/away"); expect(wrapper.text()).not.toContain("파일 처리 결과");
    const other = deferred<MediaAsset>(); api.completeMediaUpload.mockReturnValue(other.promise); const next = await open(); await upload(next.wrapper);
    useSessionStore(next.pinia).expire("ACCOUNT_DISABLED", next.auth.stored()!.accessToken); await flushPromises(); other.resolve(syntheticMediaAsset()); await flushPromises(); expect(next.wrapper.find(".media-panel").exists()).toBe(false);
  });
  it("does not apply an old consultation's slow list to the newly selected consultation", async () => {
    const slow = deferred<MediaListResponse>(); api.listMedia.mockReturnValueOnce(slow.promise);
    const { wrapper, selected } = await open(); selected.value = { ...selected.value, access: { kind: "staff", consultationId: "00000000-0000-4000-8000-000000000103" } }; await flushPromises();
    slow.resolve(syntheticMediaList([syntheticMediaAsset()])); await flushPromises(); expect(wrapper.find(".media-card").exists()).toBe(false);
  });
});
