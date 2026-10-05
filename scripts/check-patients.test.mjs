// check-patients.mjs의 정리·옵션 함수 테스트(T05). 실제 DB·Supabase 없이 가짜 sql·Auth로 확인합니다.
// 실제 서버 판정 전체는 로컬 Supabase에서 `npm run patients:check-local`로 실행합니다(이 테스트가 대신하지 않음).
import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanupPatientTemp, observeOrganizationRace, parsePatientCheckOptions, raceObservationOutput, runPatientCheck } from "./check-patients.mjs";
import { summarizeChecks } from "./check-staff-auth.mjs";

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
  assert.deepEqual(parsePatientCheckOptions([]), { functionsLog: null });
  assert.deepEqual(parsePatientCheckOptions(["--functions-log", "/tmp/f.log"]), { functionsLog: "/tmp/f.log" });
});

test("removes only the run's temporary organizations' rows in FK order (audit → types → consultations → patients → staff → orgs) and their auth users", async () => {
  const { sql, queries } = fakeSql({ rows: [{ id: "auth-of-temp-staff" }] });
  const { admin, deleted } = fakeAdmin();
  const result = await cleanupPatientTemp({ orgIds: ["org-a", "org-b"], authUserIds: ["tracked"] }, { sql, admin });
  assert.deepEqual(result, { failures: [], authUsersRemoved: 2 });
  assert.deepEqual(queries.map((query) => query.text.split(" ").slice(0, 3).join(" ")), [
    "select auth_user_id::text as", "delete from public.audit_logs", "delete from public.consultation_concern_types", "delete from public.consultations",
    "delete from public.patients", "delete from public.app_users", "delete from public.organizations",
  ]);
  for (const query of queries) assert.deepEqual(query.values, [["org-a", "org-b"]]);
  assert.deepEqual(deleted.sort(), ["auth-of-temp-staff", "tracked"]);
});

test("reports cleanup failures instead of hiding them and touches nothing when the run created nothing", async () => {
  const failing = fakeSql({ failOn: "delete from public.patients", rows: [{ id: "stuck" }] });
  const result = await cleanupPatientTemp({ orgIds: ["org-a"], authUserIds: [] }, { sql: failing.sql, admin: fakeAdmin({ stuck: 500 }).admin });
  assert.deepEqual(result.failures, ["임시 환자 삭제 실패", "임시 인증 사용자 삭제 실패(HTTP 500)"]);
  const empty = fakeSql();
  assert.deepEqual(await cleanupPatientTemp({ orgIds: [], authUserIds: [] }, { sql: empty.sql, admin: fakeAdmin().admin }), { failures: [], authUsersRemoved: 0 });
  assert.equal(empty.queries.length, 0);
});

test("refuses non-local Supabase addresses before touching anything", async () => {
  await assert.rejects(
    runPatientCheck({ local: { apiUrl: "https://example.supabase.co", dbUrl: "postgresql://postgres@127.0.0.1:54322/postgres" } }, { sqlFactory: () => { throw new Error("must not connect"); } }),
    /원격 사용 금지/,
  );
  await assert.rejects(
    runPatientCheck({ local: { apiUrl: "http://127.0.0.1:54321", dbUrl: "postgresql://postgres@db.example.com:5432/postgres" } }, { sqlFactory: () => { throw new Error("must not connect"); } }),
    /원격 사용 금지/,
  );
});

// 기관 경합 관찰(observeOrganizationRace)의 실패 경로(2026-10-05 재검토 보완). 실제 DB 없이 가짜 연결로 단계별 실패를 주입합니다.
// 실제 PostgreSQL 경합 관찰은 `npm run patients:check-local`의 "관찰" 항목이며, 이 테스트가 그것을 대신하지 않습니다.
function fakeRaceDb(fail = {}) {
  // fail.<단계> = n: 그 단계의 n번째 호출에서 실패(1 = 첫 번째 관찰, 2 = 두 번째 관찰). end = 실패시킬 연결 순번(1·2).
  const counts = {};
  const calls = { ended: 0, connections: 0 };
  const step = (name, ok) => {
    counts[name] = (counts[name] ?? 0) + 1;
    if (fail[name] === counts[name]) return Promise.reject(Object.assign(new Error(`synthetic ${name} failure with secret detail`), { code: "XX000" }));
    return ok();
  };
  const tx = () => {
    const tagged = (strings) => {
      const text = strings.join("?").replace(/\s+/g, " ").trim();
      if (text.startsWith("select")) return step("read", () => Promise.resolve([{ user: "ACTIVE", org: "ACTIVE" }]));
      if (text.startsWith("insert into public.patients")) return step("insert", () => Promise.resolve([]));
      if (text.startsWith("update public.organizations")) return step("updateOrg", () => Promise.resolve([]));
      if (text.startsWith("update public.app_users")) return step("updateStaff", () => Promise.reject(Object.assign(new Error("lock timeout"), { code: "55P03" })));
      return Promise.resolve([]);
    };
    tagged.unsafe = (text) => (text.startsWith("set local role") ? step("role", () => Promise.resolve([])) : Promise.resolve([]));
    return tagged;
  };
  const connect = () => {
    calls.connections += 1;
    const index = calls.connections;
    return {
      begin: async (work) => work(tx()),
      end: async () => { calls.ended += 1; if (fail.end === index) throw new Error("synthetic end failure"); },
    };
  };
  const owner = async () => [];
  return { connect, owner, calls };
}

