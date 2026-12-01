import { listMedia } from "../../services/media";
import { syntheticMediaAsset, syntheticMediaList } from "../media/mediaTest";
import { refreshVisitWorkspace } from "../../test/refreshVisitWorkspace";
import { createPinia, setActivePinia } from "pinia";
import { flushPromises, mount, DOMWrapper } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PrimeVue from "primevue/config";
import { createMemoryHistory, RouterView } from "vue-router";
import type { ConsultationWorkResponse, VisitPayload, VisitSaveRequest } from "@outfoot/contracts";
import { currentQuestionnaire, deriveSafetyFlags, visitFields, visitFieldVisible } from "@outfoot/questionnaire-definitions";
import { createAppRouter, installSessionRedirect } from "../../router";
import { signInForTest, syntheticMe } from "../../test/session";
import { useSessionStore } from "../../stores/session";
import { ApiError } from "../../services/http";
import { listFootprintJobs, requestFootprintJob } from "../../services/footprintJobs";
import MediaPanel from "../media/MediaPanel.vue";
import { getConsultationWork, saveConsultationVisit } from "../../services/consultationWork";
import { appRoot, bodyFind, bodyGet, chooseOption, topModalLayer } from "../../test/dom";

vi.mock("../../services/consultationWork", () => ({ getConsultationWork: vi.fn(), saveConsultationVisit: vi.fn() }));
vi.mock("../../services/careAnalysis", () => ({
  getCareAnalysis: vi.fn(async (consultationId: string) => ({ consultationId, patientName: "합성 방문 고객", sequence: 2, canEdit: true, available: false, ready: false, run: null })),
  startCareAnalysis: vi.fn(), saveCareOpinion: vi.fn(),
}));
vi.mock("../../services/aiJobs", () => ({ listAiJobs: vi.fn(async () => ({ version: 4, canRequest: true, mockEligible: false, jobs: [] })), requestAiJob: vi.fn() }));
vi.mock("../../services/footprintJobs", () => ({ listFootprintJobs: vi.fn(async () => ({ version: 4, canRequest: true, mockEligible: false, jobs: [] })), requestFootprintJob: vi.fn() }));
vi.mock("../../services/media", async (original) => ({ ...await original<typeof import("../../services/media")>(), listMedia: vi.fn(async () => ({ assets: [], slots: [], canEdit: false })) }));
vi.mock("../../services/consultations", async (original) => ({ ...await original<typeof import("../../services/consultations")>(), searchConsultations: vi.fn(async () => ({ consultations: [], nextCursor: null, mode: "ALL" })), listAssignees: vi.fn(async () => ({ assignees: [] })) }));
// 합성 응답을 쓰는 화면 검사. DB의 개정 불변성·기관/담당 권한은 core/실제 서버 검사에서 별도로 검증합니다.
const id = "00000000-0000-4000-8000-000000000102";
const basePath = () => `/consultations/${id}/visit`;
const other = "00000000-0000-4000-8000-000000000103";
const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const actor = { id: syntheticMe().user.id, displayName: "시술자 김" };
const time = "2026-10-08T03:00:00.000Z";
function fixture(): ConsultationWorkResponse {
  const submission = { id: "00000000-0000-4000-8000-000000000801", definitionVersion: currentQuestionnaire.version, submittedAt: time, answers: { C01: ["NAIL"], C02: "합성 원답 주호소", C04: 0, C05: ["없음"], C06: ["없음"], C07: "아니오", C08: ["없음"], C10: "없음", N01: ["L1"], N01_REP: "L1", N02: ["붉음"] } };
  return {
    consultation: { id, sequence: 2, status: "QUESTIONNAIRE", finalDecision: null, version: 4, createdAt: time, updatedAt: time, patient: { id: "00000000-0000-4000-8000-0000000000a2", name: "합성 방문 환자", phone: { status: "NOT_PROVIDED" } }, practitioner: { ...actor, role: "PRACTITIONER", status: "ACTIVE" }, concernTypes: { patientSelected: ["NAIL"], practitionerConfirmed: [] }, questionnaireLink: null, permissions: { canEdit: true, canManageLink: false, canReassign: false } },
    submission, visit: null, permissions: { canSave: true }, safetyFlags: deriveSafetyFlags(submission, null),
  };
}
function withVisit(work: ConsultationWorkResponse, fields: VisitPayload["fields"] = { V02: "합성 저장 주호소", V04: 0 }): ConsultationWorkResponse {
  return { ...clone(work), consultation: { ...clone(work.consultation), status: "IN_VISIT", concernTypes: { patientSelected: ["NAIL"], practitionerConfirmed: ["NAIL"] } }, visit: { completionState: "DRAFT", confirmedTypes: ["NAIL"], fields, additionalAnswers: {}, confirmations: {}, version: 1, recordedAt: time, recordedBy: actor } };
}
const getWork = vi.mocked(getConsultationWork);
const saveVisit = vi.mocked(saveConsultationVisit);
const mounted: Array<ReturnType<typeof mount>> = [];
const stops: Array<() => void> = [];
afterEach(() => { mounted.splice(0).forEach(w => w.unmount()); stops.splice(0).forEach(stop => stop()); document.body.innerHTML = ""; });
beforeEach(() => { getWork.mockReset(); saveVisit.mockReset(); getWork.mockResolvedValue(fixture()); });
async function open(tab = "visit") {
  const pinia = createPinia(); setActivePinia(pinia); const auth = await signInForTest(pinia);
  const router = createAppRouter(createMemoryHistory()); stops.push(installSessionRedirect(router));
  await router.push(`/consultations/${id}/${tab}`); await router.isReady();
  const wrapper = mount({ components: { RouterView }, template: "<RouterView />" }, { attachTo: appRoot(), global: { plugins: [pinia, router, PrimeVue] } }); mounted.push(wrapper); await flushPromises();
  return { wrapper, router, pinia, auth };
}
type Wrapper = ReturnType<typeof mount>;
// 지금 조작할 수 있는 층의 버튼: 모달이 열려 있으면 최상위 모달 층(bodyButton과 같은 기준, R1·R7), 아니면 화면.
const button = (wrapper: Wrapper, label: string) => (topModalLayer() ? [...topModalLayer()!.querySelectorAll("button")].map((item) => new DOMWrapper(item)) : wrapper.findAll("button")).find((item) => item.text() === label)!;
const deferred = <T,>() => { let resolve!: (value: T) => void; let reject!: (reason: unknown) => void; const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
async function changeAndSave(wrapper: Wrapper, text = "합성 새 입력") { await wrapper.get("#visit-V02").setValue(text); await button(wrapper, "임시저장").trigger("click"); await flushPromises(); }
function saved(body: VisitSaveRequest): ConsultationWorkResponse {
  const { version, ...payload } = body;
  const work = fixture();
  return { ...work, consultation: { ...work.consultation, version: version + 1, status: "IN_VISIT", concernTypes: { ...work.consultation.concernTypes, practitionerConfirmed: [...body.confirmedTypes] } }, visit: { ...clone(payload), version: 1, recordedBy: actor, recordedAt: time }, safetyFlags: deriveSafetyFlags(work.submission, payload) };
}

describe("T08 실제 상담 원답·방문 화면", () => {
  it.each<{ patientSelected: VisitPayload["confirmedTypes"]; confirmed: VisitPayload["confirmedTypes"] | null; label: string }>([
    { patientSelected: [], confirmed: null, label: "유형 확인 후 결정" },
    { patientSelected: ["NAIL"], confirmed: null, label: "선택 항목" },
    { patientSelected: ["NAIL"], confirmed: ["NAIL", "PAIN_INSOLE"], label: "기본 필요" },
  ])("상담 유형별 필요 표시 없이 좌우 발도장 등록 화면을 연다 · $label", async ({ patientSelected, confirmed, label }) => {
    const work = confirmed ? withVisit(fixture()) : fixture();
    work.consultation.concernTypes.patientSelected = patientSelected;
    if (work.visit && confirmed) work.visit.confirmedTypes = confirmed;
    getWork.mockResolvedValue(work);
    const { wrapper } = await open("media");
    expect(wrapper.get(".media-panel h2").text()).toBe("발도장 이미지");
    expect(wrapper.get(".media-panel").text()).not.toContain(label);
    expect(wrapper.find('[data-test="footprint-card"]').exists()).toBe(true);
    expect(wrapper.find('[data-test="ai-card"]').exists()).toBe(false);
    expect(wrapper.get(".media-panel").text()).not.toContain("전체 발·발톱 사진");
  });
  it("같은 화면에서 발도장을 바꾼 뒤 최신 상담 버전으로 분석을 요청한다", async () => {
    const left = syntheticMediaAsset({ mediaType: "FOOTPRINT", laterality: "LEFT" });
    const images = syntheticMediaList([left]);
    Object.assign(images.slots[0]!, { state: "FILE", mediaId: left.id });
    vi.mocked(listMedia).mockResolvedValueOnce(images);
    const { wrapper } = await open("media");
    vi.mocked(listFootprintJobs).mockResolvedValueOnce({ version: 9, canRequest: true, mockEligible: true, jobs: [] });
    wrapper.getComponent(MediaPanel).vm.$emit("changed");
    await flushPromises();
    await button(wrapper, "족문분석").trigger("click");
    expect(requestFootprintJob).toHaveBeenCalledWith(id, expect.objectContaining({ version: 9 }));
  });
  it("네 방문 탭의 하단에는 임시저장과 상담 기록 저장만 보인다", async () => {
    const { wrapper } = await open();
    for (const tab of ["today", "safety", "observe", "decision"]) {
      await wrapper.get(`#visit-tab-${tab}`).trigger("click");
      const bar = wrapper.get('[data-test="work-action-bar"]');
      expect(bar.findAll("button").map(item => item.text())).toEqual(["임시저장", "상담 기록 저장"]);
      expect(bar.find("details").exists()).toBe(false);
      expect(wrapper.text()).not.toContain("저장할 변경 없음");
    }
  });
  it.each([true, false])("임시저장 기록은 들어갈 때 한 번 물어보고 선택한 기준으로 작성한다 · 이어쓰기 %s", async resume => {
    const original = withVisit(fixture(), { V02: "이전 방문 메모", V04: 0 });
    original.visit!.confirmedTypes.push("PAIN_INSOLE");
    getWork.mockResolvedValue(original);
    const { wrapper } = await open();
    expect(bodyGet('[role="dialog"]').text()).toContain("임시저장 데이터를 불러올까요?");
    expect(wrapper.find("#visit-V02").exists()).toBe(false);
    await bodyGet('[role="dialog"]').get("button" + (resume ? ".primary-button" : ".secondary-button")).trigger("click");
    expect(wrapper.get<HTMLTextAreaElement>("#visit-V02").element.value).toBe(resume ? "이전 방문 메모" : "합성 원답 주호소");
    expect(wrapper.get("#visit-V04 input[value='0']").element).toHaveProperty("checked", true);
    expect(wrapper.get('#visit-NV01 input[value="L1"]').element).toHaveProperty("checked", !resume);
    expect(wrapper.get('input[value="PAIN_INSOLE"]').element).toHaveProperty("checked", resume);
    expect(wrapper.get("#confirmation-C02 dd").text()).toBe("합성 원답 주호소");
    await wrapper.get("#visit-tab-safety").trigger("click");
    await wrapper.get("#visit-tab-today").trigger("click");
    expect(bodyFind('[role="dialog"]')).toBeNull();
    expect(saveVisit).not.toHaveBeenCalled();
    saveVisit.mockImplementation(async (_id, body) => ({ work: saved(body), changed: true }));
    await changeAndSave(wrapper, "새로 입력한 기록");
    expect(saveVisit.mock.calls[0]![1].fields).toEqual(resume ? { V02: "새로 입력한 기록", V04: 0 } : { V02: "새로 입력한 기록", V04: 0, NV01: ["L1"], NV01_REP: "L1" });
    expect(saveVisit.mock.calls[0]![1].version).toBe(original.consultation.version);
    expect(bodyFind('[role="dialog"]')).toBeNull();
  });
  it("이전 사진 주소로 들어오면 부위별 확인 탭에서 시술자 의견 바로 아래 사진을 표시한다", async () => {
    const { wrapper, router } = await open("photos");
    expect(router.currentRoute.value.name).toBe("consultation-visit");
    expect(wrapper.get("#visit-tab-observe").attributes("aria-selected")).toBe("true");
    const block = wrapper.get('[data-visit-block="observations"]');
    expect(block.get(".visit-inputs + .media-panel").get('[data-test="visit-photo-card"]').isVisible()).toBe(true);
    expect(block.get(".visit-inputs").element.lastElementChild?.getAttribute("data-field")).toBe("V09_JUDGEMENT");
    expect(wrapper.find('a[href$="/photos"]').exists()).toBe(false);
    expect(block.text()).not.toContain("좌우 발도장");
  });
  it.each([false, true])("사진 변경 뒤 작성한 의견을 유지하며 다른 방문 변경을 감지한다 · 동시 수정 %s", async concurrent => {
    const { wrapper } = await open();
    await wrapper.get("#visit-tab-observe").trigger("click");
    await flushPromises();
    await wrapper.get("#visit-V09_JUDGEMENT").setValue("합성 시술자 의견");
    const media = wrapper.getComponent(MediaPanel);
    media.vm.$emit("state", { busy: true });
    await flushPromises();
    expect(button(wrapper, "임시저장").attributes("disabled")).toBeDefined();
    media.vm.$emit("changed");
    media.vm.$emit("state", { busy: false });
    await flushPromises();
    const latest = concurrent ? withVisit(fixture()) : fixture();
    latest.consultation.version = 6;
    getWork.mockResolvedValue(latest);
    saveVisit.mockImplementation(async (_id, body) => ({ work: saved(body), changed: true }));
    await button(wrapper, "임시저장").trigger("click");
    await flushPromises();
    expect(wrapper.get<HTMLTextAreaElement>("#visit-V09_JUDGEMENT").element.value).toBe("합성 시술자 의견");
    if (concurrent) {
      expect(saveVisit).not.toHaveBeenCalled();
      expect(wrapper.text()).toContain("상담 내용이 변경되었습니다");
    } else {
      expect(saveVisit).toHaveBeenCalledWith(id, expect.objectContaining({ version: 6, fields: expect.objectContaining({ V09_JUDGEMENT: "합성 시술자 의견" }) }));
    }
  });
  it("opens the submitted answers directly in the questionnaire tab while keeping step navigation", async () => {
    const { wrapper } = await open("questionnaire");
    expect(getWork).toHaveBeenCalledWith(id);
    expect(wrapper.get('[data-test="step-rail"] a[href$="/questionnaire"]').attributes("aria-current")).toBe("step");
    expect(wrapper.get(".review-section h2").text()).toBe("상담 내용");
    expect(wrapper.text()).toContain("합성 원답 주호소");
    expect(wrapper.find(".original-value").exists()).toBe(true);
    expect(wrapper.find("textarea").exists()).toBe(false);
    expect(wrapper.find('[data-test="reload-work"]').exists()).toBe(false);
    expect(wrapper.find('[data-tech], [data-test="to-confirm"]').exists()).toBe(false);
    expect(wrapper.text()).not.toContain("저장할 변경 없음");
    expect(wrapper.text()).not.toContain("제출된 사전 원답 · 읽기 전용");
    expect(wrapper.text()).not.toContain("합성 상담 내용 예시");
    expect(wrapper.find(".preview-badge").exists()).toBe(false);
  });
  it("opens the visit form from the existing stage after the customer submits, with no start button", async () => {
    const waiting = { ...fixture(), submission: null, safetyFlags: [], permissions: { canSave: false } };
    getWork.mockResolvedValue(waiting);
    const { wrapper, router } = await open("intake");
    expect(wrapper.find('[data-test="step-rail"] a[href$="/visit"]').exists()).toBe(false);
    expect(wrapper.find("#visit-V02").exists()).toBe(false);
    getWork.mockResolvedValue(fixture());
    window.dispatchEvent(new Event("focus")); await flushPromises();

    await wrapper.get('[data-test="step-rail"] a[href$="/visit"]').trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.path).toBe(basePath());
    expect(wrapper.get('[data-test="step-rail"] a[href$="/visit"] small').text()).toBe("입력 가능");
    expect(wrapper.get("#visit-V02").attributes("disabled")).toBeUndefined();
    expect(saveVisit).not.toHaveBeenCalled();

    saveVisit.mockImplementation(async (_id, body) => ({ work: saved(body), changed: true }));
    await changeAndSave(wrapper);
    expect(saveVisit).toHaveBeenCalledExactlyOnceWith(id, expect.objectContaining({ version: 4, completionState: "DRAFT" }));
    expect(wrapper.get('[data-test="step-rail"] a[href$="/visit"] small').text()).toBe("작성 중");
  });
  it("접수를 열어 둔 상태에서 미제출 링크가 제출되면 단계가 자동으로 열린다", async () => {
    const waiting = fixture();
    waiting.submission = null;
    waiting.permissions.canSave = false;
    waiting.safetyFlags = [];
    waiting.consultation.questionnaireLink = {
      id: other, issuedAt: time, expiresAt: "2099-12-01T00:00:00.000Z",
      state: "ACTIVE", revokedAt: null, revokeReason: null, submittedAt: null, issuedBy: actor,
    };
    getWork.mockResolvedValueOnce(waiting);
    const visibility = vi.spyOn(document, "hidden", "get").mockReturnValue(false);
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    try {
      const { wrapper, router } = await open("intake");
      expect(wrapper.find('[data-test="step-rail"] a[href$="/visit"]').exists()).toBe(false);
      await vi.advanceTimersByTimeAsync(5000); await flushPromises();
      expect(wrapper.get('[data-test="step-rail"] a[href$="/visit"] small').text()).toBe("입력 가능");
      expect(router.currentRoute.value.name).toBe("consultation-intake");
      await vi.advanceTimersByTimeAsync(10000);
      expect(getWork).toHaveBeenCalledTimes(2);
      expect(saveVisit).not.toHaveBeenCalled();
    } finally {
      mounted.pop()?.unmount();
      vi.useRealTimers();
      visibility.mockRestore();
    }
  });
  it.each(["questionnaire", "visit", "media", "analysis", "result", "photos"])("재방문의 실제 제출 전 %s 직접 주소는 접수로 돌아가고 해당 화면을 열지 않는다", async tab => {
    vi.mocked(listMedia).mockClear();
    getWork.mockResolvedValue({ ...fixture(), submission: null });
    const { wrapper, router } = await open(tab);
    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe("consultation-intake"));
    expect(wrapper.find(".work-page, .media-panel, #visit-V02").exists()).toBe(false);
    expect(vi.mocked(listMedia)).not.toHaveBeenCalled();
    expect(wrapper.get('[data-test="step-rail"] [aria-current="step"] .step-label').text()).toBe("접수");
  });
  it("다른 상담에 제출된 원답은 현재 접수의 단계를 열지 않는다", async () => {
    const previous = fixture(); previous.consultation.id = other;
    getWork.mockResolvedValue(previous);
    const { wrapper } = await open("intake");
    expect(wrapper.find('[data-test="step-rail"] a[href$="/visit"]').exists()).toBe(false);
    expect(wrapper.text()).toContain("공통 상담 정보를 확인하지 못했습니다");
  });
  it("blocks unknown definitions and keeps unavailable analysis disabled", async () => {
    const work = fixture(); work.submission!.definitionVersion = "future-version"; work.safetyFlags = []; work.permissions.canSave = false; getWork.mockResolvedValue(work);
    const unsupported = await open(); expect(unsupported.wrapper.text()).toContain("제출 당시 정의를 찾을 수 없어");
    expect(unsupported.wrapper.get('[data-test="step-rail"] a[href$="/questionnaire"] small').text()).toBe("판정 불가");
    expect(button(unsupported.wrapper, "임시저장")).toBeUndefined();
    getWork.mockResolvedValue(fixture());
    const later = await open("analysis");
    expect(later.wrapper.text()).not.toContain("AI 종합분석 연결을 확인해 주세요");
    expect(button(later.wrapper, "AI 종합분석").attributes("disabled")).toBeDefined();
    expect(later.wrapper.find("textarea").exists()).toBe(false);
    expect(later.wrapper.text()).not.toContain("분석 원본 · 합성");
    expect(later.wrapper.find(`a[href="/consultations/${id}/analysis"][aria-current="step"]`).exists()).toBe(true);
    expect(saveVisit).not.toHaveBeenCalled();
  });
  it("does not interpret unsupported submission answers as current visit questions", async () => {
    const work = fixture();
    work.submission!.definitionVersion = "unsupported-version";
    work.submission!.answers.C02 = "미지원 버전의 합성 원시값";
    work.submission!.answers.C04 = "점수로 해석하면 안 되는 합성 값";
    work.safetyFlags = []; work.permissions.canSave = false;
    getWork.mockResolvedValue(work);
    const { wrapper } = await open();
    expect(wrapper.text()).toContain("제출 당시 정의를 찾을 수 없어");
    expect(wrapper.text()).not.toContain("미지원 버전의 합성 원시값");
    expect(wrapper.text()).not.toContain("점수로 해석하면 안 되는 합성 값");
    expect(wrapper.text()).not.toContain("상담 유형 확인");
    expect(wrapper.text()).not.toContain("사전 불편점수");
    expect(wrapper.find(".visit-form").exists()).toBe(false);
    expect(wrapper.find("#visit-V02").exists()).toBe(false);
    expect(button(wrapper, "임시저장")).toBeUndefined();
  });
  it("displays the submitted conditional answer in both the questionnaire and the visit", async () => {
    const work = withVisit(fixture());
    work.submission!.answers.N02 = ["통증"];
    work.submission!.answers.N05 = ["신발"];
    work.visit!.confirmations.N02 = { status: "CONFIRMED", value: ["외관만"], reason: "방문 시 불편 내용 정정", note: "" };
    work.safetyFlags = deriveSafetyFlags(work.submission, work.visit);
    const original = clone(work.submission!.answers);
    getWork.mockResolvedValue(work);
    const { wrapper, router } = await open("questionnaire");
    const row = wrapper.get('[data-field-id="N05"]');
    expect(row.get(".original-value").text()).toBe("신발");
    expect(row.text()).not.toContain("확인 대상");
    expect(row.find("a").exists()).toBe(false);
    // Task 11: 모든 원답의 링크 반복 대신 원답 주의 후보만 상단에 연결합니다(N01은 후보가 아님).
    expect(wrapper.find(`a[href="/consultations/${id}/visit#confirmation-N01"]`).exists()).toBe(false);
    await router.push(basePath()); await flushPromises();
    await button(wrapper, "예").trigger("click");
    expect(wrapper.get("#confirmation-N05 .readonly-answer").text()).toBe("신발");
    expect(work.submission!.answers).toEqual(original);
  });
  it("방문의 현재 저장값 비교에서는 원답을 보존하되 질문지 사진을 다시 열지 않는다", async () => {
    const work = withVisit(fixture());
    work.submission!.mediaIds = ["00000000-0000-4000-8000-000000000901"];
    getWork.mockResolvedValue(work);
    const { wrapper } = await open();
    await button(wrapper, "예").trigger("click");
    await wrapper.get("#visit-V02").setValue("보존할 입력");
    getWork.mockResolvedValueOnce({ ...work, consultation: { ...work.consultation, version: 5 } });
    refreshVisitWorkspace(wrapper); await flushPromises();
    const comparison = wrapper.get('[aria-label="현재 저장값 비교"]');
    expect(comparison.text()).toContain("합성 원답 주호소");
    expect(comparison.find(".media-panel").exists()).toBe(false);
    expect(comparison.text()).not.toContain("고객 첨부 사진");
    expect(wrapper.get<HTMLTextAreaElement>("#visit-V02").element.value).toBe("보존할 입력");
    expect(saveVisit).not.toHaveBeenCalled();
  });
  it("keeps saved status and zero score separate from draft and restores the stored baseline", async () => {
    const work = withVisit(fixture()); work.visit!.completionState = "COMPLETE"; getWork.mockResolvedValue(work);
    const { wrapper } = await open();
    expect(wrapper.get('#visit-V04 input[value="0"]').element).toHaveProperty("checked", true);
    expect(wrapper.text()).toContain("방문 기록 완료 · 마지막 저장");
    await wrapper.get('#visit-V04 input[value="7"]').setValue(true); await wrapper.get("#visit-V02").setValue("수정 중");
    expect(wrapper.get('#visit-V04 input[value="7"]').element).toHaveProperty("checked", true);
    expect(wrapper.get(".last-visit-save").text()).toContain("방문 기록 완료 · 마지막 저장");
    expect(wrapper.get('[data-test="step-rail"]').text()).toContain("확인 완료");
    expect(button(wrapper, "변경 취소")).toBeUndefined();
    expect(saveVisit).not.toHaveBeenCalled();
    const reopened = (await open()).wrapper;
    expect(reopened.get('#visit-V04 input[value="0"]').element).toHaveProperty("checked", true);
    expect((reopened.get("#visit-V02").element as HTMLTextAreaElement).value).toBe("합성 저장 주호소");
  });
  it("locks original types, adds only the new branch, includes all visit sections and preserves zero in a save", async () => {
    const { wrapper } = await open();
    expect(wrapper.get("#confirmation-C01 dd").text()).toBe("발톱");
    expect(wrapper.find('input[value="NAIL"]').exists()).toBe(false);
    expect(wrapper.find("#additional-P01-label").exists()).toBe(false);
    await wrapper.get('input[value="PAIN_INSOLE"]').setValue(true);
    expect(wrapper.find("#additional-P01-label").exists()).toBe(false);
    expect(wrapper.find("#additional-N01-label").exists()).toBe(false);
    expect(wrapper.find("#visit-NV10").exists()).toBe(true); expect(wrapper.find("#visit-PV12").exists()).toBe(true);
    expect(wrapper.find('[data-test="capture-summary"]').exists()).toBe(false);
    await wrapper.get('#visit-V04 input[value="0"]').setValue(true);
    saveVisit.mockImplementation(async (_id, body) => ({ work: saved(body), changed: true }));
    await changeAndSave(wrapper);
    expect(saveVisit).toHaveBeenCalledOnce();
    expect(saveVisit.mock.calls[0]![1]).toMatchObject({ version: 4, confirmedTypes: ["NAIL", "PAIN_INSOLE"], fields: { V04: 0 }, completionState: "DRAFT" });
    expect(wrapper.text()).toContain("방문 기록을 저장했습니다");
    expect(wrapper.get('#visit-V04 input[value="0"]').element).toHaveProperty("checked", true);
  });
  it("충돌을 비교하고 다시 시작한 뒤 안내에 초점을 둔다", async () => {
    const { wrapper } = await open();
    saveVisit.mockRejectedValueOnce(new ApiError(409, "VERSION_CONFLICT")); await changeAndSave(wrapper);
    const latest = withVisit(fixture(), { V02: '최신 합성 저장값' }); latest.consultation.version = 8; getWork.mockResolvedValue(latest);
    await button(wrapper, '저장 기록 비교').trigger('click'); await flushPromises();
    const restart = button(wrapper, "내 입력 버리고 현재 값으로 다시 시작"); (restart.element as HTMLElement).focus();
    await restart.trigger('click'); await flushPromises();
    expect(document.activeElement).toBe(wrapper.get('.notice[tabindex="-1"]').element);
    expect(wrapper.get<HTMLTextAreaElement>('#visit-V02').element.value).toBe('최신 합성 저장값');
    expect(wrapper.find('[aria-label="현재 저장값 비교"]').exists()).toBe(false);
    expect(saveVisit).toHaveBeenCalledTimes(1);
  });
  it("저장 성공의 자동 초기화에는 사용자가 둔 입력 초점을 빼앗지 않는다", async () => {
    const { wrapper } = await open(); const response = deferred<{ work: ConsultationWorkResponse; changed: boolean }>();
    saveVisit.mockReturnValueOnce(response.promise); await changeAndSave(wrapper);
    const target = wrapper.get<HTMLElement>('#visit-tab-today').element; target.focus();
    response.resolve({ work: saved(saveVisit.mock.calls[0]![1]), changed: true }); await flushPromises();
    expect(document.activeElement).toBe(target); expect(saveVisit).toHaveBeenCalledOnce();
  });
  it("requires completion fields locally and handles server field errors without losing input", async () => {
    const { wrapper } = await open();
    await button(wrapper, "상담 기록 저장").trigger("click"); await flushPromises();
    expect(button(wrapper, "상담 기록 저장").attributes("disabled")).toBeDefined();
    expect(button(wrapper, "임시저장").attributes("disabled")).toBeUndefined();
    expect(saveVisit).not.toHaveBeenCalled();
    expect(wrapper.text()).not.toContain("입력값을 확인해 주세요");
    saveVisit.mockRejectedValue(new ApiError(400, "VALIDATION_ERROR", undefined, "합성 오류", { "fields.V02": "합성 서버 검증 안내" }));
    await changeAndSave(wrapper);
    expect(wrapper.text()).toContain("합성 서버 검증 안내"); expect((wrapper.get("#visit-V02").element as HTMLTextAreaElement).value).toBe("합성 새 입력");
  });
  it("preserves frozen unknown request across denied retry and reload, then explicitly adopts latest version", async () => {
    const { wrapper } = await open(); saveVisit.mockRejectedValueOnce(new ApiError(0, "NETWORK_ERROR"));
    await changeAndSave(wrapper); const body = clone(saveVisit.mock.calls[0]![1]);
    expect(wrapper.text()).toContain("저장 결과를 확인하지 못했습니다");
    for (const field of wrapper.findAll(".visit-form input, .visit-form textarea")) expect(field.element.matches(":disabled")).toBe(true);
    for (const control of wrapper.findAll('.visit-form [role="combobox"]')) expect(control.attributes("aria-disabled")).toBe("true");
    saveVisit.mockRejectedValueOnce(new ApiError(400, "VALIDATION_ERROR", undefined, "합성 재확인 거부"));
    await button(wrapper, "임시저장").trigger("click"); await flushPromises();
    expect(saveVisit.mock.calls[1]![1]).toEqual(body); expect(wrapper.text()).toContain("저장 결과를 확인하지 못했습니다");
    const latest = withVisit(fixture(), { V02: "서버의 최신 기록", V04: 3 }); latest.consultation.version = 8; getWork.mockResolvedValue(latest);
    await button(wrapper, "저장 기록 비교").trigger("click"); await flushPromises();
    expect((wrapper.get("#visit-V02").element as HTMLTextAreaElement).value).toBe("합성 새 입력"); expect(wrapper.text()).toContain("편집 기준 버전 4");
    expect(wrapper.get('[aria-label="현재 저장값 비교"]').text()).toContain("현재 불편점수: 3");
    await button(wrapper, "내 입력 버리고 현재 값으로 다시 시작").trigger("click");
    expect((wrapper.get("#visit-V02").element as HTMLTextAreaElement).value).toBe("서버의 최신 기록");
    saveVisit.mockImplementation(async (_id, next) => ({ work: saved(next), changed: true }));
    await changeAndSave(wrapper, "재시작 후 입력"); expect(saveVisit.mock.calls.at(-1)![1].version).toBe(8);
  });
  it("blocks stale writes and preserves conflict draft/base until explicit restart", async () => {
    const { wrapper } = await open(); saveVisit.mockRejectedValue(new ApiError(409, "VERSION_CONFLICT")); await changeAndSave(wrapper);
    expect(wrapper.text()).toContain("다른 저장 내용과 충돌");
    getWork.mockRejectedValueOnce(new ApiError(0, "NETWORK_ERROR")); await button(wrapper, "저장 기록 비교").trigger("click"); await flushPromises();
    expect(wrapper.text()).toContain("마지막으로 불러온 값입니다"); expect(button(wrapper, "임시저장")).toBeUndefined();
    const latest = withVisit(fixture()); latest.consultation.version = 9; getWork.mockResolvedValue(latest);
    await button(wrapper, "다시 시도").trigger("click"); await flushPromises();
    expect((wrapper.get("#visit-V02").element as HTMLTextAreaElement).value).toBe("합성 새 입력"); expect(button(wrapper, "임시저장")).toBeUndefined();
    await button(wrapper, "내 입력 버리고 현재 값으로 다시 시작").trigger("click"); expect(button(wrapper, "임시저장").attributes("disabled")).toBeUndefined();
  });
  it.each(["FORBIDDEN", "NOT_FOUND"] as const)("keeps input and disables writes after %s", async code => {
    const { wrapper } = await open(); saveVisit.mockRejectedValue(new ApiError(code === "FORBIDDEN" ? 403 : 404, code)); await changeAndSave(wrapper);
    expect((wrapper.get("#visit-V02").element as HTMLTextAreaElement).value).toBe("합성 새 입력"); expect(button(wrapper, "임시저장")).toBeUndefined();
  });
  it("shows initial not-found, readonly permissions, and refresh permission loss without synthetic fallback", async () => {
    getWork.mockRejectedValueOnce(new ApiError(404, "NOT_FOUND")); const missing = await open(); expect(missing.wrapper.text()).toContain("상담을 찾을 수 없습니다"); expect(missing.wrapper.text()).not.toContain("합성 방문 환자");
    const { wrapper } = await open(); await wrapper.get("#visit-V02").setValue("남겨둘 초안"); getWork.mockResolvedValue({ ...fixture(), permissions: { canSave: false } });
    refreshVisitWorkspace(wrapper); await flushPromises();
    expect(wrapper.get('[data-test="workspace-tools"]').text()).toContain("조회 전용"); expect((wrapper.get("#visit-V02").element as HTMLTextAreaElement).value).toBe("남겨둘 초안");
    for (const field of wrapper.findAll(".visit-form input, .visit-form textarea")) expect(field.element.matches(":disabled")).toBe(true);
    for (const control of wrapper.findAll('.visit-form [role="combobox"]')) expect(control.attributes("aria-disabled")).toBe("true");
  });
  it("guards tab/consultation changes and beforeunload, then mounts isolated target data", async () => {
    const { wrapper, router } = await open(); await wrapper.get("#visit-V02").setValue("A 상담 초안");
    const event = new Event("beforeunload", { cancelable: true }); window.dispatchEvent(event); expect(event.defaultPrevented).toBe(true);
    await router.push(`/consultations/${other}/visit`); await flushPromises(); expect(router.currentRoute.value.params.consultationId).toBe(id);
    const next = fixture(); next.consultation.id = other; next.consultation.patient.name = "B 상담 환자"; next.submission!.answers.C02 = "B 상담에서 제출한 답변"; getWork.mockResolvedValue(next);
    await button(wrapper, "저장하지 않고 이동").trigger("click"); await flushPromises();
    expect(router.currentRoute.value.params.consultationId).toBe(other); expect(wrapper.text()).toContain("B 상담 환자"); expect((wrapper.get("#visit-V02").element as HTMLTextAreaElement).value).toBe("B 상담에서 제출한 답변");
  });
  it("waits for leave settlement before applying a late success and never changes the chosen destination", async () => {
    const { wrapper, router } = await open(); const saving = deferred<{ work: ConsultationWorkResponse; changed: boolean }>(); saveVisit.mockReturnValue(saving.promise); await changeAndSave(wrapper);
    await router.push("/error"); await flushPromises(); expect(bodyGet('[role="dialog"]').text()).toContain("저장 요청을 처리하는 중");
    const leaving = deferred<void>(); const remove = router.beforeEach(to => to.path === "/error" ? leaving.promise : undefined); stops.push(remove);
    await button(wrapper, "결과를 보지 않고 이동").trigger("click"); await flushPromises();
    saving.resolve({ work: saved(saveVisit.mock.calls[0]![1]), changed: true }); await flushPromises(); expect(wrapper.text()).not.toContain("방문 기록을 저장했습니다");
    leaving.resolve();
    await vi.waitFor(() => expect(router.currentRoute.value.path).toBe("/error"));
    expect(wrapper.text()).not.toContain("합성 새 입력");
  });
  it("applies late save failure when an approved leave is later cancelled", async () => {
    const { wrapper, router } = await open(); const saving = deferred<{ work: ConsultationWorkResponse; changed: boolean }>(); saveVisit.mockReturnValue(saving.promise); await changeAndSave(wrapper);
    await router.push("/error"); await flushPromises(); const leaving = deferred<boolean>(); stops.push(router.beforeEach(to => to.path === "/error" ? leaving.promise : undefined));
    await button(wrapper, "결과를 보지 않고 이동").trigger("click"); await flushPromises(); saving.reject(new ApiError(0, "NETWORK_ERROR")); await flushPromises(); expect(wrapper.text()).not.toContain("저장 결과를 확인하지 못했습니다");
    leaving.resolve(false); await flushPromises(); expect(router.currentRoute.value.path).toBe(`/consultations/${id}/visit`); expect(wrapper.text()).toContain("저장 결과를 확인하지 못했습니다"); expect((wrapper.get("#visit-V02").element as HTMLTextAreaElement).value).toBe("합성 새 입력");
  });
  it("clears private input on forced session end even if a late save succeeds", async () => {
    const { wrapper, router, pinia, auth } = await open(); const saving = deferred<{ work: ConsultationWorkResponse; changed: boolean }>(); saveVisit.mockReturnValue(saving.promise); await changeAndSave(wrapper);
    useSessionStore(pinia).expire("ACCOUNT_DISABLED", auth.stored()!.accessToken);
    await vi.waitFor(() => expect(router.currentRoute.value.path).toBe("/login"));
    saving.resolve({ work: saved(saveVisit.mock.calls[0]![1]), changed: true }); await flushPromises(); expect(wrapper.text()).not.toContain("합성 새 입력"); expect(wrapper.text()).not.toContain("합성 원답"); expect(bodyFind('[role="dialog"]')).toBeNull();
  });
  it("does not let a previous consultation's slow read replace the newly opened consultation", async () => {
    const first = deferred<ConsultationWorkResponse>(); getWork.mockReturnValueOnce(first.promise); const { wrapper, router } = await open();
    const second = fixture(); second.consultation.id = other; second.consultation.patient.name = "다른 상담 환자"; getWork.mockResolvedValue(second);
    await router.push(`/consultations/${other}/visit`); await flushPromises(); first.resolve(fixture()); await flushPromises();
    expect(wrapper.get("h1").text()).toContain("다른 상담 환자"); expect(wrapper.get("h1").text()).not.toContain("합성 방문 환자");
  });
  it("clears a busy-leave prompt when the request settles while waiting", async () => {
    const { wrapper, router } = await open(); const request = deferred<{ work: ConsultationWorkResponse; changed: boolean }>(); saveVisit.mockReturnValue(request.promise); await changeAndSave(wrapper);
    await router.push("/error"); await flushPromises(); expect(bodyFind('[role="dialog"]')).not.toBeNull();
    request.resolve({ work: saved(saveVisit.mock.calls[0]![1]), changed: true }); await flushPromises();
    expect(bodyFind('[role="dialog"]')).toBeNull(); expect(wrapper.text()).toContain("방문 기록을 저장했습니다"); expect(router.currentRoute.value.path).toBe(`/consultations/${id}/visit`);
  });
  it("hides and clears manual measurements when changed to unmeasured, without writing zero as a substitute", async () => {
    const { wrapper } = await open(); await wrapper.get('input[value="PAIN_INSOLE"]').setValue(true);
    await wrapper.get('#visit-PV07_STATE input[value="측정"]').setValue(true); await wrapper.get("#visit-PV07_LEFT_LENGTH").setValue("250");
    await wrapper.get('#visit-PV07_STATE input[value="미측정"]').setValue(true); expect(wrapper.find("#visit-PV07_LEFT_LENGTH").exists()).toBe(false);
    saveVisit.mockImplementation(async (_id, body) => ({ work: saved(body), changed: true })); await button(wrapper, "임시저장").trigger("click"); await flushPromises();
    expect(saveVisit.mock.calls[0]![1].fields.PV07_STATE).toBe("미측정"); expect(saveVisit.mock.calls[0]![1].fields).not.toHaveProperty("PV07_LEFT_LENGTH");
  });
  it("preserves per-item confirmation actor/time across another employee's revision and strips server stamps from requests", async () => {
    const originalActor = { ...actor, displayName: "확인자 A" };
    const revisionActor = { id: "00000000-0000-4000-8000-000000000013", displayName: "저장자 B" };
    const work = withVisit(fixture());
    work.visit!.recordedBy = revisionActor;
    work.visit!.confirmations.N02 = { status: "CONFIRMED", value: ["붉음"], reason: "", note: "A의 확인", confirmedBy: originalActor, confirmedAt: "2026-10-07T01:00:00.000Z" };
    getWork.mockResolvedValue(work);
    const { wrapper, router } = await open("questionnaire");
    expect(wrapper.find(".confirmed-value").exists()).toBe(false);
    await router.push(`/consultations/${id}/visit`); await flushPromises();
    await button(wrapper, "예").trigger("click");
    expect(wrapper.get(".last-visit-save").text()).toContain("마지막 저장");
    let result: ConsultationWorkResponse;
    saveVisit.mockImplementation(async (_id, body) => {
      expect(Object.keys(body.confirmations.N02!).sort()).toEqual(["note", "reason", "status", "value"]);
      result = saved(body); result.visit!.recordedBy = revisionActor; result.visit!.confirmations.N02 = clone(work.visit!.confirmations.N02!);
      getWork.mockResolvedValue(result);
      return { work: result, changed: true };
    });
    await changeAndSave(wrapper, "B가 다른 항목 변경"); expect(saveVisit).toHaveBeenCalledOnce();
    await router.push(`/consultations/${id}/questionnaire`); await flushPromises();
    expect(wrapper.find(".confirmed-value").exists()).toBe(false);
    expect(result!.visit!.confirmations.N02).toEqual(work.visit!.confirmations.N02);
  });
  it("adopts fresh values/version on reload when the form has no unsaved changes", async () => {
    getWork.mockResolvedValue(withVisit(fixture())); const { wrapper } = await open();
    await button(wrapper, "예").trigger("click");
    const latest = withVisit(fixture(), { V02: "다른 직원이 갱신한 기록", V04: 6 }); latest.consultation.version = 9; getWork.mockResolvedValue(latest);
    refreshVisitWorkspace(wrapper); await flushPromises();
    expect((wrapper.get("#visit-V02").element as HTMLTextAreaElement).value).toBe("다른 직원이 갱신한 기록"); expect(wrapper.get('#visit-V04 input[value="6"]').element).toHaveProperty("checked", true);
    saveVisit.mockImplementation(async (_id, body) => ({ work: saved(body), changed: true })); await changeAndSave(wrapper); expect(saveVisit.mock.calls[0]![1].version).toBe(9);
  });
  it("opens and focuses an allowlisted confirmation anchor after async load and on same-page hash navigation", async () => {
    const response = deferred<ConsultationWorkResponse>(); getWork.mockReturnValueOnce(response.promise); const { wrapper, router } = await open("visit#confirmation-C02");
    expect(wrapper.find("#confirmation-C02").exists()).toBe(false); response.resolve(fixture()); await flushPromises();
    expect(wrapper.get("#confirmation-C02 .readonly-answer").isVisible()).toBe(true); expect(wrapper.get("#confirmation-C02").isVisible()).toBe(true); expect(document.activeElement?.id).toBe("confirmation-C02");
    await wrapper.get("#visit-V02").setValue("그대로 둘 초안"); await router.push(`${basePath()}#confirmation-C04`); await flushPromises();
    expect(wrapper.get("#confirmation-C04").isVisible()).toBe(true); expect(document.activeElement?.id).toBe("confirmation-C04"); expect(bodyFind('[role="dialog"]')).toBeNull(); expect((wrapper.get("#visit-V02").element as HTMLTextAreaElement).value).toBe("그대로 둘 초안");
    expect(wrapper.find("#confirmation-C09").exists()).toBe(false);
  });
  it.each([false, true])("재조회는 기존 해시를 다시 실행하지 않고 dirty=%s 초점과 입력을 지킨다", async dirty => {
    const { wrapper } = await open("visit#confirmation-C02");
    expect(document.activeElement?.id).toBe("confirmation-C02");
    if (dirty) await wrapper.get("#visit-V02").setValue("유지할 입력");
    const activeTab = wrapper.get<HTMLButtonElement>("#visit-tab-today");
    activeTab.element.focus();
    const scroll = vi.fn(); wrapper.get("#confirmation-C02").element.scrollIntoView = scroll;
    getWork.mockResolvedValueOnce(withVisit(fixture(), { V02: "현재 서버 값" }));
    refreshVisitWorkspace(wrapper); await flushPromises();
    expect(document.activeElement).toBe(activeTab.element); expect(scroll).not.toHaveBeenCalled();
    expect(wrapper.get<HTMLTextAreaElement>("#visit-V02").element.value).toBe(dirty ? "유지할 입력" : "현재 서버 값");
  });
  it("최초 조회 실패 후 재시도는 대기 중인 해시 이동을 한 번 완료한다", async () => {
    getWork.mockRejectedValueOnce(new ApiError(0, "NETWORK_ERROR"));
    const { wrapper } = await open("visit#confirmation-C02");
    expect(wrapper.find("#confirmation-C02").exists()).toBe(false);
    await button(wrapper, "다시 시도").trigger("click"); await flushPromises();
    expect(document.activeElement?.id).toBe("confirmation-C02");
    const item = wrapper.get("#confirmation-C02");
    const activeTab = wrapper.get<HTMLButtonElement>("#visit-tab-today");
    activeTab.element.focus(); refreshVisitWorkspace(wrapper); await flushPromises();
    expect(document.activeElement).toBe(activeTab.element); expect(item.get(".readonly-answer").isVisible()).toBe(true);
  });
  it.each(["AUTH_INVALID", "ACCOUNT_DISABLED"] as const)("keeps a valid current session recoverable after an old-token %s response", async code => {
    getWork.mockRejectedValueOnce(new ApiError(code === "AUTH_INVALID" ? 401 : 403, code)); const { wrapper, pinia, router } = await open();
    expect(useSessionStore(pinia).status).toBe("authenticated"); expect(wrapper.text()).toContain("상담을 불러오지 못했습니다"); expect(wrapper.text()).toContain("현재 로그인 상태로 다시 불러와 주세요");
    await button(wrapper, "다시 시도").trigger("click"); await flushPromises(); expect(wrapper.find("#visit-V02").exists()).toBe(true);
    saveVisit.mockRejectedValueOnce(new ApiError(code === "AUTH_INVALID" ? 401 : 403, code)); await changeAndSave(wrapper);
    expect(useSessionStore(pinia).status).toBe("authenticated"); expect(router.currentRoute.value.path).toBe(basePath()); expect(wrapper.text()).toContain("현재 로그인 상태로 다시 확인해 주세요");
    expect((wrapper.get("#visit-V02").element as HTMLTextAreaElement).value).toBe("합성 새 입력"); expect(button(wrapper, "임시저장")).toBeUndefined();
    await button(wrapper, "다시 시도").trigger("click"); await flushPromises(); expect((wrapper.get("#visit-V02").element as HTMLTextAreaElement).value).toBe("합성 새 입력"); expect(button(wrapper, "임시저장").attributes("disabled")).toBeUndefined();
  });
  it("같은 주의사항 링크로 다시 이동하면 해당 입력을 열고 초안을 유지한다", async () => {
    const { wrapper, router } = await open();
    await wrapper.get("#visit-V02").setValue("합성 초안");
    const item = wrapper.get("#confirmation-N02");
    for (let repeat = 0; repeat < 2; repeat++) {
      await wrapper.get("#visit-tab-today").trigger("click");
      await router.push(`${basePath()}#confirmation-N02`); await flushPromises();
      expect(item.isVisible()).toBe(true); expect(document.activeElement).toBe(item.element);
      expect(wrapper.get<HTMLTextAreaElement>("#visit-V02").element.value).toBe("합성 초안");
      expect(saveVisit).not.toHaveBeenCalled();
    }
  });
  it.each([{ types: ["NAIL"] }, { types: ["PAIN_INSOLE"] }, { types: ["NAIL", "PAIN_INSOLE"] }, { types: ["NAIL", "PAIN_INSOLE"], originalTypes: ["NAIL"] }] satisfies { types: VisitPayload["confirmedTypes"]; originalTypes?: VisitPayload["confirmedTypes"] }[])(
    "주의 응답이 있는 $types 상담을 방문 기록만으로 완료하고 0점을 보존한다", async ({ types, originalTypes = types }) => {
      const work = withVisit(fixture(), {});
      const visit = work.visit!;
      visit.confirmedTypes = types;
      work.consultation.concernTypes = { patientSelected: originalTypes, practitionerConfirmed: types };
      work.submission!.answers = { C01: originalTypes, C02: "합성 불편 내용", C04: 0, C05: ["출혈"] };
      for (const field of visitFields.filter(item => item.required && visitFieldVisible(item, types))) {
        if (field.kind === "score") visit.fields[field.id] = 0;
        else if (field.id === "PV07_STATE") visit.fields[field.id] = "미측정";
        else if (field.kind === "multiple") visit.fields[field.id] = [field.options![0]!];
        else if (field.optionsFrom) visit.fields[field.id] = (visit.fields[field.optionsFrom] as string[])[0]!;
        else visit.fields[field.id] = field.options?.[0] ?? "합성 기록";
      }
      work.safetyFlags = deriveSafetyFlags(work.submission!, visit);
      getWork.mockResolvedValue(work);
      const { wrapper, router } = await open();
      await button(wrapper, "예").trigger("click");
      const complete = button(wrapper, "상담 기록 저장");
      expect(complete.attributes("disabled")).toBeUndefined();
      await wrapper.get("#visit-V02").setValue("   ");
      expect(complete.attributes("disabled")).toBeDefined();
      await wrapper.get("#visit-V02").setValue("방문 중 기록한 불편");
      expect(complete.attributes("disabled")).toBeUndefined();
      if (types.length === 1 && types[0] === "NAIL") {
        await wrapper.get('#visit-tab-observe').trigger("click");
        await wrapper.get('#visit-NV01 input[value="R1"]').setValue(true);
        const representative = wrapper.get('#visit-NV01_REP');
        await chooseOption(representative, "하나를 선택해 주세요");
        await wrapper.get('#visit-tab-decision').trigger("click");
        expect(complete.attributes("disabled")).toBeDefined();
        const hint = wrapper.get(".visit-completion-hint");
        expect(hint.text()).toContain("확인할 항목 1개");
        const link = hint.get('a[href="#visit-NV01_REP"]');
        expect(link.text()).toContain("부위별 확인");
        expect(link.text()).toContain("가장 불편한 발톱");
        await link.trigger("click");
        await flushPromises();
        expect(representative.isVisible()).toBe(true);
        expect(document.activeElement).toBe(representative.element);
        await chooseOption(representative, "L1");
        expect(complete.attributes("disabled")).toBeUndefined();
        expect(wrapper.find(".visit-completion-hint").exists()).toBe(false);
        await wrapper.get('#visit-NV01 input[value="R1"]').setValue(false);
        const addPain = wrapper.get('input[value="PAIN_INSOLE"]');
        await addPain.setValue(true);
        expect(complete.attributes("disabled")).toBeDefined();
        await addPain.setValue(false);
        expect(complete.attributes("disabled")).toBeUndefined();
      }
      if (types.includes("PAIN_INSOLE")) {
        await wrapper.get('#visit-PV07_STATE input[value="측정"]').setValue(true);
        expect(complete.attributes("disabled")).toBeDefined();
        await wrapper.get('#visit-PV07_STATE input[value="미측정"]').setValue(true);
        expect(complete.attributes("disabled")).toBeUndefined();
      }
      expect(wrapper.find("#confirm-note-C05").exists()).toBe(false);
      saveVisit.mockImplementation(async (_id, body) => ({ work: { ...saved(body), submission: work.submission }, changed: true }));
      await button(wrapper, "상담 기록 저장").trigger("click"); await flushPromises();
      expect(saveVisit).toHaveBeenCalledExactlyOnceWith(id, expect.objectContaining({ confirmedTypes: types, completionState: "COMPLETE", confirmations: {}, fields: { ...visit.fields, V02: "방문 중 기록한 불편" } }));
      expect(wrapper.get(".last-visit-save").text()).toContain("방문 기록 완료");
      expect(router.currentRoute.value.path).toBe(basePath());
    });

});


