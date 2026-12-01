import PrimeVue from "primevue/config";
import { createPinia, setActivePinia } from "pinia";
import { flushPromises, mount, type VueWrapper, DOMWrapper } from "@vue/test-utils";
import { createMemoryHistory, createRouter, RouterView } from "vue-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ref } from "vue";
import type { MediaAsset, MediaListResponse, StaffRole } from "@outfoot/contracts";
import MediaPanel from "./MediaPanel.vue";
import { syntheticMediaAsset, syntheticMediaConsultationId, syntheticMediaList, syntheticUploadBody } from "./mediaTest";
import * as media from "../../services/media";
import * as scan from "../../services/footprintScan";
import { ApiError } from "../../services/http";
import { signInForTest } from "../../test/session";
import { useSessionStore } from "../../stores/session";
import { appRoot, bodyButton, bodyFind, bodyGet, chooseOption, dropdownTrigger, topModalLayer } from "../../test/dom";
import { chooseFile } from "../../test/files";
import { stubMatchMedia } from "../../test/media";
import { openModalCount } from "../../app/modalStack";

vi.mock("../../services/media", () => ({ listMedia: vi.fn(), requestMediaUpload: vi.fn(), completeMediaUpload: vi.fn(), prepareMediaUpload: vi.fn(), putMediaFile: vi.fn(), transferMediaFile: vi.fn(), removeMedia: vi.fn(), assessMedia: vi.fn(), saveMediaSlot: vi.fn(), fetchMediaBlob: vi.fn() }));
vi.mock("../../services/questionnairePhoto", async importOriginal => ({
  ...await importOriginal<typeof import("../../services/questionnairePhoto")>(),
  prepareQuestionnairePhoto: async (file: File) => file,
}));
// jsdom에는 모바일 브라우저의 HTML Media Capture 속성이 없다.
function stubCaptureSupport() {
  const capture = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "capture");
  Object.defineProperty(HTMLInputElement.prototype, "capture", {
    configurable: true,
    get(this: HTMLInputElement) { return this.getAttribute("capture"); },
    set(this: HTMLInputElement, value: string) { this.setAttribute("capture", value); },
  });
  return () => {
    if (capture) Object.defineProperty(HTMLInputElement.prototype, "capture", capture);
    else Reflect.deleteProperty(HTMLInputElement.prototype, "capture");
  };
}

const api = vi.mocked(media);
const mounted: VueWrapper[] = [];
it.each([false, true])("같은 쪽·종류 사진의 행동 이름을 구분한다(제출 목록=%s); 쓰기 호출 없음", async (submitted) => {
  const assets = [1, 2].map(index => syntheticMediaAsset({ id: `00000000-0000-4000-8000-0000000000f${index}`, mediaType: "NAIL_PHOTO", laterality: "LEFT", toeNumber: 1, source: submitted ? "QUESTIONNAIRE" : "STAFF" }));
  api.listMedia.mockResolvedValue(syntheticMediaList(assets));
  const { wrapper } = await open({ readonlyIds: submitted ? assets.map(asset => asset.id) : undefined, allowSubmittedAssessment: submitted });
  for (const action of ["사진 보기", "원본 다운로드", "품질 확인 기록 저장"]) {
    const names = wrapper.findAll('[data-media-id] button').filter(button => button.text() === action).map(button => button.attributes("aria-label") ?? button.text());
    expect(names).toHaveLength(2); expect(new Set(names).size).toBe(2);
  }
  expect(api.assessMedia).not.toHaveBeenCalled(); expect(api.removeMedia).not.toHaveBeenCalled(); expect(api.requestMediaUpload).not.toHaveBeenCalled(); expect(api.putMediaFile).not.toHaveBeenCalled();
});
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
  const wrapper = mount({ components: { RouterView }, template: "<RouterView />" }, { attachTo: appRoot(), global: { plugins: [PrimeVue, pinia, router] } }); mounted.push(wrapper); await flushPromises();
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
  const staffInput = wrapper.find('[data-slot="FOOT_PHOTO"] [data-test="upload-input"]');
  const input = staffInput.exists() ? staffInput : await openPublicGallery(wrapper);
  Object.defineProperty(input.element, "files", { value: [file], configurable: true });
  await input.trigger("change");
  return file;
}
async function openPublicGallery(wrapper: VueWrapper) {
  await button(wrapper, "이미지 업로드").trigger("click");
  return bodyGet('[data-test="public-gallery-input"]');
}
async function upload(wrapper: VueWrapper) { const file = await choose(wrapper); await flushPromises(); return file; }

