import { createPinia, setActivePinia } from "pinia";
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { createMemoryHistory, RouterView } from "vue-router";
import PrimeVue from "primevue/config";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ConsultationWorkResponse, StaffRole } from "@outfoot/contracts";
import { createAppRouter, installSessionRedirect } from "../router";
import { useSessionStore } from "../stores/session";
import * as workService from "../services/consultationWork";
import * as mediaService from "../services/media";
import { ApiError } from "../services/http";
import { syntheticMediaAsset, syntheticMediaList, syntheticUploadBody } from "../components/media/mediaTest";
import { signInForTest, meResponse, syntheticMe, testApiBaseUrl } from "../test/session";
import { installFakeStaffAuth } from "../test/fakeAuth";
import { stubMatchMedia } from "../test/media";
import { workFixture, workId } from "../test/workFixtures";
import { appRoot, bodyButton, bodyFind, bodyGet } from "../test/dom";
import { chooseFile } from "../test/files";

vi.mock("../services/consultationWork", () => ({ getConsultationWork: vi.fn(), saveConsultationVisit: vi.fn() }));
vi.mock("../services/media", () => ({ listMedia: vi.fn(), requestMediaUpload: vi.fn(), completeMediaUpload: vi.fn(), prepareMediaUpload: vi.fn(), putMediaFile: vi.fn(), transferMediaFile: vi.fn(), removeMedia: vi.fn(), assessMedia: vi.fn(), saveMediaSlot: vi.fn(), fetchMediaBlob: vi.fn() }));
const workApi = vi.mocked(workService); const api = vi.mocked(mediaService);
const secondId = "00000000-0000-4000-8000-000000000199";
const secondWork = () => { const work = workFixture(); work.consultation.id = secondId; work.consultation.sequence = 2; work.consultation.patient.name = "다른 합성 환자"; return work; };
const cleanups: Array<() => void> = [];
beforeEach(() => {
  vi.resetAllMocks(); stubMatchMedia(false);
  workApi.getConsultationWork.mockImplementation(async id => id === secondId ? secondWork() : workFixture());
  api.listMedia.mockResolvedValue(syntheticMediaList());
  api.prepareMediaUpload.mockImplementation(async (_file, target) => ({ ...syntheticUploadBody(), ...target }));
  api.requestMediaUpload.mockResolvedValue({ asset: syntheticMediaAsset({ status: "PENDING" }), uploadUrl: "https://storage.example.test/synthetic", expiresAt: "2026-10-13T01:00:00.000Z" });
  api.putMediaFile.mockResolvedValue(); api.completeMediaUpload.mockResolvedValue(syntheticMediaAsset());
  vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: vi.fn(() => "blob:synthetic-preview"), revokeObjectURL: vi.fn() }));
});
afterEach(() => { cleanups.splice(0).reverse().forEach(cleanup => cleanup()); document.body.innerHTML = ""; });
async function open(options: { authenticated?: boolean; canEdit?: boolean; role?: StaffRole; id?: string } = {}) {
  const pinia = createPinia(); setActivePinia(pinia);
  const auth = options.authenticated === false ? installFakeStaffAuth() : await signInForTest(pinia, options.role);
  if (options.authenticated === false) {
    vi.stubEnv("VITE_API_BASE_URL", testApiBaseUrl); vi.stubGlobal("fetch", vi.fn(async () => meResponse(syntheticMe())));
  }
  api.listMedia.mockResolvedValue(syntheticMediaList([], options.canEdit ?? true));
  const router = createAppRouter(createMemoryHistory()); cleanups.push(installSessionRedirect(router));
  await router.push(`/capture/${options.id ?? workId}`); await router.isReady();
  const wrapper = mount({ components: { RouterView }, template: "<RouterView />" }, { attachTo: appRoot(), global: { plugins: [pinia, router, PrimeVue] } });
  cleanups.push(() => wrapper.unmount()); await flushPromises(); return { wrapper, router, pinia, auth };
}
const buttons = (wrapper: VueWrapper, name: string) => wrapper.findAll("button").filter(button => button.text().trim() === name);
const selectLeft = (wrapper: VueWrapper) => chooseFile(wrapper.get('[data-slot="FOOTPRINT-LEFT"] [data-test="upload-input"]'));
const noUpload = () => { for (const fn of [api.prepareMediaUpload, api.requestMediaUpload, api.transferMediaFile, api.putMediaFile, api.completeMediaUpload]) expect(fn).not.toHaveBeenCalled(); };

