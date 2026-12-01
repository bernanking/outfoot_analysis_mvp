import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { flushPromises } from "@vue/test-utils";
import { aiJobSchema, type CareAnalysisView } from "@outfoot/contracts";
import { analysisJob } from "../../test/analysisJobs";
import { ApiError } from "../../services/http";
import { workId, workTime } from "../../test/workFixtures";
import { button, deferred, mountWorkspace } from "../workspace/workspaceTest";
import { listAiJobs } from "../../services/aiJobs";

const { request } = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("../../services/http", async original => {
  const http = await original<typeof import("../../services/http")>();
  return { ...http, requestData: (...args: Parameters<typeof http.requestData>) => args[0].includes("/care-analysis") ? request(...args) : http.requestData(...args) };
});

const path = `/consultations/${workId}/care-analysis`;
const base: CareAnalysisView = { consultationId: workId, patientName: "합성 고객", sequence: 2, canEdit: true, available: true, ready: true, run: null };
const run: NonNullable<CareAnalysisView["run"]> = {
  id: "00470c72-adf6-4c1a-93ca-9bcbe307e910", status: "SUCCEEDED", current: true,
  result: { summary: "합성 상담 요약", procedure: ["합성 시술 방향"], care: ["합성 관리 방향"], cautions: ["합성 주의사항"] },
  opinion: "", saveVersion: 0, savedAt: null, createdAt: workTime, model: "example-model",
};
const generated = { ...base, run };
const saved = { ...base, run: { ...run, opinion: "저장된 합성 의견", savedAt: workTime, saveVersion: 1 } };
const open = () => mountWorkspace({ route: "analysis" });
const output = () => document.body.querySelector(".care-print-document");

beforeEach(() => { request.mockReset().mockResolvedValue(base); });
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

it("분석 한 번으로 네 항목을 표시하고 의견 저장 후 확인한 개정만 PDF로 출력한다", async () => {
  const print = vi.spyOn(window, "print").mockImplementation(() => {});
  const { wrapper } = await open();
  expect(request).toHaveBeenCalledWith(path, expect.anything());
  expect(wrapper.find('[data-test="analysis-preflight"]').exists()).toBe(false);
  expect(wrapper.find('a[href$="/result"]').exists()).toBe(false);
  expect(wrapper.text()).not.toContain("미구성 기록 남기기");
  const pending = deferred<CareAnalysisView>();
  request.mockReturnValueOnce(pending.promise);
  const analyze = button(wrapper, "AI 종합분석");
  await analyze.trigger("click"); await analyze.trigger("click");
  const posts = request.mock.calls.filter(call => call[2]?.method === "POST");
  expect(posts).toHaveLength(1);
  expect(posts[0]).toEqual([path, expect.anything(), { method: "POST", body: { requestKey: expect.stringMatching(/^[a-f0-9-]{36}$/), previousRunId: null } }]);
  pending.resolve(generated); await flushPromises();
  expect(wrapper.findAll(".care-result h3").map(heading => heading.text())).toEqual(["상담 요약", "시술 방향", "관리 방향", "주의사항"]);
  expect(button(wrapper, "PDF 출력").attributes("disabled")).toBeDefined();
  await wrapper.get("textarea").setValue("저장된 합성 의견");
  expect(button(wrapper, "재분석").attributes("disabled")).toBeDefined();
  request.mockResolvedValueOnce(saved);
  await button(wrapper, "저장").trigger("click"); await flushPromises();
  expect(request).toHaveBeenCalledWith(`${path}/opinion`, expect.anything(), { method: "PUT", body: { runId: run.id, saveVersion: 0, opinion: "저장된 합성 의견" } });
  request.mockResolvedValueOnce(saved);
  await button(wrapper, "PDF 출력").trigger("click"); await flushPromises();
  expect(print).toHaveBeenCalledTimes(1);
  expect(output()?.textContent).toContain("저장된 합성 의견");
  for (const part of ["합성 고객", "합성 상담 요약", "합성 시술 방향", "합성 관리 방향", "합성 주의사항"]) expect(output()?.textContent).toContain(part);
  expect(output()?.querySelector("button,textarea,nav")).toBeNull();
  window.dispatchEvent(new Event("afterprint")); await flushPromises(); expect(output()).toBeNull();
  await wrapper.get("textarea").setValue("새 합성 의견");
  expect(button(wrapper, "PDF 출력").attributes("disabled")).toBeDefined();
});