describe("Task17 촬영 전 대상 확인과 파일 수명", () => {
  const captureProps = { confirmBeforeUpload: true, targetLabel: "합성 환자 다 · 1회", showQr: false };
  const noUpload = () => {
    for (const call of [api.prepareMediaUpload, api.requestMediaUpload, api.transferMediaFile, api.putMediaFile, api.completeMediaUpload]) expect(call).not.toHaveBeenCalled();
  };
  const selectLeft = (wrapper: VueWrapper) => chooseFile(wrapper.get('[data-slot="FOOTPRINT-LEFT"] [data-test="upload-input"]'));
  beforeEach(() => { api.prepareMediaUpload.mockImplementation(async (_file, target) => ({ ...syntheticUploadBody(), ...target })); });
  it("선택한 대상과 미리보기만 표시하고 확인 뒤 같은 파일을 한 번 예약한다", async () => {
    const { wrapper } = await open(captureProps); const file = await selectLeft(wrapper);
    noUpload();
    expect(bodyGet('[data-test="capture-confirm"]').text()).toContain("합성 환자 다 · 1회 · 왼쪽 발도장");
    expect(bodyGet('[data-test="capture-confirm"] img').attributes("src")).toBe("blob:synthetic-preview");
    await bodyButton("이 칸에 올리기").trigger("click"); await flushPromises();
    expect(api.prepareMediaUpload).toHaveBeenCalledExactlyOnceWith(file, { mediaType: "FOOTPRINT", laterality: "LEFT", toeNumber: null, replaceAssetId: null });
    expect(api.requestMediaUpload).toHaveBeenCalledTimes(1);
    expect(api.putMediaFile.mock.calls[0]![1]).toBe(file);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:synthetic-preview");
  });
  it("취소하면 전송 없이 후보와 미리보기를 해제하고 같은 파일을 다시 고를 수 있다", async () => {
    const { wrapper, panel } = await open(captureProps); await selectLeft(wrapper); noUpload();
    expect(panel().emitted("state")!.at(-1)![0]).toMatchObject({ unresolved: true });
    await bodyButton("취소").trigger("click"); await flushPromises();
    expect(bodyFind('[data-test="capture-confirm"]')).toBeNull(); noUpload();
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(1);
    expect((wrapper.get('[data-slot="FOOTPRINT-LEFT"] input').element as HTMLInputElement).value).toBe("");
    expect(panel().emitted("state")!.at(-1)![0]).toMatchObject({ unresolved: false });
    await selectLeft(wrapper); expect(bodyFind('[data-test="capture-confirm"]')).not.toBeNull(); noUpload();
  });
  it.each([true, false])("터치 ④의 %s 촬영 입력 선택 후 PC로 바뀌어도 확인 전 전송하지 않는다", async camera => {
    const query = stubMatchMedia(true); const { wrapper } = await open({ targetLabel: "합성 환자 다 · 1회" });
    const file = await chooseFile(wrapper.get(`[data-slot="FOOTPRINT-LEFT"] [data-test="${camera ? 'capture' : 'upload'}-input"]`));
    noUpload(); query.set(false); await flushPromises();
    expect(bodyFind('[data-test="capture-confirm"]')).not.toBeNull(); noUpload();
    await bodyButton("이 칸에 올리기").trigger("click"); await flushPromises();
    expect(api.prepareMediaUpload).toHaveBeenCalledExactlyOnceWith(file, expect.objectContaining({ mediaType: "FOOTPRINT", laterality: "LEFT" }));
  });
  it("PC ④에서는 기존 즉시 업로드를 유지한다", async () => {
    stubMatchMedia(false); const { wrapper } = await open(); await selectLeft(wrapper);
    expect(bodyFind('[data-test="capture-confirm"]')).toBeNull(); expect(api.requestMediaUpload).toHaveBeenCalledTimes(1);
  });
  it("PC 카드에는 QR이 있고 촬영 화면 옵션·터치·조회 전용에서는 숨긴다", async () => {
    const query=stubMatchMedia(false); const {wrapper,selected}=await open();
    const qrButtons=()=>wrapper.findAll('button').filter(b=>b.text()==='휴대폰으로 촬영 (QR)');
    expect(qrButtons()).toHaveLength(4);
    selected.value={access,showQr:false}; await flushPromises(); expect(qrButtons()).toHaveLength(0);
    selected.value={access,showQr:true}; query.set(true); await flushPromises(); expect(qrButtons()).toHaveLength(0);
    query.set(false); api.listMedia.mockResolvedValue(syntheticMediaList([],false));
    await button(wrapper,'파일 목록 다시 확인').trigger('click'); await flushPromises(); expect(qrButtons()).toHaveLength(0);
  });
  it("카드에 상담과 슬롯 대상 문장을 표시한다", async () => {
    const {wrapper}=await open(captureProps);
    expect(wrapper.get('[data-slot="FOOTPRINT-LEFT"]').text()).toContain('이 사진을 올릴 곳: 합성 환자 다 · 1회 · 왼쪽 발도장');
    expect(wrapper.get('[data-slot="NAIL_PHOTO"]').text()).toContain('발톱 사진');
  });
  it("확인 후 Node 전송 결과 불명은 같은 File·예약 본문을 유지하고 완료부터 재확인한다", async () => {
    api.requestMediaUpload.mockResolvedValue({ asset: syntheticMediaAsset({ status: "PENDING" }), uploadUrl: "https://storage.example.test/synthetic", expiresAt: "2026-10-13T01:00:00.000Z", transport: "NODE_JSON" });
    api.transferMediaFile.mockRejectedValueOnce(new ApiError(0, "NETWORK_ERROR"));
    const { wrapper } = await open(captureProps); const file = await selectLeft(wrapper); noUpload();
    await bodyButton("이 칸에 올리기").trigger("click"); await flushPromises();
    expect(api.transferMediaFile.mock.calls[0]![2]).toBe(file); expect(api.completeMediaUpload).not.toHaveBeenCalled();
    await button(wrapper, "같은 파일 요청 다시 확인").trigger("click"); await flushPromises();
    expect(api.prepareMediaUpload).toHaveBeenCalledTimes(1); expect(api.requestMediaUpload).toHaveBeenCalledTimes(1);
    expect(api.transferMediaFile).toHaveBeenCalledTimes(1); expect(api.completeMediaUpload).toHaveBeenCalledExactlyOnceWith(access, syntheticMediaAsset().id);
  });
  it("후보가 있는 이동을 취소하면 후보를 보존하고 확정한 이동 후에는 해제한다", async () => {
    const { wrapper, router } = await open(captureProps); await selectLeft(wrapper); noUpload();
    await router.push("/away"); await flushPromises();
    expect(router.currentRoute.value.path).toBe("/media"); expect(topModalLayer()?.textContent).toContain("확인하지 않은 파일 작업");
    await bodyButton("계속 작성").trigger("click"); await flushPromises();
    expect(bodyFind('[data-test="capture-confirm"]')).not.toBeNull(); expect(URL.revokeObjectURL).not.toHaveBeenCalled();
    await router.push("/away"); await flushPromises();
    await bodyButton("저장하지 않고 이동").trigger("click"); await flushPromises();
    expect(router.currentRoute.value.path).toBe("/away"); expect(bodyFind('[data-test="capture-confirm"]')).toBeNull();
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(1); noUpload();
  });
  it("승인한 이동이 다른 가드에서 취소되면 후보를 버리지 않는다", async () => {
    const { wrapper, router } = await open(captureProps); await selectLeft(wrapper); noUpload();
    const remove = router.beforeEach(to => to.path === "/away" ? false : undefined);
    await router.push("/away"); await flushPromises(); await bodyButton("저장하지 않고 이동").trigger("click"); await flushPromises();
    expect(router.currentRoute.value.path).toBe("/media"); expect(bodyFind('[data-test="capture-confirm"]')).not.toBeNull();
    expect(URL.revokeObjectURL).not.toHaveBeenCalled(); noUpload(); remove();
  });
  it("선택 후보는 새로고침을 보호하고 취소 후에는 보호를 해제한다", async () => {
    const { wrapper } = await open(captureProps); await selectLeft(wrapper); noUpload();
    const event = new Event("beforeunload", { cancelable: true }); window.dispatchEvent(event); expect(event.defaultPrevented).toBe(true);
    await bodyButton("취소").trigger("click"); await flushPromises();
    const clean = new Event("beforeunload", { cancelable: true }); window.dispatchEvent(clean); expect(clean.defaultPrevented).toBe(false);
  });
  it.each(["session", "access", "unmount"] as const)("%s 무효화는 후보를 해제하고 늦은 전송을 만들지 않는다", async reason => {
    const { wrapper, selected, pinia, auth } = await open(captureProps); await selectLeft(wrapper); noUpload();
    if(reason === "session") useSessionStore(pinia).expire("ACCOUNT_DISABLED", auth.stored()!.accessToken);
    else if(reason === "access") selected.value = { ...captureProps, access: { kind: "staff", consultationId: "00000000-0000-4000-8000-000000000199" } };
    else wrapper.unmount();
    await flushPromises(); expect(bodyFind('[data-test="capture-confirm"]')).toBeNull(); expect(URL.revokeObjectURL).toHaveBeenCalledTimes(1); noUpload();
  });
  it("선택 후 목록에서 편집 권한이 사라지면 후보 확인으로 전송할 수 없다", async () => {
    const { wrapper } = await open(captureProps); await selectLeft(wrapper); noUpload();
    api.listMedia.mockResolvedValue(syntheticMediaList([], false));
    await wrapper.findAll('button').find(b => b.text() === '파일 목록 다시 확인')!.trigger('click'); await flushPromises();
    expect(bodyFind('[data-test="capture-confirm"]')).toBeNull(); expect(wrapper.find('input[type="file"]').exists()).toBe(false); noUpload();
  });
  it("교체의 선택 당시 파일과 슬롯을 고정하고 충돌 뒤 다른 버전으로 바꾸지 않는다", async () => {
    const asset = syntheticMediaAsset({ mediaType: "NAIL_PHOTO", laterality: "RIGHT", toeNumber: 3 });
    api.listMedia.mockResolvedValue(syntheticMediaList([asset]));
    api.requestMediaUpload.mockRejectedValue(new ApiError(409, "VERSION_CONFLICT"));
    const { wrapper } = await open(captureProps);
    const file = await chooseFile(wrapper.get('[data-test="replace-input"]')); noUpload();
    expect(bodyGet('[data-test="capture-confirm"]').text()).toContain("오른쪽 R3");
    await bodyButton("이 칸에 올리기").trigger("click"); await flushPromises();
    expect(wrapper.text()).toContain("다른 사용자가 먼저 변경했습니다");
    expect(api.prepareMediaUpload).toHaveBeenCalledExactlyOnceWith(file, { mediaType: "NAIL_PHOTO", laterality: "RIGHT", toeNumber: 3, replaceAssetId: asset.id });
    const body = api.requestMediaUpload.mock.calls[0]![1];
    await button(wrapper, "같은 파일 요청 다시 확인").trigger("click"); await flushPromises();
    expect(api.requestMediaUpload.mock.calls[1]![1]).toBe(body); expect(api.prepareMediaUpload).toHaveBeenCalledTimes(1);
  });
});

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
    expect(wrapper.text()).toContain("파일 처리 결과 확인 필요"); expect(wrapper.findAll('input[type="file"]').every(input => input.attributes("disabled") !== undefined)).toBe(true);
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
  it.each(["reserve", "put"] as const)("automatically reconciles an unknown public %s without a second upload", async stage => {
    const photo = syntheticMediaAsset({ source: "QUESTIONNAIRE" });
    if (stage === "reserve") api.requestMediaUpload.mockRejectedValueOnce(new ApiError(0, "NETWORK_ERROR"));
    else api.putMediaFile.mockRejectedValueOnce(new ApiError(0, "NETWORK_ERROR"));
    const { wrapper, panel } = await open({ access: { kind: "public", token: "SyntheticPublicMediaToken" } });
    const current = deferred<MediaListResponse>();
    api.listMedia.mockReturnValueOnce(current.promise);
    api.completeMediaUpload.mockResolvedValue(photo);
    const file = await upload(wrapper);
    expect(api.requestMediaUpload).toHaveBeenCalledTimes(stage === "reserve" ? 2 : 1);
    expect(api.requestMediaUpload.mock.calls.at(-1)![1]).toBe(api.requestMediaUpload.mock.calls[0]![1]);
    expect(api.prepareMediaUpload).toHaveBeenCalledOnce();
    expect(api.putMediaFile).toHaveBeenCalledExactlyOnceWith(expect.any(String), file, expect.any(AbortSignal));
    expect(api.completeMediaUpload).toHaveBeenCalledOnce();
    expect(panel().emitted("state")!.at(-1)![0]).toMatchObject({ readyIds: [photo.id], busy: true, unresolved: true });
    for (const name of ["목록 다시 불러오기", "같은 파일 요청 다시 확인", "같은 파일 다시 전송", "현재 목록으로 새 작업 시작"]) {
      expect(button(wrapper, name)).toBeUndefined();
    }
    current.resolve(syntheticMediaList([photo])); await flushPromises();
    expect(panel().emitted("state")!.at(-1)![0]).toMatchObject({ readyIds: [photo.id], busy: false, unresolved: false });
  });
  it("lets the public photo picker pass files larger than 30 MiB to upload preparation", async () => {
    const { wrapper } = await open({ access: { kind: "public", token: "SyntheticPublicMediaToken" } });
    const gallery = await openPublicGallery(wrapper);
    const file = new File(["synthetic"], "large-photo.jpg", { type: "image/jpeg" });
    Object.defineProperty(file, "size", { value: 36 * 1024 * 1024 });
    Object.defineProperty(gallery.element, "files", { value: [file] });
    await gallery.trigger("change"); await flushPromises();
    expect(api.prepareMediaUpload).toHaveBeenCalledWith(file, expect.any(Object));
    expect(wrapper.text()).not.toContain("30MB");
  });
  it("takes more selections while sending, follows the live queue and stops at five photos", async () => {
    const transfer = deferred<void>();
    api.putMediaFile.mockReturnValueOnce(transfer.promise);
    const photos = Array.from({ length: 5 }, (_, index) => syntheticMediaAsset({
      id: `00000000-0000-4000-8000-00000000000${index + 1}`, source: "QUESTIONNAIRE",
    }));
    const saved: MediaAsset[] = [];
    api.listMedia.mockImplementation(async () => syntheticMediaList([...saved]));
    for (const photo of photos) {
      api.requestMediaUpload.mockResolvedValueOnce({ asset: { ...photo, status: "PENDING" }, uploadUrl: "https://storage.example.test/synthetic", expiresAt: "2026-10-13T01:00:00.000Z" });
      api.completeMediaUpload.mockImplementationOnce(async () => { saved.push(photo); return photo; });
    }
    const { wrapper } = await open({ access: { kind: "public", token: "SyntheticPublicMediaToken" } });
    await upload(wrapper);
    expect(button(wrapper, "이미지 업로드").attributes("disabled")).toBeUndefined();
    const gallery = await openPublicGallery(wrapper);
    vi.mocked(URL.createObjectURL).mockImplementationOnce(() => "blob:one").mockImplementationOnce(() => "blob:two").mockImplementationOnce(() => "blob:three").mockImplementationOnce(() => "blob:four");
    const files = Array.from({ length: 4 }, (_, index) => new File(["synthetic"], `photo-${index}.png`, { type: "image/png" }));
    Object.defineProperty(gallery.element, "files", { value: files });
    await gallery.trigger("change"); await flushPromises();
    expect(api.putMediaFile).toHaveBeenCalledOnce();
    expect(button(wrapper, "이미지 업로드").attributes("disabled")).toBeDefined();
    const lastPhotoRemove = wrapper.findAll('[data-test="selected-photo"] button').at(-1)!;
    expect(lastPhotoRemove.text()).toBe("×");
    expect(wrapper.text()).not.toContain("사진 빼기");
    await lastPhotoRemove.trigger("click");
    expect(button(wrapper, "이미지 업로드").attributes("disabled")).toBeUndefined();
    const replacement = await choose(wrapper);
    transfer.resolve(); await flushPromises();
    expect(api.putMediaFile).toHaveBeenCalledTimes(5);
    expect(api.putMediaFile.mock.calls.map(call => call[1]).slice(1)).toEqual([...files.slice(0, 3), replacement]);
    expect(wrapper.findAll("[data-media-id]")).toHaveLength(5);
    expect(button(wrapper, "이미지 업로드").attributes("disabled")).toBeDefined();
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
  it("preserves verified uploads and keeps submission blocked until connectivity returns", async () => {
    const { wrapper, panel } = await open({ access: { kind: "public", token: "SyntheticPublicMediaToken" } });
    api.listMedia.mockRejectedValue(new ApiError(0, "NETWORK_ERROR")); await upload(wrapper);
    expect(api.completeMediaUpload).toHaveBeenCalledOnce(); expect(wrapper.text()).toContain("파일 목록을 확인하지 못했습니다");
    expect(panel().emitted("state")!.at(-1)![0]).toMatchObject({ readyIds: [syntheticMediaAsset().id], busy: false, unresolved: true });
    api.listMedia.mockResolvedValue(syntheticMediaList([syntheticMediaAsset()])); window.dispatchEvent(new Event("online")); await flushPromises();
    expect(panel().emitted("state")!.at(-1)![0]).toMatchObject({ readyIds: [syntheticMediaAsset().id], unresolved: false });
  });
  it("keeps removed attachments out of ready IDs and blocks submission after an unsuccessful refresh", async () => {
    api.listMedia.mockResolvedValue(syntheticMediaList([syntheticMediaAsset({ source: "QUESTIONNAIRE" })])); api.removeMedia.mockResolvedValue(syntheticMediaAsset({ source: "QUESTIONNAIRE", status: "REMOVED" }));
    const { wrapper, panel } = await open({ access: { kind: "public", token: "SyntheticPublicMediaToken" } });
    api.listMedia.mockRejectedValue(new ApiError(0, "NETWORK_ERROR")); await wrapper.get('[data-test="registered-photos"] [data-test="remove"]').trigger("click"); await flushPromises();
    expect(bodyFind('[role="alertdialog"]')).toBeNull();
    expect(api.removeMedia).toHaveBeenCalledOnce();
    expect(panel().emitted("state")!.at(-1)![0]).toMatchObject({ readyIds: [], unresolved: true });
  });
  it("uses current assessment and slot versions and requires unavailability reasons", async () => {
    api.listMedia.mockResolvedValue(syntheticMediaList([syntheticMediaAsset()])); api.assessMedia.mockResolvedValue(syntheticMediaAsset()); api.saveMediaSlot.mockResolvedValue(syntheticMediaList().slots[0]!);
    const { wrapper } = await open(); const card = wrapper.get(".media-card");
    await card.get('input[value="UNUSABLE"]').setValue(true); await button(wrapper, "품질 확인 기록 저장").trigger("click"); expect(api.assessMedia).not.toHaveBeenCalled();
    await card.get("textarea").setValue("합성 흐림"); await button(wrapper, "품질 확인 기록 저장").trigger("click"); await flushPromises();
    expect(api.assessMedia).toHaveBeenCalledWith(syntheticMediaAsset().id, { version: 0, quality: "UNUSABLE", reason: "합성 흐림" });
    const left = wrapper.get(".media-slots .reference-box"); await left.get('input[value="CAPTURE_UNAVAILABLE"]').setValue(true); await button(wrapper, "왼쪽 상태 저장").trigger("click"); expect(api.saveMediaSlot).not.toHaveBeenCalled();
    await left.get("textarea").setValue("합성 촬영 불가"); await button(wrapper, "왼쪽 상태 저장").trigger("click"); await flushPromises();
    expect(api.saveMediaSlot).toHaveBeenCalledWith(syntheticMediaConsultationId, "LEFT", { version: 0, state: "CAPTURE_UNAVAILABLE", reason: "합성 촬영 불가" });
  });
  it("keeps only eligible ready photos selected and flags pending photos", async () => {
    const ready = syntheticMediaAsset({ source: "QUESTIONNAIRE" });
    const pending = syntheticMediaAsset({ id: "00000000-0000-4000-8000-000000000902", source: "QUESTIONNAIRE", status: "PENDING" });
    const footprint = syntheticMediaAsset({ id: "00000000-0000-4000-8000-000000000903", mediaType: "FOOTPRINT", laterality: "LEFT" });
    api.listMedia.mockResolvedValue(syntheticMediaList([ready, pending, footprint]));
    api.completeMediaUpload.mockRejectedValue(new ApiError(400, "MEDIA_INVALID_FILE"));
    const { wrapper, panel, selected } = await open({ access: { kind: "public", token: "SyntheticPublicMediaToken" } });
    expect(wrapper.find(".media-slots").exists()).toBe(false);
    expect(wrapper.find(`[data-media-id="${footprint.id}"]`).exists()).toBe(false);
    selected.value = { ...selected.value, disabled: true }; await flushPromises();
    expect(button(wrapper, "이미지 업로드").attributes("disabled")).toBeDefined();
    selected.value = { ...selected.value, disabled: false }; await flushPromises();
    expect(panel().emitted("state")!.at(-1)![0]).toMatchObject({ readyIds: [ready.id], unresolved: true });
    expect(wrapper.find('.media-card input[type="checkbox"]').exists()).toBe(false);
    expect(api.listMedia).toHaveBeenCalledOnce();
    expect(api.completeMediaUpload).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ kind: "public" }), pending.id);
    expect(button(wrapper, "업로드 완료 다시 확인")).toBeUndefined();
    expect(wrapper.get(`[data-media-id="${pending.id}"] [data-test="remove"]`).text()).toBe("×");
  });
  it.each([
    { device: "터치 PC와 웹캠", ua: "Windows NT 10.0", platform: "Win32", touch: 10, video: true, enabled: false },
    { device: "Android 휴대폰", ua: "Android Mobile", platform: "Linux armv8l", touch: 5, video: true, enabled: true },
    { device: "데스크톱 모드 iPad", ua: "Macintosh", platform: "MacIntel", touch: 5, video: true, enabled: true },
    { device: "카메라 없는 태블릿", ua: "Android", platform: "Linux armv8l", touch: 5, video: false, enabled: false },
  ])("사진 가져오기에서 기기별로 촬영만 제한한다 · $device", async ({ ua, platform, touch, video, enabled }) => {
    const { wrapper } = await open({ staffView: "photos" });
    const devices = Object.assign(new EventTarget(), {
      enumerateDevices: vi.fn(async () => [{ kind: video ? "videoinput" : "audioinput" }]),
    });
    vi.stubGlobal("navigator", { userAgent: ua, platform, maxTouchPoints: touch, mediaDevices: devices });
    const restoreCapture = stubCaptureSupport();
    try {
      const gallery = await openPublicGallery(wrapper);
      await flushPromises();
      expect((bodyButton("카메라로 촬영").element as HTMLButtonElement).disabled).toBe(!enabled);
      expect((bodyGet('[data-test="public-camera-input"]').element as HTMLInputElement).disabled).toBe(!enabled);
      expect((gallery.element as HTMLInputElement).disabled).toBe(false);
      expect(bodyButton("사진 보관함·파일").attributes("disabled")).toBeUndefined();
    } finally {
      restoreCapture();
    }
  });
  it.each(["public", "staff"] as const)("사진 가져오기에서 여러 장을 등록하고 넘겨본다 · %s", async kind => {
    const { wrapper, panel } = await open(kind === "public" ? { access: { kind: "public", token: "SyntheticPublicMediaToken" } } : { staffView: "photos" });
    const card = wrapper.get(".public-photo-card");
    expect(card.get('.surface-heading').text()).toContain("이미지 업로드");
    expect(card.get('.empty-panel').text()).toBe("등록된 파일이 없습니다.");
    expect(button(wrapper, "이미지 업로드").attributes("disabled")).toBeUndefined();
    expect(wrapper.find('input[type="file"]').exists()).toBe(false);
    const input = await openPublicGallery(wrapper);
    const camera = bodyGet('[data-test="public-camera-input"]');
    expect(camera.attributes("capture")).toBe("environment");
    expect(camera.attributes("hidden")).toBeDefined();
    expect(input.attributes("hidden")).toBeDefined();
    expect(bodyButton("카메라로 촬영").exists()).toBe(true);
    expect(bodyButton("사진 보관함·파일").exists()).toBe(true);
    expect(wrapper.text()).not.toContain("파일 목록 다시 확인");
    expect(wrapper.find('[data-test="media-type"]').exists()).toBe(false);
    expect(wrapper.find('[data-test="media-laterality"]').exists()).toBe(false);
    const files = ["one", "two"].map(name => new File([name], name + ".png", { type: "image/png" }));
    vi.mocked(URL.createObjectURL).mockReturnValueOnce("blob:one").mockReturnValueOnce("blob:two");
    const photos = files.map((_, index) => syntheticMediaAsset({ id: `00000000-0000-4000-8000-0000000009a${index}`, source: kind === "staff" ? "STAFF" : "QUESTIONNAIRE" }));
    for (const [index, photo] of photos.entries()) {
      api.requestMediaUpload.mockResolvedValueOnce({ asset: { ...photo, status: "PENDING" }, uploadUrl: "https://storage.example.test/synthetic", expiresAt: photo.expiresAt });
      api.completeMediaUpload.mockResolvedValueOnce(photo);
      api.listMedia.mockResolvedValueOnce(syntheticMediaList(photos.slice(0, index + 1)));
    }
    api.fetchMediaBlob.mockImplementation(async () => new Blob(["preview"], { type: "image/png" }));
    const transfer = deferred<void>();
    api.putMediaFile.mockReturnValueOnce(transfer.promise);
    Object.defineProperty(input.element, "files", { value: files });
    await input.trigger("change");
    expect(input.attributes("multiple")).toBeDefined();
    expect(wrapper.findAll('[data-test="selected-photo"] img')).toHaveLength(2);
    await flushPromises();
    expect(api.prepareMediaUpload).toHaveBeenCalledWith(files[0], { mediaType: kind === "public" ? "NAIL_PHOTO" : "FOOT_PHOTO", laterality: "UNSPECIFIED", toeNumber: null, replaceAssetId: null });
    expect(api.requestMediaUpload).toHaveBeenCalledOnce();
    transfer.resolve(); await flushPromises();
    expect(api.putMediaFile.mock.calls.map(call => call[1])).toEqual(files);
    expect(wrapper.findAll('.media-card img')).toHaveLength(2);
    expect(card.findAll('[data-test="registered-photos"] [data-test="remove"]')).toHaveLength(2);
    expect(card.find('.empty-panel').exists()).toBe(false);
    expect(card.get('[data-test="photo-position"]').text()).toBe("1 / 2");
    const viewport = card.get(".photo-carousel-viewport");
    expect(viewport.find('[data-test="registered-photos"]').exists()).toBe(true);
    const arrows = viewport.get('[aria-label="사진 넘기기"]');
    expect(arrows.get('[aria-label="이전 사진"]').attributes("disabled")).toBeDefined();
    expect(arrows.get('[aria-label="다음 사진"]').attributes("disabled")).toBeUndefined();
    expect(panel().emitted("state")!.at(-1)![0]).toMatchObject({ readyIds: photos.map(photo => photo.id), unresolved: false });
  });
  it("부위별 확인은 등록한 직원 사진만 넘겨보고 ×로 바로 삭제한다", async () => {
    const staffPhoto = syntheticMediaAsset({ mediaType: "NAIL_PHOTO", source: "STAFF" });
    const customer = syntheticMediaAsset({ id: footprintIds.LEFT, mediaType: "NAIL_PHOTO", source: "QUESTIONNAIRE" });
    const footprint = syntheticMediaAsset({ id: footprintIds.RIGHT, mediaType: "FOOTPRINT", source: "STAFF", status: "PENDING" });
    api.listMedia.mockResolvedValueOnce(syntheticMediaList([customer, staffPhoto, footprint]));
    const { wrapper } = await open({ staffView: "photos" });
    expect(wrapper.findAll(".registered-photo").map(item => item.attributes("data-media-id"))).toEqual([staffPhoto.id]);
    expect(api.completeMediaUpload).not.toHaveBeenCalled();
    api.removeMedia.mockResolvedValue({ ...staffPhoto, status: "REMOVED" });
    await wrapper.get('[data-test="remove"]').trigger("click");
    await flushPromises();
    expect(api.removeMedia).toHaveBeenCalledWith(access, { id: staffPhoto.id, version: staffPhoto.version });
    expect(wrapper.get(".photo-empty").text()).toBe("등록된 파일이 없습니다.");
    expect(topModalLayer()).toBeNull();
  });
  it("continues with the remaining public photos after confirming an uncertain first upload", async () => {
    const { wrapper, panel } = await open({ access: { kind: "public", token: "SyntheticPublicMediaToken" } });
    const input = await openPublicGallery(wrapper);
    const files = ["one", "two"].map(name => new File([name], name + ".png", { type: "image/png" }));
    vi.mocked(URL.createObjectURL).mockReturnValueOnce("blob:one").mockReturnValueOnce("blob:two");
    const first = syntheticMediaAsset({ source: "QUESTIONNAIRE" });
    const second = syntheticMediaAsset({ id: "00000000-0000-4000-8000-000000000902", source: "QUESTIONNAIRE" });
    api.requestMediaUpload.mockRejectedValueOnce(new ApiError(0, "NETWORK_ERROR"));
    api.completeMediaUpload.mockResolvedValueOnce(first).mockResolvedValueOnce(second);
    api.listMedia.mockResolvedValueOnce(syntheticMediaList([first])).mockResolvedValueOnce(syntheticMediaList([first, second]));
    Object.defineProperty(input.element, "files", { value: files });
    await input.trigger("change"); await flushPromises();
    expect(api.requestMediaUpload).toHaveBeenCalledTimes(3);
    expect(api.requestMediaUpload.mock.calls[1]![1]).toEqual(api.requestMediaUpload.mock.calls[0]![1]);
    expect(api.putMediaFile.mock.calls.map(call => call[1])).toEqual(files);
    expect(wrapper.find('[data-test="selected-photo"] img').exists()).toBe(false);
    expect(panel().emitted("state")!.at(-1)![0]).toMatchObject({ readyIds: [first.id, second.id], unresolved: false });
  });
  it("shows only submitted attachment IDs in readonly original answers", async () => {
    api.listMedia.mockResolvedValue(syntheticMediaList([syntheticMediaAsset(), syntheticMediaAsset({ id: "00000000-0000-4000-8000-000000000902" })]));
    const { wrapper } = await open({ readonlyIds: [syntheticMediaAsset().id] }); expect(wrapper.findAll(".media-card")).toHaveLength(1); expect(wrapper.find('input[type="file"]').exists()).toBe(false);
  });
  it("명시 연결 없는 readonlyIds는 질문지 원본 조회만 허용한다", async () => {
    const asset = syntheticMediaAsset({ source: "QUESTIONNAIRE" });
    api.listMedia.mockResolvedValue(syntheticMediaList([asset]));
    const { wrapper } = await open({ readonlyIds: [asset.id] });
    expect(wrapper.text()).toContain("제출 원본 사진은 보존");
    expect(button(wrapper, "다른 파일로 교체")).toBeUndefined(); expect(button(wrapper, "파일 삭제")).toBeUndefined();
    expect(button(wrapper, "사진 보기")).toBeDefined(); expect(button(wrapper, "품질 확인 기록 저장")).toBeUndefined();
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


describe("Task 13 카드 작업 화면", () => {
  it("신규 사진·좌우 발도장 네 칸에서 대상이 고정된 입력을 제공한다", async () => {
    const { wrapper } = await open();
    expect(wrapper.findAll('[data-slot]')).toHaveLength(4);
    for (const slot of ["FOOTPRINT-LEFT", "FOOTPRINT-RIGHT", "FOOT_PHOTO", "NAIL_PHOTO"]) {
      expect(wrapper.find(`[data-slot="${slot}"] [data-test="upload-input"]`).exists()).toBe(true);
    }
    expect(wrapper.find('[data-test="capture-input"]').exists()).toBe(false);
  });
  it("④에서는 환자 사진을 제외하고 ②의 제출 ID 읽기는 보존한다", async () => {
    const patient = syntheticMediaAsset({ id: "00000000-0000-4000-8000-000000000909", source: "QUESTIONNAIRE" });
    api.listMedia.mockResolvedValue(syntheticMediaList([syntheticMediaAsset(), patient]));
    const { wrapper, selected } = await open();
    expect(wrapper.find(`[data-media-id="${patient.id}"]`).exists()).toBe(false);
    expect(wrapper.text()).toContain("고객 첨부 사진은 ② 사전질문에서 확인");
    selected.value = { access, readonlyIds: [patient.id] }; await flushPromises();
    expect(wrapper.find(`[data-media-id="${patient.id}"]`).exists()).toBe(true);
    expect(wrapper.findAll('input[type="file"]')).toHaveLength(0);
  });
  it("좌우 슬롯 ID를 그대로 조회 전용 나란히 보기에 사용한다", async () => {
    api.fetchMediaBlob.mockResolvedValue(new Blob(["synthetic"]));
    const { wrapper, ids } = await openWithFootprints(["LEFT", "RIGHT"], false);
    expect(wrapper.find('[data-test="side-by-side"]').exists()).toBe(true);
    await wrapper.get('[data-test="side-by-side"]').trigger("click"); await flushPromises();
    expect(api.fetchMediaBlob.mock.calls.map(call => call[1])).toEqual([ids.LEFT, ids.RIGHT]);
    expect(bodyGet('[data-test="side-by-side-viewer"]').findAll('figure').map(el => el.attributes('data-media-id'))).toEqual([ids.LEFT, ids.RIGHT]);
  });
});

describe("Task 13 카드 연결·기존 요청 수명", () => {
  it("터치 판별 변경은 네 카드의 행동만 바꾸며 미지원 PC에서도 업로드가 가능하다", async () => {
    const query = stubMatchMedia(true); const { wrapper } = await open();
    expect(wrapper.findAll('[data-test="capture-input"]')).toHaveLength(4);
    expect(wrapper.findAll('[data-test="upload-input"]')).toHaveLength(4);
    query.set(false); await flushPromises(); expect(wrapper.findAll('[data-test="capture-input"]')).toHaveLength(0);
    expect(wrapper.findAll('button').filter(b=>b.text()==='이미지 업로드')).toHaveLength(4);
    expect(wrapper.findAll('a[href*="capture"]')).toHaveLength(0);
  });
  it.each([
    ["FOOTPRINT-LEFT", "FOOTPRINT", "LEFT"], ["FOOTPRINT-RIGHT", "FOOTPRINT", "RIGHT"],
    ["FOOT_PHOTO", "FOOT_PHOTO", "UNSPECIFIED"], ["NAIL_PHOTO", "NAIL_PHOTO", "UNSPECIFIED"],
  ])("%s에서 고른 파일의 대상을 고정한다", async (slot, mediaType, laterality) => {
    const { wrapper } = await open(); const file = await chooseFile(wrapper.get(`[data-slot="${slot}"] [data-test="upload-input"]`));
    expect(api.prepareMediaUpload).toHaveBeenCalledWith(file, { mediaType, laterality, toeNumber: null, replaceAssetId: null });
    expect(api.requestMediaUpload).toHaveBeenCalledOnce();
  });
  it("발톱 교체 뒤 신규 사진에 이전 ID·좌우·발가락이 남지 않고 여러 장을 올린다", async () => {
    const nail=syntheticMediaAsset({mediaType:'NAIL_PHOTO',laterality:'RIGHT',toeNumber:4});
    api.listMedia.mockResolvedValue(syntheticMediaList([nail]));
    const {wrapper}=await open({},'ADMIN');
    await chooseFile(wrapper.get(`[data-media-id="${nail.id}"] [data-test="replace-input"]`));
    expect(api.prepareMediaUpload.mock.calls[0]?.[1]).toEqual({mediaType:'NAIL_PHOTO',laterality:'RIGHT',toeNumber:4,replaceAssetId:nail.id});
    const card=wrapper.get('[data-slot="NAIL_PHOTO"]');
    await chooseOption(card.get('[data-test="laterality"]'), "왼쪽");
    await chooseOption(card.get('[data-test="toe-number"]'), "L2");
    await chooseFile(card.get('[data-test="upload-input"]'));
    await chooseFile(card.get('[data-test="upload-input"]'));
    expect(api.prepareMediaUpload.mock.calls.slice(1).map(c=>c[1])).toEqual(Array(2).fill({mediaType:'NAIL_PHOTO',laterality:'LEFT',toeNumber:2,replaceAssetId:null}));
    expect(api.requestMediaUpload).toHaveBeenCalledTimes(3);
  });
  it("준비 중 중복 선택은 새 예약 없이 원래 File과 대상을 사용한다", async () => {
    const gate=deferred<ReturnType<typeof syntheticUploadBody>>();api.prepareMediaUpload.mockReturnValue(gate.promise);
    const {wrapper}=await open();const file=await chooseFile(wrapper.get('[data-slot="FOOTPRINT-LEFT"] [data-test="upload-input"]'));
    await chooseFile(wrapper.get('[data-slot="FOOTPRINT-RIGHT"] [data-test="upload-input"]'));
    expect(api.prepareMediaUpload).toHaveBeenCalledOnce();expect(api.requestMediaUpload).not.toHaveBeenCalled();
    gate.resolve(syntheticUploadBody());await flushPromises();
    expect(api.putMediaFile).toHaveBeenCalledWith(expect.any(String),file,expect.any(AbortSignal));
  });
  it("조회 실패는 파일 없음이 아니며 이전 카드의 쓰기 입력은 잠긴다", async () => {
    const {wrapper}=await open();api.listMedia.mockRejectedValueOnce(new ApiError(503,'INTERNAL_ERROR'));
    await button(wrapper,'파일 목록 다시 확인').trigger('click');await flushPromises();
    expect(wrapper.text()).toContain('파일 목록을 확인하지 못했습니다');
    expect(wrapper.findAll('[data-test="upload-input"]').every(input=>input.attributes('disabled')!==undefined)).toBe(true);
    expect(api.requestMediaUpload).not.toHaveBeenCalled();
  });
  it("슬롯 409도 원래 버전·사유로만 재확인하고 미저장 입력을 보존한다", async () => {
    const {wrapper}=await open();const card=wrapper.get('[data-slot="FOOTPRINT-LEFT"]');
    await card.get('input[value="CAPTURE_UNAVAILABLE"]').setValue(true);await card.get('textarea').setValue('합성 사유');
    api.saveMediaSlot.mockRejectedValue(new ApiError(409,'VERSION_CONFLICT'));
    await button(wrapper,'왼쪽 상태 저장').trigger('click');await flushPromises();
    const latest=syntheticMediaList();latest.slots[0]!.version=9;latest.slots[0]!.reason='다른 기록';api.listMedia.mockResolvedValue(latest);
    await button(wrapper,'파일 목록 다시 확인').trigger('click');await flushPromises();
    expect((card.get('textarea').element as HTMLTextAreaElement).value).toBe('합성 사유');
    await button(wrapper,'같은 파일 요청 다시 확인').trigger('click');await flushPromises();
    expect(api.saveMediaSlot.mock.calls.map(call=>call[2])).toEqual(Array(2).fill({version:0,state:'CAPTURE_UNAVAILABLE',reason:'합성 사유'}));
  });
  it("선택 파일의 로컬 검사 실패는 예약 없이 입력 취소와 이탈 보호를 제공한다", async () => {
    api.prepareMediaUpload.mockRejectedValue(new Error('합성 크기 초과'));const {wrapper,router}=await open();
    await chooseFile(wrapper.get('[data-slot="FOOTPRINT-LEFT"] [data-test="upload-input"]'));
    expect(wrapper.text()).toContain('합성 크기 초과');expect(api.requestMediaUpload).not.toHaveBeenCalled();
    await router.push('/away');await flushPromises();expect(router.currentRoute.value.path).toBe('/media');
    await bodyButton('계속 작성').trigger('click');await button(wrapper,'파일 선택 취소').trigger('click');
    await router.push('/away');await flushPromises();expect(router.currentRoute.value.path).toBe('/away');
  });
});

describe("Task 13 좌우 보기의 권한·요청·주소 수명", () => {
  it.each([401,403,404,503])("오른쪽 %s 실패만 다시 조회하고 왼쪽 원본·변환은 그대로다", async status => {
    let count=0;vi.mocked(URL.createObjectURL).mockImplementation(()=>`blob:pair-${++count}`);
    const code= status===401?'AUTH_INVALID':status===403?'FORBIDDEN':status===404?'NOT_FOUND':'INTERNAL_ERROR';
    api.fetchMediaBlob.mockImplementation(async (_access,id)=>{ if(id===footprintIds.RIGHT) throw new ApiError(status,code); return new Blob(['left']); });
    const {wrapper}=await openWithFootprints(['LEFT','RIGHT'],false);await wrapper.get('[data-test="side-by-side"]').trigger('click');await flushPromises();
    const left=bodyGet('figure[data-side="LEFT"]'),right=bodyGet('figure[data-side="RIGHT"]');
    expect(left.get('img').attributes('src')).toBe('blob:pair-1');expect(right.find('img').exists()).toBe(false);
    expect(right.text()).toContain('오른쪽 발도장을 불러오지 못했습니다');
    await left.findAll('button').find(b=>b.text()==='90도 회전')!.trigger('click');
    expect(left.get('img').attributes('style')).toContain('rotate(90deg)');
    api.fetchMediaBlob.mockResolvedValueOnce(new Blob(['right']));await right.get('button').trigger('click');await flushPromises();
    expect(api.fetchMediaBlob.mock.calls.map(call=>call[1])).toEqual([footprintIds.LEFT,footprintIds.RIGHT,footprintIds.RIGHT]);
    expect(right.get('img').attributes('src')).toBe('blob:pair-2');expect(api.assessMedia).not.toHaveBeenCalled();
    await bodyButton('닫기').trigger('click');await flushPromises();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:pair-1');expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:pair-2');
  });
  it.each(['close','consultation','session','unmount'] as const)("%s 때 진행 요청을 취소하고 늦은 바이트는 URL도 만들지 않는다",async boundary=>{
    const gate=deferred<Blob>();api.fetchMediaBlob.mockReturnValue(gate.promise);
    const {wrapper,selected,pinia,auth}=await openWithFootprints(['LEFT','RIGHT']);
    await wrapper.get('[data-test="side-by-side"]').trigger('click');await flushPromises();
    const signals=api.fetchMediaBlob.mock.calls.map(call=>call[2]!);
    if(boundary==='close') await bodyButton('닫기').trigger('click');
    if(boundary==='consultation') selected.value={access:{kind:'staff',consultationId:'00000000-0000-4000-8000-000000000199'}};
    if(boundary==='session') useSessionStore(pinia).expire('ACCOUNT_DISABLED',auth.stored()!.accessToken);
    if(boundary==='unmount') { mounted.splice(mounted.indexOf(wrapper),1);wrapper.unmount(); }
    await flushPromises();expect(signals.every(signal=>signal.aborted)).toBe(true);
    gate.resolve(new Blob(['late']));await flushPromises();expect(URL.createObjectURL).not.toHaveBeenCalled();
    expect(bodyFind('[data-test="side-by-side-viewer"]')).toBeNull();expect(openModalCount()).toBe(0);expect(appRoot().hasAttribute('inert')).toBe(false);
  });
  it("같은 상담에서 닫고 재열어도 첫 조회의 늦은 응답이 새 보기를 덮지 않는다", async()=>{
    const old=deferred<Blob>();api.fetchMediaBlob.mockReturnValueOnce(old.promise).mockReturnValueOnce(old.promise);
    const {wrapper}=await openWithFootprints(['LEFT','RIGHT']);await wrapper.get('[data-test="side-by-side"]').trigger('click');await flushPromises();
    await bodyButton('닫기').trigger('click');await flushPromises();api.fetchMediaBlob.mockResolvedValue(new Blob(['new']));
    await wrapper.get('[data-test="side-by-side"]').trigger('click');await flushPromises();expect(URL.createObjectURL).toHaveBeenCalledTimes(2);
    old.resolve(new Blob(['old']));await flushPromises();expect(URL.createObjectURL).toHaveBeenCalledTimes(2);
    expect(bodyGet('[data-test="side-by-side-viewer"]').findAll('img')).toHaveLength(2);
  });
  it.each(['missing','pending','wrong-side','wrong-type'] as const)("%s 참조는 좌우 보기를 열지 않는다",async defect=>{
    const list=syntheticMediaList([syntheticMediaAsset({id:footprintIds.LEFT,mediaType:'FOOTPRINT',laterality:'LEFT'}),syntheticMediaAsset({id:footprintIds.RIGHT,mediaType:'FOOTPRINT',laterality:'RIGHT'})]);
    list.slots=list.slots.map(slot=>({...slot,state:'FILE',mediaId:footprintIds[slot.laterality]}));
    if(defect==='missing') list.assets.pop();
    if(defect==='pending') list.assets[1]!.status='PENDING';
    if(defect==='wrong-side') list.assets[1]!.laterality='LEFT';
    if(defect==='wrong-type') list.assets[1]!.mediaType='FOOT_PHOTO';
    api.listMedia.mockResolvedValue(list);const {wrapper}=await open();
    expect(wrapper.find('[data-test="side-by-side"]').exists()).toBe(false);expect(api.fetchMediaBlob).not.toHaveBeenCalled();
  });
});

it("검증 거부 이력 카드는 빈 좌우 칸의 선택자와 겹치지 않고 변경 행동을 만들지 않는다", async () => {
  const rejected=syntheticMediaAsset({mediaType:'FOOTPRINT',laterality:'LEFT',status:'REJECTED'});
  api.listMedia.mockResolvedValue(syntheticMediaList([rejected]));const {wrapper}=await open();
  expect(wrapper.findAll('[data-slot="FOOTPRINT-LEFT"]')).toHaveLength(1);
  const card=wrapper.get(`[data-media-id="${rejected.id}"]`);expect(card.text()).toContain('파일 검증 거부');
  expect(card.findAll('input,button,textarea,[role="combobox"]')).toHaveLength(0);
});
it.each(['consultation','session','unmount'] as const)("받은 좌우 이미지도 %s 경계에서 모두 해제한다",async boundary=>{
  let count=0;vi.mocked(URL.createObjectURL).mockImplementation(()=>`blob:loaded-${++count}`);api.fetchMediaBlob.mockResolvedValue(new Blob(['image']));
  const {wrapper,selected,pinia,auth}=await openWithFootprints(['LEFT','RIGHT']);await wrapper.get('[data-test="side-by-side"]').trigger('click');await flushPromises();
  if(boundary==='consultation') selected.value={access:{kind:'staff',consultationId:'00000000-0000-4000-8000-000000000199'}};
  if(boundary==='session') useSessionStore(pinia).expire('ACCOUNT_DISABLED',auth.stored()!.accessToken);
  if(boundary==='unmount') { mounted.splice(mounted.indexOf(wrapper),1);wrapper.unmount(); }
  await flushPromises();expect(URL.revokeObjectURL).toHaveBeenCalledTimes(2);
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:loaded-1');expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:loaded-2');
  expect(bodyFind('[data-test="side-by-side-viewer"]')).toBeNull();
});

