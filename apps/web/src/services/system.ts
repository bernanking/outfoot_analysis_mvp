import { healthResponseSchema, type HealthResponse } from "@outfoot/contracts";
import { requestData, type RequestOptions } from "./http";

// 서버 골격 상태 확인(공개 경로, 직원 토큰 없음). 인증·DB는 설정만 확인한 CONFIGURED 또는 NOT_CONNECTED이며 업무 기능 성공을 뜻하지 않습니다.
export function getApiHealth(options: Pick<RequestOptions, "config" | "fetcher"> = {}): Promise<HealthResponse> {
  return requestData("/health", healthResponseSchema, { ...options, auth: "none" });
}
