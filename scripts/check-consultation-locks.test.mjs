// check-consultation-locks.mjs의 경우 목록·ID 순서·판정 함수 테스트(T06 검토 보완). 실제 DB 없이 확인합니다.
// 실제 잠금 순서·교착 여부는 로컬 Supabase에서 `npm run consultations:check-locks`로 실행합니다(이 테스트가 대신하지 않음).
import assert from "node:assert/strict";
import { test } from "node:test";
import * as lockCheck from "./check-consultation-locks.mjs";
import { judgeLockCase, lockOrderCases, orderedIds, runCaseSteps, stopCase, TIMEOUT, withTimeout } from "./check-consultation-locks.mjs";

test("covers create and reassign × deactivate and role change × both ID orders × both lock-first sides exactly once", () => {
  const cases = lockOrderCases();
  assert.equal(cases.length, 16);
  assert.equal(new Set(cases.map((item) => JSON.stringify(item))).size, 16);
  for (const key of ["consultationOp", "accountOp", "order", "first"]) assert.equal(new Set(cases.map((item) => item[key])).size, 2, key);
});

test("makes target and admin IDs whose PostgreSQL uuid order matches the requested order", () => {
  const below = orderedIds("targetFirst");
  assert.ok(below.target < below.admin);
  const above = orderedIds("adminFirst");
  assert.ok(above.target > above.admin);
  assert.equal(below.target.length, 36);
});

test("fails deadlocks, timeouts, unserialized runs and unexpected results; passes only the expected serialized outcome", () => {
  const base = { timedOut: false, waited: true, errors: [], consultation: "OK", account: "OK" };
  assert.equal(judgeLockCase({ first: "consultation", accountOp: "deactivate" }, base).ok, true);
  assert.equal(judgeLockCase({ first: "account", accountOp: "deactivate", consultationOp: "reassign" }, { ...base, consultation: "VALIDATION_ERROR" }).ok, true);
  assert.equal(judgeLockCase({ first: "account", accountOp: "deactivate", consultationOp: "create" }, { ...base, consultation: "ACCOUNT_DISABLED" }).ok, true);
  assert.equal(judgeLockCase({ first: "account", accountOp: "promote", consultationOp: "create" }, { ...base, consultation: "FORBIDDEN" }).ok, true);
  assert.deepEqual(judgeLockCase({ first: "consultation", accountOp: "deactivate" }, { ...base, errors: ["40P01"], account: "40P01" }), { ok: false, reason: "교착 40P01" });
  assert.equal(judgeLockCase({ first: "consultation", accountOp: "promote" }, { ...base, timedOut: true }).ok, false);
  assert.equal(judgeLockCase({ first: "consultation", accountOp: "promote" }, { ...base, waited: false }).ok, false);
  // 계정관리 먼저인데 상담이 성공하면(비활성·역할 변경된 직원에게 배정) 실패입니다.
  assert.equal(judgeLockCase({ first: "account", accountOp: "promote" }, base).ok, false);
  assert.equal(judgeLockCase({ first: "consultation", accountOp: "deactivate" }, { ...base, account: "VERSION_CONFLICT" }).ok, false);
});

// 실패 경로(2026-10-07 재검토 보완): 관문은 어떤 경로에도 열리고, 대기는 모두 시간제한이 있으며, 끝나지 않은 작업은 연결을 끊은 뒤 열린 트랜잭션 0을 확인합니다.
const fast = { firstLockMs: 50, observeMs: 30, pollMs: 5, queryMs: 50, settleMs: 60, graceMs: 30, terminateMs: 40, cleanupMs: 100 };
/** 관문이 열리면 끝나는 앞 작업(직원 잠금 직후 관문에서 기다리는 트랜잭션 흉내)과 뒤 작업. */
function gatedRuns({ lockFirst = true, finishAfterGate = true } = {}) {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  let lockedResolve;
  const locked = new Promise((resolve) => { lockedResolve = resolve; });
  const calls = { released: 0 };
  const startFirst = () => { if (lockFirst) lockedResolve(); return finishAfterGate ? gate.then(() => ({ result: "OK", code: null })) : new Promise(() => {}); };
  const startSecond = () => (finishAfterGate ? gate.then(() => ({ result: "OK", code: null })) : new Promise(() => {}));
  const releaseGate = () => { calls.released += 1; release(); };
  return { startFirst, startSecond, locked, releaseGate, calls };
}

test("withTimeout resolves to TIMEOUT only when the work does not finish in time", async () => {
  assert.equal(await withTimeout(Promise.resolve(1), 50), 1);
  assert.equal(await withTimeout(new Promise(() => {}), 10), TIMEOUT);
});

test("releases the gate and lets both runs finish when the waiting observation query fails", async () => {
  const runs = gatedRuns();
  const steps = await runCaseSteps({ ...runs, observeWaiting: async () => { throw Object.assign(new Error("injected"), { code: "XX000" }); }, timeouts: fast });
  assert.equal(steps.status, "ABORTED");
  assert.match(steps.reason, /검사 단계 오류\(XX000\)/);
  assert.ok(runs.calls.released >= 1);
  assert.equal((await withTimeout(Promise.all(steps.runs), 100)).length, 2);
});