it("사진이 있어도 추가 카드를 유지하며 파일 없음으로 표시하지 않는다", async()=>{
  api.listMedia.mockResolvedValue(syntheticMediaList([syntheticMediaAsset()]));const {wrapper}=await open();
  expect(wrapper.get('[data-slot="FOOT_PHOTO"]').text()).not.toContain('아직 올리지 않았습니다');
  expect(wrapper.find('[data-slot="FOOT_PHOTO"] [data-test="upload-input"]').exists()).toBe(true);
});
it("진행 중 발도장 칸은 새 업로드 대신 같은 ID 완료 확인과 삭제만 제공한다", async()=>{
  const asset=syntheticMediaAsset({mediaType:'FOOTPRINT',laterality:'LEFT',status:'PENDING'});
  api.listMedia.mockResolvedValue(syntheticMediaList([asset]));const {wrapper}=await open();
  const card=wrapper.get('[data-slot="FOOTPRINT-LEFT"]');expect(card.findAll('input[type="file"]')).toHaveLength(0);
  expect(card.find('details').exists()).toBe(false);
  await button(wrapper,'업로드 완료 확인').trigger('click');await flushPromises();
  expect(api.completeMediaUpload).toHaveBeenCalledWith(access,asset.id);expect(api.requestMediaUpload).not.toHaveBeenCalled();
});
it.each([[true,'기본 필요'],[false,'선택 항목'],[undefined,'유형 확인 후 결정']] as const)("발도장 필요값 %s은 그대로 표시한다",async (footprintRequired,label)=>{
  const {wrapper}=await open({footprintRequired});expect(wrapper.get('[data-slot="FOOTPRINT-LEFT"]').text()).toContain(label);
});