async function runObservation(fail) {
  const unhandled = [];
  const onUnhandled = (reason) => unhandled.push(reason);
  process.on("unhandledRejection", onUnhandled);
  const db = fakeRaceDb(fail);
  const temp = { orgIds: [], authUserIds: [] };
  let timer;
  try {
    const outcome = await Promise.race([
      observeOrganizationRace({ dbUrl: "postgresql://127.0.0.1/unused", temp, owner: db.owner, connect: db.connect }),
      new Promise((resolve) => { timer = setTimeout(() => resolve("TIMEOUT"), 1500); }),
    ]);
    await new Promise((resolve) => setImmediate(resolve));
    return { outcome, unhandled, calls: db.calls, temp };
  } finally {
    clearTimeout(timer);
    process.off("unhandledRejection", onUnhandled);
  }
}

test("race observation: the normal path records both observations, closes both connections and registers the org for cleanup", async () => {
  const { outcome, unhandled, calls, temp } = await runObservation({});
  assert.notEqual(outcome, "TIMEOUT");
  assert.equal(outcome.complete, true);
  assert.equal(outcome.lines.length, 2);
  assert.match(outcome.lines[0], /기관 비활성화 즉시 커밋/);
  assert.match(outcome.lines[1], /^직원 사용 중지와 엇갈린 환자 쓰기: 사용 중지 쓰기 트랜잭션이 끝날 때까지 대기/);
  assert.equal(outcome.reason, undefined);
  assert.equal(unhandled.length, 0);
  assert.equal(calls.ended, 2);
  assert.equal(temp.orgIds.length, 1);
});

for (const [label, fail, expectFirstLine] of [
  ["first observation fails before the read (role switch)", { role: 1 }, false],
  ["first observation fails at the read query", { read: 1 }, false],
  ["first observation fails writing after the read", { insert: 1 }, false],
  ["first observation's organization update fails with an unexpected error", { updateOrg: 1 }, false],
  ["second observation fails before the read (role switch)", { role: 2 }, true],
  ["second observation fails at the read query", { read: 2 }, true],
  ["second observation fails writing after the read", { insert: 2 }, true],
  // 회귀 테스트 누락 보완(2026-10-05 최종 보완): 두 번째 관찰의 상태 변경(직원 사용 중지) 요청이 예상 밖 오류로 끝나는 경우
  ["second observation's staff update fails with an unexpected error", { updateStaff: 1 }, true],
  ["closing the writer connection fails", { end: 1 }, true],
  ["closing the other connection fails", { end: 2 }, true],
]) {
  test(`race observation: ${label} → finishes, reports incomplete without raw error text, closes connections, keeps cleanup scope`, async () => {
    const { outcome, unhandled, calls, temp } = await runObservation(fail);
    assert.notEqual(outcome, "TIMEOUT", "관찰이 끝나지 않음(읽기 대기에 실패가 전달되지 않음)");
    assert.equal(unhandled.length, 0, "처리되지 않은 Promise 거부");
    assert.equal(outcome.complete, false);
    assert.equal(typeof outcome.reason, "string");
    assert.ok(!/secret detail|synthetic|postgresql:\/\//.test(JSON.stringify(outcome)), "오류 원문·연결 문자열 노출");
    assert.equal(calls.connections, 2);
    assert.equal(calls.ended, 2, "두 연결 모두 종료 시도");
    assert.equal(temp.orgIds.length, 1, "임시 기관이 정리 범위에 들어감");
    assert.equal(outcome.lines.some((line) => line.startsWith("기관 비활성화와 엇갈린 환자 쓰기:")), expectFirstLine);
  });
}

test("race observation output: an incomplete observation becomes an INCOMPLETE record (exit code 2), a complete one adds only observation lines", async () => {
  // 첫 번째 관찰만 실패: 끝까지 한 두 번째 관찰 줄은 남기되 전체는 미완료로 집계
  const incomplete = raceObservationOutput((await runObservation({ read: 1 })).outcome);
  assert.equal(incomplete.observed.length, 1);
  assert.match(incomplete.observed[0], /^직원 사용 중지와 엇갈린 환자 쓰기:/);
  assert.equal(incomplete.record.outcome, "INCOMPLETE");
  assert.match(incomplete.record.detail, /^첫 번째 관찰\(기관 비활성화\): 역할 전환·상태 조회 실패\(SQLSTATE XX000\)$/);
  const summary = summarizeChecks([{ label: "다른 항목", outcome: "PASS" }, incomplete.record], { cleanupOk: true });
  assert.equal(summary.exitCode, 2);
  assert.equal(summary.ok, false);
  const complete = raceObservationOutput((await runObservation({})).outcome);
  assert.equal(complete.record, null);
  assert.equal(complete.observed.length, 2);
  assert.equal(summarizeChecks([{ label: "다른 항목", outcome: "PASS" }], { cleanupOk: true }).exitCode, 0);
});

test("race observation output: a second-observation staff update error keeps the first observation and is counted INCOMPLETE (exit code 2)", async () => {
  const { outcome, unhandled, calls, temp } = await runObservation({ updateStaff: 1 });
  assert.notEqual(outcome, "TIMEOUT");
  assert.equal(unhandled.length, 0);
  assert.equal(calls.ended, 2);
  assert.equal(temp.orgIds.length, 1);
  const output = raceObservationOutput(outcome);
  assert.equal(output.observed.length, 1);
  assert.match(output.observed[0], /^기관 비활성화와 엇갈린 환자 쓰기: .*즉시 커밋/);
  assert.equal(output.record.outcome, "INCOMPLETE");
  assert.equal(output.record.detail, "두 번째 관찰(직원 사용 중지): 상태 변경 요청 오류(SQLSTATE XX000)");
  assert.ok(!/secret detail|synthetic|postgresql:\/\/|select |update public/.test(JSON.stringify(output)));
  const summary = summarizeChecks([{ label: "다른 항목", outcome: "PASS" }, output.record], { cleanupOk: true });
  assert.equal(summary.exitCode, 2);
  assert.equal(summary.incomplete, 1);
});