it.each([[true, true, 4, 4], [false, true, 0, 4], [true, false, 0, 0], [false, false, 0, 0]] as const)("터치=%s 편집=%s: 서버 권한으로 네 칸의 행동을 정하고 제목·대상을 유지한다", async (touch, canEdit, capture, upload) => {
  stubMatchMedia(touch); const { wrapper } = await open({ canEdit });
  expect(wrapper.findAll(".media-slot-card")).toHaveLength(4);
  expect(buttons(wrapper, "사진 촬영")).toHaveLength(capture);
  expect(wrapper.findAll('[data-test="capture-input"]')).toHaveLength(capture);
  expect(buttons(wrapper, "이미지 업로드")).toHaveLength(upload);
  expect(wrapper.findAll('[data-test="upload-input"]')).toHaveLength(upload);
  if (!canEdit) expect(wrapper.findAll('input[type="file"]')).toHaveLength(0);
  for (const input of wrapper.findAll('input[type="file"]')) expect(input.attributes("accept")).toBe("image/jpeg,image/png,image/webp");
  for (const input of wrapper.findAll('[data-test="capture-input"]')) expect(input.attributes("capture")).toBe("environment");
  expect(wrapper.get('[data-test="capture-title"]').text()).toBe("합성 환자 다 · 1회 · 발도장·사진 촬영");
  expect(wrapper.get('[data-test="capture-target"]').text()).toMatch(/합성 환자 다 · 1회 · 2026\. 10\. 08\./);
  expect(wrapper.get('[data-slot="FOOTPRINT-LEFT"]').text()).toContain("이 사진을 올릴 곳: 합성 환자 다 · 1회");
  expect(wrapper.find(".media-panel--capture").exists()).toBe(true);
  expect(buttons(wrapper, "휴대폰으로 촬영 (QR)")).toHaveLength(0);
  expect(wrapper.text()).toContain("PC 화면에서 ‘목록 다시 확인’을 누르면 반영됩니다");
  expect(api.listMedia).toHaveBeenCalledWith({ kind: "staff", consultationId: workId });
});
it("방문 기록 저장 권한과 별개로 파일 API의 관리자 편집 권한을 따른다", async () => {
  workApi.getConsultationWork.mockResolvedValue(workFixture({ canSave: false }));
  const { wrapper } = await open({ role: "ADMIN" }); expect(wrapper.findAll('[data-test="upload-input"]')).toHaveLength(4);
});
it("질문지 제출 전 촬영 주소는 파일을 불러오지 않고 접수로 돌아간다", async () => {
  workApi.getConsultationWork.mockResolvedValue(workFixture({ submission: null }));
  const { wrapper, router } = await open();
  await vi.waitFor(() => expect(router.currentRoute.value.name).toBe("consultation-intake"));
  expect(wrapper.find('[data-test="capture-title"]').exists()).toBe(false);
  expect(api.listMedia).not.toHaveBeenCalled();
});
it("로그인 전에는 정보를 요청하지 않고 로그인 제출 후 같은 촬영 화면으로 돌아온다", async () => {
  const { wrapper, router } = await open({ authenticated: false });
  expect(router.currentRoute.value.name).toBe("login"); expect(router.currentRoute.value.query.redirect).toBe(`/capture/${workId}`);
  expect(workApi.getConsultationWork).not.toHaveBeenCalled(); expect(api.listMedia).not.toHaveBeenCalled();
  await wrapper.get('#login-id').setValue("practitioner.kim"); await wrapper.get('#password').setValue("synthetic-pass-1");
  await wrapper.get("form").trigger("submit"); await flushPromises();
  expect(router.currentRoute.value.path).toBe(`/capture/${workId}`); expect(wrapper.find('[data-test="capture-title"]').exists()).toBe(true);
});
it.each([403, 404, 503])("상담 조회 %s에서는 이전 환자·파일을 표시하지 않고 안전한 오류와 재시도를 제공한다", async status => {
  workApi.getConsultationWork.mockRejectedValueOnce(new ApiError(status, "NETWORK_ERROR", undefined, "private failure"));
  const { wrapper } = await open();
  expect(wrapper.find('[data-test="capture-title"]').exists()).toBe(false); expect(wrapper.findAll('input[type="file"]')).toHaveLength(0);
  expect(wrapper.text()).not.toContain("private failure"); expect(api.listMedia).not.toHaveBeenCalled();
  await buttons(wrapper, "다시 시도")[0]!.trigger("click"); await flushPromises();
  expect(wrapper.find('[data-test="capture-title"]').exists()).toBe(true);
});
it("잘못된 상담 ID는 업무·파일 조회 없이 거절한다", async () => {
  const { wrapper } = await open({ id: "not-a-uuid" }); expect(wrapper.text()).toContain("촬영할 상담을 확인할 수 없습니다");
  expect(workApi.getConsultationWork).not.toHaveBeenCalled(); expect(api.listMedia).not.toHaveBeenCalled();
});
it("다른 상담으로 바뀐 뒤 늦은 조회 응답은 환자·파일을 덮어쓰지 않는다", async () => {
  let resolve!: (value: ConsultationWorkResponse) => void;
  workApi.getConsultationWork.mockReturnValueOnce(new Promise(done => { resolve = done; }));
  const { wrapper, router } = await open(); await router.push(`/capture/${secondId}`); await flushPromises();
  expect(wrapper.get('[data-test="capture-title"]').text()).toContain("다른 합성 환자 · 2회");
  resolve(workFixture()); await flushPromises();
  expect(wrapper.text()).not.toContain("합성 환자 다"); expect(api.listMedia).toHaveBeenCalledExactlyOnceWith({ kind: "staff", consultationId: secondId });
});
it("요청한 상담과 다른 응답이면 환자·파일을 열지 않는다", async () => {
  workApi.getConsultationWork.mockResolvedValueOnce(secondWork()); const { wrapper } = await open();
  expect(wrapper.find('[data-test="capture-title"]').exists()).toBe(false); expect(api.listMedia).not.toHaveBeenCalled();
});
it("PC로 직접 열어도 파일 선택은 확인 전 요청하지 않고 같은 파일·대상으로 올린다", async () => {
  const { wrapper } = await open(); const file = await selectLeft(wrapper); noUpload();
  expect(bodyGet('[data-test="capture-confirm"]').text()).toContain("합성 환자 다 · 1회");
  await bodyButton("이 칸에 올리기").trigger("click"); await flushPromises();
  expect(api.prepareMediaUpload).toHaveBeenCalledExactlyOnceWith(file, { mediaType: "FOOTPRINT", laterality: "LEFT", toeNumber: null, replaceAssetId: null });
  expect(api.requestMediaUpload.mock.calls[0]![0]).toEqual({ kind: "staff", consultationId: workId }); expect(api.putMediaFile.mock.calls[0]![1]).toBe(file);
});
it("다른 상담 이동을 취소하면 후보를 보존하고 이동을 확인한 뒤에만 해제한다", async () => {
  const { wrapper, router } = await open(); await selectLeft(wrapper);
  await router.push(`/capture/${secondId}`); await flushPromises();
  expect(router.currentRoute.value.path).toBe(`/capture/${workId}`);
  await bodyButton("계속 작성").trigger("click"); await flushPromises();
  expect(bodyFind('[data-test="capture-confirm"]')).not.toBeNull(); expect(URL.revokeObjectURL).not.toHaveBeenCalled();
  await router.push(`/capture/${secondId}`); await flushPromises(); await bodyButton("저장하지 않고 이동").trigger("click"); await flushPromises();
  expect(router.currentRoute.value.path).toBe(`/capture/${secondId}`); expect(bodyFind('[data-test="capture-confirm"]')).toBeNull();
  expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:synthetic-preview"); noUpload();
});
it("강제 세션 종료는 환자·선택 파일을 즉시 지우고 로그인 화면으로 보낸다", async () => {
  const { wrapper, router, pinia, auth } = await open(); await selectLeft(wrapper);
  useSessionStore(pinia).expire("ACCOUNT_DISABLED", auth.stored()!.accessToken); await flushPromises();
  expect(router.currentRoute.value.name).toBe("login"); expect(wrapper.text()).not.toContain("합성 환자 다");
  expect(bodyFind('[data-test="capture-confirm"]')).toBeNull(); expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:synthetic-preview"); noUpload();
});
