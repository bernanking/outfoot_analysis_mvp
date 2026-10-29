import { createPinia, setActivePinia } from "pinia";
import { flushPromises, mount, type VueWrapper, DOMWrapper } from "@vue/test-utils";
import { createMemoryHistory, createRouter, RouterView } from "vue-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ref } from "vue";
import type { MediaAsset, MediaListResponse, StaffRole } from "@outfoot/contracts";
import MediaPanel from "./MediaPanel.vue";
import { syntheticMediaAsset, syntheticMediaConsultationId, syntheticMediaList, syntheticUploadBody } from "./mediaTest";
import * as media from "../../services/media";
import { ApiError } from "../../services/http";
import { signInForTest } from "../../test/session";
import { useSessionStore } from "../../stores/session";
import { appRoot, bodyButton, bodyFind, bodyGet, topModalLayer } from "../../test/dom";
import { openModalCount } from "../../app/modalStack";

vi.mock("../../services/media", () => ({ listMedia: vi.fn(), requestMediaUpload: vi.fn(), completeMediaUpload: vi.fn(), prepareMediaUpload: vi.fn(), putMediaFile: vi.fn(), transferMediaFile: vi.fn(), removeMedia: vi.fn(), assessMedia: vi.fn(), saveMediaSlot: vi.fn(), fetchMediaBlob: vi.fn() }));
const api = vi.mocked(media);
const mounted: VueWrapper[] = [];
const access = { kind: "staff" as const, consultationId: syntheticMediaConsultationId };
// 지금 조작할 수 있는 층의 버튼: 모달이 열려 있으면 최상위 모달 층(bodyButton과 같은 기준, R1·R7), 아니면 화면.
const button = (wrapper: VueWrapper, label: string) => (topModalLayer() ? [...topModalLayer()!.querySelectorAll("button")].map((item) => new DOMWrapper(item)) : wrapper.findAll("button")).find((item) => item.text() === label)!;
const deferred = <T,>() => { let resolve!: (value: T) => void; let reject!: (error: unknown) => void; const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
beforeEach(() => {
  vi.resetAllMocks(); api.listMedia.mockResolvedValue(syntheticMediaList()); api.prepareMediaUpload.mockResolvedValue(syntheticUploadBody());
  api.requestMediaUpload.mockResolvedValue({ asset: syntheticMediaAsset({ status: "PENDING" }), uploadUrl: "https://storage.example.test/synthetic", expiresAt: "2026-10-13T01:00:00.000Z" });
  api.putMediaFile.mockResolvedValue(); api.completeMediaUpload.mockResolvedValue(syntheticMediaAsset());
  vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: vi.fn(() => "blob:synthetic-preview"), revokeObjectURL: vi.fn() }));
});
afterEach(() => { mounted.splice(0).forEach(wrapper => wrapper.unmount()); document.body.innerHTML = ""; });
async function open(props: Partial<InstanceType<typeof MediaPanel>["$props"]> = {}, role: StaffRole = "PRACTITIONER") {
  const pinia = createPinia(); setActivePinia(pinia); const auth = await signInForTest(pinia, role);
  const selected = ref({ access, ...props });
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/media", component: { components: { MediaPanel }, setup: () => ({ selected }), template: "<MediaPanel v-bind='selected' />" } }, { path: "/away", component: { template: "<p>다른 화면</p>" } }] });
  await router.push("/media"); await router.isReady();
  const wrapper = mount({ components: { RouterView }, template: "<RouterView />" }, { attachTo: appRoot(), global: { plugins: [pinia, router] } }); mounted.push(wrapper); await flushPromises();
  return { wrapper, router, pinia, auth, selected, panel: () => wrapper.getComponent(MediaPanel) };
}
// 테스트 하네스(계획 공통 절): 좌우 발도장이 등록된 목록으로 엽니다. 대화상자가 Teleport되므로 open()은 attachTo: appRoot()입니다(R1·R7).
const footprintIds = { LEFT: "00000000-0000-4000-8000-0000000000f1", RIGHT: "00000000-0000-4000-8000-0000000000f2" } as const;
async function openWithFootprints(sides: Array<"LEFT" | "RIGHT">, canEdit = true, role: StaffRole = "PRACTITIONER") {
  const list = syntheticMediaList(sides.map((side) => syntheticMediaAsset({ id: footprintIds[side], mediaType: "FOOTPRINT", laterality: side, status: "READY" })), canEdit);
  list.slots = list.slots.map((slot) => sides.includes(slot.laterality) ? { ...slot, state: "FILE", mediaId: footprintIds[slot.laterality], reason: null } : slot);
  api.listMedia.mockResolvedValue(list);
  return { ...(await open({}, role)), ids: footprintIds, api };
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
    await bodyButton("파일 삭제").trigger("click"); await flushPromises();   // Task 4: 삭제 확인 창의 확인(공개 질문지 사진도 확인 뒤에만 삭제)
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
    await router.push("/away"); await flushPromises(); expect(router.currentRoute.value.path).toBe("/media"); expect(bodyGet('[role="dialog"]').text()).toContain("확인하지 않은 파일 작업"); await button(wrapper, "계속 작성").trigger("click");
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
    await button(wrapper, "90도 회전").trigger("click"); expect(bodyGet(".media-viewer img").attributes("style")).toContain("rotate(90deg)");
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
    slow.resolve(new Blob(['synthetic']));await flushPromises();expect(bodyFind('.media-viewer')).toBeNull();   // 사진 보기 창은 Teleport되므로 body에서 확인(R7)
  });
  it("ignores late upload results after approved busy navigation and clears private state on forced session end", async () => {
    const completed = deferred<MediaAsset>(); api.completeMediaUpload.mockReturnValue(completed.promise);
    const { wrapper, router } = await open(); await upload(wrapper); await router.push("/away"); await flushPromises();
    expect(bodyGet('[role="dialog"]').text()).toContain("저장 요청을 처리하는 중"); await button(wrapper, "결과를 보지 않고 이동").trigger("click"); await flushPromises();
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
// Task 4 Step 6: 확인 창은 Teleport되므로 body에서 찾습니다(R7). open()은 attachTo: appRoot()로 마운트.
it("파일 삭제는 대상 정보가 있는 확인 뒤에만 요청하고, 취소하면 요청하지 않는다", async () => {
  const { wrapper, api } = await openWithFootprints(["LEFT"]);
  await wrapper.get('[data-test="remove"]').trigger("click"); await flushPromises();
  expect(api.removeMedia).not.toHaveBeenCalled();
  expect(bodyGet('[role="alertdialog"]').text()).toContain("발도장 · 왼쪽");
  await bodyButton("취소").trigger("click"); await flushPromises();
  expect(bodyFind('[role="alertdialog"]')).toBeNull();
  expect(api.removeMedia).not.toHaveBeenCalled();
  await wrapper.get('[data-test="remove"]').trigger("click"); await flushPromises();
  await bodyGet('[role="alertdialog"] [data-test="confirm"]').trigger("click"); await flushPromises();
  expect(api.removeMedia).toHaveBeenCalledTimes(1);
});

// 재검토 P2: 삭제 확인 대상은 고른 때의 접근·세대에 묶입니다. 상담·공개 링크·세션 경계를 넘으면 사라지고 요청하지 않습니다.
describe("삭제 확인 대상의 수명", () => {
  const otherConsultationId = "00000000-0000-4000-8000-000000000104";
  // 확인 창이 (잘못) 남아 있으면 사용자가 확인을 누른 것처럼 눌러 실제 요청 여부를 봅니다. 정상이면 창이 없어 아무것도 하지 않습니다.
  const confirmIfShown = async () => { await bodyFind('[role="alertdialog"] [data-test="confirm"]')?.trigger("click"); await flushPromises(); };
  const noModalLeft = () => { expect(bodyFind('[role="alertdialog"]')).toBeNull(); expect(openModalCount()).toBe(0); expect(document.querySelectorAll("#modal-root > .modal-layer")).toHaveLength(0); expect(appRoot().hasAttribute("inert")).toBe(false); };
  it("상담 A에서 연 확인 창은 상담 B로 바뀌면 닫히고 A의 파일 삭제를 보내지 않는다", async () => {
    const { wrapper, selected } = await openWithFootprints(["LEFT"]);
    await wrapper.get('[data-test="remove"]').trigger("click"); await flushPromises();
    expect(openModalCount()).toBe(1);
    selected.value = { ...selected.value, access: { kind: "staff", consultationId: otherConsultationId } }; await flushPromises();
    await confirmIfShown();
    expect(api.removeMedia).not.toHaveBeenCalled(); noModalLeft();
  });
  it("공개 링크 토큰이 바뀌면 이전 링크에서 연 확인 창이 닫히고 삭제를 보내지 않는다", async () => {
    api.listMedia.mockResolvedValue(syntheticMediaList([syntheticMediaAsset({ source: "QUESTIONNAIRE" })]));
    const { wrapper, selected } = await open({ access: { kind: "public", token: "SyntheticPublicMediaToken" } });
    await button(wrapper, "파일 삭제").trigger("click"); await flushPromises();
    expect(openModalCount()).toBe(1);
    selected.value = { ...selected.value, access: { kind: "public", token: "SyntheticPublicMediaTokenOther" } }; await flushPromises();
    await confirmIfShown();
    expect(api.removeMedia).not.toHaveBeenCalled(); noModalLeft();
  });
  it("세션이 끝났다가 다시 로그인해도 이전 확인 창이 되살아나지 않는다", async () => {
    const { wrapper, pinia, auth } = await openWithFootprints(["LEFT"]);
    await wrapper.get('[data-test="remove"]').trigger("click"); await flushPromises();
    useSessionStore(pinia).expire("ACCOUNT_DISABLED", auth.stored()!.accessToken); await flushPromises();
    noModalLeft();
    await signInForTest(pinia); await flushPromises();
    expect(wrapper.find(".media-panel").exists()).toBe(true);
    noModalLeft(); await confirmIfShown(); expect(api.removeMedia).not.toHaveBeenCalled();
  });
  it("확인 창을 연 채 화면을 떠나면 모달 순서·층·#app inert를 남기지 않는다", async () => {
    const { wrapper, router } = await openWithFootprints(["LEFT"]);
    await wrapper.get('[data-test="remove"]').trigger("click"); await flushPromises();
    expect(openModalCount()).toBe(1); expect(appRoot().hasAttribute("inert")).toBe(true);
    await router.push("/away"); await flushPromises();
    expect(wrapper.findComponent(MediaPanel).exists()).toBe(false); noModalLeft(); expect(api.removeMedia).not.toHaveBeenCalled();
  });
  it("같은 접근에서 확인하면 고른 파일의 ID·버전과 그때의 접근으로 한 번만 보낸다", async () => {
    const { wrapper } = await openWithFootprints(["LEFT"]);
    await wrapper.get('[data-test="remove"]').trigger("click"); await flushPromises();
    await bodyGet('[role="alertdialog"] [data-test="confirm"]').trigger("click"); await flushPromises();
    expect(api.removeMedia).toHaveBeenCalledOnce(); expect(api.removeMedia).toHaveBeenCalledWith(access, { id: footprintIds.LEFT, version: 2 }); noModalLeft();
  });
  it("확인 창을 연 사이 편집할 수 없게 되면 확인해도 삭제를 보내지 않는다", async () => {
    const { wrapper, selected } = await openWithFootprints(["LEFT"]);
    await wrapper.get('[data-test="remove"]').trigger("click"); await flushPromises();
    selected.value = { ...selected.value, disabled: true }; await flushPromises();
    await confirmIfShown();
    expect(api.removeMedia).not.toHaveBeenCalled(); noModalLeft();
  });
});
