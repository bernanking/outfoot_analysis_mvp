import { careAnalysisRoutes } from "./modules/careAnalysis/routes.ts";
import type { CareAnalysisService } from "./modules/careAnalysis/service.ts";
import { readBoundedJson } from "./modules/shared/boundedJson.ts";
import { runtimeChecksSchema, type RuntimeChecks } from "@outfoot/contracts";
import { adminRecordRoutes } from "./modules/adminRecords/routes.ts";
import type { AdminRecordsService } from "./modules/adminRecords/records.ts";
import { finalReportRoutes } from "./modules/finalReports/routes.ts";
import type { FinalReportService } from "./modules/finalReports/reports.ts";
import { aiJobRoutes } from "./modules/ai/routes.ts";
import type { AiJobService } from "./modules/ai/jobs.ts";
import { footprintJobRoutes } from "./modules/footprints/routes.ts";
import type { FootprintJobService } from "./modules/footprints/jobs.ts";
import { mediaRoutes } from "./modules/media/routes.ts";
import type { MediaService } from "./modules/media/media.ts";
import type { ApiErrorCode, ApiErrorResponse, ApiRuntime, HealthResponse, StaffRole } from "@outfoot/contracts";
import { ConfigError, loadServerConfig, type EnvReader, type ServerConfig } from "./config.ts";
import { RouteError } from "./errors.ts";
import type { AccountAdmin } from "./modules/admin/accounts.ts";
import { adminUserRoutes } from "./modules/admin/routes.ts";
import { toMeResponse } from "./modules/auth/staffAuthenticator.ts";
import type { ConsultationService } from "./modules/consultations/consultations.ts";
import { consultationRoutes } from "./modules/consultations/routes.ts";
import type { PatientService } from "./modules/patients/patients.ts";
import { patientRoutes } from "./modules/patients/routes.ts";
import type { PublicQuestionnaireService } from "./modules/questionnaires/publicQuestionnaire.ts";
import { publicQuestionnaireRoutes } from "./modules/questionnaires/routes.ts";
import { workspaceRoutes } from "./modules/workspace/routes.ts";
import { visitRoutes } from "./modules/visits/routes.ts";
import type { VisitService } from "./modules/visits/visits.ts";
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
  /** Optional bounded live check supplied by the runtime; no platform imports in core. */
  checkHealth?: () => Promise<RuntimeChecks>;
  adminRecordsService?: AdminRecordsService;
  runtime: ApiRuntime;
  readEnv: EnvReader;
  log?: (entry: ApiLogEntry) => void;
  newRequestId?: () => string;
  /** 직원 인증 구현. 없으면(설정 누락) 직원 경로는 CONFIG_INVALID로 답하고 상태 확인은 인증·DB를 NOT_CONNECTED로 표시합니다. */
  staffAuthenticator?: StaffAuthenticator;
  /** 관리자 계정관리 구현(T03 후속). 없으면(설정 누락) 계정관리 경로는 인증·권한 검사 뒤 CONFIG_INVALID로 답합니다. */
  accountAdmin?: AccountAdmin;
  /** 환자 구현(T05). 없으면(DB·전화번호 보호 키 설정 누락) 환자 경로는 인증 뒤 CONFIG_INVALID로 답하고 평문 저장으로 대신하지 않습니다. */
  patientService?: PatientService;
  /** 상담 구현(T06). 없으면(DB·전화번호 보호 키 설정 누락) 상담 경로는 인증 뒤 CONFIG_INVALID로 답합니다. */
  consultationService?: ConsultationService;
  /** 공개 질문지 구현(T07). 없으면(DB 설정 누락) 공개 질문지 경로는 CONFIG_INVALID로 답합니다. */
  publicQuestionnaireService?: PublicQuestionnaireService;
  visitService?: VisitService;
  mediaService?: MediaService;
  finalReportService?: FinalReportService;
  careAnalysisService?: CareAnalysisService;
  aiJobService?: AiJobService;
  runAiJobs?: () => Promise<{ processed: number }>;
  authenticateAiInternal?: (request: Request) => Promise<boolean>;
  footprintJobService?: FootprintJobService;
  runFootprintJobs?: () => Promise<{ processed: number }>;
  authenticateInternal?: (request: Request) => Promise<boolean>;
  /** 경로 표. 기본은 apiRoutes이며 테스트에서 역할 제한 경로 등을 검사할 때만 바꿉니다. */
  routes?: readonly ApiRoute[];
}

