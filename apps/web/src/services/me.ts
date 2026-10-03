import { meResponseSchema, type MeResponse } from "@outfoot/contracts";
import { requestData, type RequestOptions } from "./http";

// 현재 직원(업무 DB 현재 값). 역할·기관·활성 상태는 이 응답을 기준으로 화면에 반영합니다(JWT 클레임을 읽지 않음).
export function getMe(options: Pick<RequestOptions, "config" | "fetcher" | "tokenProvider" | "notifyAuthFailure"> = {}): Promise<MeResponse> {
  return requestData("/me", meResponseSchema, { ...options, auth: "staff" });
}
