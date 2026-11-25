import { afterEach, describe, expect, it, vi } from "vitest";
import { flushPromises } from "@vue/test-utils";
import type { ConsultationWorkResponse, WorkStepSummary } from "@outfoot/contracts";
import { workFixture } from "../../test/workFixtures";
import { bodyFind } from "../../test/dom";
import { useSessionStore } from "../../stores/session";
import { ApiError } from "../../services/http";
import ContextBar from "./ContextBar.vue";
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
  it.each(["success", "failure"])("정보 줄 재조회 %s 동안 초점을 유지하고 중복 실행을 막는다", async outcome => {
    const { wrapper, api } = await mountWorkspace({ route: "visit" });
    const pending = deferred<ConsultationWorkResponse>(); api.getConsultationWork.mockReturnValueOnce(pending.promise);
    const reload = wrapper.get<HTMLButtonElement>('[data-test="reload-work"]'); reload.element.focus();
    await reload.trigger("click");
    expect(reload.element.disabled).toBe(false); expect(reload.attributes("aria-disabled")).toBe("true");
    expect(document.activeElement).toBe(reload.element);
    await reload.trigger("click"); await reload.trigger("click");
    expect(wrapper.getComponent(ContextBar).emitted("reload")).toHaveLength(1);
    expect(api.getConsultationWork).toHaveBeenCalledTimes(2);
    if (outcome === "success") pending.resolve(workFixture()); else pending.reject(new Error("synthetic offline"));
    await flushPromises();
    expect(reload.attributes("aria-disabled")).toBeUndefined(); expect(reload.element.disabled).toBe(false);
    expect(document.activeElement).toBe(reload.element);
  });
  it("재조회 완료는 사용자가 다른 조작으로 옮긴 초점을 되돌리지 않는다", async () => {
    const { wrapper, api } = await mountWorkspace({ route: "visit" });
    const pending = deferred<ConsultationWorkResponse>(); api.getConsultationWork.mockReturnValueOnce(pending.promise);
    const reload = wrapper.get<HTMLButtonElement>('[data-test="reload-work"]'); reload.element.focus(); await reload.trigger("click");
    const other = wrapper.get<HTMLButtonElement>('[data-test="context-bar"] .badge-button'); other.element.focus();
    pending.resolve(workFixture()); await flushPromises(); expect(document.activeElement).toBe(other.element);
  });
  it("저장 중 정보 줄 재조회는 기존 native disabled 잠금을 유지한다", async () => {
    const { wrapper, api } = await mountWorkspace({ route: "visit" });
    api.saveConsultationVisit.mockReturnValueOnce(new Promise(() => {}));
    await wrapper.get("#visit-V02").setValue("저장 중 합성 입력");
    await button(wrapper, "작성 중으로 저장").trigger("click"); await flushPromises();
    const reload = wrapper.get<HTMLButtonElement>('[data-test="reload-work"]');
    expect(reload.element.disabled).toBe(true); await reload.trigger("click");
    expect(wrapper.getComponent(ContextBar).emitted("reload")).toBeUndefined();
  });
  it.each([false, true])("재조회 진행·성공을 status에서 알리며 dirty=%s 입력 상태를 구분한다", async dirty => {
    const { wrapper, api } = await mountWorkspace({ route: "visit" });
    if (dirty) await wrapper.get("#visit-V02").setValue("유지할 합성 입력");
    const pending = deferred<ConsultationWorkResponse>(); api.getConsultationWork.mockReturnValueOnce(pending.promise);
    await wrapper.get('[data-test="reload-work"]').trigger("click");
    const status = wrapper.get('[data-test="context-bar"] [role="status"]');
    expect(status.text()).toContain("현재 저장값을 불러오는 중입니다");
    pending.resolve(workFixture()); await flushPromises();
    expect(status.text()).toContain("현재 저장값을 불러왔습니다");
    expect(status.text()).toContain(dirty ? "저장하지 않은 변경 있음" : "화면 입력과 저장 기준이 같습니다");
    expect((wrapper.get("#visit-V02").element as HTMLTextAreaElement).value).toBe(dirty ? "유지할 합성 입력" : "");
    expect(api.saveConsultationVisit).not.toHaveBeenCalled();
  });
  it("재조회 실패 status는 성공으로 알리지 않는다", async () => {
    const { wrapper, api } = await mountWorkspace({ route: "visit" });
    api.getConsultationWork.mockRejectedValueOnce(new Error("synthetic offline"));
    await wrapper.get('[data-test="reload-work"]').trigger("click"); await flushPromises();
    const status = wrapper.get('[data-test="context-bar"] [role="status"]');
    expect(status.text()).toContain("현재 저장값을 불러오지 못했습니다");
    expect(status.text()).not.toContain("현재 저장값을 불러왔습니다");
  });
  it.each([
    { selector: '[data-test="stale-work"] button', outcome: "success" },
    { selector: '[data-test="stale-work"] button', outcome: "failure" },
    { selector: '[data-test="work-action-bar"] .secondary-button', outcome: "success" },
    { selector: '[data-test="work-action-bar"] .secondary-button', outcome: "failure" },
  ])("$selector 재조회 $outcome는 요청을 중복하지 않고 남은 버튼 또는 안정된 상태에 초점을 둔다", async ({ selector, outcome }) => {
    const { wrapper, api } = await mountWorkspace({ route: "visit" });
    api.getConsultationWork.mockRejectedValueOnce(new Error("synthetic offline")); await wrapper.get('[data-test="reload-work"]').trigger("click"); await flushPromises();
    const pending = deferred<ConsultationWorkResponse>(); api.getConsultationWork.mockReturnValueOnce(pending.promise);
    const retry = wrapper.get<HTMLButtonElement>(selector); retry.element.focus(); await retry.trigger("click");
    expect(retry.element.disabled).toBe(false); expect(retry.attributes("aria-disabled")).toBe("true");
    await retry.trigger("click"); expect(api.getConsultationWork).toHaveBeenCalledTimes(3);
    if (outcome === "success") pending.resolve(workFixture()); else pending.reject(new Error("synthetic offline"));
    await flushPromises();
    if (outcome === "success") {
      expect(retry.element.isConnected).toBe(false);
      expect(document.activeElement).toBe(wrapper.get('[data-test="context-bar"] [role="status"]').element);
    } else expect(document.activeElement).toBe(retry.element);
  });
  it.each(['[data-test="stale-work"] button', '[data-test="work-action-bar"] .secondary-button'])("%s 재조회 뒤 다른 곳으로 이동한 초점을 빼앗지 않는다", async selector => {
    const { wrapper, api } = await mountWorkspace({ route: "visit" });
    api.getConsultationWork.mockRejectedValueOnce(new Error("synthetic offline")); await wrapper.get('[data-test="reload-work"]').trigger("click"); await flushPromises();
    const pending = deferred<ConsultationWorkResponse>(); api.getConsultationWork.mockReturnValueOnce(pending.promise);
    const retry = wrapper.get<HTMLButtonElement>(selector); retry.element.focus(); await retry.trigger("click");
    const other = wrapper.get<HTMLButtonElement>('[data-test="context-bar"] .badge-button'); other.element.focus();
    pending.resolve(workFixture()); await flushPromises(); expect(document.activeElement).toBe(other.element);
  });
  it("대기 재조회 중 경로를 바꾸면 늦게 끝나도 이전 상태로 초점을 옮기지 않는다", async () => {
    const { wrapper, api, router } = await mountWorkspace({ route: "visit" });
    api.getConsultationWork.mockRejectedValueOnce(new Error("synthetic offline")); await wrapper.get('[data-test="reload-work"]').trigger("click"); await flushPromises();
    const pending = deferred<ConsultationWorkResponse>(); api.getConsultationWork.mockReturnValueOnce(pending.promise);
    const retry = wrapper.get<HTMLButtonElement>('[data-test="stale-work"] button'); retry.element.focus(); await retry.trigger("click");
    await router.push("/error"); await flushPromises();
    const target = wrapper.get<HTMLElement>("h1").element; target.tabIndex = -1; target.focus();
    pending.resolve(workFixture()); await flushPromises(); expect(document.activeElement).toBe(target);
  });
  it.each(["success", "failure"])("충돌 뒤 재조회 %s는 기존 입력·편집 기준과 남는 버튼 초점을 유지한다", async outcome => {
    const { wrapper, api } = await mountWorkspace({ route: "visit" });
    await wrapper.get("#visit-V02").setValue("충돌한 합성 입력");
    api.saveConsultationVisit.mockRejectedValueOnce(new ApiError(409, "VERSION_CONFLICT"));
    await button(wrapper, "작성 중으로 저장").trigger("click"); await flushPromises();
    const pending = deferred<ConsultationWorkResponse>(); api.getConsultationWork.mockReturnValueOnce(pending.promise);
    const retry = wrapper.get<HTMLButtonElement>('[data-test="work-action-bar"] .secondary-button'); retry.element.focus(); await retry.trigger("click");
    expect(retry.element.disabled).toBe(false); expect(retry.attributes("aria-disabled")).toBe("true");
    await retry.trigger("click"); expect(api.getConsultationWork).toHaveBeenCalledTimes(2);
    if (outcome === "success") pending.resolve(workFixture()); else pending.reject(new Error("synthetic offline"));
    await flushPromises(); expect(document.activeElement).toBe(retry.element);
    expect(wrapper.get<HTMLTextAreaElement>("#visit-V02").element.value).toBe("충돌한 합성 입력");
    expect(wrapper.text()).toContain("다른 저장 내용과 충돌했습니다"); expect(api.saveConsultationVisit).toHaveBeenCalledOnce();
  });
  it("대기 중 다른 조작에 갔다가 BODY로 초점을 풀어도 재조회가 다시 빼앗지 않는다", async () => {
    const { wrapper, api } = await mountWorkspace({ route: "visit" });
    api.getConsultationWork.mockRejectedValueOnce(new Error("synthetic offline")); await wrapper.get('[data-test="reload-work"]').trigger("click"); await flushPromises();
    const pending = deferred<ConsultationWorkResponse>(); api.getConsultationWork.mockReturnValueOnce(pending.promise);
    const retry = wrapper.get<HTMLButtonElement>('[data-test="stale-work"] button'); retry.element.focus(); await retry.trigger("click");
    const other = wrapper.get<HTMLButtonElement>('[data-test="context-bar"] .badge-button'); other.element.focus(); other.element.blur();
    pending.resolve(workFixture()); await flushPromises(); expect(document.activeElement).toBe(document.body);
  });
  it("백그라운드 공통 정보 갱신은 사용자가 재조회한 것처럼 알리지 않는다", async () => {
    const { wrapper, api } = await mountWorkspace({ route: "result" });
    const pending = deferred<ConsultationWorkResponse>(); api.getConsultationWork.mockReturnValueOnce(pending.promise);
    wrapper.getComponent(FinalReportsPanel).vm.$emit("changed"); await flushPromises();
    const status = wrapper.get('[data-test="context-bar"] [role="status"]'); expect(status.text()).toBe("");
    pending.resolve(workFixture()); await flushPromises(); expect(status.text()).toBe("");
  });
  it.each(["success", "failure"])("방문 외 명시 재조회 %s는 공통 상담 정보 문구만 쓰며 빈 구분자를 남기지 않는다", async outcome => {
    const { wrapper, api } = await mountWorkspace({ route: "result" });
    api.getConsultationWork.mockRejectedValueOnce(new Error("synthetic offline")); wrapper.getComponent(FinalReportsPanel).vm.$emit("changed"); await flushPromises();
    const pending = deferred<ConsultationWorkResponse>(); api.getConsultationWork.mockReturnValueOnce(pending.promise);
    await wrapper.get('[data-test="stale-work"] button').trigger("click");
    const status = wrapper.get('[data-test="context-bar"] [role="status"]'); expect(status.text()).toBe("공통 상담 정보를 불러오는 중입니다");
    if (outcome === "success") pending.resolve(workFixture()); else pending.reject(new Error("synthetic offline"));
    await flushPromises(); expect(status.text()).toBe(outcome === "success" ? "공통 상담 정보를 불러왔습니다" : "공통 상담 정보를 불러오지 못했습니다");
  });
  it.each(["blank", "return"])("재조회 중 %s 조작은 가장 최근의 초점 의도를 따른다", async intent => {
    const { wrapper, api } = await mountWorkspace({ route: "visit" });
    api.getConsultationWork.mockRejectedValueOnce(new Error("synthetic offline")); await wrapper.get('[data-test="reload-work"]').trigger("click"); await flushPromises();
    const pending = deferred<ConsultationWorkResponse>(); api.getConsultationWork.mockReturnValueOnce(pending.promise);
    const retry = wrapper.get<HTMLButtonElement>('[data-test="stale-work"] button'); retry.element.focus(); await retry.trigger("click");
    if (intent === "blank") { document.body.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true })); retry.element.blur(); }
    else { wrapper.get<HTMLButtonElement>('[data-test="context-bar"] .badge-button').element.focus(); retry.element.focus(); }
    pending.resolve(workFixture()); await flushPromises();
    expect(document.activeElement).toBe(intent === "blank" ? document.body : wrapper.get('[data-test="context-bar"] [role="status"]').element);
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
    await retry.trigger("click"); expect(retry.attributes("aria-disabled")).toBe("true");
    await retry.trigger("click"); expect(api.getConsultationWork).toHaveBeenCalledTimes(3);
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