describe("Task 13 P2 제출 사진의 별도 품질 기록", () => {
  const asset = () => syntheticMediaAsset({ source: "QUESTIONNAIRE" });
  it.each(["PRACTITIONER", "ADMIN"] as const)("%s도 서버 권한과 명시 연결이 있어야 품질만 기록한다", async role => {
    const original = asset(); api.listMedia.mockResolvedValue(syntheticMediaList([original]));
    const { wrapper } = await open({ readonlyIds: [original.id], allowSubmittedAssessment: true }, role);
    expect(button(wrapper, '품질 확인 기록 저장')).toBeDefined();
    const card = wrapper.get('.media-card'); await chooseOption(card, "사용 불가");
    await button(wrapper,'품질 확인 기록 저장').trigger('click'); expect(api.assessMedia).not.toHaveBeenCalled();
    await card.get('textarea').setValue('합성 흐림');
    api.assessMedia.mockResolvedValue({ ...original, assessment: { version: 1, quality: 'UNUSABLE', reason: '합성 흐림', recordedAt: '2026-10-30T00:00:00Z' } });
    await button(wrapper,'품질 확인 기록 저장').trigger('click'); await flushPromises();
    expect(api.assessMedia).toHaveBeenCalledWith(original.id,{version:0,quality:'UNUSABLE',reason:'합성 흐림'});
    expect(api.removeMedia).not.toHaveBeenCalled();expect(api.requestMediaUpload).not.toHaveBeenCalled();expect(api.saveMediaSlot).not.toHaveBeenCalled();
    expect(wrapper.findAll('input[type="file"], [data-test="remove"], [data-test="replace"]')).toHaveLength(0);
    expect(button(wrapper,'다른 파일로 교체')).toBeUndefined();
  });
  it.each(['no-permission','disabled','plain-readonly','public','staff-asset'] as const)("%s에서는 제출 사진 품질 연결이 파일 권한을 넓히지 않는다", async mode => {
    const original=asset(); if(mode==='staff-asset') original.source='STAFF';
    api.listMedia.mockResolvedValue(syntheticMediaList([original],mode!=='no-permission'));
    const {wrapper}=await open({readonlyIds:[original.id],allowSubmittedAssessment:mode!=='plain-readonly',disabled:mode==='disabled',...(mode==='public'?{access:{kind:'public' as const,token:'SyntheticPublicMediaToken'}}:{})});
    const save=button(wrapper,'품질 확인 기록 저장');
    if(mode==='disabled') { expect(save).toBeDefined();expect(save.attributes('disabled')).toBeDefined(); }
    else expect(save).toBeUndefined();
    expect(wrapper.findAll('input[type="file"], [data-test="remove"]')).toHaveLength(0);
  });
  it.each([409,503])("품질 %s 뒤 원래 버전·사유로만 재확인하고 이탈/미저장 입력을 지킨다", async status => {
    const original=asset();api.listMedia.mockResolvedValue(syntheticMediaList([original]));
    const {wrapper,router}=await open({readonlyIds:[original.id],allowSubmittedAssessment:true});
    expect(button(wrapper,'품질 확인 기록 저장')).toBeDefined();
    await wrapper.get('.media-card textarea').setValue('작성 중인 합성 메모');
    await router.push('/away');await flushPromises();expect(router.currentRoute.value.path).toBe('/media');
    await bodyButton('계속 작성').trigger('click');
    api.assessMedia.mockRejectedValue(new ApiError(status,status===409?'VERSION_CONFLICT':'INTERNAL_ERROR'));
    await button(wrapper,'품질 확인 기록 저장').trigger('click');await flushPromises();
    expect(dropdownTrigger(wrapper.get(".media-card")).attributes("aria-disabled")).toBe("true");
    const latest={...original,assessment:{version:7,quality:'USABLE' as const,reason:'다른 개정',recordedAt:null}};
    api.listMedia.mockResolvedValue(syntheticMediaList([latest]));
    await button(wrapper,'파일 목록 다시 확인').trigger('click');await flushPromises();
    expect((wrapper.get('.media-card textarea').element as HTMLTextAreaElement).value).toBe('작성 중인 합성 메모');
    await button(wrapper,'같은 파일 요청 다시 확인').trigger('click');await flushPromises();
    expect(api.assessMedia.mock.calls).toEqual(Array(2).fill([original.id,{version:0,quality:'NEEDS_REVIEW',reason:'작성 중인 합성 메모'}]));
  });
});
it("좌우 보기의 조작 이름은 쪽을 포함한다", async()=>{
  api.fetchMediaBlob.mockResolvedValue(new Blob(['synthetic'])); const {wrapper}=await openWithFootprints(['LEFT','RIGHT']);
  await wrapper.get('[data-test="side-by-side"]').trigger('click');await flushPromises();
  for(const [side,label] of [['LEFT','왼쪽'],['RIGHT','오른쪽']]) {
    const buttons=bodyGet(`figure[data-side="${side}"]`).findAll('button');
    expect(buttons.map(button=>button.attributes('aria-label'))).toEqual(['확대','축소','90도 회전'].map(action=>`${label} 발도장 ${action}`));
  }
});


