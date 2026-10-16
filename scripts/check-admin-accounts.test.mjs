// check-admin-accounts.mjs의 정리·옵션 함수와 전체 실행 테스트(T03 후속). 실제 DB·Supabase 없이 가짜 sql·로컬 HTTP 서버로 확인합니다.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it, test } from "node:test";
import { cleanupAdminTemp, parseCheckOptions, runAdminAccountCheck } from "./check-admin-accounts.mjs";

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

test("parses the auth outage option", () => {
  assert.deepEqual(parseCheckOptions([]), { withAuthOutage: false });
  assert.deepEqual(parseCheckOptions(["--with-auth-outage"]), { withAuthOutage: true });
});

test("removes only rows of the run's temporary organizations, in FK order, and their auth users plus tracked ones", async () => {
  const { sql, queries } = fakeSql({ rows: [{ id: "auth-of-temp-staff" }] });
  const { admin, deleted } = fakeAdmin();
  const result = await cleanupAdminTemp({ orgIds: ["org-a", "org-b"], authUserIds: ["tracked-stranger"] }, { sql, admin });
  assert.deepEqual(result, { failures: [], authUsersRemoved: 2 });
  assert.deepEqual(queries.map((query) => query.text.split(" ").slice(0, 3).join(" ")), [
    "select auth_user_id::text as", "delete from public.auth_password_failures", "delete from public.audit_logs", "delete from public.app_users", "delete from public.organizations", "delete from public.auth_password_failures",
  ]);
  for (const query of queries.slice(0,-1)) assert.deepEqual(query.values, [["org-a", "org-b"]]);
  assert.deepEqual(queries.at(-1).values, [["tracked-stranger","auth-of-temp-staff"]]);
  assert.deepEqual(deleted.sort(), ["auth-of-temp-staff", "tracked-stranger"]);
});

test("reports cleanup failures instead of hiding them, and treats already-missing auth users as removed", async () => {
  const { sql } = fakeSql({ failOn: "delete from public.app_users", rows: [{ id: "gone" }, { id: "stuck" }] });
  const { admin } = fakeAdmin({ gone: 404, stuck: 500 });
  const result = await cleanupAdminTemp({ orgIds: ["org-a"], authUserIds: [] }, { sql, admin });
  assert.deepEqual(result.failures, ["임시 업무 사용자 삭제 실패", "임시 인증 사용자 삭제 실패(HTTP 500)"]);
});

test("touches nothing when the run created nothing", async () => {
  const { sql, queries } = fakeSql();
  const { admin, deleted } = fakeAdmin();
  assert.deepEqual(await cleanupAdminTemp({ orgIds: [], authUserIds: [] }, { sql, admin }), { failures: [], authUsersRemoved: 0 });
  assert.equal(queries.length, 0);
  assert.equal(deleted.length, 0);
});

// ── 전체 실행(결함 4, T03 후속 검토): 공개 가입이 예상과 달리 열렸을 때 이번 실행이 만든 사용자만 추적·삭제하는지 ──
// 로컬 HTTP 서버로 함수·Auth(공개 가입·관리 API)·Mailpit을 흉내 내고, DB는 가짜 SQL(또는 닿지 않는 주소)로 둡니다. 실제 Supabase는 쓰지 않습니다.
// 임시 관리자 생성(Auth 관리 API)이 500으로 실패하게 해 검사가 중간에 멈추는 경로도 함께 확인합니다.
const secretKey = "sb_secret_synthetic_admin_check_key";
const publishableKey = "sb_publishable_synthetic_admin_check";
const dbUrl = "postgresql://synthetic:synthetic-admin-db-secret@127.0.0.1:9/postgres";
const signupToken = "signup-session-token-should-not-print";
const signupUserId = "00000000-0000-4000-8000-00000000f00d";
const fake = { signup: "blocked", deleteStatus: 200, users: new Map(), deletes: [] };
let server;
let baseUrl;
const workDir = mkdtempSync(join(tmpdir(), "outfoot-check-admin-accounts-"));
const statusFile = join(workDir, "status.json");

