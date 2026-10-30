import { afterEach, describe, expect, it, vi } from "vitest";
import { flushPromises } from "@vue/test-utils";
import type { ConsultationWorkResponse, WorkStepSummary } from "@outfoot/contracts";
import { workFixture } from "../../test/workFixtures";
import { bodyFind } from "../../test/dom";
import { useSessionStore } from "../../stores/session";
import FinalReportsPanel from "../work/FinalReportsPanel.vue";
import { button, deferred, mountWorkspace } from "./workspaceTest";

// 최종본 변경 알림 이후의 공통 정보 갱신 경계. 실제 확정 요청/DB 검증이 아닙니다.
afterEach(() => { vi.unstubAllGlobals(); });
describe("작업 공간 검토 보완 F1/F3/F4/F7", () => {
  it("방문 STALE의 재조회 버튼들은 같은 이름으로 입력·기준 버전을 보존하며 복구한다", async () => {
    const { wrapper, api } = await mountWorkspace({ route: "visit" });
    await wrapper.get('#visit-V02').setValue("보존할 편집");
    api.getConsultationWork.mockRejectedValueOnce(new Error("synthetic offline"));
    await wrapper.get('[data-test="reload-work"]').trigger("click"); await flushPromises();
    const retry = wrapper.get('[data-test="stale-work"] button');
    expect(retry.text()).toBe(wrapper.get('[data-test="reload-work"]').text());
    expect(retry.text()).toBe(wrapper.get('[data-test="work-action-bar"] .secondary-button').text());
    const fresh = workFixture(); fresh.consultation.version += 1;
    api.getConsultationWork.mockResolvedValueOnce(fresh);
    await retry.trigger("click"); await flushPromises();
    expect(wrapper.get<HTMLTextAreaElement>('#visit-V02').element.value).toBe("보존할 편집");
    expect(wrapper.text()).toContain("편집 기준 버전 4은 유지했습니다");
    expect(api.saveConsultationVisit).not.toHaveBeenCalled();
  });
  it("결과 단계 재조회 실패 뒤 경고의 버튼으로 복구하며 방문 저장 제한을 안내하지 않는다", async () => {
    const { wrapper, api } = await mountWorkspace({ route: "result" });
    api.getConsultationWork.mockRejectedValueOnce(new Error("synthetic offline"));
    wrapper.getComponent(FinalReportsPanel).vm.$emit("changed"); await flushPromises();
    expect(wrapper.find('[data-test="stale-work"]').exists()).toBe(true);
    const notice = wrapper.get('[data-test="stale-work"]');
    expect(notice.text()).toContain("공통 상담 정보"); expect(notice.text()).not.toContain("저장할 수 없습니다");
    const retry = notice.get("button"); const pending = deferred<ConsultationWorkResponse>();
    api.getConsultationWork.mockReturnValueOnce(pending.promise);
    await retry.trigger("click"); expect(retry.attributes("disabled")).toBeDefined();
    pending.resolve(workFixture()); await flushPromises();
    expect(wrapper.find('[data-test="stale-work"]').exists()).toBe(false);
    expect(api.getConsultationWork).toHaveBeenCalledTimes(3);
  });
  it("조회 중 연속 변경은 끝난 뒤 한 번 더 조회하고 오래된 응답에 머물지 않는다", async () => {
    const { wrapper, api } = await mountWorkspace({ route: "result" });
    const pending = deferred<ConsultationWorkResponse>();
    api.getConsultationWork.mockReturnValueOnce(pending.promise);
    const latest = workFixture(); latest.consultation.practitioner.displayName = "변경 후 담당자";
    api.getConsultationWork.mockResolvedValueOnce(latest);
    const panel = wrapper.getComponent(FinalReportsPanel);
    panel.vm.$emit("changed"); panel.vm.$emit("changed"); panel.vm.$emit("changed"); await flushPromises();
    expect(api.getConsultationWork).toHaveBeenCalledTimes(2);
    pending.resolve(workFixture()); await flushPromises();
    expect(api.getConsultationWork).toHaveBeenCalledTimes(3);
    expect(wrapper.get('[data-test="context-bar"]').text()).toContain("변경 후 담당자");
  });
  it("대기했던 추가 조회 중 다시 변경되면 한 번 더 읽어 마지막 변경까지 표시한다", async () => {
    const { wrapper, api } = await mountWorkspace({ route: "result" });
    const first = deferred<ConsultationWorkResponse>(); const second = deferred<ConsultationWorkResponse>();
    const latest = workFixture(); latest.consultation.practitioner.displayName = "마지막 변경 담당자";
    api.getConsultationWork.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise).mockResolvedValueOnce(latest);
    const panel = wrapper.getComponent(FinalReportsPanel);
    panel.vm.$emit("changed"); panel.vm.$emit("changed");
    first.resolve(workFixture()); await flushPromises();
    expect(api.getConsultationWork).toHaveBeenCalledTimes(3);
    panel.vm.$emit("changed"); panel.vm.$emit("changed"); await flushPromises();
    expect(api.getConsultationWork).toHaveBeenCalledTimes(3);
    second.resolve(workFixture()); await flushPromises();
    expect(api.getConsultationWork).toHaveBeenCalledTimes(4);
    expect(wrapper.get('[data-test="context-bar"]').text()).toContain("마지막 변경 담당자");
  });
  it.each(["session", "route"])("%s 경계를 넘은 대기 재조회와 늦은 응답은 폐기한다", async boundary => {
    const { wrapper, api, pinia, auth, router } = await mountWorkspace({ route: "result" });
    const pending = deferred<ConsultationWorkResponse>(); api.getConsultationWork.mockReturnValueOnce(pending.promise);
    const panel = wrapper.getComponent(FinalReportsPanel); panel.vm.$emit("changed"); panel.vm.$emit("changed"); await flushPromises();
    if (boundary === "session") useSessionStore(pinia).expire("ACCOUNT_DISABLED", auth.stored()!.accessToken);
    else await router.push("/consultations");
    await flushPromises(); pending.resolve(workFixture()); await flushPromises();
    expect(api.getConsultationWork).toHaveBeenCalledTimes(2);
    expect(wrapper.find('[data-test="context-bar"]').exists()).toBe(false);
  });
  it.each([true, false])("주의 배지는 넓은 화면(%s)에선 기존 목록에 초점, 좁은 화면에선 패널", async wide => {
    vi.stubGlobal("matchMedia", vi.fn((query: string) => ({ matches: query === "(width >= 1280px)" && wide, media: query, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
    const { wrapper } = await mountWorkspace({ route: "visit" });
    await button(wrapper, "주의 미확인 2").trigger("click"); await flushPromises();
    if (wide) {
      expect(bodyFind('[role="dialog"]')).toBeNull();
      expect(document.activeElement).toBe(wrapper.get('[data-test="summary-panel"] [data-test="safety-list"]').element);
      expect(document.getElementById("app")?.hasAttribute("inert")).toBe(false);
    } else expect(bodyFind('[role="dialog"]')).not.toBeNull();
  });
  it("단계 재조회 중에는 확인 중, 실패 뒤에는 확인 불가이며 이전 성공을 남기지 않는다", async () => {
    const { wrapper, api } = await mountWorkspace({ route: "visit" });
    const pending = deferred<WorkStepSummary>();
    api.getConsultationWork.mockResolvedValueOnce(workFixture()); api.getWorkSteps.mockReturnValueOnce(pending.promise);
    await wrapper.get('[data-test="reload-work"]').trigger("click"); await flushPromises();
    const rail = wrapper.get('[data-test="step-rail"]');
    expect(rail.text()).toContain("확인 중"); expect(rail.text()).not.toContain("확인 불가"); expect(rail.text()).not.toContain("미등록");
    expect(wrapper.get('[data-test="capture-summary"]').text()).toContain("촬영 상태 확인 중");
    expect(wrapper.get('[data-test="capture-summary"]').text()).not.toContain("미등록");
    pending.reject(new Error("synthetic offline")); await flushPromises();
    expect(rail.text()).not.toContain("확인 중"); expect(rail.text()).toContain("일부 확인 불가");
    expect(wrapper.get('[data-test="capture-summary"]').text()).toContain("촬영 상태 확인 불가");
    expect(wrapper.get('[data-test="capture-summary"]').text()).not.toContain("미등록");
  });
});