it.each(['session','consultation'] as const)("제출 사진 품질 요청도 %s 경계 뒤 늦은 결과를 적용하지 않는다", async boundary => {
  const original=syntheticMediaAsset({source:'QUESTIONNAIRE'});api.listMedia.mockResolvedValue(syntheticMediaList([original]));
  const gate=deferred<MediaAsset>();api.assessMedia.mockReturnValue(gate.promise);
  const {wrapper,selected,pinia,auth}=await open({readonlyIds:[original.id],allowSubmittedAssessment:true});
  await chooseOption(wrapper.get(".media-card"), "사용 가능");await button(wrapper,'품질 확인 기록 저장').trigger('click');await flushPromises();
  expect(dropdownTrigger(wrapper.get(".media-card")).attributes("aria-disabled")).toBe("true");
  api.listMedia.mockResolvedValue(syntheticMediaList());
  if(boundary==='session') useSessionStore(pinia).expire('ACCOUNT_DISABLED',auth.stored()!.accessToken);
  else selected.value={access:{kind:'staff',consultationId:'00000000-0000-4000-8000-000000000199'},readonlyIds:[original.id],allowSubmittedAssessment:true};
  await flushPromises();gate.resolve({...original,assessment:{version:1,quality:'USABLE',reason:'늦은 개정',recordedAt:null}});await flushPromises();
  expect(wrapper.find('.media-card').exists()).toBe(false);expect(wrapper.text()).not.toContain('늦은 개정');
});
it("품질 허용 연결에서도 재조회한 서버 canEdit=false는 편집을 닫는다",async()=>{
  const original=syntheticMediaAsset({source:'QUESTIONNAIRE'});const before=JSON.stringify(original);api.listMedia.mockResolvedValue(syntheticMediaList([original]));
  const {wrapper}=await open({readonlyIds:[original.id],allowSubmittedAssessment:true});
  await wrapper.get('.media-card textarea').setValue('합성 미저장 메모');
  api.listMedia.mockResolvedValue(syntheticMediaList([original],false));await button(wrapper,'파일 목록 다시 확인').trigger('click');await flushPromises();
  expect(button(wrapper,'품질 확인 기록 저장')).toBeUndefined();expect(api.assessMedia).not.toHaveBeenCalled();
  expect(wrapper.findAll('input,[role="combobox"],textarea')).toHaveLength(0);expect(JSON.stringify(original)).toBe(before);
});

