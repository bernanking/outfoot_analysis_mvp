import type { ApiErrorCode, ApiErrorResponse, ApiRuntime, HealthResponse, StaffRole } from "@outfoot/contracts";
import { ConfigError, loadServerConfig, type EnvReader, type ServerConfig } from "./config.ts";
import { toMeResponse } from "./modules/auth/staffAuthenticator.ts";
import type { StaffAuthenticator, StaffPrincipal } from "./ports.ts";

// 웹 표준 Request/Response만 쓰는 API 처리기입니다. Supabase Edge Functions(Deno)에서 쓰고,
// AWS 이전 시 Node 진입점에서도 그대로 쓸 수 있게 플랫폼 전역(Deno·process)과 SDK를 직접 참조하지 않습니다.

/** 로그 한 줄. 요청 경로 원문(질문지 토큰이 들어갈 수 있음)·본문·헤더 값(인증 토큰)은 넣지 않고 경로 이름(route)만 남깁니다. */
export interface ApiLogEntry {
  level: "info" | "error";
  requestId: string;
  method: string;
  route: string;
  status: number;
  code?: ApiErrorCode;
  detail?: string;
}

export interface ApiDeps {
  runtime: ApiRuntime;
  readEnv: EnvReader;
  log?: (entry: ApiLogEntry) => void;
  newRequestId?: () => string;
  /** 직원 인증 구현. 없으면(설정 누락) 직원 경로는 CONFIG_INVALID로 답하고 상태 확인은 인증·DB를 NOT_CONNECTED로 표시합니다. */
  staffAuthenticator?: StaffAuthenticator;
  /** 경로 표. 기본은 apiRoutes이며 테스트에서 역할 제한 경로 등을 검사할 때만 바꿉니다. */
  routes?: Readonly<Record<string, ApiRoute>>;
}

const errorMessages: Record<ApiErrorCode, string> = {
  AUTH_INVALID: "로그인이 필요하거나 로그인 정보가 만료되었습니다. 다시 로그인해 주세요.",
  ACCOUNT_DISABLED: "사용할 수 없는 계정입니다. 관리자에게 계정 상태를 문의해 주세요.",
  FORBIDDEN: "이 기능을 사용할 권한이 없습니다.",
  NOT_FOUND: "요청한 API를 찾을 수 없습니다.",
  METHOD_NOT_ALLOWED: "허용되지 않는 요청 방식입니다.",
  ORIGIN_NOT_ALLOWED: "허용되지 않은 출처의 요청입니다.",
  CONFIG_INVALID: "서버 설정을 확인해야 합니다. 잠시 후 다시 시도해 주세요.",
  INTERNAL_ERROR: "일시적인 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.",
};

const allowedHeaders = "authorization, content-type, apikey, x-client-info, idempotency-key, if-match";

function json(body: unknown, status: number, requestId: string, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-request-id": requestId, ...extra },
  });
}

function errorBody(code: ApiErrorCode, requestId: string): ApiErrorResponse {
  return { error: { code, message: errorMessages[code], requestId } };
}

// Edge Functions는 함수 이름(api)을 경로 앞에 붙여 전달하고, 게이트웨이 경로(/functions/v1)가 남는 경우도 있어 둘 다 받습니다.
function apiPath(url: URL): string | null {
  const path = url.pathname.replace(/^\/functions\/v1(?=\/)/, "");
  return path.startsWith("/api/v1/") ? path.slice("/api/v1".length) : null;
}

type RouteResult = { status: number; body: unknown };
interface RouteContext {
  config: ServerConfig;
  runtime: ApiRuntime;
  staffAuthConfigured: boolean;
}

/**
 * 경로마다 접근 방식을 반드시 정합니다(함수 게이트웨이 JWT 검사를 끈 상태, verify_jwt = false).
 * - public: 인증 없이 응답하는 경로. 업무 데이터를 다루지 않으며 공개 허용 목록 테스트(app.test.ts)에 이름을 올려야 합니다.
 * - staff: 처리기 실행 전에 직원 인증을 통과해야 하고, 처리기는 인증된 직원(principal)을 받습니다. roles가 있으면 업무 DB 현재 역할로 제한합니다.
 * 공개 질문지 토큰(T07)·내부 작업(T10A) 경로는 해당 작업에서 접근 방식을 추가합니다.
 */
export type ApiRoute =
  | { name: string; method: string; access: "public"; handle: (context: RouteContext) => RouteResult | Promise<RouteResult> }
  | { name: string; method: string; access: "staff"; roles?: readonly StaffRole[]; handle: (context: RouteContext & { principal: StaffPrincipal }) => RouteResult | Promise<RouteResult> };

export const apiRoutes: Readonly<Record<string, ApiRoute>> = {
  "/health": {
    name: "health",
    method: "GET",
    access: "public",
    // 실제 연결 점검은 하지 않습니다(공개 경로에서 DB·인증 서버를 호출하지 않음). 직원 인증 구현이 주입되면 CONFIGURED,
    // 없으면 NOT_CONNECTED입니다. 파일은 T09 전까지 NOT_CONNECTED입니다.
    handle: ({ config, runtime, staffAuthConfigured }) => {
      const connected = staffAuthConfigured ? "CONFIGURED" : "NOT_CONNECTED";
      const data: HealthResponse = {
        ok: true,
        service: "outfoot-api",
        runtime,
        integrations: { database: connected, auth: connected, storage: "NOT_CONNECTED", ai: config.aiMode },
      };
      return { status: 200, body: { data } };
    },
  },
  "/me": {
    name: "me",
    method: "GET",
    access: "staff",
    handle: ({ principal }) => ({ status: 200, body: { data: toMeResponse(principal) } }),
  },
};