it("재분석 중 이전 저장본 출력을 차단하고 새 실행의 의견은 다시 저장한다", async () => {
  request.mockResolvedValueOnce(saved);
  const { wrapper } = await open();
  const pending = deferred<CareAnalysisView>(); request.mockReturnValueOnce(pending.promise);
  await button(wrapper, "재분석").trigger("click");
  expect(request).toHaveBeenCalledWith(path, expect.anything(), { method: "POST", body: { requestKey: expect.any(String), previousRunId: run.id } });
  expect(button(wrapper, "PDF 출력").attributes("disabled")).toBeDefined();
  pending.resolve({ ...generated, run: { ...run, id: "83a7dc4d-4958-425c-a595-a6845e94d878" } }); await flushPromises();
  expect(wrapper.get("textarea").element.value).toBe("");
  expect(button(wrapper, "PDF 출력").attributes("disabled")).toBeDefined();
});
it("다른 곳에서 의견이 바뀐 경우 새 개정은 자동으로 출력하지 않는다", async () => {
  const print = vi.spyOn(window, "print").mockImplementation(() => {});
  request.mockResolvedValueOnce(saved);
  const { wrapper } = await open();
  request.mockResolvedValueOnce({ ...saved, run: { ...saved.run, opinion: "다른 직원의 의견", saveVersion: 2 } });
  await button(wrapper, "PDF 출력").trigger("click"); await flushPromises();
  expect(print).not.toHaveBeenCalled(); expect(output()).toBeNull();
  expect(wrapper.get("textarea").element.value).toBe("다른 직원의 의견");
  expect(wrapper.text()).toContain("다시 출력");
});
it("충돌한 내 입력을 보존하며 확인한 저장본 기준으로만 다시 편집한다", async () => {
  request.mockResolvedValueOnce(saved);
  const { wrapper } = await open();
  await wrapper.get("textarea").setValue("내 합성 수정");
  request.mockRejectedValueOnce(new ApiError(409, "VERSION_CONFLICT")).mockResolvedValueOnce({ ...saved, run: { ...saved.run, opinion: "다른 합성 수정", saveVersion: 2 } });
  await button(wrapper, "저장").trigger("click"); await flushPromises();
  expect(wrapper.text()).toContain("내 합성 수정"); expect(wrapper.get("textarea").element.value).toBe("다른 합성 수정");
  expect(button(wrapper, "PDF 출력").attributes("disabled")).toBeDefined();
  await button(wrapper, "내 의견 다시 편집").trigger("click");
  expect(wrapper.get("textarea").element.value).toBe("내 합성 수정");
  request.mockResolvedValueOnce({ ...saved, run: { ...saved.run, opinion: "내 합성 수정", saveVersion: 3 } });
  await button(wrapper, "저장").trigger("click"); await flushPromises();
  expect(request).toHaveBeenLastCalledWith(`${path}/opinion`, expect.anything(), { method: "PUT", body: { runId: run.id, saveVersion: 2, opinion: "내 합성 수정" } });
});
it("실행 중 화면 재진입 시 서버 이력을 조회해 완료 결과를 복구한다", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  request.mockResolvedValueOnce({ ...base, run: { ...run, status: "RUNNING", result: null } }).mockResolvedValueOnce(generated);
  const { wrapper } = await open();
  expect(wrapper.text()).toContain("분석 중");
  await vi.advanceTimersByTimeAsync(3000); await flushPromises();
  expect(wrapper.text()).toContain("합성 상담 요약");
  expect(request.mock.calls.some(call => call[2]?.method === "POST")).toBe(false);
});
it.each([
  [{ ...base, ready: false }, "방문상담 기록을 저장해 주세요"],
  [{ ...base, canEdit: false }, "조회 전용"],
])("실행 조건을 서버 상태로 안내하고 실행을 차단한다", async (view, hint) => {
  request.mockResolvedValueOnce(view);
  const { wrapper } = await open();
  expect(wrapper.text()).toContain(hint);
  expect(button(wrapper, "AI 종합분석").attributes("disabled")).toBeDefined();
});
it.each([true, false])("연결 미설정 시 연결 안내 없이 분석 버튼을 비활성화한다 (편집 권한 %s)", async canEdit => {
  request.mockResolvedValueOnce({ ...base, available: false, canEdit });
  const { wrapper } = await open();
  expect(wrapper.text()).not.toContain("AI 종합분석 연결을 확인해 주세요");
  expect(button(wrapper, "AI 종합분석").attributes("disabled")).toBeDefined();
});
it("상담 자료가 바뀐 저장본은 읽을 수 있지만 저장·출력은 막는다", async () => {
  request.mockResolvedValueOnce({ ...saved, run: { ...saved.run, current: false } });
  const { wrapper } = await open();
  expect(wrapper.text()).toContain("상담 자료가 변경되었습니다");
  expect(wrapper.get("textarea").attributes("disabled")).toBeDefined();
  expect(button(wrapper, "PDF 출력").attributes("disabled")).toBeDefined();
  expect(button(wrapper, "재분석").attributes("disabled")).toBeUndefined();
});
it("저장하려는 동안 같은 실행의 입력이 오래되면 내 의견을 확인한 뒤 재분석할 수 있다", async () => {
  request.mockResolvedValueOnce(saved);
  const { wrapper } = await open();
  await wrapper.get("textarea").setValue("입력 변경 전 의견");
  request.mockRejectedValueOnce(new ApiError(409, "VERSION_CONFLICT")).mockResolvedValueOnce({ ...saved, run: { ...saved.run, current: false } });
  await button(wrapper, "저장").trigger("click"); await flushPromises();
  expect(wrapper.get("blockquote").text()).toBe("입력 변경 전 의견");
  expect(wrapper.get("textarea").element.value).toBe("저장된 합성 의견");
  expect(button(wrapper, "내 의견 다시 편집")).toBeUndefined();
  await button(wrapper, "현재 저장본 사용").trigger("click");
  expect(button(wrapper, "재분석").attributes("disabled")).toBeUndefined();
});
it("분석 응답이 유실되고 새 실행이 조회되지 않으면 같은 요청 키로만 복구한다", async () => {
  const { wrapper } = await open();
  request.mockRejectedValueOnce(new ApiError(0, "NETWORK_ERROR")).mockResolvedValueOnce(base);
  await button(wrapper, "AI 종합분석").trigger("click"); await flushPromises();
  const first = request.mock.calls.find(call => call[2]?.method === "POST")?.[2].body;
  request.mockResolvedValueOnce(generated);
  await button(wrapper, "같은 요청 다시 확인").trigger("click"); await flushPromises();
  expect(request.mock.calls.filter(call => call[2]?.method === "POST").map(call => call[2].body)).toEqual([first, first]);
  expect(wrapper.text()).toContain("합성 상담 요약");
});
it("실패한 분석에는 의견 저장과 인쇄를 표시하지 않고 재분석은 허용한다", async () => {
  request.mockResolvedValueOnce({ ...base, run: { ...run, status: "FAILED", result: null } });
  const { wrapper } = await open();
  expect(wrapper.text()).toContain("분석을 완료하지 못했습니다");
  expect(button(wrapper, "재분석").attributes("disabled")).toBeUndefined();
  expect(wrapper.find("textarea").exists()).toBe(false); expect(button(wrapper, "PDF 출력")).toBeUndefined();
});

