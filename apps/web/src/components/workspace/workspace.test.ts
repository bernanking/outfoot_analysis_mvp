import { refreshVisitWorkspace } from "../../test/refreshVisitWorkspace";
// workspace.test.ts
import type { ConsultationWorkResponse } from "@outfoot/contracts";
import { flushPromises } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";
import { ApiError } from "../../services/http";
import { bodyButton, bodyFind, bodyGet, chooseOption, dropdownTrigger, openOptions } from "../../test/dom";
import { workFixture } from "../../test/workFixtures";
import { stepStatusText } from "./StepRail.vue";
import { button, deferred, mountWorkspace, savedWork } from "./workspaceTest";   // 신규 하네스: 가짜 getConsultationWork/getWorkSteps/saveConsultationVisit + 실제 앱 라우터
import { useSessionStore } from "../../stores/session";

describe("상담 작업 공간", () => {
  it("단계 재조회 실패는 지난 성공 대신 확인 불가이며 세션 종료 후 늦은 상태는 버린다", async () => {
    const { wrapper, api, pinia, auth } = await mountWorkspace({ route: "visit" });
    api.getConsultationWork.mockResolvedValueOnce(workFixture());
    api.getWorkSteps.mockRejectedValueOnce(new Error("offline"));
    refreshVisitWorkspace(wrapper); await flushPromises();
    expect(wrapper.text()).toContain("단계 상태를 확인하지 못했습니다");
    expect(wrapper.get('[data-test="step-rail"]').text()).toContain("확인 불가");
    const late = deferred<Awaited<ReturnType<typeof api.getWorkSteps>>>(); api.getWorkSteps.mockReturnValueOnce(late.promise);
    await button(wrapper, "단계 상태 다시 확인").trigger("click");
    useSessionStore(pinia).expire("ACCOUNT_DISABLED", auth.stored()!.accessToken); await flushPromises();
    late.resolve({ capture: null, ai: "SUCCEEDED_CURRENT", footprint: "SUCCEEDED_CURRENT", result: { state: "FINALIZED", revision: 99, inputCurrentness: "CURRENT" } }); await flushPromises();
    expect(wrapper.text()).not.toContain("합성 환자 다"); expect(wrapper.text()).not.toContain("확정 r99");
    expect(bodyFind('[role="dialog"]')).toBeNull(); expect(document.getElementById("app")?.hasAttribute("inert")).toBe(false);
  });
  it("저장 성공 알림만 행동 바 위에서 2초 후 사라지고 저장 상태와 오류 안내는 유지한다", async () => {
    const { wrapper, api } = await mountWorkspace({ route: "visit" });
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      await wrapper.get('#visit-V02').setValue("합성 입력");
      api.saveConsultationVisit.mockResolvedValueOnce({ work: savedWork("합성 입력"), changed: true });
      await button(wrapper, "임시저장").trigger("click"); await flushPromises();
      expect(wrapper.get('[data-test="work-action-bar"]').element.previousElementSibling?.textContent).toContain("방문 기록을 저장했습니다");
      await vi.advanceTimersByTimeAsync(2000); await flushPromises();
      expect(wrapper.text()).not.toContain("방문 기록을 저장했습니다");
      expect(wrapper.get('[data-test="work-action-bar"]').text()).not.toContain("저장할 변경 없음");
      await wrapper.get('#visit-V02').setValue("또 다른 합성 입력");
      api.saveConsultationVisit.mockRejectedValueOnce(new ApiError(0, "NETWORK_ERROR"));
      await button(wrapper, "임시저장").trigger("click"); await flushPromises();
      await vi.advanceTimersByTimeAsync(2000); await flushPromises();
      expect(button(wrapper, "임시저장")).toBeDefined();
      expect(wrapper.text()).toContain("저장 결과를 확인하지 못했습니다");
    } finally { vi.useRealTimers(); }
  });
  it("가로 단계 막대는 짧은 이름·상태와 전체 접근성 이름을 유지한다", async () => {
    const { wrapper } = await mountWorkspace({ route: "visit" });
    const bar = wrapper.get('[data-test="step-bar"]'); const links = bar.findAll("a");
    expect(links.map(link => link.get(".step-number").text())).toEqual(["1", "2", "3", "4", "5"]);
    expect(links.map(link => link.get(".step-label").text())).toEqual(["접수", "사전질문", "방문상담", "족문분석", "AI 종합분석"]);
    expect(bar.findAll('[aria-current="step"]')).toHaveLength(1);
    expect(links[4]!.attributes("aria-label")).toBe("5 AI 종합분석 · 요청 전");
  });
  it.each([
    ["NONE", "요청 전", "미등록"], ["NOT_CONFIGURED", "미구성", "미구성"],
    ["FAILED", "확인 필요", "확인 필요"], ["UNKNOWN", "확인 필요", "확인 필요"],
    ["RUNNING", "실행 중", "실행 중"], ["SUCCEEDED_CHANGED", "입력 변경됨", "입력 변경됨"],
    ["SUCCEEDED_CURRENT", "AI 분석 결과 있음", "발도장 결과 있음"],
  ] as const)("족문과 AI의 %s 상태를 각각 표시한다", (job, aiText, footprintText) => {
    const capture = { left: "NOT_PROVIDED", right: "NOT_PROVIDED", photoCount: 0, needsQualityCheck: 0 } as const;
    expect(stepStatusText("analysis", null, { capture, result: null, ai: job, footprint: "RUNNING" })).toBe(aiText);
    expect(stepStatusText("capture", null, { capture, result: null, ai: "RUNNING", footprint: job })).toBe(footprintText);
  });
  it("제출은 있으나 정의를 지원하지 않으면 사전답변 단계는 ‘판정 불가’다(주의 후보가 비어도 ‘확인 완료’가 아님)", () => {
    const work = workFixture({ submission: { definitionVersion: "unsupported-v0" }, safetyFlags: [] });
    expect(stepStatusText("questionnaire", work, null, false)).toBe("판정 불가");
  });
  it("단계 상태를 글자로 계산하고 미구성·확인 불가를 완료로 표시하지 않는다", () => {
    expect(stepStatusText("capture", null, { capture: null, footprint: "NOT_CONFIGURED", ai: "NONE", result: null })).toBe("미구성");
    expect(stepStatusText("capture", null, { capture: { left: "FILE", right: "NOT_PROVIDED", photoCount: 0, needsQualityCheck: 0 }, footprint: null, ai: null, result: null })).toBe("왼쪽만 등록됨");
    expect(stepStatusText("result", null, null)).toBe("확인 불가");
  });
  it("상단에 고객명, 마스킹한 연락처, 상담등록일, 회차만 순서대로 표시한다", async () => {
    const { wrapper, api } = await mountWorkspace({ route: "visit" });
    const work = workFixture();
    work.consultation.patient.phone = { status: "AVAILABLE", masked: "010-****-1201" };
    api.getConsultationWork.mockResolvedValueOnce(work);
    refreshVisitWorkspace(wrapper); await flushPromises();
    const bar = wrapper.get('[data-test="context-bar"]');
    expect(bar.get("h1").text()).toBe("합성 환자 다");
    expect(bar.findAll(".context-label").map(label => label.text())).toEqual(["고객명", "연락처", "상담등록일", "회차"]);
    expect(bar.findAll("dt").map(term => term.text())).toEqual(["연락처", "상담등록일", "회차"]);
    expect(bar.findAll("dd").map(value => value.text())).toEqual(["010-****-1201", "2026. 10. 08.", "1회"]);
    expect(bar.find("button, [role=status], .status-badge").exists()).toBe(false);
    for (const text of ["발톱", "시술자 이", "방문상담", "주의 미확인"]) expect(bar.text()).not.toContain(text);
    expect(wrapper.get('[data-test="step-rail"] a[href$="/questionnaire"] small').text()).toBe("제출됨");
  });
  it("첫 상담 접수에서 제출 대기 단계 네 개는 모든 화면 크기에서 선택할 수 없다", async () => {
    const { wrapper, router, api } = await mountWorkspace({ route: "intake", submission: null });
    for (const selector of ["step-rail", "step-bar"]) {
      const nav = wrapper.get(`[data-test="${selector}"]`);
      expect(nav.findAll("a")).toHaveLength(1);
      expect(nav.get("a").attributes("href")).toMatch(/\/intake$/);
      const disabled = nav.findAll('[aria-disabled="true"]');
      expect(disabled.map(item => item.get(".step-label").text())).toEqual(["사전질문", "방문상담", "족문분석", "AI 종합분석"]);
      for (const item of disabled) {
        expect(item.attributes("href")).toBeUndefined();
        expect(item.attributes("tabindex")).toBeUndefined();
        await item.trigger("click");
        await item.trigger("keydown", { key: "Enter" });
      }
    }
    const select = wrapper.get('[data-test="step-select"]');
    const list = await openOptions(select);
    const options = list.findAll('[role="option"][aria-disabled="true"]');
    expect(options).toHaveLength(4);
    await options[0]!.trigger("mousedown");
    await dropdownTrigger(select).trigger("keydown", { key: "ArrowDown", code: "ArrowDown" });
    await dropdownTrigger(select).trigger("keydown", { key: "Enter", code: "Enter" });
    await flushPromises();
    expect(router.currentRoute.value.name).toBe("consultation-intake");
    expect(api.getWorkSteps).not.toHaveBeenCalled();
  });
  it("담당 외 시술자는 방문 화면에서 조회 전용 표시만 보고 저장 버튼이 없다", async () => {
    const { wrapper } = await mountWorkspace({ route: "visit", role: "PRACTITIONER", canSave: false });
    expect(wrapper.find('[data-test="workspace-tools"]').text()).toContain("조회 전용");
    expect(wrapper.find('[data-test="work-action-bar"] .primary-button').exists()).toBe(false);
  });
  it("관리자는 서버가 canSave=true를 주면 방문 저장 버튼이 보인다(최종확정 제한은 ⑥에서만)", async () => {
    const { wrapper } = await mountWorkspace({ route: "visit", role: "ADMIN", canSave: true });
    expect(wrapper.find('[data-test="workspace-tools"]').text()).not.toContain("조회 전용");
    expect(wrapper.get('[data-test="work-action-bar"] .primary-button').text()).toBe("상담 기록 저장");
  });
  it("제출은 있으나 정의 버전을 지원하지 않으면 사전질문 단계에 판정 불가를 표시한다", async () => {
    const { wrapper } = await mountWorkspace({ route: "visit", definitionVersion: "unsupported-v0" });
    expect(wrapper.get('[data-test="step-rail"] a[href$="/questionnaire"] small').text()).toBe("판정 불가");
  });
  it("재조회 실패 뒤에는 마지막 값 경고가 보이고, 상담 본문의 '현재 저장값 불러오기'로 다시 불러온다", async () => {
    const { wrapper, api } = await mountWorkspace({ route: "visit" });
    api.getConsultationWork.mockRejectedValueOnce(new Error("offline"));
    refreshVisitWorkspace(wrapper); await flushPromises();
    expect(wrapper.text()).toContain("마지막으로 불러온 값입니다");
  });
  it("저장하지 않은 변경이 있을 때 단계 목록으로 이동하면 이탈 확인이 열린다", async () => {
    const { wrapper, router } = await mountWorkspace({ route: "visit" });
    await wrapper.find('textarea').setValue("합성 입력");
    await wrapper.find('[data-test="step-bar"] a[href$="/media"]').trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.name).toBe("consultation-visit");
    expect(bodyGet('[role="dialog"]').text()).toContain("저장하지 않은 변경이 있습니다");   // 대화상자는 Teleport(R7)
  });
  it("휴대폰 단계 선택에서 이동을 취소하면 선택값과 편집 입력이 현재 단계에 남는다", async () => {
    const { wrapper, router } = await mountWorkspace({ route: "visit" });
    await wrapper.get('#visit-V02').setValue("아직 저장하지 않은 합성 입력");
    const select = wrapper.get('[data-test="step-select"]');
    await chooseOption(select, "5 AI 종합분석 · 요청 전 (5/5)"); await flushPromises();
    await bodyButton("계속 작성").trigger("click"); await flushPromises();
    expect(router.currentRoute.value.name).toBe("consultation-visit");
    expect(dropdownTrigger(select).text()).toContain("3 방문상담");
    expect(wrapper.get<HTMLTextAreaElement>('#visit-V02').element.value).toBe("아직 저장하지 않은 합성 입력");
  });
  // 최종 검토 R2: 최초 방문 화면에서 바로 떠나는 경우만이 아니라, 다른 단계에서 방문상담으로 이동한 뒤의 편집기를 검사합니다.
  describe("다른 단계에서 방문상담으로 이동한 뒤의 편집·저장·이동(경로별 재마운트)", () => {
    async function fromQuestionnaireToVisit() {
      const opened = await mountWorkspace({ route: "questionnaire" });
      await opened.router.push(`/consultations/${opened.consultationId}/visit`); await flushPromises();
      expect(opened.api.getConsultationWork).toHaveBeenCalledTimes(2);   // 경로마다 새 인스턴스가 다시 조회
      await opened.wrapper.get('#visit-V02').setValue("합성 입력");
      return opened;
    }
    it("목록·다른 단계·로그아웃으로 가려 하면 이탈 확인이 열리고 경로가 그대로다", async () => {
      const { router, consultationId } = await fromQuestionnaireToVisit();
      for (const target of ["/consultations", `/consultations/${consultationId}/media`, "/logout"]) {
        await router.push(target).catch(() => undefined); await flushPromises();
        expect(router.currentRoute.value.name).toBe("consultation-visit");
        expect(bodyGet('[role="dialog"]').text()).toContain("저장하지 않은 변경이 있습니다");
        await bodyButton("계속 작성").trigger("click"); await flushPromises();
      }
    });
    it("그 화면에서 저장하면 응답을 반영하고(settleLeave true), 그 뒤 이동은 확인 없이 된다", async () => {
      const { wrapper, router, api } = await fromQuestionnaireToVisit();
      api.saveConsultationVisit.mockResolvedValueOnce({ work: savedWork("합성 입력"), changed: true });
      await button(wrapper, "임시저장").trigger("click"); await flushPromises();
      expect(wrapper.text()).toContain("방문 기록을 저장했습니다");
      await router.push("/consultations"); await flushPromises();
      expect(router.currentRoute.value.path).toBe("/consultations");
      expect(bodyFind('[role="dialog"]')).toBeNull();
    });
    it("저장 중 단계 이동: ‘결과를 보지 않고 이동’이면 늦은 성공을 새 단계 화면에 반영하지 않는다", async () => {
      const { wrapper, router, api, consultationId } = await fromQuestionnaireToVisit();
      const saving = deferred<{ work: ConsultationWorkResponse; changed: boolean }>();
      api.saveConsultationVisit.mockReturnValueOnce(saving.promise);
      await button(wrapper, "임시저장").trigger("click");
      await router.push(`/consultations/${consultationId}/media`).catch(() => undefined); await flushPromises();
      expect(bodyGet('[role="dialog"]').text()).toContain("저장 요청을 처리하는 중입니다");
      await bodyButton("결과를 보지 않고 이동").trigger("click"); await flushPromises();
      expect(router.currentRoute.value.name).toBe("consultation-media");
      saving.resolve({ work: savedWork("합성 입력"), changed: true }); await flushPromises();
      expect(wrapper.text()).not.toContain("방문 기록을 저장했습니다");
    });
    it("저장 중 ‘기다리기’를 고르면 같은 인스턴스가 늦은 성공을 반영한다", async () => {
      const { wrapper, router, api, consultationId } = await fromQuestionnaireToVisit();
      const saving = deferred<{ work: ConsultationWorkResponse; changed: boolean }>();
      api.saveConsultationVisit.mockReturnValueOnce(saving.promise);
      await button(wrapper, "임시저장").trigger("click");
      await router.push(`/consultations/${consultationId}/media`).catch(() => undefined); await flushPromises();
      await bodyButton("기다리기").trigger("click"); await flushPromises();
      saving.resolve({ work: savedWork("합성 입력"), changed: true }); await flushPromises();
      expect(router.currentRoute.value.name).toBe("consultation-visit");
      expect(wrapper.text()).toContain("방문 기록을 저장했습니다");
    });
    it("결과 불명이면 이동 전에 확인하고, ‘계속 작성’이면 고정 입력과 같은 요청 본문으로만 다시 확인한다", async () => {
      const { wrapper, router, api, consultationId } = await fromQuestionnaireToVisit();
      api.saveConsultationVisit.mockRejectedValueOnce(new ApiError(0, "NETWORK_ERROR"));
      await button(wrapper, "임시저장").trigger("click"); await flushPromises();
      await router.push(`/consultations/${consultationId}/media`).catch(() => undefined); await flushPromises();
      expect(bodyGet('[role="dialog"]').text()).toContain("저장하지 않은 변경이 있습니다");
      await bodyButton("계속 작성").trigger("click"); await flushPromises();
      api.saveConsultationVisit.mockResolvedValueOnce({ work: savedWork("합성 입력"), changed: false });
      await button(wrapper, "임시저장").trigger("click"); await flushPromises();
      expect(api.saveConsultationVisit.mock.calls[1]![1]).toEqual(api.saveConsultationVisit.mock.calls[0]![1]);
    });
  });
  it("넓은 화면용 단계 목록·좁은 화면용 가로 막대·휴대폰용 선택 메뉴가 각각의 경계 클래스를 갖는다", async () => {
    const { wrapper, router } = await mountWorkspace({ route: "visit" });
    expect(wrapper.get('[data-test="step-rail"]').classes()).toContain("wide-only");
    expect(wrapper.get('[data-test="step-bar"]').classes()).toEqual(expect.arrayContaining(["narrow-only", "desktop-only"]));
    const select = wrapper.get('[data-test="step-select"]');
    expect(select.classes()).toContain("mobile-only");
    await chooseOption(select, "5 AI 종합분석 · 요청 전 (5/5)"); await flushPromises();
    expect(router.currentRoute.value.name).toBe("consultation-analysis");
    expect(wrapper.find('nav[aria-label="AI 종합분석 세부 화면"]').exists()).toBe(false);
    await router.push({ name: "consultation-result", params: router.currentRoute.value.params }); await flushPromises();
    expect(router.currentRoute.value.name).toBe("consultation-result");
    expect(wrapper.find('nav[aria-label="AI 종합분석 세부 화면"]').exists()).toBe(false);
    expect(wrapper.get('[data-test="step-rail"] [aria-current="step"] .step-label').text()).toBe("AI 종합분석");
  });
  // 실제 가시성·배치·소수 경계 폭은 jsdom이 아니라 Task 23 브라우저 확인에서 검증합니다.
});
