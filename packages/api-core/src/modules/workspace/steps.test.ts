// packages/api-core/src/modules/workspace/steps.test.ts
import { describe, expect, it, vi } from "vitest";
import { RouteError } from "../../errors.ts";
import { summarizeWorkSteps } from "./steps.ts";

const principal = { appUserId: "u", organizationId: "o", role: "PRACTITIONER" } as never;
const media = { list: vi.fn(async () => ({ canEdit: true, slots: [{ laterality: "LEFT", state: "FILE" }, { laterality: "RIGHT", state: "NOT_PROVIDED" }], assets: [
  { mediaType: "FOOTPRINT", status: "READY", source: "STAFF", assessment: { quality: "USABLE" } },
  { mediaType: "FOOT_PHOTO", status: "READY", source: "STAFF", assessment: { quality: "NEEDS_REVIEW" } },
  { mediaType: "NAIL_PHOTO", status: "READY", source: "QUESTIONNAIRE", assessment: { quality: "NEEDS_REVIEW" } }] })) };
const job = (status: string, currentness: string) => ({ jobs: [{ status, currentness }] });

describe("단계 진행 요약", () => {
  it("새 종합분석 결과와 입력 변경을 상담 진행 상태에 반영한다", async () => {
    const summary = await summarizeWorkSteps(principal, "c", { aiJobs: { list: async () => job("NOT_CONFIGURED", "CURRENT") },
      careAnalysis: { get: async () => ({ run: { status: "SUCCEEDED", current: false } }) } } as never);
    expect(summary.ai).toBe("SUCCEEDED_CHANGED");
  });
  it.each([true, false])("현재 확정본의 입력 일치 여부(%s)를 기존 해시 비교로만 전달한다", async matches => {
    const summary = await summarizeWorkSteps(principal, "c", { finalReports: { list: async () => ({
      currentInputHash: "current-hash", currentRevisionId: "r2", draft: null,
      revisions: [{ id: "r2", revision: 2, basis: { inputHash: matches ? "current-hash" : "old-hash" } }],
    }) } } as never);
    expect(summary.result).toEqual({ state: "FINALIZED", revision: 2, inputCurrentness: matches ? "CURRENT" : "STALE" });
  });
  it("현재 확정 개정을 찾지 못하면 확정 번호나 최신성을 추정하지 않는다", async () => {
    const summary = await summarizeWorkSteps(principal, "c", { finalReports: { list: async () => ({ currentInputHash: "current", currentRevisionId: "missing", revisions: [], draft: null }) } } as never);
    expect(summary.result).toBeNull();
  });
  it("네 서비스 미구성을 전부 null인 성공으로 반환하지 않는다", async () => {
    await expect(summarizeWorkSteps(principal, "c", {} as never)).rejects.toMatchObject({ status: 503, code: "CONFIG_INVALID" });
  });
  it("구성된 서비스가 모두 실패하면 설정 오류나 상담 없음으로 단정하지 않는다", async () => {
    const failing = { list: async () => { throw new Error("synthetic outage"); } };
    await expect(summarizeWorkSteps(principal, "c", { media: failing, footprintJobs: failing, aiJobs: failing, finalReports: failing } as never)).rejects.toMatchObject({ status: 503, code: "INTERNAL_ERROR" });
  });
  it.each([
    ["QUEUED", "CURRENT", "RUNNING"], ["RUNNING", "STALE", "RUNNING"],
    ["SUCCEEDED", "CURRENT", "SUCCEEDED_CURRENT"], ["SUCCEEDED", "STALE", "SUCCEEDED_CHANGED"],
    ["FAILED", "CURRENT", "FAILED"], ["OUTCOME_UNKNOWN", "CURRENT", "UNKNOWN"],
  ])("실제 계약 상태 %s/%s를 %s로 요약한다", async (status, currentness, expected) => {
    const list = vi.fn(async () => job(status, currentness));
    const summary = await summarizeWorkSteps(principal, "c", { footprintJobs: { list }, aiJobs: { list } } as never);
    expect(summary.footprint).toBe(expected); expect(summary.ai).toBe(expected);
    expect(list.mock.calls).toEqual([[principal, "c"], [principal, "c"]]);
  });
  it.each([401, 403, 404])("다른 조회가 성공해도 접근 오류 %s를 숨기지 않는다", async status => {
    const list = vi.fn(async () => { throw new RouteError(status, status === 401 ? "AUTH_INVALID" : status === 403 ? "FORBIDDEN" : "NOT_FOUND"); });
    await expect(summarizeWorkSteps(principal, "c", { media, finalReports: { list } } as never)).rejects.toMatchObject({ status });
  });
  it("작업 없음과 조회 불가, 현재 확정 개정을 구분한다", async () => {
    const summary = await summarizeWorkSteps(principal, "c", {
      footprintJobs: { list: async () => ({ jobs: [] }) },
      finalReports: { list: async () => ({ draft: {}, currentInputHash: "same", currentRevisionId: "current", revisions: [{ id: "old", revision: 1 }, { id: "current", revision: 2, basis: { inputHash: "same" } }] }) },
    } as never);
    expect(summary).toEqual({ capture: null, footprint: "NONE", ai: null, result: { state: "FINALIZED", revision: 2, inputCurrentness: "CURRENT" } });
  });
  it("기존 서비스 결과만 요약하고 환자 첨부 사진은 촬영 단계에 세지 않는다", async () => {
    const summary = await summarizeWorkSteps(principal, "c", {
      media, footprintJobs: { list: vi.fn(async () => job("NOT_CONFIGURED", "CURRENT")) }, aiJobs: { list: vi.fn(async () => job("SUCCEEDED", "STALE")) },
      finalReports: { list: vi.fn(async () => ({ draft: { consumedBy: null }, currentRevisionId: null, revisions: [] })) },
    } as never);
    expect(summary).toEqual({ capture: { left: "FILE", right: "NOT_PROVIDED", photoCount: 1, needsQualityCheck: 1 }, footprint: "NOT_CONFIGURED", ai: "SUCCEEDED_CHANGED", result: { state: "DRAFT", revision: null, inputCurrentness: null } });
  });
  it("서비스가 없거나 조회가 실패하면 그 항목만 null이고 권한 거부는 그대로 전달한다", async () => {
    const denied = { list: vi.fn(async () => { throw new RouteError(403, "FORBIDDEN"); }) };
    await expect(summarizeWorkSteps(principal, "c", { media: denied } as never)).rejects.toMatchObject({ status: 403 });
    const failing = { list: vi.fn(async () => { throw new Error("db down"); }) };
    expect(await summarizeWorkSteps(principal, "c", { media, aiJobs: failing } as never)).toMatchObject({ ai: null, footprint: null, result: null });
  });
});
