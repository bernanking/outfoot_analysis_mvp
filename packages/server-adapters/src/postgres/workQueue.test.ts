import { describe, expect, it } from "vitest";
import type postgres from "postgres";
import { createPostgresConsultationStore, createPostgresPatientStore } from "./stores.ts";

// Execute the real store builder against a tagged-query recorder, not a SQL engine.
// Database result semantics/privileges belong to check-work-queue-local.ts.
type Rows = Record<string, unknown>[];
type Fragment = { text: string; parameters: unknown[] };
function recordingSql(rows: Rows = []) {
  const queries: Fragment[] = [], roles: string[] = [];
  const tx = Object.assign((strings: TemplateStringsArray, ...values: unknown[]) => {
    const parameters: unknown[] = [];
    const text = strings.reduce((out, chunk, i) => {
      if (!i) return chunk;
      const v = values[i - 1];
      if (typeof v === "object" && v !== null && "text" in v && "parameters" in v) {
        const fragment = v as Fragment; parameters.push(...fragment.parameters); return out + fragment.text + chunk;
      }
      parameters.push(v); return out + "?" + chunk;
    }, "");
    const query = { text: text.replace(/\s+/g, " ").trim(), parameters };
    return { ...query, then(resolve: (value: Rows) => unknown) { queries.push(query); return Promise.resolve(resolve(rows)); } };
  }, { unsafe: async (text: string) => { roles.push(text); return []; } });
  return { sql: { begin: async (run: (value: typeof tx) => unknown) => run(tx) } as unknown as postgres.Sql, queries, roles };
}
const org = "00000000-0000-4000-8000-000000000001", me = "00000000-0000-4000-8000-000000000002";

describe("목록 커서의 마이크로초 바인딩(실제 DB 아님)", () => {
  it.each([
    ["환자", createPostgresPatientStore, "(p.created_at, p.id) < (?::text::timestamptz, ?::uuid)"],
    ["상담", createPostgresConsultationStore, "(c.created_at, c.id) < (?::text::timestamptz, ?::uuid)"],
  ] as const)("%s search는 DB 커서를 text 매개변수로 보존한 뒤 서버에서 시각으로 변환한다", async (_name, createStore, predicate) => {
    const { sql, queries, roles } = recordingSql();
    await createStore(sql).search({ organizationId: org, after: { createdAt: "2026-01-01T00:00:00.123456Z", id: me }, limit: 2 });
    expect(roles).toEqual(["set local role outfoot_api"]);
    expect(queries).toHaveLength(1);
    expect(queries[0]!.parameters).toEqual([org, "2026-01-01T00:00:00.123456Z", me, 2]);
    expect(queries[0]!.text).toContain(predicate);
    expect(queries[0]!.text).not.toContain("2026-01-01");
  });
});

