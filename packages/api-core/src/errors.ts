import type { ApiErrorCode, PatientSummary } from "@outfoot/contracts";

/**
 * 경로 처리기가 오류 응답을 낼 때 던지는 예외입니다. 처리기(app.ts)가 요청 ID·사용자용 문장을 붙여 오류 형식으로 바꿉니다.
 * detail은 로그에만 남는 내부 분류이며 비밀번호·토큰·키·입력값 원문을 넣지 않습니다.
 */
export class RouteError extends Error {
  readonly fieldErrors?: Record<string, string>;
  readonly detail?: string;
  /** 환자 중복 후보(PATIENT_DUPLICATE_CANDIDATES). 같은 기관 직원에게 보여 줄 요약이며 전화번호는 마스킹만 담습니다. */
  readonly duplicateCandidates?: PatientSummary[];
  /** 같은 번호 후보의 전체 수(보여 준 후보보다 많을 수 있음). */
  readonly duplicateCandidateTotal?: number;

  constructor(
    readonly status: number,
    readonly code: ApiErrorCode,
    options: { fieldErrors?: Record<string, string>; detail?: string; duplicateCandidates?: PatientSummary[]; duplicateCandidateTotal?: number } = {},
  ) {
    super(code);
    this.name = "RouteError";
    this.fieldErrors = options.fieldErrors;
    this.detail = options.detail;
    this.duplicateCandidates = options.duplicateCandidates;
    this.duplicateCandidateTotal = options.duplicateCandidateTotal;
  }
}