it("편집 권한이 바뀌어도 조회가 허용되면 실패한 의견과 서버 저장본을 비교할 수 있다", async () => {
  request.mockResolvedValueOnce(saved);
  const { wrapper } = await open();
  await wrapper.get("textarea").setValue("권한 변경 전 의견");
  request.mockRejectedValueOnce(new ApiError(403, "FORBIDDEN")).mockResolvedValueOnce({ ...saved, canEdit: false });
  await button(wrapper, "저장").trigger("click"); await flushPromises();
  expect(wrapper.get("blockquote").text()).toBe("권한 변경 전 의견");
  expect(wrapper.get("textarea").element.value).toBe("저장된 합성 의견");
  expect(wrapper.get("textarea").attributes("disabled")).toBeDefined();
});
it("재분석 전에 연결이 중단되어 거절되면 기존 저장본 출력을 복구한다", async () => {
  request.mockResolvedValueOnce(saved);
  const { wrapper } = await open();
  request.mockRejectedValueOnce(new ApiError(503, "CONFIG_INVALID")).mockResolvedValueOnce({ ...saved, available: false });
  await button(wrapper, "재분석").trigger("click"); await flushPromises();
  expect(button(wrapper, "PDF 출력").attributes("disabled")).toBeUndefined();
});

it("유료 요청 결과 불명은 중복 비용을 알리고 명시적인 재분석 전에는 다시 전송하지 않는다", async () => {
  request.mockResolvedValueOnce({ ...base, run: { ...run, status: "OUTCOME_UNKNOWN", result: null } });
  const { wrapper } = await open();
  expect(wrapper.text()).toContain("분석 결과를 확인하지 못했습니다");
  expect(wrapper.text()).toContain("재분석하면 새 요청이 전송되어 비용이 중복될 수 있습니다");
  expect(request.mock.calls.filter(call => call[2]?.method === "POST")).toHaveLength(0);
  expect(button(wrapper, "PDF 출력")).toBeUndefined();
  request.mockResolvedValueOnce({ ...generated, run: { ...run, id: crypto.randomUUID() } });
  await button(wrapper, "재분석").trigger("click"); await flushPromises();
  expect(request.mock.calls.filter(call => call[2]?.method === "POST")).toHaveLength(1);
});

it("이전 AI 검토 초안의 결과는 접힌 이력에서 읽을 수 있다", async () => {
  vi.mocked(listAiJobs).mockResolvedValueOnce({ version: 4, canRequest: true, mockEligible: true, jobs: [aiJobSchema.parse(analysisJob("ai", "SUCCEEDED"))] });
  const { wrapper } = await open();
  const history = wrapper.get("details.care-history");
  expect(history.attributes("open")).toBeUndefined();
  expect(history.get("summary").text()).toBe("이전 AI 검토 초안 이력");
  expect(history.text()).toContain("합성 검토 초안");
  expect(history.text()).not.toContain("AI 검토 초안 요청");
});
