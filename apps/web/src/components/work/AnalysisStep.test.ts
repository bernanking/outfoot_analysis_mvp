import { expect, it } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import { computed, defineComponent, h, provide, ref } from "vue";
import { createPinia } from "pinia";
import { createMemoryHistory, createRouter } from "vue-router";
import { mountWorkspace, button, savedWork, deferred, api } from "../workspace/workspaceTest";
import { ApiError } from "../../services/http";
import { workStepSummarySchema, type WorkStepSummary } from "@outfoot/contracts";
import { signInForTest } from "../../test/session";
import { workId } from "../../test/workFixtures";
import { useConsultationWork, type ConsultationWorkController } from "../workspace/useConsultationWork";
import { workspaceKey, visitEditorKey } from "../workspace/context";
import AnalysisStep from "./AnalysisStep.vue";

it("실제 분석 경로는 요청 전 확인→발도장→AI이며 저장값과 단계 링크를 쓴다", async () => {
  const { wrapper, api, consultationId } = await mountWorkspace({ route: "analysis" });
  expect(wrapper.findAll('[data-test="step-body"] h2').map(h => h.text())).toEqual(["요청 전 확인", "발도장 분석", "AI 검토 초안"]);
  const preflight = wrapper.find('[data-test="analysis-preflight"]'); expect(preflight.exists()).toBe(true);
  expect(preflight.text()).toContain("방문 확인 저장 기록 없음"); expect(preflight.text()).toContain("왼쪽 발도장 미제공");
  expect(preflight.find(`a[href="/consultations/${consultationId}/visit"]`).exists()).toBe(true);
  expect(preflight.find(`a[href="/consultations/${consultationId}/media"]`).exists()).toBe(true);
  expect(preflight.text()).toContain("표시 기준이며 요청 가능 여부는 서버가 판단합니다");
  expect(api.getConsultationWork).toHaveBeenCalledTimes(1); expect(api.saveConsultationVisit).not.toHaveBeenCalled();
});
it.each([
  ["FILE", "CAPTURE_UNAVAILABLE", "등록됨", "촬영 불가"],
  ["CAPTURE_UNAVAILABLE", "NOT_PROVIDED", "촬영 불가", "미제공"],
  ["NOT_PROVIDED", "FILE", "미제공", "등록됨"],
] as const)("좌우 %s/%s는 등록·미제공·촬영 불가를 구분하고 요청 허가를 대신하지 않는다", async (left, right, leftText, rightText) => {
  const { wrapper, api, router, consultationId } = await mountWorkspace({ route: "visit" });
  const work = savedWork("합성 저장값"); work.visit!.completionState = "COMPLETE"; work.permissions.canSave = false;
  api.getConsultationWork.mockResolvedValue(work);
  api.getWorkSteps.mockResolvedValue(workStepSummarySchema.parse({ capture: { left, right, photoCount: 0, needsQualityCheck: 1 }, footprint: null, ai: "NONE", result: null }));
  await router.push(`/consultations/${consultationId}/analysis`); await flushPromises();
  const preflight = wrapper.get('[data-test="analysis-preflight"]');
  expect(preflight.text()).toContain("방문 확인 완료"); expect(preflight.text()).toContain(`왼쪽 발도장 ${leftText}`); expect(preflight.text()).toContain(`오른쪽 발도장 ${rightText}`);
  expect(preflight.text()).toContain("품질 확인 필요 1건");
  expect(button(wrapper, "미구성 기록 남기기")!.attributes("disabled")).toBeUndefined();
});
it("요약 조회 중·실패·부분 미확인을 파일 없음과 구분하고 재조회한다", async () => {
  const { wrapper, api, router, consultationId } = await mountWorkspace({ route: "visit" });
  const pending = deferred<WorkStepSummary>(); api.getWorkSteps.mockReturnValueOnce(pending.promise);
  await router.push(`/consultations/${consultationId}/analysis`); await flushPromises();
  const preflight = wrapper.get('[data-test="analysis-preflight"]');
  expect(preflight.text()).toContain("발도장 조회 중"); expect(preflight.text()).not.toContain("미제공");
  pending.reject(new ApiError(503, "INTERNAL_ERROR")); await flushPromises();
  expect(preflight.text()).toContain("발도장 확인 불가"); expect(preflight.text()).not.toContain("조회 중");
  api.getWorkSteps.mockResolvedValue(workStepSummarySchema.parse({ capture: null, footprint: "NONE", ai: "NONE", result: null }));
  await button(wrapper, "단계 상태 다시 확인")!.trigger("click"); await flushPromises();
  expect(preflight.text()).toContain("발도장 확인 불가"); expect(preflight.text()).not.toContain("미제공");
});
it("다른 단계에서 저장된 방문 상태를 쓰고 작성 중을 확인 완료로 만들지 않는다", async () => {
  const { wrapper, api, router, consultationId } = await mountWorkspace({ route: "visit" });
  const work = savedWork("합성 저장된 내용"); api.getConsultationWork.mockResolvedValue(work);
  await router.push(`/consultations/${consultationId}/analysis`); await flushPromises();
  expect(wrapper.find('[data-test="analysis-preflight"]').exists()).toBe(true);
  expect(wrapper.get('[data-test="analysis-preflight"]').text()).toContain("방문 확인 작성 중");
  expect(button(wrapper, "미구성 기록 남기기")?.attributes("disabled")).toBeUndefined();
  expect(api.saveConsultationVisit).not.toHaveBeenCalled();
});
it("실제 편집기 draft를 완료로 바꿔도 요청 전 확인은 저장된 DRAFT를 표시한다", async () => {
  const pinia = createPinia(); await signInForTest(pinia);
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/:pathMatch(.*)*", component: { render: () => null } }] });
  await router.push(`/consultations/${workId}/analysis`); await router.isReady();
  const saved = savedWork("합성 저장값"); const before = JSON.stringify(saved);
  api.getConsultationWork.mockReset().mockResolvedValue(saved); api.saveConsultationVisit.mockReset();
  let editor!: ConsultationWorkController;
  const host = defineComponent({ setup() {
    editor = useConsultationWork(workId);
    provide(visitEditorKey, editor);
    provide(workspaceKey, { work: editor.work, steps: ref(null), stepsLoading: ref(false), definitionSupported: computed(() => true), reloadSteps: async () => {}, refreshWork: () => {} });
    return () => h(AnalysisStep, { consultationId: workId });
  } });
  const wrapper = mount(host, { global: { plugins: [pinia, router] } });
  try {
    await flushPromises(); editor.draft.value!.completionState = "COMPLETE"; editor.draft.value!.fields.V02 = "합성 미저장 값";
    await flushPromises();
    const preflight = wrapper.get('[data-test="analysis-preflight"]');
    expect(editor.dirty.value).toBe(true); expect(preflight.text()).toContain("방문 확인 작성 중");
    expect(preflight.get("li").text()).not.toContain("방문 확인 완료"); expect(preflight.text()).not.toContain("합성 미저장 값");
    expect(JSON.stringify(saved)).toBe(before); expect(api.saveConsultationVisit).not.toHaveBeenCalled();
    expect(api.getConsultationWork).toHaveBeenCalledTimes(1);
    api.getConsultationWork.mockRejectedValueOnce(new ApiError(503, "INTERNAL_ERROR"));
    await editor.load(); await flushPromises();
    expect(preflight.text()).toContain("방문 확인 최신 여부 확인 필요");
    expect(editor.draft.value!.completionState).toBe("COMPLETE"); expect(api.saveConsultationVisit).not.toHaveBeenCalled();
  } finally { wrapper.unmount(); }
});
