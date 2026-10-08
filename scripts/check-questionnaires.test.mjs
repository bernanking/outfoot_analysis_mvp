// check-questionnaires.mjs의 합성 답변·로그 검사 도우미 테스트(T07). 실제 서버 판정은 로컬 Supabase에서 `npm run questionnaires:check-local`로 실행합니다.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { currentQuestionnaire, validateAnswers } from "../packages/questionnaire-definitions/src/index.ts";
import { checkGatewayLogs, countLeaks, runQuestionnaireCheck, syntheticAnswers } from "./check-questionnaires.mjs";

test("builds synthetic answers that pass the current definition for each type and for both", () => {
  for (const types of [["NAIL"], ["PAIN_INSOLE"], ["NAIL", "PAIN_INSOLE"]]) {
    const result = validateAnswers(currentQuestionnaire, syntheticAnswers("marker", types));
    assert.equal(result.ok, true, JSON.stringify(result.ok ? {} : result.fieldErrors));
  }
  assert.match(syntheticAnswers("marker").C02, /marker/);
});

test("counts leaked secrets without returning their values", () => {
  assert.equal(countLeaks("a-token-b", ["token", "absent", ""]), 1);
  assert.equal(countLeaks("", ["x"]), 0);
});

// 모두 합성 canary. assert에 원문/오류/출력을 넘기지 않아 회귀 실패 보고에도 노출되지 않습니다.
const canaries = ["synthetic-private-canary", "postgres://synthetic:private@localhost:1/synthetic", "synthetic-query-canary", "synthetic-stack-canary"];
const injectedError = (code = canaries[0]) => Object.assign(new Error(canaries.join(" ")), { code, query: canaries[2], stack: canaries[3], name: canaries[0] });
const noLeak = (value) => assert.equal(canaries.some((canary) => String(value).includes(canary)), false, "sensitive canary must not appear in output");
const local = { apiUrl: "http://127.0.0.1:1", dbUrl: canaries[1], secretKey: "synthetic-key", publishableKey: "synthetic-public" };

function gatewayWithFakeDocker(source) {
  const dir = mkdtempSync(join(tmpdir(), "outfoot-questionnaire-logs-"));
  const previousPath = process.env.PATH;
  try {
    writeFileSync(join(dir, "docker"), `#!${process.execPath}\n${source}`, { mode: 0o700 });
    process.env.PATH = `${dir}:${previousPath}`;
    const result = checkGatewayLogs(new Date("2026-10-08T00:00:00Z"), [canaries[0]]);
    noLeak(JSON.stringify(result));
    return result;
  } finally {
    process.env.PATH = previousPath;
    rmSync(dir, { recursive: true, force: true });
  }
}

const publicPathOutput = "process.stdout.write('/public/questionnaire/submit\\n');";
test("gateway checks both successfully collected stdout and stderr for leaks", () => {
  const result = gatewayWithFakeDocker(`${publicPathOutput} process.stderr.write(${JSON.stringify(canaries[0])});`);
  assert.equal(result.outcome, "FAIL");
});

test("gateway passes only after complete clean stdout and stderr collection", () => {
  const result = gatewayWithFakeDocker("process.stdout.write('synthetic stdout\\n'); process.stderr.write('/public/questionnaire/submit\\n');");
  assert.equal(result.outcome, "PASS");
});

test("gateway partial stdout containing the request path cannot pass a nonzero exit", () => {
  const result = gatewayWithFakeDocker(`${publicPathOutput} process.stderr.write('synthetic collection failure'); process.exitCode = 1;`);
  assert.equal(result.outcome, "INCOMPLETE");
});

test("gateway maxBuffer truncation cannot pass even when the partial output contains the request path", () => {
  const result = gatewayWithFakeDocker(`${publicPathOutput} process.stdout.write('x'.repeat(65 * 1024 * 1024));`);
  assert.equal(result.outcome, "INCOMPLETE");
});

test("gateway signal interruption cannot pass with partial path output", () => {
  const result = gatewayWithFakeDocker(`${publicPathOutput} process.kill(process.pid, 'SIGTERM');`);
  assert.equal(result.outcome, "INCOMPLETE");
});

test("gateway spawn failure is incomplete without exposing command errors", () => {
  const dir = mkdtempSync(join(tmpdir(), "outfoot-questionnaire-no-docker-"));
  const previousPath = process.env.PATH;
  try {
    process.env.PATH = dir;
    const result = checkGatewayLogs(new Date("2026-10-08T00:00:00Z"), [canaries[0]]);
    noLeak(JSON.stringify(result));
    assert.equal(result.outcome, "INCOMPLETE");
  } finally { process.env.PATH = previousPath; rmSync(dir, { recursive: true, force: true }); }
});