it.each(["LEFT", "RIGHT"] as const)("족문 화면은 등록된 %s 이미지를 해당 발에만 표시한다", async side => {
  const asset = syntheticMediaAsset({ laterality: side, mediaType: "FOOTPRINT" });
  const data = syntheticMediaList([asset]);
  Object.assign(data.slots.find(slot => slot.laterality === side)!, { state: "FILE", mediaId: asset.id, reason: null });
  api.listMedia.mockResolvedValue(data);
  api.fetchMediaBlob.mockResolvedValue(new Blob(["png"], { type: "image/png" }));
  const { wrapper } = await open({ staffView: "footprints" });
  expect(wrapper.get("h2").text()).toBe("발도장 이미지");
  expect(wrapper.get(`[data-slot="FOOTPRINT-${side}"] img`).attributes("src")).toBe("blob:synthetic-preview");
  expect(wrapper.findAll("img")).toHaveLength(1);
  expect(wrapper.text()).not.toContain("품질 확인");
  expect(wrapper.text()).not.toContain("파일 목록 다시 확인");
});

it("족문 등록은 빈 쪽에만 가능하고 품질은 시술자가 확인할 때 기록한다", async () => {
  const asset = syntheticMediaAsset({ mediaType: "FOOTPRINT", laterality: "RIGHT" });
  const data = syntheticMediaList([asset]);
  Object.assign(data.slots[1]!, { state: "FILE", mediaId: asset.id, reason: null });
  api.listMedia.mockResolvedValue(data);
  const { wrapper } = await open({ staffView: "footprints", allowFootprintAssessment: true });
  await chooseFile(wrapper.get('[data-slot="FOOTPRINT-LEFT"] input'));
  await flushPromises();
  expect(api.prepareMediaUpload).toHaveBeenLastCalledWith(expect.any(File), { mediaType: "FOOTPRINT", laterality: "LEFT", toeNumber: null, replaceAssetId: null });
  expect(wrapper.find('[data-slot="FOOTPRINT-RIGHT"] input').exists()).toBe(false);
  expect(wrapper.get('[data-slot="FOOTPRINT-RIGHT"]').text()).not.toContain("변경");
  expect(api.assessMedia).not.toHaveBeenCalled();
  await button(wrapper, "사용 가능 확인").trigger("click");
  expect(api.assessMedia).toHaveBeenCalledWith(asset.id, { quality: "USABLE", version: asset.assessment.version, reason: null });
});

