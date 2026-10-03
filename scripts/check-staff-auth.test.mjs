// check-staff-auth.mjs 전체 실행 회귀 테스트(결함 5, T03 1단계 검토 보완).
// 로컬 HTTP 서버로 Auth·함수·Mailpit 응답을 흉내 내고, 스크립트를 별도 프로세스로 실행해 종료 코드와 출력을 확인합니다.
// 실제 Supabase·DB·네트워크 밖 호출은 쓰지 않습니다. 로컬 주소 검사는 그대로 적용됩니다.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { cleanupTemp, summarizeChecks, trackSignupUser } from "./check-staff-auth.mjs";

const secretKey = "sb_secret_synthetic_test_key_value";
const publishableKey = "sb_publishable_synthetic_test_key";
const dbUrl = "postgresql://synthetic:synthetic-db-secret@127.0.0.1:9/postgres";
const wrongPassword = "WrongSynthetic123";

let server;
let baseUrl;
let mode = "login-fails";
const deletes = [];
let signupUserId = null;
const workDir = mkdtempSync(join(tmpdir(), "outfoot-check-staff-auth-"));
const statusFile = join(workDir, "status.json");

before(async () => {
  server = createServer((request, response) => {
    const send = (status, body) => { response.writeHead(status, { "content-type": "application/json" }); response.end(JSON.stringify(body)); };
    const url = request.url ?? "";
    if (url.startsWith("/functions/v1/api/v1/health")) {
      return mode === "function-down" ? send(503, { error: "down" }) : send(200, { data: { integrations: { auth: "CONFIGURED", database: "CONFIGURED" } } });
    }
    if (url.startsWith("/auth/v1/signup")) {
      if (!mode.startsWith("signup-succeeds")) return send(422, { error_code: "signup_disabled" });
      // 예상과 달리 공개 가입이 열려 사용자가 만들어진 경우(요청한 이메일 그대로 돌려줌)
      let raw = "";
      request.on("data", (chunk) => { raw += chunk; });
      request.on("end", () => {
        signupUserId = "00000000-0000-4000-8000-00000000f00d";
        send(200, { id: signupUserId, email: JSON.parse(raw || "{}").email, access_token: "signup-session-token-should-not-print" });
      });
      return;
    }
    if (url.startsWith("/auth/v1/admin/users/") && request.method === "DELETE") {
      deletes.push(url.split("/").pop());
      return mode === "signup-succeeds-delete-fails" ? send(500, {}) : send(200, {});
    }
    if (url.startsWith("/auth/v1/token")) return send(400, { error_code: "invalid_credentials" });
    if (url.startsWith("/api/v1/messages")) return send(200, { total: 0 });
    return send(404, {});
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
  writeFileSync(statusFile, JSON.stringify({ API_URL: baseUrl, DB_URL: dbUrl, SECRET_KEY: secretKey, PUBLISHABLE_KEY: publishableKey, ANON_KEY: "anon-synthetic", JWT_SECRET: "jwt-synthetic-secret", MAILPIT_URL: baseUrl }));
});
after(() => {
  server?.close();
  rmSync(workDir, { recursive: true, force: true });
});

function runScript(env) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ["scripts/check-staff-auth.mjs"], { env: { PATH: process.env.PATH, OUTFOOT_SUPABASE_STATUS_FILE: statusFile, ...env } });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => { stdout += chunk; });
    child.stderr.on("data", (chunk) => { stderr += chunk; });
    child.on("close", (code) => resolve({ code, stdout, stderr }));
  });
}

const assertNoSecrets = (text) => {
  for (const secret of [wrongPassword, secretKey, publishableKey, dbUrl, "synthetic-db-secret", "jwt-synthetic-secret"]) assert.ok(!text.includes(secret), "출력에 비밀값이 없어야 합니다");
};