function failureHarness({ failAt = "first", endFails = false, cleanupFails = false, seedCheckFails = false, leftoversFail = false } = {}) {
  const state = { ended: 0, seedQueries: 0, leftovers: 0, authDeleted: [], deletes: [], insertedOrgs: [], lines: [], queries: [] };
  const authId = "00000000-0000-4000-8000-000000000002";
  const sql = async (strings, ...values) => {
    const query = strings.join("?");
    state.queries.push(query);
    if (failAt === "first" || (failAt === "persistent" && state.insertedOrgs.length > 0)) throw injectedError("ECONNREFUSED");
    if (query.includes("coalesce(md5")) {
      state.seedQueries += 1;
      if (seedCheckFails && state.seedQueries > 1) throw injectedError();
      return [{ consultations: "seed-fingerprint", submissions: 0, audits: 0 }];
    }
    if (query.includes("insert into public.organizations")) { state.insertedOrgs.push(...values); return []; }
    if (query.includes("insert into public.app_users")) throw injectedError();
    if (query.startsWith("select auth_user_id")) return [{ id: authId }];
    if (query.startsWith("delete")) {
      state.deletes.push({ query, values });
      if (cleanupFails) throw injectedError();
      return [];
    }
    if (query.includes("as orgs")) {
      state.leftovers += 1;
      if (leftoversFail) throw injectedError();
      return [{ orgs: 0, submissions: 0 }];
    }
    throw new Error("unexpected synthetic query");
  };
  sql.end = async () => { state.ended += 1; if (endFails) throw injectedError(); };
  const deps = {
    sqlFactory: () => sql,
    callJson: async () => ({ status: 200, body: {} }),
    authAdmin: () => ({ createUser: async () => ({ ok: true, status: 201, user: { id: authId } }), deleteUser: async (id) => { state.authDeleted.push(id); return { ok: true, status: 200 }; } }),
    out: (line) => state.lines.push(line),
  };
  return { state, deps, authId };
}

async function runFailureCase(options) {
  const harness = failureHarness(options);
  let result;
  let threw = false;
  try { result = await runQuestionnaireCheck({ local }, harness.deps); } catch { threw = true; }
  noLeak(harness.state.lines.join("\n"));
  assert.equal(threw, false, "runner must return a summary without exposing a rejection");
  assert.equal(harness.state.ended, 1, "owned connection end must be attempted exactly once");
  assert.equal(harness.state.lines.some((line) => line.startsWith("요약:")), true);
  assert.equal(result.summary.ok, false);
  return { ...harness, result };
}

test("first DB connection failure still closes and reports an incomplete summary", async () => {
  const { result, state } = await runFailureCase({ failAt: "first" });
  assert.equal(result.summary.exitCode, 2);
  assert.equal(state.deletes.length, 0);
  assert.equal(state.authDeleted.length, 0);
});

test("mid-run failure cleans only this run's recorded organizations and auth users", async () => {
  const { result, state, authId } = await runFailureCase({ failAt: "middle" });
  assert.equal(result.summary.exitCode, 2);
  assert.deepEqual(state.authDeleted, [authId]);
  assert.equal(state.deletes.length, 8);
  assert.equal(state.deletes.every(({ query, values }) => query.includes("= any(") && values.length === 1 && JSON.stringify(values[0]) === JSON.stringify(state.insertedOrgs)), true);
});

test("persistent DB failure records cleanup, seed and leftover failures and still ends", async () => {
  const { result, state } = await runFailureCase({ failAt: "persistent" });
  assert.equal(result.summary.exitCode, 3);
  assert.equal(state.authDeleted.length, 1);
  assert.equal(result.records.some((item) => item.label === "seed 보존 확인" && item.outcome === "INCOMPLETE"), true);
  assert.equal(result.records.some((item) => item.label === "정리 잔여 확인" && item.outcome === "INCOMPLETE"), true);
});

test("seed check failure does not skip the independent leftover query or connection close", async () => {
  const { result, state } = await runFailureCase({ failAt: "middle", seedCheckFails: true });
  assert.equal(state.leftovers, 1);
  assert.equal(result.summary.exitCode, 2);
});

