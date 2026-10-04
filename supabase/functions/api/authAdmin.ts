// 인증 서버 관리 연동(실행환경 연동, T03 후속). Supabase Auth(GoTrue) Admin API를 표준 fetch로 직접 부릅니다.
// - 새 의존성을 더하지 않으려고 SDK 대신 필요한 4개 요청(생성·조회·수정·삭제)만 씁니다. 응답 형식은 설치된 로컬 Auth(v2.197)와
//   @supabase/auth-js 2.117.2의 Admin API 타입으로 확인했습니다(docs/13 "ban·세션 폐기 확인").
// - 서비스 역할 키는 함수 실행환경에만 있고 웹에 전달하지 않습니다. 키·응답 본문·이메일·비밀번호는 예외 메시지와 로그에 넣지 않고,
//   실패는 "연산:HTTP 상태[:오류 코드]"로만 분류합니다.
// - 사용자 생성은 메일을 보내지 않습니다(email_confirm: true, 공개 가입 경로가 아님). 차단은 장기 ban_duration, 해제는 "none"입니다.
import { AuthAdminUnavailable, type AuthAdmin } from "@outfoot/api-core";

/** 사용 중지 기간. GoTrue는 기간 문자열(Go duration)만 받으므로 사실상 무기한(100년)으로 둡니다. 해제는 다시 사용 때 "none". */
export const banDuration = "876000h";
const requestTimeoutMs = 8000;

interface AdminUserBody {
  id?: unknown;
  email?: unknown;
  app_metadata?: unknown;
}

export function createSupabaseAuthAdmin(options: { supabaseUrl: string; serviceRoleKey: string; fetcher?: typeof fetch }): AuthAdmin {
  const fetcher = options.fetcher ?? fetch;
  const base = `${options.supabaseUrl.replace(/\/+$/, "")}/auth/v1/admin/users`;
  const headers = { apikey: options.serviceRoleKey, authorization: `Bearer ${options.serviceRoleKey}`, "content-type": "application/json" };

  async function call(operation: string, path: string, method: string, body?: unknown): Promise<{ status: number; code: string | null; body: AdminUserBody | null }> {
    let response: Response;
    try {
      response = await fetcher(`${base}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(requestTimeoutMs) });
    } catch (error) {
      throw new AuthAdminUnavailable(`${operation}:${error instanceof Error && error.name === "TimeoutError" ? "timeout" : "network"}`);
    }
    const parsed: unknown = await response.json().catch(() => null);
    const record = parsed !== null && typeof parsed === "object" ? parsed as Record<string, unknown> : null;
    const rawCode = record?.error_code ?? record?.code;
    const code = typeof rawCode === "string" && /^[a-z0-9_]{1,40}$/.test(rawCode) ? rawCode : null;
    return { status: response.status, code, body: record as AdminUserBody | null };
  }
  const unavailable = (operation: string, result: { status: number; code: string | null }) => new AuthAdminUnavailable(`${operation}:${result.status}${result.code ? `:${result.code}` : ""}`);
  const userPath = (id: string) => `/${encodeURIComponent(id)}`;

  return {
    async createUser(input) {
      const result = await call("create", "", "POST", { id: input.id, email: input.email, password: input.password, email_confirm: true, app_metadata: input.appMetadata });
      if (result.status === 200 || result.status === 201) {
        if (result.body?.id !== input.id) throw unavailable("create:id_mismatch", result);
        return { ok: true };
      }
      // 422 email_exists: 같은 이메일의 사용자가 있음. Auth v2.197.0은 지정 ID보다 이메일을 먼저 검사하므로 같은 ID·같은 이메일 재생성도 여기에 해당합니다
      // (2026-10-03 로컬 확인). 누구인지는 호출자가 예약 ID로 다시 조회해 판단합니다. 같은 ID·다른 이메일은 500(23505)이라 결과 불명으로 둡니다.
      if (result.code === "email_exists") return { ok: false, reason: "EMAIL_EXISTS" };
      throw unavailable("create", result);
    },
    async getUser(id) {
      const result = await call("get", userPath(id), "GET");
      if (result.status === 404) return null;
      if (result.status !== 200 || typeof result.body?.id !== "string") throw unavailable("get", result);
      const appMetadata = result.body.app_metadata !== null && typeof result.body.app_metadata === "object" ? result.body.app_metadata as Record<string, unknown> : {};
      return { id: result.body.id, email: typeof result.body.email === "string" ? result.body.email : null, appMetadata };
    },
    async updateUser(id, changes) {
      const body: Record<string, string> = {};
      if (changes.password !== undefined) body.password = changes.password;
      if (changes.banned !== undefined) body.ban_duration = changes.banned ? banDuration : "none";
      const operation = changes.password !== undefined ? "password" : "ban";
      const result = await call(operation, userPath(id), "PUT", body);
      if (result.status === 404) return "NOT_FOUND";
      if (result.status !== 200) throw unavailable(operation, result);
      return "UPDATED";
    },
    async deleteUser(id) {
      const result = await call("delete", userPath(id), "DELETE");
      if (result.status === 404) return "NOT_FOUND";
      if (result.status !== 200) throw unavailable("delete", result);
      return "DELETED";
    },
  };
}
