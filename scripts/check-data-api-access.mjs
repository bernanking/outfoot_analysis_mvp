// 로컬 Supabase의 Data API(PostgREST)로 업무 테이블을 직접 조회·변경할 수 없는지 확인합니다(AT-26 일부, T02. T03 후속에서 감사 기록 테이블 추가).
// 실행: npm run db:check-access  (로컬 Supabase가 실행 중이어야 함, 원격 환경에는 쓰지 않음)
//
// 판정(2xx가 아니라는 이유만으로 차단 성공으로 보지 않음):
// - 테이블 요청: 역할별 기대 HTTP 상태와 42501이 함께 맞을 때만 차단 확인(PostgREST: 42501은 인증된 요청 403, 아니면 401).
// - RPC: 404 PGRST202(비노출)일 때만 차단 확인. 실행 권한 회수는 pgTAP(npm run db:test)에서 확인.
// - 그 밖의 결과(인증 실패·형식 오류·제약 오류·서버 오류·네트워크 실패·상태 불일치)는 검사 미완료, 2xx는 접근 허용, 사용자 삭제 실패는 정리 실패.
// - 키·토큰·비밀번호·응답 본문은 출력하지 않습니다.
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

// outfoot_api(T03 서버 전용 역할)는 로컬 서명 비밀로 role 클레임을 위조해도 PostgREST 연결 역할(authenticator)이 그 역할로 바꿀 수 없어
// 403·42501(permission denied to set role)이어야 합니다. 함수는 Data API가 아니라 DB 직접 연결로 이 역할을 씁니다.
export const expectedTableStatus = { anon: 401, authenticated: 403, service_role: 403, outfoot_api: 403, outfoot_worker: 403 };

export function classifyTableResponse(roleKind, response) {
  if (response.networkError) return { outcome: "INCOMPLETE", reason: "네트워크 실패" };
  if (response.status >= 200 && response.status < 300) return { outcome: "ALLOWED", reason: "2xx 응답" };
  if (response.code === "42501" && response.status === expectedTableStatus[roleKind]) return { outcome: "BLOCKED", reason: "권한 없음(42501)" };
  if (response.code === "42501") return { outcome: "INCOMPLETE", reason: `권한 오류의 HTTP 상태가 기대(${expectedTableStatus[roleKind]})와 다름` };
  if (response.status >= 500) return { outcome: "INCOMPLETE", reason: "서버 오류" };
  if (/^PGRST3\d\d$/.test(response.code) || response.status === 401) return { outcome: "INCOMPLETE", reason: "인증 실패" };
  if (/^23\d{3}$/.test(response.code)) return { outcome: "INCOMPLETE", reason: "제약 오류(권한 검사 전 단계 아님)" };
  if (/^PGRST[12]\d\d$/.test(response.code) || response.status === 400) return { outcome: "INCOMPLETE", reason: "요청 형식 오류" };
  return { outcome: "INCOMPLETE", reason: "예상하지 않은 응답" };
}

export function classifyRpcResponse(response) {
  if (response.networkError) return { outcome: "INCOMPLETE", reason: "네트워크 실패" };
  if (response.status >= 200 && response.status < 300) return { outcome: "ALLOWED", reason: "2xx 응답" };
  if (response.status === 404 && response.code === "PGRST202") return { outcome: "BLOCKED", reason: "Data API에 노출되지 않음(PGRST202)" };
  return { outcome: "INCOMPLETE", reason: "비노출 응답이 아님" };
}

export function summarize(records, { setupComplete, cleanupOk }) {
  const count = (outcome) => records.filter((record) => record.outcome === outcome).length;
  const allowed = count("ALLOWED");
  const incomplete = count("INCOMPLETE") + (setupComplete ? 0 : 1);
  const cleanupFailed = cleanupOk ? 0 : 1;
  const exitCode = allowed > 0 ? 1 : cleanupFailed > 0 ? 3 : incomplete > 0 ? 2 : 0;
  return { blocked: count("BLOCKED"), allowed, incomplete, cleanupFailed, exitCode, ok: exitCode === 0 };
}