const errorMessages: Record<ApiErrorCode, string> = {
  AUTH_INVALID: "로그인이 필요하거나 로그인 정보가 만료되었습니다. 다시 로그인해 주세요.",
  ACCOUNT_DISABLED: "사용할 수 없는 계정입니다. 관리자에게 계정 상태를 문의해 주세요.",
  FORBIDDEN: "이 기능을 사용할 권한이 없습니다.",
  NOT_FOUND: "요청한 대상을 찾을 수 없습니다.",
  METHOD_NOT_ALLOWED: "허용되지 않는 요청 방식입니다.",
  ORIGIN_NOT_ALLOWED: "허용되지 않은 출처의 요청입니다.",
  CONFIG_INVALID: "서버 설정을 확인해야 합니다. 잠시 후 다시 시도해 주세요.",
  INTERNAL_ERROR: "일시적인 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.",
  VALIDATION_ERROR: "입력값을 확인해 주세요.",
  VERSION_CONFLICT: "다른 변경이 먼저 반영되었습니다. 목록을 새로 고친 뒤 다시 시도해 주세요.",
  LOGIN_ID_TAKEN: "이미 사용 중인 로그인 아이디입니다.",
  ACCOUNT_PROVISIONING_INCOMPLETE: "계정 생성이 끝나지 않았습니다. 사용자 목록에서 '생성 이어서 하기' 또는 '생성 취소'를 선택해 주세요.",
  AUTH_ACCOUNT_CONFLICT: "인증 서버에 같은 아이디의 다른 계정이 있어 연결하지 않았습니다. 운영 담당자에게 확인을 요청해 주세요.",
  SELF_CHANGE_NOT_ALLOWED: "본인 계정의 상태·역할·비밀번호는 이 화면에서 바꿀 수 없습니다.",
  INCORRECT_PASSWORD: "현재 비밀번호를 확인해 주세요.",
  INVALID_STATE: "현재 상태에서는 할 수 없는 작업입니다. 최신 정보를 다시 불러와 주세요.",
  PASSWORD_RESET_FAILED: "비밀번호 초기화 결과를 확인하지 못했습니다. 이전 비밀번호가 이미 바뀌었을 수 있으니 다시 초기화해 주세요.",
  AUTH_ADMIN_FAILED: "인증 서버 처리에 실패했습니다. 계정 상태는 바뀌지 않았으니 잠시 후 다시 시도해 주세요.",
  PATIENT_DUPLICATE_CANDIDATES: "같은 전화번호로 등록된 고객이 있습니다. 기존 고객인지 확인한 뒤 진행해 주세요.",
  SEQUENCE_CONFLICT: "그사이 이 고객의 다른 상담이 먼저 접수되었습니다. 고객의 상담 회차를 확인한 뒤 다시 접수해 주세요.",
  REQUEST_KEY_REUSED: "같은 접수 요청이 다른 내용으로 이미 처리되었습니다. 화면을 새로 고친 뒤 다시 접수해 주세요.",
  QUESTIONNAIRE_EXPIRED: "링크 사용 기간이 지나 제출할 수 없습니다. 상담 기관에 새 링크를 요청해 주세요.",
  QUESTIONNAIRE_REVOKED: "사용할 수 없는 링크입니다. 가장 최근에 받은 링크로 작성해 주세요.",
  QUESTIONNAIRE_CLOSED: "이 링크로는 더 이상 작성할 수 없습니다. 상담 기관에 문의해 주세요.",
  QUESTIONNAIRE_ALREADY_SUBMITTED: "이미 제출된 질문지입니다. 현재 답변을 불러온 뒤 수정해 주세요.",
  QUESTIONNAIRE_VERSION_MISMATCH: "질문지가 바뀌었습니다. 화면을 새로 고친 뒤 다시 작성해 주세요.",
  MEDIA_LIMIT_REACHED: "파일 개수 상한을 확인해 주세요.",
  MEDIA_INVALID_FILE: "파일의 크기·형식·내용을 확인해 주세요. 완료되지 않은 업로드는 다시 전송할 수 있습니다.",
  MEDIA_UPLOAD_EXPIRED: "업로드 예약이 만료되었습니다. 새 업로드를 시작해 주세요.",
  QUESTIONNAIRE_CONCERN_CONFLICT: "제출을 진행할 수 없습니다. 상담 기관에 문의해 주세요.",
};

