import { createPinia } from "pinia";
import { mount, flushPromises, type VueWrapper } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FootprintJob, FootprintJobsResponse } from "@outfoot/contracts";
import { signInForTest } from "../../test/session";
import { useSessionStore } from "../../stores/session";
import { ApiError } from "../../services/http";
import { listFootprintJobs, requestFootprintJob } from "../../services/footprintJobs";
import FootprintJobsPanel from "./FootprintJobsPanel.vue";

vi.mock("../../services/footprintJobs", () => ({ listFootprintJobs: vi.fn(), requestFootprintJob: vi.fn() }));
const list = vi.mocked(listFootprintJobs), request = vi.mocked(requestFootprintJob);
const id = "00000000-0000-4000-8000-0000000010a1", other = "00000000-0000-4000-8000-0000000010a2";
const time = "2026-10-14T00:00:00.000Z";
const job = (patch: Partial<FootprintJob> = {}): FootprintJob => ({ id: crypto.randomUUID(), consultationId: id, idempotencyKey: crypto.randomUUID(), inputVersion: 4, inputSnapshotHash: "a".repeat(64), requestedBy: id, createdAt: time, finishedAt: null,
  status: "QUEUED", currentness: "CURRENT", attempt: 0, maxAttempts: 3, runAfter: time, dispatchState: "NOT_SENT", retryOf: null, retryAcknowledgedAt: null,
  provenance: { kind: "MOCK", provider: "MOCK", providerVersion: "mock-v1", fixtureId: "SUCCESS" }, errorCode: null, result: null, events: [], ...patch });
const response = (jobs: FootprintJob[] = [], patch: Partial<FootprintJobsResponse> = {}): FootprintJobsResponse => ({ version: 4, canRequest: true, mockEligible: true, jobs, ...patch });
const deferred = <T,>() => { let resolve!: (v: T) => void; const promise = new Promise<T>(yes => { resolve = yes; }); return { promise, resolve }; };
let wrappers: VueWrapper[] = [];
async function open(pinia = createPinia()) {
  const auth = await signInForTest(pinia);
  const wrapper = mount(FootprintJobsPanel, { props: { consultationId: id, readySides: ["LEFT"] }, global: { plugins: [pinia] } }); wrappers.push(wrapper);
  await flushPromises(); return { wrapper, pinia, auth };
}
const button = (w: VueWrapper, label: string) => w.findAll("button").find(b => b.text() === label)!;
beforeEach(() => { list.mockReset().mockResolvedValue(response()); request.mockReset(); });
afterEach(() => { wrappers.forEach(w => w.unmount()); wrappers = []; vi.useRealTimers(); });

