import { createPinia } from "pinia";
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { aiJobsResponseSchema, footprintJobsResponseSchema, type AiJob, type FootprintJob } from "@outfoot/contracts";
import { signInForTest } from "../../test/session";
import { analysisJob } from "../../test/analysisJobs";
import { workId } from "../../test/workFixtures";
import { ApiError } from "../../services/http";
import { listAiJobs, requestAiJob } from "../../services/aiJobs";
import { listFootprintJobs, requestFootprintJob } from "../../services/footprintJobs";
import AiJobsPanel from "./AiJobsPanel.vue";
import FootprintJobsPanel from "./FootprintJobsPanel.vue";

vi.mock("../../services/aiJobs", () => ({ listAiJobs: vi.fn(), requestAiJob: vi.fn() }));
vi.mock("../../services/footprintJobs", () => ({ listFootprintJobs: vi.fn(), requestFootprintJob: vi.fn() }));
const wrappers: VueWrapper[] = [];
beforeEach(() => vi.resetAllMocks());
afterEach(() => { wrappers.splice(0).forEach(w => w.unmount()); vi.useRealTimers(); });
const button = (w: VueWrapper, text: string) => w.findAll("button").find(b => b.text() === text);
const outsideTech = (w: VueWrapper) => { const el = w.element.cloneNode(true) as HTMLElement; el.querySelectorAll("details[data-tech]").forEach(d => d.remove()); return el.textContent; };

