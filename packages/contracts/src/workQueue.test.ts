import { describe, expect, it } from "vitest";
import { consultationSearchRequestSchema } from "./index.ts";
import { workQueueOf, workQueueSummaryRequestSchema, workQueueSummarySchema } from "./workQueue.ts";

describe("작업함 검색 계약", () => {
  it.each(["LINK_NEEDED", "AWAITING_QUESTIONNAIRE", "READY_FOR_VISIT", "IN_VISIT", "ANALYSIS_REVIEW"])("%s를 기존 검색 조건과 함께 보존한다", queue => {
    const input = { queue, assignee: "MINE", status: "OPEN", concernType: "NAIL", safety: "UNREVIEWED", query: "합성", cursor: "existing-cursor", limit: 7 };
    const result = consultationSearchRequestSchema.safeParse(input);
    expect(result.success).toBe(true);
    if (result.success) expect(result.data).toEqual(input);
  });
  it("묶음 생략은 기존 검색이며 알 수 없는 키/값은 계속 거부한다", () => {
    expect(consultationSearchRequestSchema.parse({ status: "CLOSED" })).toEqual({ status: "CLOSED" });
    for (const input of [{ queue: "ALL" }, { queue: null }, { organizationId: "other" }, { limit: 51 }]) {
      expect(consultationSearchRequestSchema.safeParse(input).success).toBe(false);
    }
  });
});

describe("작업함 규칙과 strict 요약 DTO", () => {
  const links = [null, "ACTIVE", "EXPIRED", "REVOKED", "SUBMITTED"] as const;
  it.each([
    ["INTAKE", ["LINK_NEEDED", "LINK_NEEDED", "LINK_NEEDED", "LINK_NEEDED", "LINK_NEEDED"]],
    ["QUESTIONNAIRE", ["LINK_NEEDED", "AWAITING_QUESTIONNAIRE", "LINK_NEEDED", "LINK_NEEDED", "READY_FOR_VISIT"]],
    ["IN_VISIT", ["IN_VISIT", "IN_VISIT", "IN_VISIT", "IN_VISIT", "IN_VISIT"]],
    ["ANALYSIS_REVIEW", ["ANALYSIS_REVIEW", "ANALYSIS_REVIEW", "ANALYSIS_REVIEW", "ANALYSIS_REVIEW", "ANALYSIS_REVIEW"]],
    ["FINALIZED", [null, null, null, null, null]],
  ] as const)("%s는 모든 링크 상태에서 해당 묶음만 가진다", (status, expected) => {
    expect(links.map(link => workQueueOf(status, link))).toEqual(expected);
  });
  it("scope만 받고 빈/알 수 없는 범위·다른 필드는 거부한다", () => {
    for (const scope of ["MINE", "ORGANIZATION"]) expect(workQueueSummaryRequestSchema.parse({ scope })).toEqual({ scope });
    for (const body of [{}, null, { scope: "ALL" }, { scope: "MINE", organizationId: "other" }]) expect(workQueueSummaryRequestSchema.safeParse(body).success).toBe(false);
  });
  it("다섯 건수는 모두 필수이고 정수/비음수/합계·알 수 없는 키를 검증한다", () => {
    const counts = { LINK_NEEDED: 3, AWAITING_QUESTIONNAIRE: 2, READY_FOR_VISIT: 1, IN_VISIT: 1, ANALYSIS_REVIEW: 1 };
    const valid = { scope: "MINE", counts, total: 8 };
    expect(workQueueSummarySchema.parse(valid)).toEqual(valid);
    for (const bad of [{ ...valid, total: 0 }, { ...valid, secret: "hidden" }, { ...valid, counts: {} }, { ...valid, counts: { ...counts, EXTRA: 0 } }, { ...valid, counts: { ...counts, LINK_NEEDED: -1 } }, { ...valid, counts: { ...counts, LINK_NEEDED: 0.5 } }]) {
      expect(workQueueSummarySchema.safeParse(bad).success).toBe(false);
    }
  });
});
