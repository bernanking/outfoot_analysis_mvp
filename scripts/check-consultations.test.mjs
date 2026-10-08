// check-consultations.mjs의 정리·옵션 함수 테스트(T06). 실제 DB·Supabase 없이 가짜 sql·Auth로 확인합니다.
// 실제 서버 판정 전체는 로컬 Supabase에서 `npm run consultations:check-local`로 실행합니다(이 테스트가 대신하지 않음).
import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanupConsultationTemp, parseConsultationCheckOptions, runConsultationCheck } from "./check-consultations.mjs";

function fakeSql({ failOn = null, rows = [] } = {}) {
  const queries = [];
  const sql = (strings, ...values) => {
    const text = strings.join("?").replace(/\s+/g, " ").trim();
    queries.push({ text, values });
    if (failOn && text.includes(failOn)) return Promise.reject(new Error("synthetic failure"));
    return Promise.resolve(text.startsWith("select") ? rows : []);
  };
  return { sql, queries };
}
function fakeAdmin(statusById = {}) {
  const deleted = [];
  return { deleted, admin: { deleteUser: async (id) => { deleted.push(id); const status = statusById[id] ?? 200; return { ok: status === 200, status }; } } };
}

test("parses the functions log option", () => {
  assert.deepEqual(parseConsultationCheckOptions([]), { functionsLog: null });
  assert.deepEqual(parseConsultationCheckOptions(["--functions-log", "/tmp/f.log"]), { functionsLog: "/tmp/f.log" });
});

test("removes only the run's temporary organizations' rows in FK order (audit → submissions → links → types → consultations → patients → staff → orgs) and their auth users", async () => {
  const { sql, queries } = fakeSql({ rows: [{ id: "auth-of-temp-staff" }] });
  const { admin, deleted } = fakeAdmin();
  const result = await cleanupConsultationTemp({ orgIds: ["org-a", "org-b"], authUserIds: ["tracked"] }, { sql, admin });
  assert.deepEqual(result, { failures: [], authUsersRemoved: 2 });
  assert.deepEqual(queries.map((query) => query.text.split(" ").slice(0, 3).join(" ")), [
    "select auth_user_id::text as", "delete from public.audit_logs", "delete from public.questionnaire_submissions", "delete from public.questionnaire_links", "delete from public.consultation_concern_types",
    "delete from public.consultations", "delete from public.patients", "delete from public.app_users", "delete from public.organizations",
  ]);
  for (const query of queries) assert.deepEqual(query.values, [["org-a", "org-b"]]);
  assert.deepEqual(deleted.sort(), ["auth-of-temp-staff", "tracked"]);
});

test("reports cleanup failures instead of hiding them and touches nothing when the run created nothing", async () => {
  const failing = fakeSql({ failOn: "delete from public.questionnaire_links", rows: [{ id: "stuck" }] });
  const result = await cleanupConsultationTemp({ orgIds: ["org-a"], authUserIds: [] }, { sql: failing.sql, admin: fakeAdmin({ stuck: 500 }).admin });
  assert.deepEqual(result.failures, ["임시 질문지 링크 삭제 실패", "임시 인증 사용자 삭제 실패(HTTP 500)"]);
  const empty = fakeSql();
  assert.deepEqual(await cleanupConsultationTemp({ orgIds: [], authUserIds: [] }, { sql: empty.sql, admin: fakeAdmin().admin }), { failures: [], authUsersRemoved: 0 });
  assert.equal(empty.queries.length, 0);
});

test("refuses non-local Supabase addresses before touching anything", async () => {
  await assert.rejects(
    runConsultationCheck({ local: { apiUrl: "https://example.supabase.co", dbUrl: "postgresql://postgres@127.0.0.1:54322/postgres" } }, { sqlFactory: () => { throw new Error("must not connect"); } }),
    /원격 사용 금지/,
  );
  await assert.rejects(
    runConsultationCheck({ local: { apiUrl: "http://127.0.0.1:54321", dbUrl: "postgresql://postgres@db.example.com:5432/postgres" } }, { sqlFactory: () => { throw new Error("must not connect"); } }),
    /원격 사용 금지/,
  );
});
