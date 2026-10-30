import type { AiJob, AiJobError } from "@outfoot/contracts";

// 표시만 결정합니다. 요청 권한·서버 현재성·확정 조건을 대신하지 않습니다.
export function jobStateLabel(status: AiJob["status"], currentness: AiJob["currentness"] | null, fresh: boolean): {
  label: string; tone: "neutral" | "info" | "warning" | "success";
} {
  const outcomes = { QUEUED: "실행 대기", RUNNING: "실행 중", SUCCEEDED: "분석 처리 완료", FAILED: "분석 실패 · 결과 확인 필요", OUTCOME_UNKNOWN: "실행 결과 확인 필요 · 자동 재호출 중단", NOT_CONFIGURED: "분석 공급자 미구성 · 제공 예정" } as const;
  const uncertain = !fresh || currentness === null;
  const changed = !uncertain && currentness === "STALE";
  const suffix = uncertain ? "최신 여부 확인 필요" : changed ? "입력 변경됨 · 확정에 사용 불가" : status === "SUCCEEDED" ? "현재 입력과 일치" : "";
  const tone = uncertain || changed || status === "FAILED" || status === "OUTCOME_UNKNOWN" ? "warning"
    : status === "SUCCEEDED" ? "success" : status === "QUEUED" || status === "RUNNING" ? "info" : "neutral";
  return { label: `${outcomes[status]}${suffix ? ` · ${suffix}` : ""}`, tone };
}

export const analysisErrorText: Record<AiJobError, string> = {
  SAFETY_REFUSAL: "공급자가 안전상 이유로 거부했습니다.",
  INPUT_INCOMPLETE: "입력이 부족합니다. 원답·방문 기록과 파일 제공 상태·품질 확인 내용을 확인해 주세요.",
  PROVIDER_FAILED: "분석을 완료하지 못했습니다. 정상 결과가 생성되지 않았습니다.",
  PROVIDER_OUTPUT_INVALID: "분석 결과의 형식이나 근거를 확인하지 못했습니다.",
  PROVIDER_NOT_CONFIGURED: "실제 분석 공급자가 연결되지 않았습니다.",
  OUTCOME_UNKNOWN: "실행 결과를 확인할 수 없어 자동 재호출을 중단했습니다.",
  ACCESS_REVOKED: "실행 직전 권한 또는 상담 상태가 바뀌었습니다.",
  MAX_ATTEMPTS: "허용된 실행 시도 횟수를 모두 사용했습니다.",
  CONFIG_BLOCKED: "현재 서버 설정에서 이 작업을 실행할 수 없습니다.",
  PRE_DISPATCH_TRANSIENT: "전송 전 일시 오류로 재실행을 기다립니다.",
};
