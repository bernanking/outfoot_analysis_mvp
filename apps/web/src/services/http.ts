import { apiErrorResponseSchema, dataEnvelope, type ApiErrorCode, type PatientSummary } from "@outfoot/contracts";
import { z } from "zod";
import { staffAuth, StaffAuthUnavailableError } from "./auth";
import { isNodeWeb, readWebConfig, type WebConfig } from "./config";

// 업무 API(Supabase Edge Function api) 호출의 공통 경로입니다. 기능별 서비스 모듈만 이 함수를 쓰고,
// 페이지·컴포넌트는 fetch나 Supabase SDK를 직접 쓰지 않습니다. 응답은 공용 계약(Zod)으로 검증합니다.
// 직원 경로는 현재 세션의 접근 토큰을 Authorization: Bearer로 붙입니다. 토큰이 없거나 서버가 AUTH_INVALID·ACCOUNT_DISABLED로
// 답하면 등록된 처리기(세션 스토어)에 알려 로그인 화면으로 돌려보냅니다.

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: ApiErrorCode | "NETWORK_ERROR" | "INVALID_RESPONSE",
    readonly requestId?: string,
    message = "요청을 처리하지 못했습니다.",
    /** 입력 항목별 안내(VALIDATION_ERROR). 서버가 입력값 원문 없이 보낸 문장입니다. */
    readonly fieldErrors: Readonly<Record<string, string>> = {},
    /** 환자 중복 후보(PATIENT_DUPLICATE_CANDIDATES). 전화번호는 마스킹만 담깁니다. */
    readonly duplicateCandidates: readonly PatientSummary[] = [],
    /** 같은 번호 후보의 전체 수(보여 준 후보보다 많으면 모두 확인할 수 없어 저장 불가). */
    readonly duplicateCandidateTotal: number = duplicateCandidates.length,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export type AuthFailureCode = "AUTH_INVALID" | "ACCOUNT_DISABLED";
/** usedAccessToken은 실패한 요청에 실제로 붙인 토큰(없었으면 null)입니다. 받는 쪽은 그 세션이 지금 세션일 때만 종료합니다. */
export type AuthFailureListener = (code: AuthFailureCode, usedAccessToken: string | null) => void;
const authFailureListeners = new Set<AuthFailureListener>();

/** 직원 인증 실패(토큰 없음·만료·무효, 계정 비활성) 알림을 받습니다. 해제 함수를 돌려줍니다. */
export function onAuthFailure(listener: AuthFailureListener): () => void {
  authFailureListeners.add(listener);
  return () => authFailureListeners.delete(listener);
}

export interface RequestOptions {
  signal?: AbortSignal;
  accept?: string;
  idempotencyKey?: string;
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  config?: WebConfig;
  fetcher?: typeof fetch;
  /** staff(기본): 직원 토큰을 붙임. none: 공개 경로(상태 확인 등). */
  auth?: "staff" | "none";
  /** 직원 토큰 공급자(테스트용). 기본은 현재 로그인 세션입니다. */
  tokenProvider?: () => Promise<string | null>;
  /** false면 인증 실패를 전역 처리기에 알리지 않습니다(로그인 직후 /me 확인처럼 호출자가 직접 처리할 때). */
  notifyAuthFailure?: boolean;
}

export async function requestResponse(path: string, options: RequestOptions = {}): Promise<Response> {
  const config = options.config ?? readWebConfig();
  const fetcher = options.fetcher ?? fetch;
  let usedToken: string | null = null;
  const notify = (code: AuthFailureCode) => {
    if (options.notifyAuthFailure !== false) authFailureListeners.forEach((listener) => listener(code, usedToken));
  };
  const headers: Record<string, string> = { accept: options.accept ?? "application/json", ...(options.body === undefined ? {} : { "content-type": "application/json" }) };
  if(options.idempotencyKey)headers["idempotency-key"]=options.idempotencyKey;
  if ((options.auth ?? "staff") === "staff") {
    if(isNodeWeb()) {
      const ref=await staffAuth().getSessionUser();
      if(!ref){notify("AUTH_INVALID");throw new ApiError(401,"AUTH_INVALID");}
      usedToken=`cookie:${ref.authUserId}:${ref.sessionId}`;
      headers['x-outfoot-session']=ref.sessionId!;
    } else {
    let token: string | null;
    try {
      token = await (options.tokenProvider ?? (() => staffAuth().getAccessToken()))();
    } catch (error) {
      // 토큰 갱신 장애(네트워크·서버)는 인증 실패가 아니므로 로그아웃 처리기에 알리지 않습니다.
      if (error instanceof StaffAuthUnavailableError) throw new ApiError(0, "NETWORK_ERROR", undefined, "로그인 상태를 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.");
      throw error;
    }
    if (!token) {
      notify("AUTH_INVALID");
      throw new ApiError(401, "AUTH_INVALID", undefined, "로그인이 필요합니다.");
    }
    usedToken = token;
    headers.authorization = `Bearer ${token}`;
    }
  }
  let response: Response;
  try {
    response = await fetcher(`${config.apiBaseUrl}${path}`, {
      method: options.method ?? "GET",
      ...(options.signal ? {signal:options.signal} : {}),
      ...(isNodeWeb()?{credentials:"same-origin" as const,cache:"no-store" as const}:{}),
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
  } catch {
    throw new ApiError(0, "NETWORK_ERROR", undefined, "서버에 연결하지 못했습니다.");
  }
  if (!response.ok) {
    const payload: unknown = await response.json().catch(() => null);
    const parsed = apiErrorResponseSchema.safeParse(payload);
    if (parsed.success) {
      const { code, requestId, message, fieldErrors, duplicateCandidates, duplicateCandidateTotal } = parsed.data.error;
      if ((response.status === 401 && code === "AUTH_INVALID") || (response.status === 403 && code === "ACCOUNT_DISABLED")) notify(code);
      throw new ApiError(response.status, code, requestId, message, fieldErrors, duplicateCandidates, duplicateCandidateTotal ?? duplicateCandidates?.length ?? 0);
    }
    throw new ApiError(response.status, "INVALID_RESPONSE");
  }
  return response;
}

export async function readResponseData<T extends z.ZodType>(response: Response, schema: T): Promise<z.infer<T>> {
  const payload: unknown = await response.json().catch(() => null);
  const envelope = dataEnvelope(z.unknown()).safeParse(payload);
  const parsed = envelope.success ? schema.safeParse(envelope.data.data) : null;
  if (!parsed?.success) throw new ApiError(response.status, "INVALID_RESPONSE", response.headers.get("x-request-id") ?? undefined, "서버 응답 형식이 올바르지 않습니다.");
  return parsed.data as z.infer<T>;
}

export async function requestData<T extends z.ZodType>(path: string, schema: T, options: RequestOptions = {}): Promise<z.infer<T>> {
  return readResponseData(await requestResponse(path, options), schema);
}