describe.each(["ai", "footprint"] as const)("Task14 %s 분석 표시와 기존 요청", kind => {
  const list = kind === "ai" ? vi.mocked(listAiJobs) : vi.mocked(listFootprintJobs);
  const request = kind === "ai" ? vi.mocked(requestAiJob) : vi.mocked(requestFootprintJob);
  const label = kind === "ai" ? "AI 검토 초안 요청" : "족문분석";
  const retryLabel = kind === "ai" ? "수동 재시도" : "다시 분석";
  function data(jobs: (AiJob | FootprintJob)[] = [], patch = {}) {
    const value = { version: 4, canRequest: true, mockEligible: true, jobs, ...patch };
    if (kind === "ai") vi.mocked(listAiJobs).mockResolvedValue(aiJobsResponseSchema.parse(value));
    else vi.mocked(listFootprintJobs).mockResolvedValue(footprintJobsResponseSchema.parse(value));
  }
  async function open() {
    const pinia = createPinia(); await signInForTest(pinia);
    const global = { plugins: [pinia] };
    const w = kind === "ai" ? mount(AiJobsPanel, { props: { consultationId: workId }, global })
      : mount(FootprintJobsPanel, { props: { consultationId: workId, readySides: ["RIGHT"] }, global });
    wrappers.push(w); await flushPromises(); return w;
  }
  async function refresh(w: VueWrapper) {
    if (kind === "footprint") w.getComponent(FootprintJobsPanel).vm.refreshInputs();
    else await button(w, "작업 새로고침")!.trigger("click");
    await flushPromises();
  }
  it("요청 이름을 구분하고 아직 요청하지 않는다", async () => {
    data(); const w = await open(); expect(button(w, label)?.exists()).toBe(true); expect(request).not.toHaveBeenCalled();
  });
  it("공급자가 없을 때 허용된 동작만 제공한다", async () => {
    data([], { mockEligible: false }); request.mockRejectedValue(new ApiError(409, "VERSION_CONFLICT")); const w = await open();
    if (kind === "footprint") {
      await button(w, label)!.trigger("click");
      expect(w.text()).toContain("분석을 시작할 수 없습니다");
      expect(request).not.toHaveBeenCalled();
      return;
    }
    expect(w.text()).toContain("현재 분석을 사용할 수 없습니다");
    expect(w.find(".primary-button").exists()).toBe(false);
    expect(button(w, "미구성 기록 남기기")?.classes()).toContain("secondary-button");
    await button(w, "미구성 기록 남기기")!.trigger("click"); await flushPromises();
    expect(request).toHaveBeenCalledOnce(); expect(request.mock.calls[0]![1]).toMatchObject({ version: 4, retryOf: null, acknowledgeDuplicate: false });
    if (kind === "ai") expect(request.mock.calls[0]![1]).toHaveProperty("mode", "SUMMARY_ONLY");
  });
  it.each([401, 403, 404, 503])("%s 조회 실패를 공급자 미구성으로 표시하지 않는다", async status => {
    list.mockRejectedValue(new ApiError(status, "FORBIDDEN")); const w = await open();
    expect(w.text()).toContain("최신 상태 확인 실패"); expect(w.text()).not.toContain("현재 분석을 사용할 수 없습니다");
    expect(button(w, "미구성 기록 남기기")).toBeUndefined(); expect(request).not.toHaveBeenCalled();
  });
  it("성공 응답 뒤 조회 실패도 미구성 안내를 해제한다", async () => {
    data([], { mockEligible: false }); const w = await open();
    list.mockRejectedValue(new ApiError(503, "INTERNAL_ERROR")); await refresh(w);
    expect(w.text()).not.toContain("현재 분석을 사용할 수 없습니다"); expect(w.text()).not.toContain("분석 공급자 미구성");
    expect(button(w, label)?.attributes("disabled")).toBeDefined();
  });
  it("화면에 맞는 이력을 보여주고 올바른 작업을 재시도한다", async () => {
    const jobs = Array.from({ length: 7 }, (_, n) => analysisJob(kind, "FAILED", { inputVersion: n + 1 }));
    const before = JSON.stringify(jobs); data(jobs); const w = await open();
    if (kind === "footprint") {
      expect(w.find("ol.job-history").exists()).toBe(false);
      await button(w, retryLabel)!.trigger("click");
      await w.get('input[type="checkbox"]').setValue(true);
      request.mockRejectedValueOnce(new ApiError(503, "INTERNAL_ERROR"));
      await button(w, "확인하고 새 작업 요청")!.trigger("click"); await flushPromises();
      expect(request.mock.calls[0]![1]).toMatchObject({ version: 4, retryOf: jobs[0]!.id, acknowledgeDuplicate: true });
      return;
    }
    expect(w.findAll("ol.job-history > li")).toHaveLength(5);
    expect(w.find('select, [role="combobox"]').exists()).toBe(false);
    const older = w.find('details[data-test="older-jobs"]'); expect(older.exists()).toBe(true);
    expect(older.get("summary").text()).toBe("이전 실행 2"); expect(older.element.hasAttribute("open")).toBe(false);
    await older.get(`[data-job-id="${jobs[6]!.id}"]`).trigger("click");
    expect(w.get(`[data-job-id="${jobs[6]!.id}"]`).attributes("aria-current")).toBe("true");
    expect(w.get('details[data-tech]').text()).toContain("입력 버전 7");
    await refresh(w);
    expect(w.get(`[data-job-id="${jobs[6]!.id}"]`).attributes("aria-current")).toBe("true");
    expect(JSON.stringify(jobs)).toBe(before); expect(request).not.toHaveBeenCalled();
    await button(w, retryLabel)!.trigger("click"); await w.get('input[type="checkbox"]').setValue(true);
    request.mockRejectedValueOnce(new ApiError(503, "INTERNAL_ERROR"));
    await button(w, "확인하고 새 작업 요청")!.trigger("click"); await flushPromises();
    expect(request.mock.calls[0]![1]).toMatchObject({ version: 4, retryOf: jobs[6]!.id, acknowledgeDuplicate: true });
    expect(request.mock.calls[0]![1].idempotencyKey).not.toBe(jobs[6]!.idempotencyKey);
    expect(JSON.stringify(jobs)).toBe(before);
  });
  it("이전 실행 안의 진행 작업도 새 요청을 막고 주기 조회를 유지한다", async () => {
    vi.useFakeTimers(); data([...Array.from({ length: 5 }, () => analysisJob(kind, "SUCCEEDED")), analysisJob(kind, "RUNNING")]); const w = await open();
    expect(button(w, label)?.attributes("disabled")).toBeDefined(); await vi.advanceTimersByTimeAsync(3000); await flushPromises();
    expect(list).toHaveBeenCalledTimes(2); w.unmount(); wrappers.splice(wrappers.indexOf(w), 1); await vi.advanceTimersByTimeAsync(9000);
    expect(list).toHaveBeenCalledTimes(2); expect(vi.getTimerCount()).toBe(0);
  });
  it("주기 조회 실패는 자동 중첩을 멈추고 명시적 재조회 후 한 주기로 재개한다", async () => {
    vi.useFakeTimers(); data([analysisJob(kind, "RUNNING")]); const w = await open();
    list.mockRejectedValueOnce(new ApiError(503, "INTERNAL_ERROR"));
    await vi.advanceTimersByTimeAsync(3000); await flushPromises();
    expect(w.text()).toContain("최신 상태 확인 실패"); expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(9000); expect(list).toHaveBeenCalledTimes(2);
    await refresh(w);
    expect(list).toHaveBeenCalledTimes(3); expect(vi.getTimerCount()).toBe(1);
    await vi.advanceTimersByTimeAsync(3000); await flushPromises();
    expect(list).toHaveBeenCalledTimes(4); expect(vi.getTimerCount()).toBe(1); expect(request).not.toHaveBeenCalled();
  });
  it("수동 재시도 확인 중 대표 버튼은 확인 행동 하나다", async () => {
    data([analysisJob(kind)]); const w = await open(); await button(w, retryLabel)!.trigger("click");
    expect(w.findAll(".primary-button").map(b => b.text())).toEqual(["확인하고 새 작업 요청"]);
    expect(request).not.toHaveBeenCalled();
  });
  it("서버 요청 권한이 없으면 미구성 기록과 수동 재시도도 잠근다", async () => {
    data([analysisJob(kind)], { canRequest: false, mockEligible: false }); const w = await open();
    if (kind === "ai") expect(button(w, "미구성 기록 남기기")!.attributes("disabled")).toBeDefined();
    else expect(button(w, "미구성 기록 남기기")).toBeUndefined();
    expect(button(w, retryLabel)!.attributes("disabled")).toBeDefined(); expect(request).not.toHaveBeenCalled();
  });
  it("재조회로 버전이 바뀌어도 유실 요청의 키·버전을 고정하고 403/5xx 후 대기를 보존한다", async () => {
    data(); request.mockRejectedValueOnce(new ApiError(0, "NETWORK_ERROR")); const w = await open();
    await button(w, label)!.trigger("click"); await flushPromises(); const first = request.mock.calls[0]![1];
    data([], { version: 9 }); await refresh(w);
    for (const status of [403, 503]) {
      request.mockRejectedValueOnce(new ApiError(status, "FORBIDDEN"));
      await button(w, "같은 요청으로 접수 확인")!.trigger("click"); await flushPromises();
      expect(request.mock.calls.at(-1)![1]).toEqual(first); expect(w.text()).toContain("요청 접수 여부 확인 필요");
    }
    expect(request).toHaveBeenCalledTimes(3); expect(first.version).toBe(4);
    request.mockRejectedValueOnce(new ApiError(409, "REQUEST_KEY_REUSED"));
    await button(w, "같은 요청으로 접수 확인")!.trigger("click"); await flushPromises();
    expect(request.mock.calls[3]![1]).toEqual(first); expect(w.text()).not.toContain("요청 접수 여부 확인 필요");
  });
  it("기술 메타데이터만 접고 합성·오래됨·실패 원인은 남긴다", async () => {
    data([analysisJob(kind, "FAILED", { currentness: "STALE" })]); const w = await open();
    expect(outsideTech(w)).toContain("합성 mock");
    expect(outsideTech(w)).toContain(kind === "ai" ? "입력 변경됨 · 확정에 사용 불가" : "오래된 입력");
    expect(outsideTech(w)).toContain("분석을 완료하지 못했습니다");
    expect(outsideTech(w)).not.toContain("입력 버전"); expect(outsideTech(w)).not.toContain("PROVIDER_FAILED");
    if (kind === "footprint") {
      expect(w.find('details[data-tech]').exists()).toBe(false);
      return;
    }
    expect(w.find('details[data-tech]').exists()).toBe(true); expect(w.get('details[data-tech]').element.hasAttribute("open")).toBe(false);
    expect(w.get('details[data-tech]').text()).toContain("PROVIDER_FAILED");
  });
  it("조회 실패 뒤 성공 이력은 현재 입력과 일치를 주장하지 않는다", async () => {
    data([analysisJob(kind, "SUCCEEDED")]); const w = await open();
    expect(w.text()).toContain(kind === "ai" ? "현재 입력과 일치" : "분석 처리 완료"); list.mockRejectedValue(new ApiError(0, "NETWORK_ERROR"));
    await refresh(w);
    expect(outsideTech(w)).not.toContain("현재 입력과 일치"); expect(outsideTech(w)).toContain(kind === "ai" ? "최신 여부 확인 필요" : "최신 입력과 비교하기 전");
  });
});