const maxBodyBytes = 16 * 1024;

const allowedHeaders = "authorization, content-type, apikey, x-client-info, idempotency-key, if-match";

function json(body: unknown, status: number, requestId: string, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-request-id": requestId, ...extra },
  });
}

function errorBody(code: ApiErrorCode, requestId: string, fieldErrors?: Record<string, string>, duplicates?: Pick<RouteError, "duplicateCandidates" | "duplicateCandidateTotal">): ApiErrorResponse {
  return {
    error: {
      code, message: errorMessages[code], requestId, ...(fieldErrors ? { fieldErrors } : {}),
      ...(duplicates?.duplicateCandidates ? { duplicateCandidates: duplicates.duplicateCandidates } : {}),
      ...(duplicates?.duplicateCandidateTotal !== undefined ? { duplicateCandidateTotal: duplicates.duplicateCandidateTotal } : {}),
    },
  };
}

// Edge Functions는 함수 이름(api)을 경로 앞에 붙여 전달하고, 게이트웨이 경로(/functions/v1)가 남는 경우도 있어 둘 다 받습니다.
function apiPath(url: URL): string | null {
  const path = url.pathname.replace(/^\/functions\/v1(?=\/)/, "");
  return path.startsWith("/api/v1/") ? path.slice("/api/v1".length) : null;
}

/** logDetail은 로그에만 남는 처리 결과 분류입니다(예: 인증 서버 동기화 실패). 비밀값·입력값 원문을 넣지 않습니다. */
export type RouteResult = { status: number; body: unknown; logDetail?: string };
export interface RouteServices {
  adminRecords?: AdminRecordsService;
  accountAdmin?: AccountAdmin;
  patients?: PatientService;
  consultations?: ConsultationService;
  publicQuestionnaire?: PublicQuestionnaireService;
  visits?: VisitService;
  media?: MediaService;
  finalReports?: FinalReportService;
  careAnalysis?: CareAnalysisService;
  aiJobs?: AiJobService;
  runAiJobs?: () => Promise<{ processed: number }>;
  footprintJobs?: FootprintJobService;
  runFootprintJobs?: () => Promise<{ processed: number }>;
}
export interface RouteContext {
  signal?: AbortSignal;
  idempotencyKey?: string;
  checkHealth?: () => Promise<RuntimeChecks>;
  config: ServerConfig;
  runtime: ApiRuntime;
  staffAuthConfigured: boolean;
  mediaConfigured?: boolean;
  requestId: string;
  /** 경로 패턴의 :이름 부분(디코딩된 값). 형식 검사는 각 처리기가 합니다. */
  params: Readonly<Record<string, string>>;
  /** JSON 본문(16KB 이하, content-type application/json). 형식이 틀리면 VALIDATION_ERROR를 던집니다. */
  readJson: () => Promise<unknown>;
  services: RouteServices;
}

