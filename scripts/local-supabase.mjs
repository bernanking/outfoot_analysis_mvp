// 로컬 Supabase 전용 스크립트의 공통 도구(T03). 원격 환경을 가리키면 실행하지 않습니다.
// `supabase status -o json`의 키·DB 접속 문자열은 메모리에서만 쓰고 출력하지 않습니다.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

export const isMain = (metaUrl) => process.argv[1] !== undefined && metaUrl === pathToFileURL(resolve(process.argv[1])).href;

export const isLocalHttpUrl = (value) => /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(value ?? "");

export function isLocalDbUrl(value) {
  try {
    const url = new URL(value);
    return (url.protocol === "postgres:" || url.protocol === "postgresql:") && (url.hostname === "127.0.0.1" || url.hostname === "localhost");
  } catch {
    return false;
  }
}

// 스크립트 전체 실행 테스트용: 이 환경변수가 있으면 `supabase status` 대신 그 파일의 JSON을 읽습니다.
// 읽은 값에도 아래 로컬 주소 검사가 그대로 적용되어 원격 주소로는 실행되지 않습니다.
const defaultStatusRunner = () => {
  const file = process.env.OUTFOOT_SUPABASE_STATUS_FILE;
  if (file) {
    try {
      return { status: 0, stdout: readFileSync(file, "utf8") };
    } catch {
      return { status: 1, stdout: "" };
    }
  }
  return spawnSync("npx", ["supabase", "status", "-o", "json"], { encoding: "utf8" });
};

/** 로컬 Supabase 상태. 로컬 주소가 아니거나 필요한 키가 없으면 { ok: false, reason }입니다(reason에 값 없음). */
export function readLocalSupabase(run = defaultStatusRunner) {
  const status = run();
  if (status.status !== 0) return { ok: false, reason: "로컬 Supabase 상태를 읽지 못했습니다(실행 중인지 확인)." };
  let env;
  try {
    env = JSON.parse(status.stdout);
  } catch {
    return { ok: false, reason: "로컬 Supabase 상태 출력을 해석하지 못했습니다." };
  }
  if (!isLocalHttpUrl(env.API_URL)) return { ok: false, reason: "로컬 API 주소가 아닙니다(원격 사용 금지)." };
  if (!isLocalDbUrl(env.DB_URL)) return { ok: false, reason: "로컬 DB 주소가 아닙니다(원격 사용 금지)." };
  if (!env.SECRET_KEY || !env.PUBLISHABLE_KEY) return { ok: false, reason: "로컬 secret·publishable 키를 찾지 못했습니다." };
  const mailpitUrl = env.MAILPIT_URL ?? env.INBUCKET_URL;
  return {
    ok: true,
    apiUrl: env.API_URL,
    dbUrl: env.DB_URL,
    secretKey: env.SECRET_KEY,
    serviceRoleKey: env.SERVICE_ROLE_KEY ?? null,
    publishableKey: env.PUBLISHABLE_KEY,
    anonKey: env.ANON_KEY,
    jwtSecret: env.JWT_SECRET,
    mailpitUrl: isLocalHttpUrl(mailpitUrl) ? mailpitUrl : null,
  };
}

/** HTTP 호출 결과(상태·JSON 본문). 네트워크 실패는 status 0입니다. 본문은 판정에만 쓰고 출력하지 않습니다. */
export async function callJson(url, { method = "GET", headers = {}, body } = {}) {
  try {
    const response = await fetch(url, { method, headers: { "content-type": "application/json", ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await response.text();
    let json = null;
    try { json = JSON.parse(text); } catch { json = null; }
    return { status: response.status, headers: response.headers, body: json };
  } catch {
    return { status: 0, headers: new Headers(), body: null };
  }
}

/** 로컬 Auth Admin API(secret 키). 메일을 보내지 않는 관리자 경로만 씁니다. */
export function authAdmin(local) {
  const headers = { apikey: local.secretKey, authorization: `Bearer ${local.secretKey}` };
  const url = (path) => `${local.apiUrl}/auth/v1/admin/users${path}`;
  return {
    async getUser(id) {
      const result = await callJson(url(`/${id}`), { headers });
      if (result.status === 404) return null;
      if (result.status !== 200 || !result.body?.id) throw new Error(`인증 사용자 조회 실패(HTTP ${result.status})`);
      return { id: result.body.id, email: result.body.email ?? null };
    },
    async createUser(body) {
      const result = await callJson(url(""), { method: "POST", headers, body });
      const ok = result.status >= 200 && result.status < 300 && typeof result.body?.id === "string";
      return { ok, status: result.status, user: ok ? { id: result.body.id } : null };
    },
    async updateUser(id, body) {
      const result = await callJson(url(`/${id}`), { method: "PUT", headers, body });
      return { ok: result.status >= 200 && result.status < 300, status: result.status };
    },
    async deleteUser(id) {
      const result = await callJson(url(`/${id}`), { method: "DELETE", headers });
      return { ok: result.status >= 200 && result.status < 300, status: result.status };
    },
  };
}

/** 비밀번호 로그인(Supabase Auth). 성공하면 접근 토큰을 돌려주며, 호출자는 토큰을 출력하지 않습니다. */
export async function passwordLogin(local, email, password) {
  const result = await callJson(`${local.apiUrl}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: local.publishableKey }, body: { email, password } });
  return { status: result.status, errorCode: result.body?.error_code ?? null, accessToken: result.status === 200 ? result.body?.access_token ?? null : null };
}