before(async () => {
  server = createServer((request, response) => {
    let raw = "";
    request.on("data", (chunk) => { raw += chunk; });
    request.on("end", () => {
      const send = (status, body) => { response.writeHead(status, { "content-type": "application/json" }); response.end(JSON.stringify(body)); };
      const url = request.url ?? "";
      if (url.startsWith("/functions/v1/api/v1/health")) return send(200, { data: { integrations: { auth: "CONFIGURED", database: "CONFIGURED" } } });
      if (url.startsWith("/auth/v1/signup")) {
        if (fake.signup === "blocked") return send(422, { error_code: "signup_disabled" });
        const requested = JSON.parse(raw || "{}").email;
        const email = fake.signup === "mismatch" ? "someone.else@staff.outfoot.test" : requested;
        fake.users.set(signupUserId, { email });
        return send(200, { id: signupUserId, email, access_token: signupToken });
      }
      if (url === "/auth/v1/admin/users" && request.method === "POST") return send(500, { code: 500, msg: "synthetic failure" });
      if (url.startsWith("/auth/v1/admin/users/") && request.method === "DELETE") {
        const id = url.split("/").pop();
        fake.deletes.push(id);
        if (fake.deleteStatus === 200) fake.users.delete(id);
        return send(fake.deleteStatus, {});
      }
      if (url.startsWith("/api/v1/messages")) return send(200, { total: 0 });
      return send(404, {});
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
  writeFileSync(statusFile, JSON.stringify({ API_URL: baseUrl, DB_URL: dbUrl, SECRET_KEY: secretKey, PUBLISHABLE_KEY: publishableKey, MAILPIT_URL: baseUrl }));
});
after(() => {
  server?.close();
  rmSync(workDir, { recursive: true, force: true });
});

/** 가짜 SQL: 쿼리를 기록하고, 인증 사용자 잔여 수는 가짜 Auth의 사용자로 셉니다. */
function fakeSqlFactory() {
  return () => {
    const sql = (strings, ...values) => {
      const text = strings.join("?").replace(/\s+/g, " ").trim();
      if (text.includes("from auth.users where lower(email) like")) {
        const prefix = String(values[0]).replace(/%$/, "");
        return Promise.resolve([{ n: [...fake.users.values()].filter((user) => user.email.startsWith(prefix)).length }]);
      }
      return Promise.resolve(text.includes("count(*)") ? [{ n: 0 }] : []);
    };
    sql.end = async () => undefined;
    return sql;
  };
}

async function runInProcess(mode, deleteStatus = 200) {
  Object.assign(fake, { signup: mode, deleteStatus, users: new Map(), deletes: [] });
  const lines = [];
  const local = { apiUrl: baseUrl, dbUrl, secretKey, publishableKey, mailpitUrl: baseUrl };
  const result = await runAdminAccountCheck({ local, domain: "staff.outfoot.test" }, { sqlFactory: fakeSqlFactory(), out: (line) => lines.push(line) });
  return { ...result, output: lines.join("\n") };
}

const assertNoSecrets = (text) => {
  for (const secret of [secretKey, publishableKey, dbUrl, "synthetic-admin-db-secret", signupToken]) assert.ok(!text.includes(secret), "출력에 비밀값·응답 원문이 없어야 합니다");
};

describe("check-admin-accounts 전체 실행: 공개 가입이 예상과 달리 성공할 때", () => {
  it("이번 실행이 요청한 이메일과 같은 가입 사용자는 검사가 중간에 멈춰도 최종 정리에서 지우고 실패로 집계한다", async () => {
    const { summary, output } = await runInProcess("succeeds");
    assert.deepEqual(fake.deletes, [signupUserId]);
    assert.equal(fake.users.size, 0);
    assert.match(output, /실패\t공개 회원가입 여전히 차단\tHTTP 200/);
    assert.match(output, /미완료\t검사 실행/);
    assert.match(output, /통과\t정리 뒤 이번 실행의 업무 사용자·인증 사용자 남지 않음/);
    assert.match(output, /정리 실패 0/);
    assert.equal(summary.exitCode, 1);
    assertNoSecrets(output);
  });

  it("응답 사용자의 이메일이 요청과 다르면 지우지 않고(이번 실행이 만든 것인지 모름) 미완료로 드러낸다", async () => {
    const { summary, output } = await runInProcess("mismatch");
    assert.deepEqual(fake.deletes, []);
    assert.match(output, /미완료\t예상 밖 가입 사용자 정리\t/);
    assert.notEqual(summary.exitCode, 0);
    assertNoSecrets(output);
  });

  it("가입 사용자 삭제가 실패하면 정리 실패·잔여 사용자를 숨기지 않고 비정상 종료한다", async () => {
    const { summary, output, cleanupFailures } = await runInProcess("succeeds", 500);
    assert.deepEqual(fake.deletes, [signupUserId]);
    assert.deepEqual(cleanupFailures, ["임시 인증 사용자 삭제 실패(HTTP 500)"]);
    assert.match(output, /정리 실패\t임시 인증 사용자 삭제 실패\(HTTP 500\)/);
    assert.match(output, /실패\t정리 뒤 이번 실행의 업무 사용자·인증 사용자 남지 않음\t남은 행 1/);
    assert.match(output, /정리 실패 1/);
    assert.ok(!/삭제 완료/.test(output));
    assert.notEqual(summary.exitCode, 0);
    assertNoSecrets(output);
  });

  it("가입이 차단되면 아무것도 지우지 않는다", async () => {
    const { output } = await runInProcess("blocked");
    assert.deepEqual(fake.deletes, []);
    assert.match(output, /통과\t공개 회원가입 여전히 차단\tHTTP 422 signup_disabled/);
    assertNoSecrets(output);
  });

  const runCli = (file) => new Promise((resolve) => {
    const child = spawn(process.execPath, ["scripts/check-admin-accounts.mjs"], { env: { PATH: process.env.PATH, OUTFOOT_SUPABASE_STATUS_FILE: file } });
    let out = "";
    let err = "";
    child.stdout.on("data", (chunk) => { out += chunk; });
    child.stderr.on("data", (chunk) => { err += chunk; });
    child.on("close", (exitCode) => resolve({ code: exitCode, stdout: out, stderr: err }));
  });

  it("CLI: 원격 주소 상태는 아무 요청도 보내지 않고 거부한다", async () => {
    Object.assign(fake, { signup: "succeeds", deleteStatus: 200, users: new Map(), deletes: [] });
    const remoteFile = join(workDir, "remote.json");
    writeFileSync(remoteFile, JSON.stringify({ API_URL: "https://example.supabase.co", DB_URL: dbUrl, SECRET_KEY: secretKey, PUBLISHABLE_KEY: publishableKey }));
    const { code, stdout, stderr } = await runCli(remoteFile);
    assert.equal(code, 2);
    assert.match(stderr, /검사 미완료/);
    assert.equal(fake.users.size, 0);
    assert.deepEqual(fake.deletes, []);
    assertNoSecrets(stdout + stderr);
  });

  it("CLI: DB에 닿지 않아 검사가 멈춰도 가입 사용자를 정리하고 비정상 종료하며 비밀값을 출력하지 않는다", async () => {
    Object.assign(fake, { signup: "succeeds", deleteStatus: 200, users: new Map(), deletes: [] });
    const { code, stdout, stderr } = await runCli(statusFile);
    assert.notEqual(code, 0);
    assert.deepEqual(fake.deletes, [signupUserId]);
    assert.match(stdout, /실패\t공개 회원가입 여전히 차단/);
    assert.match(stdout, /결과: 실패/);
    assertNoSecrets(stdout + stderr);
  });
});