test("leftover check failure still reports a summary and closes its connection", async () => {
  const { result } = await runFailureCase({ failAt: "middle", leftoversFail: true });
  assert.equal(result.summary.exitCode, 2);
});

test("connection end failure is recorded without replacing earlier failure or losing summary", async () => {
  const { result } = await runFailureCase({ failAt: "middle", endFails: true });
  assert.equal(result.summary.exitCode, 3);
  assert.equal(result.records.some((item) => item.label === "DB 연결 종료" && item.outcome === "INCOMPLETE"), true);
});

test("cleanup deletion failures remain nonpassing even when leftover query returns zero", async () => {
  const { result } = await runFailureCase({ failAt: "middle", cleanupFails: true });
  assert.equal(result.summary.exitCode, 3);
});

test("invalid local config refuses all dependencies and still produces an incomplete summary", async () => {
  let calls = 0;
  const lines = [];
  const result = await runQuestionnaireCheck({ local: { ...local, dbUrl: "postgres://synthetic.invalid/blocked" } }, {
    sqlFactory: () => { calls += 1; throw injectedError(); },
    callJson: async () => { calls += 1; throw injectedError(); },
    out: (line) => lines.push(line),
  });
  assert.equal(calls, 0);
  assert.equal(result.summary.exitCode, 2);
  assert.equal(lines.some((line) => line.startsWith("요약:")), true);
  noLeak(lines.join("\n"));
});

// 실제 CLI 진입점까지 별도 프로세스로 실행합니다. postgres만 가짜로 대체하고 fetch도 차단합니다.
// 실제 Supabase/DB/Docker/서버로 연결하는 테스트가 아닙니다.
function cliWithFailure(mode) {
  const dir = mkdtempSync(join(tmpdir(), "outfoot-questionnaire-cli-"));
  try {
    const statusFile = join(dir, "status.json");
    const hookFile = join(dir, "hook.mjs");
    writeFileSync(statusFile, JSON.stringify({ API_URL: local.apiUrl, DB_URL: local.dbUrl, SECRET_KEY: local.secretKey, PUBLISHABLE_KEY: local.publishableKey }));
    const source = `const error = () => Object.assign(new Error(${JSON.stringify(canaries.join(" "))}), { code: ${JSON.stringify(canaries[0])}, name: ${JSON.stringify(canaries[0])}, query: ${JSON.stringify(canaries[2])}, stack: ${JSON.stringify(canaries[3])} });
      export default function postgres() {
        if (${JSON.stringify(mode)} === 'factory') throw error();
        const sql = async () => { throw error(); };
        sql.end = async () => { console.log('synthetic connection close attempted'); };
        return sql;
      }`;
    const statusSource = `export * from ${JSON.stringify(new URL("./local-supabase.mjs", import.meta.url).href)};
      export function readLocalSupabase() { throw Object.assign(new Error(${JSON.stringify(canaries.join(" "))}), { code: ${JSON.stringify(canaries[0])}, stack: ${JSON.stringify(canaries[3])} }); }`;
    writeFileSync(hookFile, `import { registerHooks } from 'node:module';
      globalThis.fetch = async () => new Response('{}', { status: 200 });
      registerHooks({ resolve(specifier, context, next) {
        if (${JSON.stringify(mode)} === 'status' && specifier === './local-supabase.mjs') return { url: ${JSON.stringify(`data:text/javascript,${encodeURIComponent(statusSource)}`)}, shortCircuit: true };
        return specifier === 'postgres' ? { url: ${JSON.stringify(`data:text/javascript,${encodeURIComponent(source)}`)}, shortCircuit: true } : next(specifier, context);
      } });`);
    return spawnSync(process.execPath, ["--import", hookFile, "scripts/check-questionnaires.mjs"], { encoding: "utf8", timeout: 15000, maxBuffer: 1024 * 1024, env: { ...process.env, OUTFOOT_SUPABASE_STATUS_FILE: statusFile } });
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

for (const mode of ["status", "factory", "query"]) test(`complete CLI ${mode} failure never prints error message, stack, SQL or connection URL`, () => {
  const result = cliWithFailure(mode);
  const output = `${result.stdout ?? ""}${result.stderr ?? ""}`;
  noLeak(output);
  assert.equal(result.error === undefined, true, "synthetic child must finish without tool error");
  assert.equal(result.status, 2);
  assert.equal(output.includes("요약:"), true, "CLI failure must include a final summary");
  if (mode === "query") assert.equal(output.includes("synthetic connection close attempted"), true);
});
