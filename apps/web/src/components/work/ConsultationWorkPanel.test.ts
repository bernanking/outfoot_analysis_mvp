import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createPinia, setActivePinia } from "pinia";
import { flushPromises, mount, DOMWrapper } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PrimeVue from "primevue/config";
import { createMemoryHistory, RouterView } from "vue-router";
import type { ConsultationWorkResponse, VisitPayload, VisitSaveRequest } from "@outfoot/contracts";
import { currentQuestionnaire, deriveSafetyFlags, visitFields } from "@outfoot/questionnaire-definitions";
import { createAppRouter, installSessionRedirect } from "../../router";
import { signInForTest, syntheticMe } from "../../test/session";
import { useSessionStore } from "../../stores/session";
import { ApiError } from "../../services/http";
import { getConsultationWork, saveConsultationVisit } from "../../services/consultationWork";
import { appRoot, bodyFind, bodyGet, chooseOption, openOptions, topModalLayer } from "../../test/dom";

vi.mock("../../services/consultationWork", () => ({ getConsultationWork: vi.fn(), saveConsultationVisit: vi.fn() }));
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
async function changeAndSave(wrapper: Wrapper, text = "합성 새 입력") { await wrapper.get("#visit-V02").setValue(text); await button(wrapper, "작성 중으로 저장").trigger("click"); await flushPromises(); }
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
  ])("shows footprint need from current consultation types: $label", async ({ patientSelected, confirmed, label }) => {
    const work = confirmed ? withVisit(fixture()) : fixture();
    work.consultation.concernTypes.patientSelected = patientSelected;
    if (!patientSelected.length) work.submission = null;
    if (work.visit && confirmed) work.visit.confirmedTypes = confirmed;
    getWork.mockResolvedValue(work);
    const { wrapper } = await open("media");
    expect(wrapper.get(".media-panel h2").text()).toBe(`좌우 발도장 · ${label}`);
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
    expect(wrapper.text()).not.toContain("화면 입력과 저장 기준이 같습니다");
    expect(wrapper.text()).not.toContain("제출된 사전 원답 · 읽기 전용");
    expect(wrapper.text()).not.toContain("합성 상담 내용 예시");
    expect(wrapper.find(".preview-badge").exists()).toBe(false);
  });
  it("opens the visit form from the existing stage after the customer submits, with no start button", async () => {
    getWork.mockResolvedValueOnce({ ...fixture(), submission: null, safetyFlags: [], permissions: { canSave: false } });
    const { wrapper, router } = await open("questionnaire");
    expect(wrapper.text()).not.toContain("방문상담 시작");
    expect(wrapper.find("#visit-V02").exists()).toBe(false);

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
  it("unlocks an open visit tab after a customer submits in another window", async () => {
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
      const { wrapper } = await open();
      expect(wrapper.find("#visit-V02").exists()).toBe(false);
      await vi.advanceTimersByTimeAsync(5000); await flushPromises();
      expect(wrapper.get("#visit-V02").attributes("disabled")).toBeUndefined();
      await vi.advanceTimersByTimeAsync(10000);
      expect(getWork).toHaveBeenCalledTimes(2);
      expect(saveVisit).not.toHaveBeenCalled();
    } finally {
      mounted.pop()?.unmount();
      vi.useRealTimers();
      visibility.mockRestore();
    }
  });
  it("blocks unknown definition and unsubmitted visits, and makes actual later steps explicitly unavailable", async () => {
    const work = fixture(); work.submission!.definitionVersion = "future-version"; work.safetyFlags = []; work.permissions.canSave = false; getWork.mockResolvedValue(work);
    const unsupported = await open(); expect(unsupported.wrapper.text()).toContain("제출 당시 정의를 찾을 수 없어");
    expect(unsupported.wrapper.get('[data-test="step-rail"] a[href$="/questionnaire"] small').text()).toBe("판정 불가");
    expect(button(unsupported.wrapper, "작성 중으로 저장")).toBeUndefined();
    getWork.mockResolvedValue({ ...fixture(), submission: null });
    const missing = await open(); expect(missing.wrapper.text()).toContain("사전질문지가 아직 제출되지 않았습니다"); expect(missing.wrapper.find("textarea").exists()).toBe(false);
    expect(missing.wrapper.get('[data-test="step-rail"] a[href$="/questionnaire"] small').text()).toBe("제출 대기");
    getWork.mockResolvedValue(fixture());
    const later = await open("analysis"); expect(later.wrapper.text()).toContain("분석 공급자 미구성"); expect(later.wrapper.find("textarea").exists()).toBe(false); expect(later.wrapper.text()).not.toContain("분석 원본 · 합성");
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
    expect(button(wrapper, "작성 중으로 저장")).toBeUndefined();
  });
  it("preserves original conditional answers but replaces hidden confirmation links with exclusion guidance", async () => {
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
    expect(row.text()).toContain("현재 확인 대상에서 제외된 항목");
    expect(row.find("a").exists()).toBe(false);
    // Task 11: 모든 원답의 링크 반복 대신 원답 주의 후보만 상단에 연결합니다(N01은 후보가 아님).
    expect(wrapper.find(`a[href="/consultations/${id}/visit#confirmation-N01"]`).exists()).toBe(false);
    await router.push(basePath()); await flushPromises();
    expect(wrapper.find("#confirmation-N05").exists()).toBe(false);
    expect(work.submission!.answers).toEqual(original);
  });
  it("방문의 현재 저장값 비교에서는 원답을 보존하되 질문지 사진을 다시 열지 않는다", async () => {
    const work = withVisit(fixture());
    work.submission!.mediaIds = ["00000000-0000-4000-8000-000000000901"];
    getWork.mockResolvedValue(work);
    const { wrapper } = await open();
    await wrapper.get("#visit-V02").setValue("보존할 입력");
    getWork.mockResolvedValueOnce({ ...work, consultation: { ...work.consultation, version: 5 } });
    await wrapper.get('[data-test="reload-work"]').trigger("click"); await flushPromises();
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
    expect(wrapper.text()).toContain("확인 완료 · 개정 1");
    await wrapper.get('#visit-V04 input[value="7"]').setValue(true); await wrapper.get("#visit-V02").setValue("수정 중");
    expect(wrapper.get('#visit-V04 input[value="7"]').element).toHaveProperty("checked", true);
    expect(wrapper.get(".visit-record-summary").text()).toContain("확인 완료 · 개정 1");
    expect(wrapper.get('[data-test="step-rail"]').text()).toContain("확인 완료");
    await button(wrapper, "변경 취소").trigger("click");
    expect(wrapper.get('#visit-V04 input[value="0"]').element).toHaveProperty("checked", true);
    expect((wrapper.get("#visit-V02").element as HTMLTextAreaElement).value).toBe("합성 저장 주호소");
  });
  it("locks original types, adds only the new branch, includes all visit sections and preserves zero in a save", async () => {
    const { wrapper } = await open();
    expect(wrapper.get('input[value="NAIL"]').attributes("disabled")).toBeDefined();
    expect(wrapper.find("#additional-P01-label").exists()).toBe(false);
    await wrapper.get('input[value="PAIN_INSOLE"]').setValue(true);
    expect(wrapper.find("#additional-P01-label").exists()).toBe(true);
    expect(wrapper.find("#additional-N01-label").exists()).toBe(false);
    expect(wrapper.find("#visit-NV10").exists()).toBe(true); expect(wrapper.find("#visit-PV12").exists()).toBe(true);
    expect(wrapper.get('[data-test="capture-summary"]').text()).toContain("발도장 촬영 요약");
    await wrapper.get('#visit-V04 input[value="0"]').setValue(true);
    saveVisit.mockImplementation(async (_id, body) => ({ work: saved(body), changed: true }));
    await changeAndSave(wrapper);
    expect(saveVisit).toHaveBeenCalledOnce();
    expect(saveVisit.mock.calls[0]![1]).toMatchObject({ version: 4, confirmedTypes: ["NAIL", "PAIN_INSOLE"], fields: { V04: 0 }, completionState: "DRAFT" });
    expect(wrapper.text()).toContain("방문 기록을 저장했습니다");
    expect(wrapper.get('#visit-V04 input[value="0"]').element).toHaveProperty("checked", true);
  });
  it("같은 버전의 변경 취소는 확인 모드와 메모도 저장값으로 되돌리고 저장 요청을 보내지 않는다", async () => {
    const work = withVisit(fixture());
    work.visit!.confirmations.N02 = { status: "CONFIRMED", value: ["붉음"], reason: "", note: "저장된 합성 확인", confirmedBy: actor, confirmedAt: time };
    const original = clone(work); getWork.mockResolvedValue(work);
    const { wrapper } = await open();
    await wrapper.get('#confirm-status-N02 input[value="CORRECTED"]').setValue(true);
    await wrapper.get('#confirm-note-N02').setValue("편집한 합성 메모");
    await button(wrapper, "변경 취소").trigger("click"); await flushPromises();
    expect(wrapper.get('#confirm-status-N02 input[value="AS_ORIGINAL"]').element).toHaveProperty("checked", true);
    expect(wrapper.find('#confirm-reason-N02').exists()).toBe(false);
    expect(wrapper.get<HTMLTextAreaElement>('#confirm-note-N02').element.value).toBe("저장된 합성 확인");
    expect(work).toEqual(original); expect(saveVisit).not.toHaveBeenCalled();
  });
  it.each([false, true])("명시 변경 취소 뒤 narrow=%s 상태 문구로 초점을 옮기고 더보기를 닫는다", async narrow => {
    vi.stubGlobal("matchMedia", vi.fn((media: string) => ({ matches: narrow && media === "(width < 768px)", media, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
    const { wrapper } = await open();
    await wrapper.get("#visit-V02").setValue("취소할 합성 입력");
    const menu = wrapper.find<HTMLDetailsElement>('[data-test="more-menu"]');
    if (narrow) menu.element.open = true;
    const cancel = button(wrapper, "변경 취소"); (cancel.element as HTMLElement).focus();
    await cancel.trigger("click"); await flushPromises();
    const status = wrapper.get('.work-action-bar .action-status');
    expect(document.activeElement).toBe(status.element); expect(status.attributes('tabindex')).toBe('-1');
    expect(status.text()).toBe('화면 입력과 저장 기준이 같습니다');
    expect(cancel.attributes('disabled')).toBeDefined();
    if (narrow) expect(menu.element.open).toBe(false);
    expect(wrapper.get<HTMLTextAreaElement>('#visit-V02').element.value).toBe('');
    expect(saveVisit).not.toHaveBeenCalled();
  });
  it.each(["내 입력 버리고 현재 값으로 다시 시작", "현재 저장값으로 다시 시작"])("충돌 비교에서 %s 뒤 제거된 버튼 대신 상태 문구에 초점을 둔다", async label => {
    const { wrapper } = await open();
    saveVisit.mockRejectedValueOnce(new ApiError(409, "VERSION_CONFLICT")); await changeAndSave(wrapper);
    const latest = withVisit(fixture(), { V02: '최신 합성 저장값' }); latest.consultation.version = 8; getWork.mockResolvedValue(latest);
    await button(wrapper, '현재 저장값 불러오기').trigger('click'); await flushPromises();
    const restart = button(wrapper, label); (restart.element as HTMLElement).focus();
    await restart.trigger('click'); await flushPromises();
    expect(document.activeElement).toBe(wrapper.get('.work-action-bar .action-status').element);
    expect(wrapper.get<HTMLTextAreaElement>('#visit-V02').element.value).toBe('최신 합성 저장값');
    expect(wrapper.find('[aria-label="현재 저장값 비교"]').exists()).toBe(false);
    expect(saveVisit).toHaveBeenCalledTimes(1);
  });
  it("저장 성공의 자동 초기화에는 사용자가 둔 입력 초점을 빼앗지 않는다", async () => {
    const { wrapper } = await open(); const response = deferred<{ work: ConsultationWorkResponse; changed: boolean }>();
    saveVisit.mockReturnValueOnce(response.promise); await changeAndSave(wrapper);
    const target = wrapper.get<HTMLElement>('[data-confirmation-topic="caution-0"] button').element; target.focus();
    response.resolve({ work: saved(saveVisit.mock.calls[0]![1]), changed: true }); await flushPromises();
    expect(document.activeElement).toBe(target); expect(saveVisit).toHaveBeenCalledOnce();
  });
  it.each(["note", "reason", "unconfirmed", "corrected"] as const)("저장된 확인 항목의 %s 편집을 되돌리면 변경 표시와 목록 이동 확인이 남지 않는다", async (edit) => {
    const work = withVisit(fixture());
    const savedReason = edit === "reason" ? "저장된 합성 이유" : "";
    work.visit!.confirmations.N02 = { status: "CONFIRMED", value: edit === "reason" ? ["붉음", "붓기"] : ["붉음"], reason: savedReason, note: "저장된 합성 확인", confirmedBy: actor, confirmedAt: time };
    const original = clone(work); getWork.mockResolvedValue(work);
    const { wrapper, router } = await open();
    expect(button(wrapper, "변경 취소").attributes("disabled")).toBeDefined();
    if (edit === "note" || edit === "reason") {
      const target = edit === "note" ? "#confirm-note-N02" : "#confirm-reason-N02";
      await wrapper.get(target).setValue("임시 편집");
      expect(button(wrapper, "변경 취소").attributes("disabled")).toBeUndefined();
      await wrapper.get(target).setValue(edit === "note" ? "저장된 합성 확인" : savedReason);
    } else {
      await wrapper.get(`#confirm-status-N02 input[value="${edit === "unconfirmed" ? "UNCONFIRMED" : "CORRECTED"}"]`).setValue(true);
      if (edit === "corrected") {
        await wrapper.get('#confirmed-N02 input[value="붓기"]').setValue(true);
        await wrapper.get('#confirm-reason-N02').setValue("임시 정정 이유");
      }
      expect(button(wrapper, "변경 취소").attributes("disabled")).toBeUndefined();
      await wrapper.get('#confirm-status-N02 input[value="AS_ORIGINAL"]').setValue(true);
    }
    expect(wrapper.text()).toContain("화면 입력과 저장 기준이 같습니다");
    expect(wrapper.text()).not.toContain("저장하지 않은 변경 있음");
    expect(button(wrapper, "변경 취소").attributes("disabled")).toBeDefined();
    await router.push("/consultations"); await flushPromises();
    expect(router.currentRoute.value.path).toBe("/consultations");
    expect(bodyFind('[role="dialog"]')).toBeNull();
    expect(wrapper.get("h1").text()).toBe("상담현황");
    expect(saveVisit).not.toHaveBeenCalled(); expect(work).toEqual(original);
  });
  it.each((["UNCONFIRMED", "CONFIRMED"] as const).flatMap(status => (["save", "reload", "route", "session"] as const).map(boundary => ({ status, boundary }))))("$status 기준 정정 임시 보관은 $boundary 경계 뒤 복원되지 않고 저장에는 현재 모드만 보낸다", async ({ status, boundary }) => {
    const work = withVisit(fixture());
    work.visit!.confirmations.N02 = { status, ...(status === "CONFIRMED" ? { value: ["붉음"] } : {}), reason: "", note: "저장된 합성 확인" };
    const original = clone(work); getWork.mockResolvedValue(work);
    const { wrapper, router, pinia, auth } = await open();
    await wrapper.get('#confirm-status-N02 input[value="CORRECTED"]').setValue(true);
    await wrapper.get('#confirmed-N02 input[value="붓기"]').setValue(true);
    await wrapper.get('#confirm-reason-N02').setValue("임시 정정 이유");
    await wrapper.get(`#confirm-status-N02 input[value="${status === "CONFIRMED" && boundary !== "save" ? "AS_ORIGINAL" : "UNCONFIRMED"}"]`).setValue(true);
    if (boundary === "save") {
      saveVisit.mockImplementation(async (_id, body) => ({ work: saved(body), changed: true }));
      await button(wrapper, "작성 중으로 저장").trigger("click"); await flushPromises();
      expect(saveVisit).toHaveBeenCalledTimes(1);
      expect(saveVisit.mock.calls[0]![1].confirmations.N02).toEqual({ status: "UNCONFIRMED", reason: "", note: "저장된 합성 확인" });
    } else if (boundary === "reload") {
      await button(wrapper, "현재 저장값 불러오기").trigger("click"); await flushPromises();
      expect(getWork).toHaveBeenCalledTimes(2);
    } else if (boundary === "route") {
      await router.push(`/consultations/${id}/questionnaire`); await flushPromises();
      expect(router.currentRoute.value.path).toBe(`/consultations/${id}/questionnaire`);
      expect(bodyFind('[role="dialog"]')).toBeNull(); // 임시 보관만 남은 경우 저장 대상은 바뀌지 않았음
      await router.push(basePath()); await flushPromises();
    } else {
      useSessionStore(pinia).expire("ACCOUNT_DISABLED", auth.stored()!.accessToken);
      await vi.waitFor(() => expect(router.currentRoute.value.path).toBe("/login"));
      expect(wrapper.find('#confirmation-N02').exists()).toBe(false);
      await signInForTest(pinia); await router.push(basePath()); await flushPromises();
    }
    await wrapper.get('#confirm-status-N02 input[value="CORRECTED"]').setValue(true);
    expect(wrapper.get('#confirmed-N02 input[value="붉음"]').element).toHaveProperty("checked", true);
    expect(wrapper.get('#confirmed-N02 input[value="붓기"]').element).toHaveProperty("checked", false);
    expect(wrapper.get<HTMLTextAreaElement>('#confirm-reason-N02').element.value).toBe("");
    expect(work).toEqual(original);
    if (boundary !== "save") expect(saveVisit).not.toHaveBeenCalled();
  });
  it("requires completion fields locally and handles server field errors without losing input", async () => {
    const { wrapper } = await open();
    await button(wrapper, "확인 완료로 저장").trigger("click"); await flushPromises();
    expect(saveVisit).not.toHaveBeenCalled(); expect(wrapper.text()).toContain("확인 완료 전에 입력해 주세요");
    expect(document.activeElement?.id).toBe("visit-V02");
    saveVisit.mockRejectedValue(new ApiError(400, "VALIDATION_ERROR", undefined, "합성 오류", { "fields.V02": "합성 서버 검증 안내" }));
    await changeAndSave(wrapper);
    expect(wrapper.text()).toContain("합성 서버 검증 안내"); expect((wrapper.get("#visit-V02").element as HTMLTextAreaElement).value).toBe("합성 새 입력");
  });
  it("keeps original caution source and saves confirmed value/reason/note separately", async () => {
    const { wrapper } = await open();
    await wrapper.get('#confirm-status-N02 input[value="CORRECTED"]').setValue(true);
    await wrapper.get('#confirmed-N02-label ~ .choice-grid input[value="붉음"]').setValue(false);
    await wrapper.get('#confirmed-N02-label ~ .choice-grid input[value="외관만"]').setValue(true);
    saveVisit.mockImplementation(async (_id, body) => ({ work: saved(body), changed: true }));
    await button(wrapper, "작성 중으로 저장").trigger("click"); await flushPromises();
    expect(saveVisit).not.toHaveBeenCalled(); expect(wrapper.text()).toContain("정정 이유를 기록해 주세요");
    await wrapper.get("#confirm-reason-N02").setValue("합성 방문 재확인"); await wrapper.get("#confirm-note-N02").setValue("합성 확인 메모");
    await button(wrapper, "작성 중으로 저장").trigger("click"); await flushPromises();
    expect(saveVisit.mock.calls[0]![1].confirmations.N02).toEqual({ status: "CONFIRMED", value: ["외관만"], reason: "합성 방문 재확인", note: "합성 확인 메모" });
    expect(wrapper.get("#confirmation-N02").text()).toContain("붉음");
    expect(wrapper.get("#confirmation-N02").text()).toContain("확인됨");
  });
  it("exposes confirmation for new additional-branch caution answers", async () => {
    const { wrapper } = await open(); await wrapper.get('input[value="PAIN_INSOLE"]').setValue(true);
    await wrapper.get('#additional-P08-label ~ .choice-grid input[value="붓기"]').setValue(true);
    expect(wrapper.get("#confirmation-P08").text()).toContain("추가 유형의 방문 답변");
    expect(wrapper.get("#confirmation-P08").text()).toContain("주의신호 출처");
    await wrapper.get('#confirm-status-P08 input[value="AS_ORIGINAL"]').setValue(true); await wrapper.get("#confirm-note-P08").setValue("추가 증상 확인");
    expect(wrapper.get("#confirmation-P08").text()).toContain("확인됨(입력값)");
  });
  it("preserves frozen unknown request across denied retry and reload, then explicitly adopts latest version", async () => {
    const { wrapper } = await open(); saveVisit.mockRejectedValueOnce(new ApiError(0, "NETWORK_ERROR"));
    await changeAndSave(wrapper); const body = clone(saveVisit.mock.calls[0]![1]);
    expect(wrapper.text()).toContain("저장 결과를 확인하지 못했습니다");
    for (const field of wrapper.findAll(".visit-form input, .visit-form textarea")) expect(field.element.matches(":disabled")).toBe(true);
    for (const control of wrapper.findAll('.visit-form [role="combobox"]')) expect(control.attributes("aria-disabled")).toBe("true");
    saveVisit.mockRejectedValueOnce(new ApiError(400, "VALIDATION_ERROR", undefined, "합성 재확인 거부"));
    await button(wrapper, "같은 입력으로 저장 결과 다시 확인").trigger("click"); await flushPromises();
    expect(saveVisit.mock.calls[1]![1]).toEqual(body); expect(wrapper.text()).toContain("저장 결과를 확인하지 못했습니다");
    const latest = withVisit(fixture(), { V02: "서버의 최신 기록", V04: 3 }); latest.consultation.version = 8; getWork.mockResolvedValue(latest);
    await button(wrapper, "현재 저장값 불러오기").trigger("click"); await flushPromises();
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
    getWork.mockRejectedValueOnce(new ApiError(0, "NETWORK_ERROR")); await button(wrapper, "현재 저장값 불러오기").trigger("click"); await flushPromises();
    expect(wrapper.text()).toContain("마지막으로 불러온 값입니다"); expect(button(wrapper, "작성 중으로 저장")).toBeUndefined();
    const latest = withVisit(fixture()); latest.consultation.version = 9; getWork.mockResolvedValue(latest);
    await button(wrapper, "현재 저장값 불러오기").trigger("click"); await flushPromises();
    expect((wrapper.get("#visit-V02").element as HTMLTextAreaElement).value).toBe("합성 새 입력"); expect(button(wrapper, "작성 중으로 저장")).toBeUndefined();
    await button(wrapper, "내 입력 버리고 현재 값으로 다시 시작").trigger("click"); expect(button(wrapper, "작성 중으로 저장").attributes("disabled")).toBeUndefined();
  });
  it.each(["FORBIDDEN", "NOT_FOUND"] as const)("keeps input and disables writes after %s", async code => {
    const { wrapper } = await open(); saveVisit.mockRejectedValue(new ApiError(code === "FORBIDDEN" ? 403 : 404, code)); await changeAndSave(wrapper);
    expect((wrapper.get("#visit-V02").element as HTMLTextAreaElement).value).toBe("합성 새 입력"); expect(button(wrapper, "작성 중으로 저장")).toBeUndefined();
  });
  it("shows initial not-found, readonly permissions, and refresh permission loss without synthetic fallback", async () => {
    getWork.mockRejectedValueOnce(new ApiError(404, "NOT_FOUND")); const missing = await open(); expect(missing.wrapper.text()).toContain("상담을 찾을 수 없습니다"); expect(missing.wrapper.text()).not.toContain("합성 방문 환자");
    const { wrapper } = await open(); await wrapper.get("#visit-V02").setValue("남겨둘 초안"); getWork.mockResolvedValue({ ...fixture(), permissions: { canSave: false } });
    await button(wrapper, "현재 저장값 불러오기").trigger("click"); await flushPromises();
    expect(wrapper.get('[data-test="workspace-tools"]').text()).toContain("조회 전용"); expect((wrapper.get("#visit-V02").element as HTMLTextAreaElement).value).toBe("남겨둘 초안");
    for (const field of wrapper.findAll(".visit-form input, .visit-form textarea")) expect(field.element.matches(":disabled")).toBe(true);
    for (const control of wrapper.findAll('.visit-form [role="combobox"]')) expect(control.attributes("aria-disabled")).toBe("true");
  });
  it("guards tab/consultation changes and beforeunload, then mounts isolated target data", async () => {
    const { wrapper, router } = await open(); await wrapper.get("#visit-V02").setValue("A 상담 초안");
    const event = new Event("beforeunload", { cancelable: true }); window.dispatchEvent(event); expect(event.defaultPrevented).toBe(true);
    await router.push(`/consultations/${other}/visit`); await flushPromises(); expect(router.currentRoute.value.params.consultationId).toBe(id);
    const next = fixture(); next.consultation.id = other; next.consultation.patient.name = "B 상담 환자"; getWork.mockResolvedValue(next);
    await button(wrapper, "저장하지 않고 이동").trigger("click"); await flushPromises();
    expect(router.currentRoute.value.params.consultationId).toBe(other); expect(wrapper.text()).toContain("B 상담 환자"); expect((wrapper.get("#visit-V02").element as HTMLTextAreaElement).value).toBe("");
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
    useSessionStore(pinia).expire("ACCOUNT_DISABLED", auth.stored()!.accessToken); await flushPromises(); expect(router.currentRoute.value.path).toBe("/login");
    saving.resolve({ work: saved(saveVisit.mock.calls[0]![1]), changed: true }); await flushPromises(); expect(wrapper.text()).not.toContain("합성 새 입력"); expect(wrapper.text()).not.toContain("합성 원답"); expect(bodyFind('[role="dialog"]')).toBeNull();
  });
  it("uses combined correction values for dependent representative options and preserves original toes", async () => {
    const { wrapper } = await open();
    await wrapper.get('#confirm-status-N01 input[value="CORRECTED"]').setValue(true);
    await wrapper.get('#confirmed-N01 input[value="L1"]').setValue(false);
    await wrapper.get('#confirmed-N01 input[value="R2"]').setValue(true);
    await wrapper.get("#confirm-reason-N01").setValue("합성 대상 변경 확인");
    await wrapper.get('#confirm-status-N01_REP input[value="CORRECTED"]').setValue(true);
    const representative = wrapper.get('#confirmed-N01_REP[role="combobox"]');
    const options = await openOptions(representative);
    expect(options.findAll('[role="option"]').map(option => option.attributes("aria-label"))).toEqual(["선택하지 않음", "R2 · 오른쪽 둘째"]);
    await chooseOption(representative, "R2 · 오른쪽 둘째"); await wrapper.get("#confirm-reason-N01_REP").setValue("합성 대표 변경 확인");
    saveVisit.mockImplementation(async (_id, body) => ({ work: saved(body), changed: true })); await button(wrapper, "작성 중으로 저장").trigger("click"); await flushPromises();
    expect(saveVisit.mock.calls[0]![1].confirmations.N01!.value).toEqual(["R2"]);
    expect(saveVisit.mock.calls[0]![1].confirmations.N01_REP!.value).toBe("R2");
    expect(wrapper.get("#confirmation-N01").text()).toContain("L1 · 왼쪽 엄지");
  });
  it("records false toggle corrections and reveals their new dependent confirmation field", async () => {
    const work = fixture(); work.consultation.concernTypes.patientSelected = ["PAIN_INSOLE"];
    work.submission!.answers = { C01: ["PAIN_INSOLE"], C02: "합성 통증 원답", C04: 0, P12_LENGTH_UNKNOWN: true };
    work.safetyFlags = []; getWork.mockResolvedValue(work); const { wrapper } = await open();
    expect(wrapper.find("#confirmed-P12_LENGTH").exists()).toBe(false);
    await wrapper.get('#confirm-status-P12_LENGTH_UNKNOWN input[value="CORRECTED"]').setValue(true);
    await wrapper.get("#confirmed-P12_LENGTH_UNKNOWN").setValue(false);
    await wrapper.get("#confirm-reason-P12_LENGTH_UNKNOWN").setValue("합성 환자 재확인");
    await wrapper.get('#confirm-status-P12_LENGTH input[value="CORRECTED"]').setValue(true); await wrapper.get("#confirmed-P12_LENGTH").setValue("245");
    await wrapper.get("#confirm-reason-P12_LENGTH").setValue("환자 전달 값이며 실측 아님");
    saveVisit.mockImplementation(async (_id, body) => ({ work: { ...work, visit: { ...body, recordedBy: actor, recordedAt: time } }, changed: true }));
    await button(wrapper, "작성 중으로 저장").trigger("click"); await flushPromises();
    expect(saveVisit).toHaveBeenCalledOnce(); expect(saveVisit.mock.calls[0]![1].confirmations.P12_LENGTH_UNKNOWN!.value).toBe(false);
    expect(saveVisit.mock.calls[0]![1].confirmations.P12_LENGTH!.value).toBe(245);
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
    saveVisit.mockImplementation(async (_id, body) => ({ work: saved(body), changed: true })); await button(wrapper, "작성 중으로 저장").trigger("click"); await flushPromises();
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
    expect(wrapper.get(".confirmed-value").text()).toContain("확인자 A"); expect(wrapper.get(".confirmed-value").text()).not.toContain("저장자 B");
    await router.push(`/consultations/${id}/visit`); await flushPromises();
    expect(wrapper.get(".visit-record-summary").text()).toContain("개정 저장자 저장자 B");
    let result: ConsultationWorkResponse;
    saveVisit.mockImplementation(async (_id, body) => {
      expect(Object.keys(body.confirmations.N02!).sort()).toEqual(["note", "reason", "status", "value"]);
      result = saved(body); result.visit!.recordedBy = revisionActor; result.visit!.confirmations.N02 = clone(work.visit!.confirmations.N02!);
      getWork.mockResolvedValue(result);
      return { work: result, changed: true };
    });
    await changeAndSave(wrapper, "B가 다른 항목 변경"); expect(saveVisit).toHaveBeenCalledOnce();
    await router.push(`/consultations/${id}/questionnaire`); await flushPromises();
    expect(wrapper.get(".confirmed-value").text()).toContain("확인자 A"); expect(wrapper.get(".confirmed-value").text()).not.toContain("저장자 B");
    expect(wrapper.get(".confirmed-value").text()).toContain("2026. 10. 07.");
  });
  it("does not invent a confirmation actor from the revision saver when legacy stamps are absent", async () => {
    const work = withVisit(fixture()); work.visit!.confirmations.N02 = { status: "CONFIRMED", value: ["붉음"], reason: "", note: "합성 확인" }; getWork.mockResolvedValue(work);
    const { wrapper } = await open("questionnaire"); expect(wrapper.get(".confirmed-value").text()).toContain("확인자 기록 없음"); expect(wrapper.get(".confirmed-value").text()).not.toContain(actor.displayName);
  });
  it("adopts fresh values/version on reload when the form has no unsaved changes", async () => {
    getWork.mockResolvedValue(withVisit(fixture())); const { wrapper } = await open();
    const latest = withVisit(fixture(), { V02: "다른 직원이 갱신한 기록", V04: 6 }); latest.consultation.version = 9; getWork.mockResolvedValue(latest);
    await button(wrapper, "현재 저장값 불러오기").trigger("click"); await flushPromises();
    expect((wrapper.get("#visit-V02").element as HTMLTextAreaElement).value).toBe("다른 직원이 갱신한 기록"); expect(wrapper.get('#visit-V04 input[value="6"]').element).toHaveProperty("checked", true);
    saveVisit.mockImplementation(async (_id, body) => ({ work: saved(body), changed: true })); await changeAndSave(wrapper); expect(saveVisit.mock.calls[0]![1].version).toBe(9);
  });
  it("opens and focuses an allowlisted confirmation anchor after async load and on same-page hash navigation", async () => {
    const response = deferred<ConsultationWorkResponse>(); getWork.mockReturnValueOnce(response.promise); const { wrapper, router } = await open("visit#confirmation-C02");
    expect(wrapper.find("#confirmation-C02").exists()).toBe(false); response.resolve(fixture()); await flushPromises();
    expect(wrapper.get<HTMLDetailsElement>("#confirmation-C02").element.open).toBe(true); expect(wrapper.get("#confirmation-C02").isVisible()).toBe(true); expect(document.activeElement?.id).toBe("confirmation-C02");
    await wrapper.get("#visit-V02").setValue("그대로 둘 초안"); await router.push(`${basePath()}#confirmation-C04`); await flushPromises();
    expect(wrapper.get("#confirmation-C04").isVisible()).toBe(true); expect(document.activeElement?.id).toBe("confirmation-C04"); expect(bodyFind('[role="dialog"]')).toBeNull(); expect((wrapper.get("#visit-V02").element as HTMLTextAreaElement).value).toBe("그대로 둘 초안");
    expect(wrapper.get("#confirmation-C09").text()).toContain("고객 원답(미응답)"); expect(wrapper.find("#confirm-reason-C09").exists()).toBe(false);
    await wrapper.get('#confirm-status-C09 input[value="CORRECTED"]').setValue(true);
    expect(wrapper.get("#confirm-reason-C09").attributes("maxlength")).toBe("1000");
  });
  it.each([false, true])("재조회는 기존 해시를 다시 실행하지 않고 dirty=%s 초점과 접기 계약을 지킨다", async dirty => {
    const { wrapper } = await open("visit#confirmation-C02");
    const item = wrapper.get("#confirmation-C02");
    const topic = wrapper.get(`[data-confirmation-topic="${item.attributes('data-topic-id')}"] button`);
    expect(document.activeElement?.id).toBe("confirmation-C02");
    await topic.trigger("click"); expect(item.isVisible()).toBe(false);
    await wrapper.get('[data-confirmation-topic="caution-0"] button').trigger("click");
    if (dirty) await wrapper.get("#visit-V02").setValue("유지할 입력");
    const response = deferred<ConsultationWorkResponse>(); getWork.mockReturnValueOnce(response.promise);
    const reload = wrapper.get<HTMLButtonElement>('[data-test="reload-work"]'); reload.element.focus();
    const scroll = vi.fn(); item.element.scrollIntoView = scroll;
    await reload.trigger("click");
    response.resolve(withVisit(fixture(), { V02: "현재 서버 값" })); await flushPromises();
    expect(document.activeElement).toBe(reload.element); expect(scroll).not.toHaveBeenCalled();
    expect(topic.attributes("aria-expanded")).toBe("false"); expect(item.isVisible()).toBe(false);
    expect((wrapper.get("#visit-V02").element as HTMLTextAreaElement).value).toBe(dirty ? "유지할 입력" : "현재 서버 값");
    expect(wrapper.get('[data-confirmation-topic="caution-0"] button').attributes("aria-expanded")).toBe(dirty ? "false" : "true");
    expect(saveVisit).not.toHaveBeenCalled();
  });
  it("최초 조회 실패 후 재시도는 대기 중인 해시 이동을 한 번 완료한다", async () => {
    getWork.mockRejectedValueOnce(new ApiError(0, "NETWORK_ERROR"));
    const { wrapper } = await open("visit#confirmation-C02");
    expect(wrapper.find("#confirmation-C02").exists()).toBe(false);
    await button(wrapper, "다시 시도").trigger("click"); await flushPromises();
    expect(document.activeElement?.id).toBe("confirmation-C02");
    const item = wrapper.get("#confirmation-C02");
    const topic = wrapper.get(`[data-confirmation-topic="${item.attributes('data-topic-id')}"] button`);
    await topic.trigger("click");
    const reload = wrapper.get<HTMLButtonElement>('[data-test="reload-work"]'); reload.element.focus(); await reload.trigger("click"); await flushPromises();
    expect(document.activeElement).toBe(reload.element); expect(item.isVisible()).toBe(false);
  });
  it("충돌 재조회는 주제 선택을 보존하고 명시 재시작만 기본 접기를 복원한다", async () => {
    const { wrapper } = await open("visit#confirmation-C02");
    const item = wrapper.get("#confirmation-C02");
    const topic = wrapper.get(`[data-confirmation-topic="${item.attributes('data-topic-id')}"] button`);
    await wrapper.get('[data-confirmation-topic="caution-0"] button').trigger("click");
    saveVisit.mockRejectedValueOnce(new ApiError(409, "VERSION_CONFLICT")); await changeAndSave(wrapper);
    const latest = withVisit(fixture(), { V02: "충돌 뒤 현재 값" }); latest.consultation.version = 9; getWork.mockResolvedValue(latest);
    const reload = wrapper.get<HTMLButtonElement>('[data-test="reload-work"]'); reload.element.focus(); await reload.trigger("click"); await flushPromises();
    expect(document.activeElement).toBe(reload.element);
    expect(topic.attributes("aria-expanded")).toBe("true");
    expect(wrapper.get('[data-confirmation-topic="caution-0"] button').attributes("aria-expanded")).toBe("false");
    expect((wrapper.get("#visit-V02").element as HTMLTextAreaElement).value).toBe("합성 새 입력");
    await button(wrapper, "내 입력 버리고 현재 값으로 다시 시작").trigger("click"); await flushPromises();
    expect(topic.attributes("aria-expanded")).toBe("false"); expect(item.isVisible()).toBe(false);
    expect(wrapper.get('[data-confirmation-topic="caution-0"] button').attributes("aria-expanded")).toBe("true");
    expect((wrapper.get("#visit-V02").element as HTMLTextAreaElement).value).toBe("충돌 뒤 현재 값");
    expect(document.activeElement?.matches('.work-action-bar [role="status"]')).toBe(true);
    expect(saveVisit).toHaveBeenCalledOnce();
  });
  it.each(["AUTH_INVALID", "ACCOUNT_DISABLED"] as const)("keeps a valid current session recoverable after an old-token %s response", async code => {
    getWork.mockRejectedValueOnce(new ApiError(code === "AUTH_INVALID" ? 401 : 403, code)); const { wrapper, pinia, router } = await open();
    expect(useSessionStore(pinia).status).toBe("authenticated"); expect(wrapper.text()).toContain("상담을 불러오지 못했습니다"); expect(wrapper.text()).toContain("현재 로그인 상태로 다시 불러와 주세요");
    await button(wrapper, "다시 시도").trigger("click"); await flushPromises(); expect(wrapper.find("#visit-V02").exists()).toBe(true);
    saveVisit.mockRejectedValueOnce(new ApiError(code === "AUTH_INVALID" ? 401 : 403, code)); await changeAndSave(wrapper);
    expect(useSessionStore(pinia).status).toBe("authenticated"); expect(router.currentRoute.value.path).toBe(basePath()); expect(wrapper.text()).toContain("현재 로그인 상태로 다시 확인해 주세요");
    expect((wrapper.get("#visit-V02").element as HTMLTextAreaElement).value).toBe("합성 새 입력"); expect(button(wrapper, "작성 중으로 저장")).toBeUndefined();
    await button(wrapper, "현재 저장값 불러오기").trigger("click"); await flushPromises(); expect((wrapper.get("#visit-V02").element as HTMLTextAreaElement).value).toBe("합성 새 입력"); expect(button(wrapper, "작성 중으로 저장").attributes("disabled")).toBeUndefined();
  });
  it("주제 접기 후 같은 주의 확인 주소로 이동해도 주제를 다시 열고 초안을 유지한다", async () => {
    const { wrapper, router } = await open();
    await wrapper.get("#visit-V02").setValue("유지할 합성 초안");
    const item = wrapper.get("#confirmation-N02");
    const topic = wrapper.get(`[data-confirmation-topic="${item.attributes('data-topic-id')}"] button`);
    await topic.trigger("click"); expect(item.isVisible()).toBe(false);
    await router.push(`${basePath()}#confirmation-N02`); await flushPromises();
    expect(topic.attributes("aria-expanded")).toBe("true"); expect(item.isVisible()).toBe(true);
    expect(document.activeElement?.id).toBe("confirmation-N02");
    expect((wrapper.get("#visit-V02").element as HTMLTextAreaElement).value).toBe("유지할 합성 초안");
    expect(saveVisit).not.toHaveBeenCalled(); expect(bodyFind('[role="dialog"]')).toBeNull();
    for (let repeat = 0; repeat < 2; repeat++) {
      await topic.trigger("click"); expect(item.isVisible()).toBe(false);
      await router.push(`${basePath()}#confirmation-N02`); await flushPromises();
      expect(router.currentRoute.value.hash).toBe("#confirmation-N02");
      expect(topic.attributes("aria-expanded")).toBe("true"); expect(item.isVisible()).toBe(true);
      expect(document.activeElement?.id).toBe("confirmation-N02");
      expect((wrapper.get("#visit-V02").element as HTMLTextAreaElement).value).toBe("유지할 합성 초안");
      expect(saveVisit).not.toHaveBeenCalled(); expect(bodyFind('[role="dialog"]')).toBeNull();
    }
  });
  it.each([true, false])("같은 문서의 저장 성공 changed=%s 뒤 주제 접기 선택을 유지한다", async changed => {
    const { wrapper } = await open(); const item = wrapper.get('#confirmation-C02');
    const topic = wrapper.get(`[data-confirmation-topic="${item.attributes('data-topic-id')}"] button`);
    await topic.trigger('click'); await wrapper.get('[data-confirmation-topic="caution-0"] button').trigger('click');
    saveVisit.mockImplementation(async (_id, body) => ({ work: saved(body), changed }));
    await changeAndSave(wrapper, '저장할 합성 입력');
    expect(saveVisit).toHaveBeenCalledOnce(); expect(topic.attributes('aria-expanded')).toBe('true'); expect(item.isVisible()).toBe(true);
    expect(wrapper.get('[data-confirmation-topic="caution-0"] button').attributes('aria-expanded')).toBe('false');
    expect((wrapper.get('#visit-V02').element as HTMLTextAreaElement).value).toBe('저장할 합성 입력');
    expect(wrapper.text()).toContain('화면 입력과 저장 기준이 같습니다');
    await wrapper.get('#visit-V02').setValue('취소할 합성 변경'); await button(wrapper, '변경 취소').trigger('click'); await flushPromises();
    expect(topic.attributes('aria-expanded')).toBe('false'); expect(item.isVisible()).toBe(false);
    expect(wrapper.get('[data-confirmation-topic="caution-0"] button').attributes('aria-expanded')).toBe('true');
    expect((wrapper.get('#visit-V02').element as HTMLTextAreaElement).value).toBe('저장할 합성 입력'); expect(saveVisit).toHaveBeenCalledOnce();
  });
  it("allows common and full selected branch fields in a completed revision without equating 0 with missing", async () => {
    const work = fixture(); const fields: VisitPayload["fields"] = {};
    for (const field of visitFields.filter(item => item.required && item.scope !== "pain")) fields[field.id] = field.kind === "score" ? 0 : field.kind === "multiple" ? [field.options![0]!] : field.kind === "single" ? field.options?.[0] ?? "L1" : "합성 기록";
    getWork.mockResolvedValue(withVisit(work, fields)); const { wrapper } = await open(); await wrapper.get('#confirm-status-N02 input[value="AS_ORIGINAL"]').setValue(true); await wrapper.get("#confirm-note-N02").setValue("합성 확인");
    saveVisit.mockImplementation(async (_id, body) => ({ work: saved(body), changed: true })); await button(wrapper, "확인 완료로 저장").trigger("click"); await flushPromises();
    expect(saveVisit).toHaveBeenCalledOnce(); expect(saveVisit.mock.calls[0]![1].completionState).toBe("COMPLETE"); expect(saveVisit.mock.calls[0]![1].fields.V04).toBe(0); expect(wrapper.text()).toContain("확인 완료 · 개정 1");
  });
});


it("압축된 저장 기록도 제목·저장값·개정 안내를 입력과 구별해 보존한다", async () => {
  getWork.mockResolvedValue(withVisit(fixture()));
  const { wrapper } = await open();
  const summary = wrapper.get(".visit-record-summary");
  expect(summary.get(".visit-record-heading h2").text()).toBe("저장된 방문 기록");
  expect(summary.get(".visit-record-heading p").text()).toContain("작성 중");
  expect(summary.get(".field-help").text()).toContain("저장할 때마다 별도 개정 기록을 남깁니다");
  expect(summary.element.compareDocumentPosition(wrapper.get(".visit-form").element) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(saveVisit).not.toHaveBeenCalled();
});

it("저장 기록의 간격 규칙은 비교·경고 카드와 전역 스타일을 덮지 않는다", () => {
  const source = readFileSync(resolve(process.cwd(), "src/components/work/ConsultationWorkPanel.vue"), "utf8");
  const css = source.match(/<style scoped>([\s\S]*?)<\/style>/)![1];
  expect(css).toMatch(/\.visit-record-summary\s*\{[^}]*gap:\s*var\(--space-2\)/);
  expect(css).toMatch(/\.visit-record-heading\s*\{[^}]*flex-wrap:\s*wrap/);
  expect(css).not.toMatch(/(?:^|})\s*\.surface-card\s*\{/);
});


it("첫 화면 진입 링크는 해시·저장값을 바꾸지 않고 방문 첫 입력으로 이동한다", async () => {
  const { wrapper, router } = await open();
  const before = router.currentRoute.value.fullPath;
  const link = wrapper.get(".visit-entry-link");
  expect(link.text()).toBe("오늘 달라진 점으로 이동");
  expect(link.attributes("href")).toBe("#visit-today");
  for (let repeat = 0; repeat < 2; repeat++) {
    (link.element as HTMLElement).focus(); await link.trigger("click");
    expect(document.activeElement).toBe(wrapper.get("#visit-V02").element);
  }
  expect(router.currentRoute.value.fullPath).toBe(before);
  expect(wrapper.get(".action-status").text()).toContain("저장 기준이 같습니다");
  expect(saveVisit).not.toHaveBeenCalled();
});

it("조회 전용 진입 링크는 비활성 입력 대신 오늘 구역 제목으로 이동한다", async () => {
  const work = fixture(); work.permissions.canSave = false; getWork.mockResolvedValue(work);
  const { wrapper } = await open();
  expect(wrapper.get("#visit-V02").element.matches(":disabled")).toBe(true);
  await wrapper.get(".visit-entry-link").trigger("click");
  expect(document.activeElement).toBe(wrapper.get("#visit-section-today").element);
  expect(document.activeElement?.getAttribute("tabindex")).toBe("-1");
  expect(saveVisit).not.toHaveBeenCalled();
});

it("미지원 질문지에는 존재하지 않는 방문 입력 진입 링크를 표시하지 않는다", async () => {
  const work = fixture(); work.submission!.definitionVersion = "unsupported-entry-definition"; getWork.mockResolvedValue(work);
  const { wrapper } = await open();
  expect(wrapper.text()).toContain("제출 당시 정의를 찾을 수 없어 입력할 수 없습니다");
  expect(wrapper.find(".visit-entry-link").exists()).toBe(false);
});