/**
 * 경로마다 접근 방식을 반드시 정합니다(함수 게이트웨이 JWT 검사를 끈 상태, verify_jwt = false).
 * - public: 인증 없이 응답하는 경로. 업무 데이터를 다루지 않으며 공개 허용 목록 테스트(app.test.ts)에 이름을 올려야 합니다.
 * - staff: 처리기 실행 전에 직원 인증을 통과해야 하고, 처리기는 인증된 직원(principal)을 받습니다. roles가 있으면 업무 DB 현재 역할로 제한합니다.
 * path는 `/admin/users/:userId`처럼 :이름 부분을 둘 수 있습니다. 같은 경로에 요청 방식별로 경로를 따로 둡니다.
 * - questionnaire(T07): 공개 질문지 경로. 직원 인증을 받지 않고(Authorization을 읽지 않음) 처리기가 본문의 질문지 토큰으로 그 상담의 질문지만 다룹니다.
 *   공개 허용 목록(public)과 따로 관리하며, 테스트가 이 접근 방식의 경로 목록을 고정합니다. maxBodyBytes로 본문 크기 상한을 경로별로 둘 수 있습니다.
 * internal(T10A): 전용 서버 키로 인증하며 직원 토큰을 내부 실행 권한으로 쓰지 않습니다.
 */
export type ApiRoute =
  | { name: string; method: string; path: string; access: "internal"; maxBodyBytes?: number; handle: (context: RouteContext) => RouteResult | Promise<RouteResult> }
  | { name: string; method: string; path: string; access: "public"; handle: (context: RouteContext) => RouteResult | Promise<RouteResult> }
  | { name: string; method: string; path: string; access: "questionnaire"; maxBodyBytes?: number; handle: (context: RouteContext) => RouteResult | Promise<RouteResult> }
  | { name: string; method: string; path: string; access: "staff"; maxBodyBytes?: number; roles?: readonly StaffRole[]; handle: (context: RouteContext & { principal: StaffPrincipal }) => RouteResult | Promise<RouteResult> };

export const apiRoutes: readonly ApiRoute[] = [
  {
    name: "health",
    method: "GET",
    path: "/health",
    access: "public",
    // 실제 연결 점검은 하지 않습니다(공개 경로에서 DB·인증 서버를 호출하지 않음). 직원 인증 구현이 주입되면 CONFIGURED,
    // 없으면 NOT_CONNECTED입니다. 파일은 T09 전까지 NOT_CONNECTED입니다.
    handle: async ({ config, runtime, staffAuthConfigured, mediaConfigured, checkHealth }) => {
      const runtimeChecks = checkHealth ? runtimeChecksSchema.parse(await checkHealth()) : undefined;
      const connected = staffAuthConfigured ? "CONFIGURED" : "NOT_CONNECTED";
      const data: HealthResponse = {
        ok: true,
        service: "outfoot-api",
        runtime,
        integrations: { database: connected, auth: connected, storage: mediaConfigured ? "CONFIGURED" : "NOT_CONNECTED", ai: config.aiMode },
      };
      if (runtimeChecks) {
        data.runtimeChecks = runtimeChecks;
        data.integrations.database = ["NOT_CONFIGURED", "CONFIG_INVALID"].includes(runtimeChecks.database.state) ? "NOT_CONNECTED" : "CONFIGURED";
      }
      return { status: 200, body: { data } };
    },
  },
  {
    name: "me",
    method: "GET",
    path: "/me",
    access: "staff",
    handle: ({ principal }) => ({ status: 200, body: { data: toMeResponse(principal) } }),
  },
  ...adminUserRoutes, ...adminRecordRoutes,
  ...patientRoutes,
  ...consultationRoutes,
  ...visitRoutes,
  ...workspaceRoutes,
  ...aiJobRoutes, ...careAnalysisRoutes, ...finalReportRoutes,
  ...footprintJobRoutes,
  ...mediaRoutes,
  ...publicQuestionnaireRoutes,
];

/** 경로 패턴과 실제 경로를 맞춰 :이름 부분을 돌려줍니다. 맞지 않으면 null입니다. */
export function matchRoutePath(pattern: string, path: string): Record<string, string> | null {
  const expected = pattern.split("/");
  const actual = path.split("/");
  if (expected.length !== actual.length) return null;
  const params: Record<string, string> = {};
  for (let index = 0; index < expected.length; index += 1) {
    const part = expected[index];
    if (part.startsWith(":")) {
      if (actual[index] === "") return null;
      try {
        params[part.slice(1)] = decodeURIComponent(actual[index]);
      } catch {
        return null;
      }
    } else if (part !== actual[index]) {
      return null;
    }
  }
  return params;
}