test("times out waiting for the first lock and still releases the gate", async () => {
  const runs = gatedRuns({ lockFirst: false });
  const steps = await runCaseSteps({ ...runs, observeWaiting: async () => true, timeouts: fast });
  assert.deepEqual([steps.status, steps.reason], ["ABORTED", "앞 작업의 직원 잠금 대기 시간 초과"]);
  assert.ok(runs.calls.released >= 1);
  assert.equal(steps.runs.length, 1);
});

test("times out when the runs do not finish after the gate, then stops only this check's sessions and confirms no open transaction", async () => {
  const runs = gatedRuns({ finishAfterGate: false });
  const steps = await runCaseSteps({ ...runs, observeWaiting: async () => true, timeouts: fast });
  assert.deepEqual([steps.status, steps.reason], ["ABORTED", "두 작업 완료 대기 시간 초과"]);
  let terminated = 0;
  let open = 2;
  const stopped = await stopCase({ runs: steps.runs, stopSessions: async () => { terminated += 1; open = 0; }, openSessions: async () => open, timeouts: fast });
  assert.deepEqual([stopped.clear, stopped.terminated, terminated], [true, true, 1]);
  assert.match(stopped.detail, /검사 연결 정리\(대기 쿼리 취소·연결 닫음\) · 열린 트랜잭션 없음 확인/);
});

test("reports not clear when open transactions remain or cannot be counted, so cleanup must be withheld", async () => {
  const stuck = [new Promise(() => {})];
  const remaining = await stopCase({ runs: stuck, stopSessions: async () => undefined, openSessions: async () => 1, timeouts: fast });
  assert.deepEqual([remaining.clear, remaining.detail.endsWith("열린 트랜잭션 1개 남음")], [false, true]);
  const unknown = await stopCase({ runs: stuck, stopSessions: async () => { throw new Error("x"); }, openSessions: () => new Promise(() => {}), timeouts: fast });
  assert.deepEqual([unknown.clear, unknown.detail.endsWith("열린 트랜잭션 확인 실패")], [false, true]);
});

test("finishes normally: observes the wait, releases the gate once more harmlessly, and returns both results", async () => {
  const runs = gatedRuns();
  const steps = await runCaseSteps({ ...runs, observeWaiting: async () => true, timeouts: fast });
  assert.equal(steps.status, "DONE");
  assert.equal(steps.waited, true);
  assert.equal(steps.results.length, 2);
  assert.ok(runs.calls.released >= 1);
});

// 실행별 연결 격리(2026-10-07 재검토 보완): 실행마다 고유한 연결 이름을 쓰고, 관찰·열린 트랜잭션 집계·쿼리 취소는 이 실행의 이름과 정확히 같은 연결만 대상으로 합니다.
// 가짜 sql로 쿼리에 들어가는 값만 확인합니다(실제 PostgreSQL에서 다른 실행 연결이 영향받지 않는지는 별도 실제 DB 확인).
function recordingSql() {
  const calls = [];
  const sql = (strings, ...values) => { calls.push({ text: strings.join("?").replace(/\s+/g, " "), values }); return Promise.resolve([{ n: 0 }]); };
  return { sql, calls };
}
const flatStrings = (calls) => calls.flatMap((call) => call.values.flat()).filter((value) => typeof value === "string");

test("gives every run its own connection names, ASCII within PostgreSQL's 63-byte application_name limit, with the run id kept", () => {
  const { newRunId, runSessionNames } = lockCheck;
  const first = runSessionNames(newRunId());
  const second = runSessionNames(newRunId());
  for (const names of [first, second]) {
    for (const name of Object.values(names)) {
      assert.ok(Buffer.byteLength(name, "utf8") <= 63, name);
      assert.match(name, /^[\x20-\x7e]+$/);
    }
    assert.equal(new Set(Object.values(names)).size, 3);
  }
  // 잘림이 없으므로 63바이트 안에서도 실행끼리 이름이 겹치지 않습니다.
  const cut = (name) => Buffer.from(name, "utf8").subarray(0, 63).toString("utf8");
  for (const key of ["owner", "consultation", "account"]) assert.notEqual(cut(first[key]), cut(second[key]));
  assert.throws(() => runSessionNames("not-a-run-id"));
});

test("observes, counts open transactions and cancels only this run's exact connection names (never another run's)", async () => {
  const { runSessionNames, sessionControl } = lockCheck;
  const mine = runSessionNames("aaaaaaaaaaaa");
  const theirs = runSessionNames("bbbbbbbbbbbb");
  const { sql, calls } = recordingSql();
  const control = sessionControl(sql, mine);
  await control.waitingCount(mine.account);
  await control.openCount();
  await control.cancelActive();
  const used = flatStrings(calls);
  assert.deepEqual([...new Set(used)].sort(), [mine.account, mine.consultation].sort());
  for (const name of Object.values(theirs)) assert.ok(!used.includes(name));
  for (const call of calls) assert.ok(!/ like /i.test(call.text), "접두어 비교 없이 정확히 같은 이름만");
  assert.ok(calls[2].text.includes("pg_cancel_backend") && !calls[2].text.includes("pg_terminate_backend"));
  assert.throws(() => control.waitingCount(theirs.account), /이 실행의 연결 이름이 아닙니다/);
});