describe("T10A 분석 작업 화면", () => {
  it.each(([[], ["LEFT"], ["RIGHT"], ["LEFT", "RIGHT"]] as ("LEFT" | "RIGHT")[][]).map(sides => ({ sides })))("등록된 좌우 중 한쪽만 있어도 요청할 수 있다 (%j)", async ({ sides }) => {
    const { wrapper } = await open();
    await wrapper.setProps({ readySides: sides });
    expect(button(wrapper, "족문분석").attributes("disabled") === undefined).toBe(sides.length > 0);
    expect(wrapper.text()).not.toContain("작업 이력");
  });
  it("실제 상담의 미구성을 합성 시안이나 성공으로 바꾸지 않는다", async () => {
    list.mockResolvedValue(response([], { mockEligible: false })); const { wrapper } = await open();
    expect(wrapper.text()).toContain("분석기가 연결되어 있지 않습니다");
    await button(wrapper, "족문분석").trigger("click");
    expect(wrapper.text()).toContain("분석을 시작할 수 없습니다");
    expect(request).not.toHaveBeenCalled();
    expect(wrapper.text()).not.toContain("합성 mock 분석");
  });
  it("중복 클릭을 막고 서버 작업 ID를 선택하며 QUEUED를 미구성으로 표시하지 않는다", async () => {
    const pending = deferred<Awaited<ReturnType<typeof requestFootprintJob>>>(); request.mockReturnValue(pending.promise);
    const { wrapper } = await open(); await button(wrapper, "족문분석").trigger("click"); await button(wrapper, "분석 요청 중…").trigger("click");
    expect(request).toHaveBeenCalledOnce(); const queued = job({ idempotencyKey: request.mock.calls[0]![1].idempotencyKey }); pending.resolve({ created: true, job: queued }); await flushPromises();
    expect(wrapper.text()).toContain("실행 대기"); expect(wrapper.text()).toContain("합성 mock 분석"); expect(wrapper.text()).not.toContain("분석 공급자 미구성");
  });
  it("응답 유실 후 재진입하면 동일 키·입력으로만 생성 결과를 확인한다", async () => {
    request.mockRejectedValueOnce(new ApiError(0, "NETWORK_ERROR")); const { wrapper, pinia } = await open();
    await button(wrapper, "족문분석").trigger("click"); await flushPromises(); const first = request.mock.calls[0]![1];
    expect(wrapper.text()).toContain("요청 접수 여부 확인 필요"); wrapper.unmount(); wrappers = [];
    const again = mount(FootprintJobsPanel, { props: { consultationId: id, readySides: ["LEFT"] }, global: { plugins: [pinia] } }); wrappers.push(again); await flushPromises();
    request.mockResolvedValue({ created: false, job: job({ idempotencyKey: first.idempotencyKey }) });
    await button(again, "같은 요청으로 접수 확인").trigger("click"); await flushPromises();
    expect(request.mock.calls[1]![1]).toEqual(first); expect(again.text()).not.toContain("요청 접수 여부 확인 필요");
  });
  it("유실된 요청이 이력에 있으면 재생성 없이 복구한다", async () => {
    request.mockRejectedValueOnce(new ApiError(0, "NETWORK_ERROR")); const { wrapper } = await open();
    await button(wrapper, "족문분석").trigger("click"); await flushPromises();
    list.mockResolvedValue(response([job({ idempotencyKey: request.mock.calls[0]![1].idempotencyKey })]));
    await button(wrapper, "다시 불러오기").trigger("click"); await flushPromises(); expect(request).toHaveBeenCalledOnce(); expect(wrapper.text()).not.toContain("요청 접수 여부 확인 필요");
  });
  it("접수 재확인의 권한 오류로 이전 요청이 없었다고 단정하지 않는다", async () => {
    request.mockRejectedValueOnce(new ApiError(0, "NETWORK_ERROR")).mockRejectedValueOnce(new ApiError(403, "FORBIDDEN"));
    const { wrapper } = await open(); await button(wrapper, "족문분석").trigger("click"); await flushPromises();
    await button(wrapper, "같은 요청으로 접수 확인").trigger("click"); await flushPromises();
    expect(wrapper.text()).toContain("요청 접수 여부 확인 필요"); expect(request.mock.calls[1]![1]).toEqual(request.mock.calls[0]![1]);
  });
  it.each(["FAILED", "OUTCOME_UNKNOWN"] as const)("%s 수동 재시도는 확인 후 새 키와 retryOf를 보낸다", async status => {
    const prior = job({ status, finishedAt: time, attempt: 1, errorCode: status === "FAILED" ? "PROVIDER_FAILED" : "OUTCOME_UNKNOWN", currentness: "STALE" });
    list.mockResolvedValue(response([prior])); request.mockImplementation(async (_id, body) => ({ created: true, job: job({ idempotencyKey: body.idempotencyKey, retryOf: prior.id, retryAcknowledgedAt: time }) }));
    const { wrapper } = await open(); expect(wrapper.text()).toContain("입력이 변경된 이전 분석"); await button(wrapper, "다시 분석").trigger("click");
    expect(request).not.toHaveBeenCalled(); expect(button(wrapper, "확인하고 새 작업 요청").attributes("disabled")).toBeDefined();
    await wrapper.get('input[type="checkbox"]').setValue(true); await button(wrapper, "확인하고 새 작업 요청").trigger("click"); await flushPromises();
    expect(request.mock.calls[0]![1]).toMatchObject({ retryOf: prior.id, acknowledgeDuplicate: true, version: 4 }); expect(request.mock.calls[0]![1].idempotencyKey).not.toBe(prior.idempotencyKey);
    expect(wrapper.text()).toContain("실행 대기");
  });
  it("상담 전환 뒤 이전 상담의 늦은 응답을 버린다", async () => {
    const delayed = deferred<FootprintJobsResponse>(); list.mockReturnValueOnce(delayed.promise); const { wrapper } = await open();
    list.mockResolvedValue(response([], { mockEligible: false })); await wrapper.setProps({ consultationId: other }); await flushPromises();
    delayed.resolve(response([job()])); await flushPromises(); expect(wrapper.text()).toContain("분석 결과 없음"); expect(wrapper.text()).not.toContain("실행 대기");
  });
  it("로그아웃 후 늦은 생성 응답을 버리고 요청 기억을 지운다", async () => {
    const delayed = deferred<Awaited<ReturnType<typeof requestFootprintJob>>>(); request.mockReturnValue(delayed.promise); const { wrapper, pinia, auth } = await open();
    await button(wrapper, "족문분석").trigger("click"); useSessionStore(pinia).expire("ACCOUNT_DISABLED", auth.stored()!.accessToken);
    delayed.resolve({ created: true, job: job() }); await flushPromises(); expect(wrapper.text()).not.toContain("합성 mock 분석"); expect(wrapper.text()).not.toContain("실행 대기");
  });
  it("조회 실패 후 마지막 기록을 최신이라고 표시하거나 새 작업을 만들지 않는다", async () => {
    list.mockResolvedValue(response([job({ status: "FAILED", errorCode: "PROVIDER_FAILED", finishedAt: time })])); const { wrapper } = await open();
    list.mockRejectedValue(new ApiError(0, "NETWORK_ERROR")); wrapper.getComponent(FootprintJobsPanel).vm.refreshInputs(); await flushPromises();
    expect(wrapper.text()).toContain("최신 상태 확인 실패"); expect(button(wrapper, "다시 분석").attributes("disabled")).toBeDefined();
  });
  it("진행 중 상태를 조회해 저장된 mock 성공·좌우 미제공을 표시하고 조회를 멈춘다", async () => {
    vi.useFakeTimers(); const queued = job(); list.mockResolvedValue(response([queued])); const { wrapper } = await open();
    const absent = { status: "NOT_PROVIDED" as const, mediaId: null, quality: null, reason: "NOT_PROVIDED" as const, measurements: null, observations: [] };
    const unmeasured = <T extends "mm" | "mm2">(unit: T) => ({ status: "NOT_MEASURABLE" as const, value: null, unit, method: null, reason: "MOCK_DOES_NOT_MEASURE" as const });
    const done = job({ ...queued, status: "SUCCEEDED", finishedAt: time, attempt: 1, dispatchState: "RESPONSE_STORED", result: {
      schemaVersion: "footprint-result-v1", status: "SUCCEEDED", inputSnapshotHash: queued.inputSnapshotHash, provenance: queued.provenance, analyzedAt: time, error: null,
      feet: { LEFT: { status: "SUCCEEDED", mediaId: other, quality: "USABLE", reason: null, measurements: { footLengthMm: unmeasured("mm"), footWidthMm: unmeasured("mm"), contactAreaMm2: unmeasured("mm2") }, observations: [] }, RIGHT: absent }, screening: { status: "NOT_CONFIGURED", labels: [], criteriaVersion: null },
    } });
    list.mockResolvedValue(response([done])); await vi.advanceTimersByTimeAsync(3000); await flushPromises();
    expect(wrapper.text()).toContain("분석 처리 완료"); expect(wrapper.text()).toContain("합성 mock 분석 · 실제 측정 아님"); expect(wrapper.get("dl").text()).toContain("오른발미제공");
    await vi.advanceTimersByTimeAsync(6000); expect(list).toHaveBeenCalledTimes(2);
  });
  it("조회 응답의 상담 ID가 다르면 결과를 표시하지 않는다", async () => {
    list.mockResolvedValue(response([job({ consultationId: other })])); const { wrapper } = await open();
    expect(wrapper.text()).toContain("최신 상태 확인 실패"); expect(wrapper.text()).not.toContain("실행 대기");
  });
});