it("미완료 교체 후에도 기존 이미지와 교체 복구 동작을 같은 발에 표시한다", async () => {
  const asset = syntheticMediaAsset({ id: footprintIds.LEFT, mediaType: "FOOTPRINT", laterality: "LEFT" });
  const replacement = syntheticMediaAsset({ id: footprintIds.RIGHT, status: "PENDING", mediaType: "FOOTPRINT", laterality: "LEFT" });
  const data = syntheticMediaList([asset, replacement]);
  Object.assign(data.slots[0]!, { state: "FILE", mediaId: asset.id, reason: null });
  api.listMedia.mockResolvedValue(data);
  api.fetchMediaBlob.mockResolvedValue(new Blob(["png"], { type: "image/png" }));
  const { wrapper } = await open({ staffView: "footprints" });
  const left = wrapper.get('[data-slot="FOOTPRINT-LEFT"]');
  expect(left.find("img").exists()).toBe(true);
  expect(left.text()).toContain("등록 확인");
  expect(left.find("input").exists()).toBe(false);
  expect(left.find('[aria-label="왼발 이미지 삭제"]').exists()).toBe(false);
  expect(wrapper.get('[data-slot="FOOTPRINT-RIGHT"] input').attributes("disabled")).toBeUndefined();
});

it.each(["LEFT", "RIGHT"] as const)("족문 이미지의 ×로 누른 %s 쪽만 삭제하고 다시 등록할 수 있다", async side => {
  const assets = (["LEFT", "RIGHT"] as const).map(laterality => syntheticMediaAsset({
    id: footprintIds[laterality], mediaType: "FOOTPRINT", laterality,
  }));
  const data = syntheticMediaList(assets);
  data.slots.forEach(slot => Object.assign(slot, { state: "FILE", mediaId: footprintIds[slot.laterality] }));
  api.listMedia.mockResolvedValue(data); api.fetchMediaBlob.mockResolvedValue(new Blob(["png"]));
  const { wrapper } = await open({ staffView: "footprints" });
  const label = side === "LEFT" ? "왼발" : "오른발";
  const card = wrapper.get(`[data-slot="FOOTPRINT-${side}"]`);
  expect(card.get("header h3").text()).toBe(label);
  const deleteButton = card.get(`header [aria-label="${label} 이미지 삭제"]`);
  expect(card.get(".image-area").find("button").exists()).toBe(false);
  expect(deleteButton.text()).toContain("×");
  const after = syntheticMediaList(assets.filter(a => a.laterality !== side));
  after.slots = data.slots.map(slot => slot.laterality === side ? { ...slot, state: "NOT_PROVIDED", mediaId: null } : slot);
  api.removeMedia.mockResolvedValue({ ...assets.find(a => a.laterality === side)!, status: "REMOVED" });
  api.listMedia.mockResolvedValue(after);
  await deleteButton.trigger("click"); await flushPromises();
  expect(api.removeMedia).toHaveBeenCalledExactlyOnceWith(access, { id: footprintIds[side], version: 2 });
  expect(card.get("header h3").text()).toBe(label);
  expect(card.get(".footprint-register").attributes("aria-label")).toBe(label + " 등록");
  expect(wrapper.findAll("img")).toHaveLength(1);
  expect(openModalCount()).toBe(0);
});