describe("check-staff-auth 전체 실행", () => {
  it("로그인이 모두 실패하면 집계·정리를 거쳐 비정상 종료한다", async () => {
    mode = "login-fails";
    const { code, stdout, stderr } = await runScript({ LOCAL_STAFF_PASSWORD: wrongPassword });
    assert.equal(code, 1);
    assert.match(stdout, /실패\t아이디 정규화 후 로그인/);
    assert.match(stdout, /미완료\t이후 \/me 검사/);
    assert.match(stdout, /정리: 검사가 만든 임시 데이터 없음/);
    assert.match(stdout, /요약: 통과 \d+ · 실패 [1-9]\d* · 미완료 [1-9]\d* · 정리 실패 0/);
    assert.match(stdout, /결과: 실패/);
    assertNoSecrets(stdout + stderr);
  });

  it("함수가 응답하지 않아도 종료 코드 0이 아니며 정리·집계를 출력한다", async () => {
    mode = "function-down";
    const { code, stdout, stderr } = await runScript({ LOCAL_STAFF_PASSWORD: wrongPassword });
    assert.equal(code, 2);
    assert.match(stdout, /미완료\t함수 응답\tHTTP 503/);
    assert.match(stdout, /결과: 실패/);
    assertNoSecrets(stdout + stderr);
  });

  it("공개 가입이 예상과 달리 성공하면 그 사용자도 정리하고 실패로 집계한다", async () => {
    mode = "signup-succeeds";
    deletes.length = 0;
    const { code, stdout, stderr } = await runScript({ LOCAL_STAFF_PASSWORD: wrongPassword });
    assert.notEqual(code, 0);
    assert.match(stdout, /실패\t공개 회원가입 차단\tHTTP 200/);
    assert.deepEqual(deletes, [signupUserId]);
    assert.match(stdout, /정리: 검사가 만든 임시 합성 기관·직원·인증 사용자 삭제 완료/);
    assert.match(stdout, /정리 실패 0/);
    assertNoSecrets(stdout + stderr);
    assert.ok(!(stdout + stderr).includes("signup-session-token-should-not-print"));
  });

  it("예상 밖 가입 사용자 삭제가 실패하면 정리 실패로 드러내고 비정상 종료한다", async () => {
    mode = "signup-succeeds-delete-fails";
    deletes.length = 0;
    const { code, stdout, stderr } = await runScript({ LOCAL_STAFF_PASSWORD: wrongPassword });
    assert.notEqual(code, 0);
    assert.deepEqual(deletes, [signupUserId]);
    assert.match(stdout, /정리 실패\t임시 인증 사용자 삭제 실패\(HTTP 500\)/);
    assert.match(stdout, /정리 실패 1/);
    assertNoSecrets(stdout + stderr);
  });

  it("원격 주소 상태는 실행하지 않는다", async () => {
    const remoteFile = join(workDir, "remote.json");
    writeFileSync(remoteFile, JSON.stringify({ API_URL: "https://example.supabase.co", DB_URL: dbUrl, SECRET_KEY: secretKey, PUBLISHABLE_KEY: publishableKey }));
    const { code, stdout, stderr } = await runScript({ LOCAL_STAFF_PASSWORD: wrongPassword, OUTFOOT_SUPABASE_STATUS_FILE: remoteFile });
    assert.equal(code, 2);
    assert.match(stderr, /로컬 API 주소가 아닙니다/);
    assertNoSecrets(stdout + stderr);
  });
});

describe("검사용 임시 데이터 정리", () => {
  it("만든 것만 지우고, 실패한 정리 항목을 숨기지 않는다", async () => {
    const failingSql = async () => { throw new Error("db down"); };
    const admin = { deleteUser: async () => ({ ok: false, status: 500 }) };
    const failures = await cleanupTemp({ orgId: "o", appUserId: "u", orgCreated: true, userCreated: true, authUserIds: ["a"] }, { sql: failingSql, admin });
    assert.deepEqual(failures, ["임시 업무 사용자 행 삭제 실패", "임시 기관 행 삭제 실패", "임시 인증 사용자 삭제 실패(HTTP 500)"]);
    assert.equal(summarizeChecks([{ outcome: "PASS" }], { cleanupOk: failures.length === 0 }).exitCode, 3);
    const calls = [];
    const recordingSql = async (strings) => { calls.push(strings.join("?")); return []; };
    assert.deepEqual(await cleanupTemp({ orgId: "o", appUserId: "u", orgCreated: false, userCreated: false, authUserIds: [] }, { sql: recordingSql, admin }), []);
    assert.deepEqual(calls, []);
  });
});

describe("예상 밖 공개 가입 응답 추적", () => {
  it("이번 실행이 요청한 이메일의 사용자만 정리 대상으로 삼는다", () => {
    assert.deepEqual(trackSignupUser({ status: 422, body: { error_code: "signup_disabled" } }, "t@x.test"), { userId: null, unconfirmed: false });
    assert.deepEqual(trackSignupUser({ status: 200, body: { id: "u1", email: "T@X.test" } }, "t@x.test"), { userId: "u1", unconfirmed: false });
    assert.deepEqual(trackSignupUser({ status: 200, body: { user: { id: "u2", email: "t@x.test" }, session: {} } }, "t@x.test"), { userId: "u2", unconfirmed: false });
    assert.deepEqual(trackSignupUser({ status: 200, body: { id: "u3", email: "someone.else@x.test" } }, "t@x.test"), { userId: null, unconfirmed: true });
    assert.deepEqual(trackSignupUser({ status: 200, body: null }, "t@x.test"), { userId: null, unconfirmed: true });
  });
});