const readJsonBody = (request: Request, limit = maxBodyBytes) => readBoundedJson(request, limit);

export function createApiHandler(deps: ApiDeps): (request: Request) => Promise<Response> {
  const log = deps.log ?? (() => undefined);
  const newRequestId = deps.newRequestId ?? (() => crypto.randomUUID());
  const routes = deps.routes ?? apiRoutes;
  const services: RouteServices = {
    adminRecords: deps.adminRecordsService,
    accountAdmin: deps.accountAdmin, patients: deps.patientService, consultations: deps.consultationService, publicQuestionnaire: deps.publicQuestionnaireService, visits: deps.visitService, media: deps.mediaService,
    careAnalysis: deps.careAnalysisService,
    aiJobs: deps.aiJobService, finalReports: deps.finalReportService, runAiJobs: deps.runAiJobs, footprintJobs: deps.footprintJobService, runFootprintJobs: deps.runFootprintJobs,
  };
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
    const candidates = path === null ? [] : routes.flatMap((item) => {
      const params = matchRoutePath(item.path, path);
      return params === null ? [] : [{ route: item, params }];
    });
    const matched = candidates.find((item) => item.route.method === request.method) ?? candidates[0];
    const route = matched?.route;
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
      const preflight = { ...cors, "access-control-allow-methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS", "access-control-allow-headers": allowedHeaders, "access-control-max-age": "600" };
      log({ level: "info", requestId, method: request.method, route: routeName, status: 204 });
      return new Response(null, { status: 204, headers: { ...preflight, "x-request-id": requestId } });
    }
    if (!config) {
      return respond(500, errorBody("CONFIG_INVALID", requestId), cors, "CONFIG_INVALID", configError?.message);
    }

    if (!route || !matched) return respond(404, errorBody("NOT_FOUND", requestId), cors, "NOT_FOUND");
    if (request.method !== route.method) {
      const allow = [...new Set(candidates.map((item) => item.route.method))].join(", ");
      return respond(405, errorBody("METHOD_NOT_ALLOWED", requestId), { ...cors, allow }, "METHOD_NOT_ALLOWED");
    }
    const context: RouteContext = {
      signal: request.signal,
        idempotencyKey: request.headers.get("idempotency-key") ?? undefined,
      config, runtime: deps.runtime, checkHealth: deps.checkHealth, staffAuthConfigured: deps.staffAuthenticator !== undefined, mediaConfigured: deps.mediaService !== undefined, requestId, params: matched.params,
      readJson: () => readJsonBody(request, route.access !== "public" ? route.maxBodyBytes : undefined), services,
    };
    try {
      if (route.access === "internal") {
        const authenticate = route.name === "ais.run" ? deps.authenticateAiInternal : deps.authenticateInternal;
        if (!authenticate || !await authenticate(request)) return respond(403, errorBody("FORBIDDEN", requestId), {}, "FORBIDDEN");
        const result = await route.handle(context);
        return respond(result.status, result.body);
      }
      // 공개·공개 질문지 경로: 직원 인증을 하지 않습니다(질문지 경로는 처리기가 본문의 토큰을 확인).
      if (route.access === "public" || route.access === "questionnaire") {
        const result = await route.handle(context);
        return respond(result.status, result.body, cors, undefined, result.logDetail);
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
      return respond(result.status, result.body, cors, undefined, result.logDetail);
    } catch (error) {
      if (error instanceof RouteError) {
        return respond(error.status, errorBody(error.code, requestId, error.fieldErrors, error), cors, error.code, error.detail);
      }
      return respond(500, errorBody("INTERNAL_ERROR", requestId), cors, "INTERNAL_ERROR", `handler:${error instanceof Error ? error.name : "unknown"}`);
    }
  };
}