it("이어쓰기를 선택하면 마지막 저장 시각과 입력란이 보인다", async () => {
  getWork.mockResolvedValue(withVisit(fixture()));
  const { wrapper } = await open();
  await button(wrapper, "예").trigger("click");
  expect(wrapper.get(".last-visit-save").text()).toContain("임시 저장 · 마지막 저장");
  expect(wrapper.find(".visit-entry-link, .visit-record-summary").exists()).toBe(false);
  expect(wrapper.get(".visit-form").element.compareDocumentPosition(wrapper.get(".last-visit-save").element) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(wrapper.find("#visit-V02").exists()).toBe(true);
});
it("미지원 질문지에는 존재하지 않는 방문 입력 진입 링크를 표시하지 않는다", async () => {
  const work = fixture(); work.submission!.definitionVersion = "unsupported-entry-definition"; getWork.mockResolvedValue(work);
  const { wrapper } = await open();
  expect(wrapper.text()).toContain("제출 당시 정의를 찾을 수 없어 입력할 수 없습니다");
  expect(wrapper.find(".visit-entry-link").exists()).toBe(false);
});

it("새 방문 입력란에서 같은 사전 답변을 편집하고 제출 원답과 방문 실측은 그대로 둔다", async () => {
  const work = fixture();
  work.consultation.concernTypes.patientSelected = ["NAIL", "PAIN_INSOLE"];
  Object.assign(work.submission!.answers, {
    C01: ["NAIL", "PAIN_INSOLE"], C13: ["상태 확인", "관리 방법"], C11: ["운동화", "구두"],
    P01: ["왼쪽 뒤꿈치", "오른쪽 발목"], P02: "오른쪽 발목", P05: 0,
    P06: ["첫발"], P09: ["보행"], P12_SHOE: "250 mm", P12_LENGTH: 248, P13: ["한쪽 마모"],
    N09: "검사 음성", N10: ["바르는약"], N10_DETAIL: "한 달 사용",
  });
  getWork.mockResolvedValue(work);
  const { wrapper } = await open();
  const value = (id: string) => wrapper.get<HTMLInputElement | HTMLTextAreaElement>("#visit-" + id).element.value;
  expect(value("V02")).toBe("합성 원답 주호소");
  expect(value("V02_GOAL")).toBe("상태 확인, 관리 방법");
  expect(wrapper.get('#visit-V04 input[value="0"]').element).toHaveProperty("checked", true);
  await wrapper.get("#visit-tab-observe").trigger("click");
  expect(value("V07")).toContain("운동화, 구두");
  expect(value("V07_SIZE")).toBe("250");
  expect(value("V07_PRESSURE")).toBe("한쪽 마모");
  expect(value("NV06")).toContain("검사 음성");
  expect(value("V08")).toContain("한 달 사용");
  expect(value("PV02")).toContain("보행");
  expect(wrapper.get("#visit-NV01_REP").text()).toContain("L1");
  expect(wrapper.get("#visit-PV01_REP").text()).toContain("오른쪽 발목");
  expect(wrapper.get('#visit-PV02_MAX input[value="0"]').element).toHaveProperty("checked", true);
  expect(wrapper.find("#visit-PV02_NOW input:checked").exists()).toBe(false);
  expect(wrapper.find("#visit-PV07_STATE input:checked").exists()).toBe(false);
  expect(saveVisit).not.toHaveBeenCalled();
  saveVisit.mockImplementation(async (_id, body) => ({ work: saved(body), changed: true }));
  await wrapper.get("#visit-tab-today").trigger("click");
  await changeAndSave(wrapper, "방문 중 보완한 내용");
  expect(work.submission!.answers.C02).toBe("합성 원답 주호소");
  expect(saveVisit.mock.calls[0]![1].fields).toMatchObject({ V02: "방문 중 보완한 내용", PV01: ["왼쪽 뒤꿈치", "오른쪽 발목"] });
});

it("질문지에 없는 대표 부위와 환산이 필요한 신발 사이즈는 새 방문 기록에서 비어 있다", async () => {
  const work = fixture();
  work.consultation.concernTypes.patientSelected = ["PAIN_INSOLE"];
  work.submission!.answers = {
    C01: ["PAIN_INSOLE"], P01: ["왼쪽 발목"], P12_SHOE: "US 9", P12_LENGTH: 255,
    N01: ["L1"], N01_REP: "L1",
  };
  getWork.mockResolvedValue(work);
  const { wrapper } = await open();
  await wrapper.get("#visit-tab-observe").trigger("click");
  await flushPromises();
  expect(wrapper.get("#visit-PV01_REP").text()).toContain("선택");
  expect(wrapper.get<HTMLInputElement>("#visit-V07_SIZE").element.value).toBe("");
  saveVisit.mockImplementation(async (_id, body) => ({ work: saved(body), changed: true }));
  await button(wrapper, "임시저장").trigger("click"); await flushPromises();
  expect(saveVisit.mock.calls[0]![1].fields).toEqual({ PV01: ["왼쪽 발목"] });
});