describe("작업함 SQL 생성/응답 매핑(실제 DB 아님)", () => {
  it("새 마이그레이션이 적용된 상담 목록만 종합분석 실행을 단계 필터에 사용한다", async () => {
    for (const careAnalysis of [true, false]) {
      const { sql, queries } = recordingSql();
      await createPostgresConsultationStore(sql, { careAnalysis }).search({ organizationId: org, status: "ANALYSIS", limit: 3 });
      expect(queries[0]!.text.includes("public.care_analysis_runs")).toBe(careAnalysis);
    }
  });
  it.each([me, null])("건수의 %s 담당 범위와 최근 링크/상태 우선순위는 검색과 같고 빈 묶음은 0", async assignee => {
    const { sql, queries, roles } = recordingSql([{ queue: "IN_VISIT", count: 2 }]);
    const store = createPostgresConsultationStore(sql);
    expect(await store.queueCounts(org, assignee)).toEqual({ LINK_NEEDED: 0, AWAITING_QUESTIONNAIRE: 0, READY_FOR_VISIT: 0, IN_VISIT: 2, ANALYSIS_REVIEW: 0 });
    const count = queries[0]!;
    expect(roles).toEqual(["set local role outfoot_api"]); expect(count.parameters).toEqual([org, assignee, assignee]);
    expect(count.text).toContain("c.organization_id = ?::uuid and c.deleted_at is null and c.status <> 'FINALIZED'");
    expect(count.text).toContain("(?::uuid is null or c.practitioner_id = ?::uuid)");
    expect(count.text).toMatch(/submitted_at is not null then 'SUBMITTED'.*revoked_at is not null then 'REVOKED'.*ll.expired then 'EXPIRED'.*ll.id is not null then 'ACTIVE'/);
    const recordedSearch = recordingSql();
    await createPostgresConsultationStore(recordedSearch.sql).search({ organizationId: org, queue: "READY_FOR_VISIT", limit: 2 });
    const link = (q: Fragment) => q.text.match(/left join lateral \(.*?\) ll on true/)?.[0];
    expect(link(count)).toBeDefined(); expect(link(count)).toEqual(link(recordedSearch.queries[0]!));
    expect(link(count)).toContain("l.expires_at <= clock_timestamp()");
    expect(link(count)).toContain("l.organization_id = c.organization_id and l.consultation_id = c.id order by l.created_at desc, l.id desc limit 1");
  });
  it.each(["VISIT", "FOOTPRINT", "ANALYSIS"] as const)("목록 단계 %s는 표시값과 같은 기준으로 페이지 제한 전에 거른다", async stage => {
    const { sql, queries } = recordingSql();
    await createPostgresConsultationStore(sql).search({ organizationId: org, status: stage, limit: 3 });
    const query = queries[0]!;
    expect(query.text).toContain('progress.stage as "progressStage"');
    expect(query.text).toContain("v.organization_id = c.organization_id and v.consultation_id = c.id order by v.version desc limit 1");
    expect(query.text).toContain("j.organization_id = c.organization_id and j.consultation_id = c.id");
    expect(query.text).toMatch(/progress.stage = \?.*order by c.created_at desc, c.id desc limit \?$/);
    expect(query.parameters).toEqual([org, stage, 3]);
  });
  it("빈 집계도 다섯 묶음의 0을 반환한다", async () => {
    const { sql } = recordingSql();
    expect(await createPostgresConsultationStore(sql).queueCounts(org, me)).toEqual({ LINK_NEEDED: 0, AWAITING_QUESTIONNAIRE: 0, READY_FOR_VISIT: 0, IN_VISIT: 0, ANALYSIS_REVIEW: 0 });
  });
  it("queue 검색을 페이지 제한 전에 적용하고 기관·삭제·종결·담당·커서를 유지한다", async () => {
    const { sql, queries, roles } = recordingSql();
    await createPostgresConsultationStore(sql).search({ organizationId: org, practitionerId: me, queue: "READY_FOR_VISIT", after: { createdAt: "2026-01-01T00:00:00.000001Z", id: me }, limit: 3 });
    expect(roles).toEqual(["set local role outfoot_api"]); expect(queries).toHaveLength(1);
    const q = queries[0]!;
    expect(q.parameters).toContain("READY_FOR_VISIT");
    expect(q.text).toContain("c.deleted_at is null"); expect(q.text).toContain("c.status <> 'FINALIZED'");
    expect(q.text).toContain("c.organization_id = ?::uuid"); expect(q.text).toContain("c.practitioner_id = ?::uuid");
    expect(q.text).toContain("(c.created_at, c.id) < (?::text::timestamptz, ?::uuid)");
    expect(q.text).toMatch(/case .* end\) = \?.*order by c.created_at desc, c.id desc limit \?$/);
    expect(q.parameters).toContain(org); expect(q.parameters.at(-1)).toBe(3);
  });
  it("queue 생략은 종결도 포함하는 기존 검색이고 문자열 값은 SQL 코드로 끼워 넣지 않는다", async () => {
    const { sql, queries } = recordingSql(); const name = "' OR 1=1 --";
    await createPostgresConsultationStore(sql).search({ organizationId: org, patientName: name, limit: 20 });
    expect(queries[0]!.text).not.toContain("c.status <> 'FINALIZED'"); expect(queries[0]!.text).not.toContain(name);
    expect(queries[0]!.parameters).toContain(`%${name}%`);
  });
});