// 합성 인증 사용자 비밀번호. 로컬 Auth 정책(supabase/config.toml: 최소 10자, letters_digits)을 항상 만족해야 합니다.
// 난수 24자(영문·숫자 62종)를 만든 뒤, 난수로 고른 서로 다른 두 위치에 숫자 하나와 영문 하나를 넣어 둘 다 반드시 들어가게 합니다.
// randomSource는 테스트에서 입력을 고정하려고 받습니다(기본은 crypto.randomBytes). 만든 비밀번호는 출력하지 않습니다.
const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
const digits = "0123456789";
const passwordAlphabet = letters + digits;
export const syntheticPasswordLength = 24;
export function meetsPasswordPolicy(password) {
  return password.length >= 10 && /[A-Za-z]/.test(password) && /[0-9]/.test(password);
}
export function syntheticPassword(randomSource = randomBytes) {
  const bytes = randomSource(syntheticPasswordLength + 4);
  const chars = Array.from(bytes.subarray(0, syntheticPasswordLength), (byte) => passwordAlphabet[byte % passwordAlphabet.length]);
  const digitAt = bytes[syntheticPasswordLength] % syntheticPasswordLength;
  const letterAt = (digitAt + 1 + (bytes[syntheticPasswordLength + 1] % (syntheticPasswordLength - 1))) % syntheticPasswordLength;
  chars[digitAt] = digits[bytes[syntheticPasswordLength + 2] % digits.length];
  chars[letterAt] = letters[bytes[syntheticPasswordLength + 3] % letters.length];
  return chars.join("");
}

