import { authEmailDomainSchema } from "@outfoot/contracts";

// 웹 공개 설정을 읽는 곳입니다. 화면·기능 모듈은 import.meta.env를 직접 읽지 않고 이 함수를 씁니다.
// 앱 시작 시 검사하지 않고 로그인·API를 실제로 호출할 때 검사합니다(업무 화면 내용은 아직 합성 데이터 시안).
export interface WebConfig {
  apiBaseUrl: string;
}

export class WebConfigError extends Error {
  constructor(readonly variable: string) {
    super(`웹 설정 ${variable}이(가) 없거나 올바른 주소가 아닙니다. .env.example을 참고해 설정해 주세요.`);
    this.name = "WebConfigError";
  }
}

export function isNodeWeb(env: Partial<ImportMetaEnv> = import.meta.env): boolean { return env.VITE_PLATFORM === "node"; }

export function readWebConfig(env: Partial<ImportMetaEnv> = import.meta.env): WebConfig {
  if (isNodeWeb(env)) return { apiBaseUrl: "/api/v1" };
  const raw = env.VITE_API_BASE_URL?.trim();
  if (!raw) throw new WebConfigError("VITE_API_BASE_URL");
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error("protocol");
  } catch {
    throw new WebConfigError("VITE_API_BASE_URL");
  }
  return { apiBaseUrl: raw.replace(/\/+$/, "") };
}

/** 직원 로그인(Supabase Auth) 공개 설정. 로그인·세션 갱신에만 쓰며 업무 데이터는 API 함수로만 다룹니다. */
export interface AuthConfig {
  supabaseUrl: string;
  publishableKey: string;
  authEmailDomain: string;
}

// JWT 내용의 role만 읽어 service_role 키를 막습니다(서명 확인 아님, 인증 판단에 쓰지 않음).
function looksLikeServerKey(key: string): boolean {
  if (key.startsWith("sb_secret_")) return true;
  const [, payload] = key.split(".");
  if (!payload) return false;
  try {
    return JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/"))).role === "service_role";
  } catch {
    return false;
  }
}

export function readAuthConfig(env: Partial<ImportMetaEnv> = import.meta.env): AuthConfig {
  if (isNodeWeb(env)) throw new WebConfigError("NODE_AUTH_NOT_CONNECTED");
  const supabaseUrl = env.VITE_SUPABASE_URL?.trim();
  try {
    if (!supabaseUrl) throw new Error("missing");
    const url = new URL(supabaseUrl);
    if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error("protocol");
  } catch {
    throw new WebConfigError("VITE_SUPABASE_URL");
  }
  const publishableKey = env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();
  if (!publishableKey || looksLikeServerKey(publishableKey)) throw new WebConfigError("VITE_SUPABASE_PUBLISHABLE_KEY");
  const authEmailDomain = env.VITE_AUTH_EMAIL_DOMAIN?.trim().toLowerCase();
  if (!authEmailDomain || !authEmailDomainSchema.safeParse(authEmailDomain).success) throw new WebConfigError("VITE_AUTH_EMAIL_DOMAIN");
  return { supabaseUrl: supabaseUrl.replace(/\/+$/, ""), publishableKey, authEmailDomain };
}