it.each(["camera", "gallery"] as const)("모바일 족문 등록은 선택한 오른발 한 칸에만 사진을 올린다 · %s", async source => {
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Android Mobile");
  const corrected = new File(["corrected"], "footprint-scan.jpg", { type: "image/jpeg" });
  vi.stubGlobal("Image", class { naturalWidth = 400; naturalHeight = 600; async decode() {} removeAttribute() {} });
  vi.spyOn(scan, "findImagePaper").mockReturnValue(source === "camera" ? [{x:.1,y:.1},{x:.9,y:.1},{x:.9,y:.9},{x:.1,y:.9}] : null);
  const rectify = vi.spyOn(scan, "scanImagePaper").mockResolvedValue(corrected);
  const restoreCapture = stubCaptureSupport();
  const devices = Object.assign(new EventTarget(), { enumerateDevices: async () => [{ kind: "videoinput" }] });
  const nav = Object.getOwnPropertyDescriptor(navigator, "mediaDevices");
  Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: devices });
  try {
    const { wrapper } = await open({ staffView: "footprints" });
    await wrapper.get('[aria-label="왼발 등록"]').trigger("click");
    await bodyButton("취소").trigger("click");
    expect(api.prepareMediaUpload).not.toHaveBeenCalled();
    await wrapper.get('[aria-label="오른발 등록"]').trigger("click"); await flushPromises();
    expect(bodyButton("카메라로 촬영").attributes("disabled")).toBeUndefined();
    expect(bodyGet('[data-test="public-camera-input"]').attributes("capture")).toBe("environment");
    expect(bodyGet('[data-test="public-gallery-input"]').attributes("multiple")).toBeUndefined();
    const file = await chooseFile(bodyGet(`[data-test="public-${source}-input"]`));
    expect(api.prepareMediaUpload).not.toHaveBeenCalled();
    if (source === "gallery") {
      expect(rectify).not.toHaveBeenCalled();
      expect(bodyGet('[role="dialog"]').text()).toContain("테두리를 찾지 못했습니다");
      await bodyButton("보정 결과 보기").trigger("click"); await flushPromises();
    }
    await bodyButton("모서리 조정").trigger("click");
    await bodyGet(".scan-handle").trigger("keydown", {key:"ArrowRight"});
    await bodyButton("보정 결과 보기").trigger("click"); await flushPromises();
    expect(api.prepareMediaUpload).not.toHaveBeenCalled();
    await bodyButton("이 사진 등록").trigger("click"); await flushPromises();
    expect(api.prepareMediaUpload.mock.calls[0]?.[0]).toBe(corrected);
    expect(api.prepareMediaUpload.mock.calls[0]?.[0]).not.toBe(file);
    expect(api.prepareMediaUpload).toHaveBeenCalledExactlyOnceWith(corrected, { mediaType: "FOOTPRINT", laterality: "RIGHT", toeNumber: null, replaceAssetId: null });
    expect(api.completeMediaUpload).toHaveBeenCalledOnce();
  } finally {
    restoreCapture();
    if (nav) Object.defineProperty(navigator, "mediaDevices", nav);
    else Reflect.deleteProperty(navigator, "mediaDevices");
    vi.restoreAllMocks();
  }
});