export function createApiHandler(deps: ApiDeps): (request: Request) => Promise<Response> {
  const log = deps.log ?? (() => undefined);
  const newRequestId = deps.newRequestId ?? (() => crypto.randomUUID());
  const routes = deps.routes ?? apiRoutes;
  // 설정은 시작 시 한 번 검사합니다. 오류면 모든 요청에 CONFIG_INVALID를 답하고, 누락·형식 오류 변수 이름만 로그에 남깁니다.
  let config: ServerConfig | null = null;
  let configError: ConfigError | null = null;
  try {
    config = loadServerConfig(deps.readEnv);
  } catch (error) {
    if (!(error instanceof ConfigError)) throw error;
    configError = error;
  }

  return async (request) => {
    const requestId = newRequestId();
    const url = new URL(request.url);
    const path = apiPath(url);
    const route = path === null ? undefined : routes[path];
    const routeName = route?.name ?? "unmatched";
    const respond = (status: number, body: unknown, headers: Record<string, string> = {}, code?: ApiErrorCode, detail?: string) => {
      log({ level: status >= 500 ? "error" : "info", requestId, method: request.method, route: routeName, status, code, detail });
      return json(body, status, requestId, headers);
    };

    // CORS: 브라우저 요청은 허용한 출처만 받습니다. Origin이 없는 서버 간 요청은 CORS 대상이 아니며, 권한은 각 경로의 인증에서 검사합니다.
    // 출처 목록은 설정 오류와 따로 확인해, 목록이 정상이면 허용 출처가 CONFIG_INVALID 응답을 읽을 수 있게 합니다.
    const allowedOrigins = config?.allowedOrigins ?? configError?.allowedOrigins ?? null;
    const origin = request.headers.get("origin");
    if (origin !== null && allowedOrigins !== null && !allowedOrigins.includes(origin)) {
      return respond(403, errorBody("ORIGIN_NOT_ALLOWED", requestId), {}, "ORIGIN_NOT_ALLOWED");
    }
    const cors: Record<string, string> = origin !== null && allowedOrigins !== null ? { "access-control-allow-origin": origin, vary: "Origin" } : {};
    // 출처 목록 자체가 없거나 틀리면 어떤 출처도 허용하지 않습니다(CORS 헤더 없음).
    if (allowedOrigins === null) {
      return respond(500, errorBody("CONFIG_INVALID", requestId), {}, "CONFIG_INVALID", configError?.message);
    }
    if (request.method === "OPTIONS") {
      const preflight = { ...cors, "access-control-allow-methods": "GET, POST, PATCH, DELETE, OPTIONS", "access-control-allow-headers": allowedHeaders, "access-control-max-age": "600" };
      log({ level: "info", requestId, method: request.method, route: routeName, status: 204 });
      return new Response(null, { status: 204, headers: { ...preflight, "x-request-id": requestId } });
    }
    if (!config) {
      return respond(500, errorBody("CONFIG_INVALID", requestId), cors, "CONFIG_INVALID", configError?.message);
    }

    if (!route) return respond(404, errorBody("NOT_FOUND", requestId), cors, "NOT_FOUND");
    if (request.method !== route.method) return respond(405, errorBody("METHOD_NOT_ALLOWED", requestId), { ...cors, allow: route.method }, "METHOD_NOT_ALLOWED");
    const context: RouteContext = { config, runtime: deps.runtime, staffAuthConfigured: deps.staffAuthenticator !== undefined };
    try {
      if (route.access === "public") {
        const result = await route.handle(context);
        return respond(result.status, result.body, cors);
      }
      // 직원 경로: 인증을 통과하지 못하면 처리기를 실행하지 않습니다.
      if (!deps.staffAuthenticator) {
        return respond(500, errorBody("CONFIG_INVALID", requestId), cors, "CONFIG_INVALID", "직원 인증 설정 없음");
      }
      let auth;
      try {
        auth = await deps.staffAuthenticator.authenticate(request);
      } catch (error) {
        const name = error instanceof Error ? error.name : "unknown";
        return respond(500, errorBody("INTERNAL_ERROR", requestId), cors, "INTERNAL_ERROR", `auth:${name}`);
      }
      if (!auth.ok) {
        const detail = `auth:${auth.reason}${"detail" in auth && auth.detail ? `:${auth.detail}` : ""}`;
        if (auth.code === "AUTH_INVALID") {
          return respond(401, errorBody("AUTH_INVALID", requestId), { ...cors, "www-authenticate": "Bearer" }, "AUTH_INVALID", detail);
        }
        return respond(403, errorBody("ACCOUNT_DISABLED", requestId), cors, "ACCOUNT_DISABLED", detail);
      }
      if (route.roles && !route.roles.includes(auth.principal.role)) {
        return respond(403, errorBody("FORBIDDEN", requestId), cors, "FORBIDDEN", `role:${auth.principal.role}`);
      }
      const result = await route.handle({ ...context, principal: auth.principal });
      return respond(result.status, result.body, cors);
    } catch {
      return respond(500, errorBody("INTERNAL_ERROR", requestId), cors, "INTERNAL_ERROR");
    }
  };
}