async function call(apiUrl, path, { method = "GET", headers = {}, body } = {}) {
  try {
    const response = await fetch(`${apiUrl}${path}`, { method, headers: { "content-type": "application/json", ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await response.text();
    let code;
    try { code = String(JSON.parse(text)?.code ?? ""); } catch { code = ""; }
    return { status: response.status, code, text };
  } catch {
    return { status: 0, code: "", text: "", networkError: true };
  }
}

async function main() {
  const status = spawnSync("npx", ["supabase", "status", "-o", "json"], { encoding: "utf8" });
  if (status.status !== 0) { console.error("검사 미완료: 로컬 Supabase 상태를 읽지 못했습니다."); process.exit(2); }
  let env;
  try { env = JSON.parse(status.stdout); } catch { console.error("검사 미완료: 상태 출력을 해석하지 못했습니다."); process.exit(2); }
  const apiUrl = env.API_URL;
  if (!apiUrl || !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(apiUrl)) { console.error("검사 미완료: 로컬 API 주소가 아닙니다(원격 검사 금지)."); process.exit(2); }
  const tables = ["auth_password_failures", "organizations", "app_users", "patients", "consultations", "consultation_concern_types", "audit_logs", "questionnaire_links", "questionnaire_submissions", "visit_records", "media_assets", "media_assessments", "footprint_slot_records", "footprint_jobs", "footprint_job_events", "footprint_synthetic_approvals", "footprint_runner_calls", "ai_jobs", "ai_job_events", "ai_synthetic_approvals", "ai_runner_calls", "ai_job_responses", "final_report_drafts", "final_report_revisions", "final_report_requests", "consultation_delete_requests"];
  // 수정 시도 본문: 테이블에 있는 열이어야 권한 검사까지 갑니다(없는 열은 형식 오류로 끝나 판정 불가).
  const patchBody = { auth_password_failures: { occurred_at: new Date().toISOString() }, consultation_delete_requests: { request_hash: "a".repeat(64) }, final_report_drafts: { version: 99 }, final_report_revisions: { revision: 99 }, final_report_requests: { request_hash: "a".repeat(64) }, ai_jobs: { status: "SUCCEEDED" }, ai_job_events: { attempt: 99 }, ai_synthetic_approvals: { scenario: "SUCCESS" }, ai_runner_calls: { issued_at: 0 }, ai_job_responses: { raw_response: "probe" }, consultation_concern_types: { concern_type: "NAIL" }, audit_logs: { action: "USER_CREATED" }, questionnaire_submissions: { definition_version: "probe" }, visit_records: { definition_version: "probe" }, media_assets: { state: "REMOVED" }, media_assessments: { quality: "UNUSABLE" }, footprint_slot_records: { state: "NOT_PROVIDED" }, footprint_jobs: { status: "SUCCEEDED" }, footprint_job_events: { attempt: 99 }, footprint_synthetic_approvals: { scenario: "SUCCESS" }, footprint_runner_calls: { issued_at: 0 } };
  const rpcFunctions = [
    "final_report_check_insert", "consultation_analysis_version", "set_updated_at", "app_users_check_status_transition", "consultations_check_transition",
    "questionnaire_submissions_immutable", "questionnaire_submissions_check_link", "questionnaire_links_check_submission",
    "visit_records_immutable", "visit_records_check_insert",
    "media_assets_check_write", "media_records_check_insert", "media_records_immutable",
  ];
  const records = [];
  const notes = [];
  let setupComplete = false;
  let setupMissingForgedRole = false;
  let cleanupOk = true;
  const admin = { apikey: env.SERVICE_ROLE_KEY, authorization: `Bearer ${env.SERVICE_ROLE_KEY}` };
  const email = `t02-dataapi-${randomUUID().slice(0, 8)}@example.test`;
  const password = syntheticPassword();
  const created = await call(apiUrl, "/auth/v1/admin/users", { method: "POST", headers: admin, body: { email, password, email_confirm: true } });
  let userId;
  try { userId = created.status >= 200 && created.status < 300 ? JSON.parse(created.text).id : null; } catch { userId = null; }
  if (!userId) notes.push(`검사 미완료: 합성 인증 사용자 생성 실패(HTTP ${created.status}).`);
  try {
    if (userId) {
      const signedIn = await call(apiUrl, "/auth/v1/token?grant_type=password", { method: "POST", headers: { apikey: env.ANON_KEY }, body: { email, password } });
      let userToken = null;
      try { userToken = signedIn.status === 200 ? JSON.parse(signedIn.text).access_token : null; } catch { userToken = null; }
      if (!userToken) {
        notes.push(`검사 미완료: 합성 사용자 로그인 실패(HTTP ${signedIn.status}).`);
      } else {
        const roles = [
          ["anon(레거시 키)", "anon", { apikey: env.ANON_KEY, authorization: `Bearer ${env.ANON_KEY}` }],
          ["anon(publishable 키)", "anon", { apikey: env.PUBLISHABLE_KEY }],
          ["authenticated(로그인 사용자)", "authenticated", { apikey: env.ANON_KEY, authorization: `Bearer ${userToken}` }],
          ["service_role(레거시 키)", "service_role", admin],
          ["service_role(secret 키)", "service_role", { apikey: env.SECRET_KEY }],
        ];
        // 서버 전용 역할(outfoot_api)을 role 클레임으로 요청하는 위조 JWT(로컬 레거시 서명 비밀 사용, 값은 출력하지 않음)
        if (env.JWT_SECRET) {
          const part = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
          const now = Math.floor(Date.now() / 1000);
          for (const role of ["outfoot_api", "outfoot_worker"]) {
          const unsigned = `${part({ alg: "HS256", typ: "JWT" })}.${part({ role, iat: now, exp: now + 300 })}`;
          const forged = `${unsigned}.${createHmac("sha256", env.JWT_SECRET).update(unsigned).digest("base64url")}`;
          roles.push([`${role}(role 클레임 위조 JWT)`, role, { apikey: env.ANON_KEY, authorization: `Bearer ${forged}` }]);
          }
        } else {
          notes.push("검사 미완료: 로컬 JWT 서명 비밀이 없어 서버 전용 역할 위조 검사를 하지 못했습니다.");
          setupMissingForgedRole = true;
        }
        const unknownId = "00000000-0000-4000-8000-000000000000";
        for (const [label, roleKind, headers] of roles) {
          for (const table of tables) {
            const keyFilter = ["consultation_concern_types", "footprint_synthetic_approvals", "ai_synthetic_approvals", "final_report_drafts", "final_report_requests", "consultation_delete_requests"].includes(table) ? `consultation_id=eq.${unknownId}` : ["footprint_job_events", "ai_job_events"].includes(table) ? "sequence=eq.0" : ["footprint_runner_calls", "ai_runner_calls"].includes(table) ? `nonce=eq.${unknownId}` : table === "ai_job_responses" ? `job_id=eq.${unknownId}` : `id=eq.${unknownId}`;
            const attempts = [
              ["조회", `/rest/v1/${table}?select=*&limit=1`, { headers }],
              ["추가", `/rest/v1/${table}`, { method: "POST", headers: { ...headers, prefer: "return=minimal" }, body: {} }],
              ["수정", `/rest/v1/${table}?${keyFilter}`, { method: "PATCH", headers: { ...headers, prefer: "return=minimal" }, body: patchBody[table] ?? { updated_at: new Date().toISOString() } }],
              ["삭제", `/rest/v1/${table}?${keyFilter}`, { method: "DELETE", headers: { ...headers, prefer: "return=minimal" } }],
            ];
            for (const [action, path, options] of attempts) {
              const response = await call(apiUrl, path, options);
              records.push({ label, target: table, action, status: response.status, code: response.code, ...classifyTableResponse(roleKind, response) });
            }
          }
          for (const name of rpcFunctions) {
            const rpc = await call(apiUrl, `/rest/v1/rpc/${name}`, { method: "POST", headers, body: {} });
            records.push({ label, target: `rpc/${name}`, action: "실행", status: rpc.status, code: rpc.code, ...classifyRpcResponse(rpc) });
          }
          // 실행기 함수는 올바른 인자명으로도 권한 오류 또는 비노출이어야 합니다. pgTAP에서 함수 존재·GRANT를 별도 확인합니다.
          for (const [name, body] of [
            ["hook_password_verification_attempt", {event:{user_id:unknownId,valid:false,metadata:{uuid:unknownId,time:new Date().toISOString(),name:"password-verification"}}}],
            ["admin_records", { actor: unknownId, org: unknownId, operation: "delete", f: {version:1,reason:"합성 접근 검사",idempotencyKey:unknownId}, target:unknownId, request_id:"t16-access" }],
            ["admin_history_items", {org:unknownId,consultation:unknownId}],
            ["admin_audit_rows", {org:unknownId}],
            ["lock_final_identity", { org: unknownId, consult: unknownId }],
            ["claim_ai_job", {}],
            ["dispatch_ai_job", { job: unknownId, token: unknownId }],
            ["finish_ai_job", { job: unknownId, token: unknownId, output: null, failure: "PROVIDER_FAILED", raw_response: null, parsed_response: null }],
            ["retry_ai_before_dispatch", { job: unknownId, token: unknownId }],
            ["consume_ai_invocation", { nonce_value: unknownId, issued: 0 }],
            ["claim_footprint_job", {}],
            ["dispatch_footprint_job", { job: unknownId, token: unknownId }],
            ["finish_footprint_job", { job: unknownId, token: unknownId, output: null, failure: "PROVIDER_FAILED" }],
            ["retry_footprint_before_dispatch", { job: unknownId, token: unknownId }],
            ["consume_footprint_invocation", { nonce_value: unknownId, issued: 0 }],
          ]) {
            const rpc = await call(apiUrl, `/rest/v1/rpc/${name}`, { method: "POST", headers, body });
            const classified = rpc.code === "42501" ? classifyTableResponse(roleKind, rpc) : classifyRpcResponse(rpc);
            records.push({ label, target: `rpc/${name}`, action: "실행", status: rpc.status, code: rpc.code, ...classified });
          }
        }
        setupComplete = !setupMissingForgedRole;
      }
    }
  } finally {
    if (userId) {
      const removed = await call(apiUrl, `/auth/v1/admin/users/${userId}`, { method: "DELETE", headers: admin });
      cleanupOk = removed.status >= 200 && removed.status < 300;
      notes.push(cleanupOk ? "정리: 합성 인증 사용자 삭제 완료" : `정리 실패: 합성 인증 사용자 삭제 실패(HTTP ${removed.status}).`);
    }
  }
  const names = { BLOCKED: "차단 확인", ALLOWED: "접근 허용", INCOMPLETE: "검사 미완료" };
  for (const r of records) console.log(`${names[r.outcome]}\t${r.label}\t${r.target}\t${r.action}\tHTTP ${r.status}\t${r.code}\t${r.reason}`);
  for (const note of notes) console.log(note);
  const summary = summarize(records, { setupComplete, cleanupOk });
  console.log(`요약: 차단 확인 ${summary.blocked} · 접근 허용 ${summary.allowed} · 검사 미완료 ${summary.incomplete} · 정리 실패 ${summary.cleanupFailed}`);
  console.log(summary.ok ? "결과: 통과" : "결과: 실패");
  process.exit(summary.exitCode);
}

const isMain = process.argv[1] !== undefined && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (isMain) await main();
