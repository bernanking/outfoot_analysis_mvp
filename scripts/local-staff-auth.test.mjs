// 로컬 직원 인증 준비·검사 스크립트의 판정 함수 테스트(T03). 네트워크·DB 없이 실행합니다.
import assert from "node:assert/strict";
import { test } from "node:test";
import { resign, summarizeChecks, tamperPayload, tamperSignature } from "./check-staff-auth.mjs";
import { isLocalDbUrl, isLocalHttpUrl, readLocalSupabase } from "./local-supabase.mjs";
import { planAuthUser } from "./setup-local-staff-auth.mjs";

const email = "practitioner.kim@staff.outfoot.test";

test("plans create, update and relink without duplicating auth users", () => {
  assert.deepEqual(planAuthUser({ email, byId: null, byEmail: null, byEmailLinkedToOther: false }), { action: "CREATE", relink: true });
  assert.deepEqual(planAuthUser({ email, byId: { id: "a", email }, byEmail: { id: "a", email }, byEmailLinkedToOther: false }),
    { action: "UPDATE", authUserId: "a", updateEmail: false, relink: false });
  // 이전 실행이 사용자를 만들고 연결 전에 멈춘 경우: 이메일로 찾은 사용자를 다시 연결
  assert.deepEqual(planAuthUser({ email, byId: null, byEmail: { id: "b", email }, byEmailLinkedToOther: false }),
    { action: "UPDATE", authUserId: "b", updateEmail: false, relink: true });
  // 아이디가 바뀐 경우: 연결된 사용자의 이메일을 새 매핑으로 바꿈
  assert.deepEqual(planAuthUser({ email, byId: { id: "a", email: "old.id@staff.outfoot.test" }, byEmail: null, byEmailLinkedToOther: false }),
    { action: "UPDATE", authUserId: "a", updateEmail: true, relink: false });
});

test("refuses to guess when mappings conflict", () => {
  assert.equal(planAuthUser({ email, byId: { id: "a", email: "x@staff.outfoot.test" }, byEmail: { id: "b", email }, byEmailLinkedToOther: false }).action, "CONFLICT");
  assert.equal(planAuthUser({ email, byId: null, byEmail: { id: "b", email }, byEmailLinkedToOther: true }).action, "CONFLICT");
});

test("only accepts local Supabase addresses", () => {
  assert.equal(isLocalHttpUrl("http://127.0.0.1:54321"), true);
  assert.equal(isLocalHttpUrl("https://abc.supabase.co"), false);
  assert.equal(isLocalDbUrl("postgresql://synthetic:synthetic@127.0.0.1:54322/postgres"), true);
  assert.equal(isLocalDbUrl("postgresql://synthetic:synthetic@db.abc.supabase.co:5432/postgres"), false);
  const remote = readLocalSupabase(() => ({ status: 0, stdout: JSON.stringify({ API_URL: "https://abc.supabase.co", DB_URL: "postgresql://u:p@127.0.0.1:54322/postgres", SECRET_KEY: "s", PUBLISHABLE_KEY: "p" }) }));
  assert.equal(remote.ok, false);
  assert.ok(!remote.reason.includes("abc.supabase.co"));
  const remoteDb = readLocalSupabase(() => ({ status: 0, stdout: JSON.stringify({ API_URL: "http://127.0.0.1:54321", DB_URL: "postgresql://u:p@db.abc.supabase.co:5432/postgres", SECRET_KEY: "s", PUBLISHABLE_KEY: "p" }) }));
  assert.equal(remoteDb.ok, false);
  assert.equal(readLocalSupabase(() => ({ status: 1, stdout: "" })).ok, false);
});

test("summarizes failures, incomplete checks and cleanup failures as not passing", () => {
  assert.equal(summarizeChecks([{ outcome: "PASS" }], { cleanupOk: true }).exitCode, 0);
  assert.equal(summarizeChecks([{ outcome: "PASS" }, { outcome: "FAIL" }], { cleanupOk: true }).exitCode, 1);
  assert.equal(summarizeChecks([{ outcome: "PASS" }, { outcome: "INCOMPLETE" }], { cleanupOk: true }).exitCode, 2);
  assert.equal(summarizeChecks([{ outcome: "PASS" }], { cleanupOk: false }).exitCode, 3);
});

test("builds tampered tokens that keep the original structure", () => {
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const token = `${encode({ alg: "ES256", kid: "k" })}.${encode({ sub: "a", aud: "authenticated" })}.${"A".repeat(86)}`;
  const forged = tamperPayload(token, { sub: "b" });
  assert.equal(forged.split(".")[0], token.split(".")[0]);
  assert.equal(forged.split(".")[2], token.split(".")[2]);
  assert.equal(JSON.parse(Buffer.from(forged.split(".")[1], "base64url")).sub, "b");
  assert.notEqual(tamperSignature(token), token);
  const hs = resign(token, { alg: "HS256", secret: "synthetic-secret" });
  assert.equal(JSON.parse(Buffer.from(hs.split(".")[0], "base64url")).alg, "HS256");
  const es = resign(token, { alg: "ES256", kid: "k" });
  assert.equal(Buffer.from(es.split(".")[2], "base64url").length, 64);
});
