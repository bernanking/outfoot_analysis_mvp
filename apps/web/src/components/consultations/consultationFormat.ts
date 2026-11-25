import type { ConsultationDetail, ConsultationListItem, ConsultationWorkResponse, QuestionnaireLinkState } from "@outfoot/contracts";
import { definitionByVersion } from "@outfoot/questionnaire-definitions";
import { ApiError } from "../../services/http";
import { concernText } from "../patients/patientFormat";

// 상담 화면(T06) 표시 형식. 상태값·문구는 구현 제안이며 고객 확정이 아닙니다(D27, T04B에서 검토).

type Tone = "neutral" | "info" | "warning" | "danger" | "success";
/** 링크가 이 시간 안에 만료되면 "만료 예정"으로 표시합니다(화면 표시 제안, 서버 상태는 ACTIVE). */
export const linkExpiringSoonMs = 24 * 3600_000;

export function linkBadge(link: { state: QuestionnaireLinkState; expiresAt: string } | null, now: number = Date.now()): { label: string; tone: Tone } {
  if (!link) return { label: "미발급", tone: "neutral" };
  if (link.state === "ACTIVE") return Date.parse(link.expiresAt) - now <= linkExpiringSoonMs ? { label: "만료 예정", tone: "warning" } : { label: "사용 가능", tone: "info" };
  if (link.state === "EXPIRED") return { label: "만료", tone: "warning" };
  if (link.state === "REVOKED") return { label: "폐기", tone: "warning" };
  return { label: "제출 완료", tone: "success" };
}

export const revokeReasonLabel = { REISSUED: "재발급으로 폐기", REVOKED_BY_STAFF: "직접 폐기" } as const;

/** 상담 유형: 환자 선택(질문지 제출 전이면 환자 미선택)과 시술자 확인을 나눠 보여 줍니다. */
export function consultationTypeText(item: Pick<ConsultationListItem, "concernTypes">): string {
  const selected = concernText(item.concernTypes.patientSelected) || "고객 미선택";
  const confirmed = concernText(item.concernTypes.practitionerConfirmed);
  return confirmed ? `${selected} · 시술자 확인 ${confirmed}` : selected;
}

export function practitionerText(practitioner: ConsultationDetail["practitioner"]): string {
  return practitioner.status === "ACTIVE" ? practitioner.displayName : `${practitioner.displayName}(사용 중지)`;
}

/** 오류 안내(공통). 세션 종료(AUTH_INVALID·ACCOUNT_DISABLED)는 세션 스토어가 로그인 화면으로 보내므로 호출자가 먼저 걸러 냅니다. */
export function consultationErrorText(error: unknown): string {
  if (!(error instanceof ApiError)) return "요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.";
  if (error.code === "NETWORK_ERROR") return "서버 응답을 받지 못했습니다. 잠시 후 다시 시도해 주세요.";
  if (error.code === "INVALID_RESPONSE") return "서버 응답 형식이 올바르지 않습니다.";
  if (error.code === "CONFIG_INVALID") return "상담 기능의 서버 설정이 필요합니다. 운영 담당자에게 확인을 요청해 주세요.";
  if (error.code === "FORBIDDEN") return "이 상담을 바꿀 권한이 없습니다. 담당 시술자와 관리자만 바꿀 수 있습니다.";
  return error.message;
}

export const sessionEnded = (error: unknown) => error instanceof ApiError && (error.code === "AUTH_INVALID" || error.code === "ACCOUNT_DISABLED");
/** 서버에 반영됐는지 알 수 없는 실패(응답 유실·서버 오류). 설정 오류는 반영되지 않았으므로 제외합니다. */
export const outcomeUnknown = (error: unknown) => error instanceof ApiError
  && (error.code === "NETWORK_ERROR" || error.code === "INVALID_RESPONSE" || (error.status >= 500 && error.code !== "CONFIG_INVALID"));

export type SafetyTone = "warning" | "success" | "neutral" | "unavailable";
export type SafetyBadge = { label: string; tone: SafetyTone };
/** 건수만 있는 목록용. null·누락은 미제출·미지원 버전·이전 응답을 구분할 수 없으므로 중립 ‘판정 불가’입니다(R4). */
export function safetyBadge(item: { safetyFlagCount?: number | null; unreviewedSafetyFlagCount?: number | null }): SafetyBadge {
  if (item.safetyFlagCount == null || item.unreviewedSafetyFlagCount == null) return { label: "판정 불가", tone: "unavailable" };
  if (item.safetyFlagCount === 0) return { label: "주의 없음", tone: "neutral" };
  if (item.unreviewedSafetyFlagCount > 0) return { label: `주의 미확인 ${item.unreviewedSafetyFlagCount}`, tone: "warning" };
  return { label: `주의 모두 확인 ${item.safetyFlagCount}`, tone: "success" };
}
export function safetySummary(item: { safetyFlagCount?: number | null; unreviewedSafetyFlagCount?: number | null }): string {
  return safetyBadge(item).label;
}
/** 작업 공간용. 서버가 보낸 제출 원답(work.submission)과 정의 버전 지원 여부로만 사유를 구분합니다. */
export function workSafetyBadge(work: Pick<ConsultationWorkResponse, "submission" | "safetyFlags">): SafetyBadge {
  if (!work.submission) return { label: "판정 불가 · 원답 없음", tone: "unavailable" };
  if (!definitionByVersion(work.submission.definitionVersion)) return { label: "판정 불가 · 지원하지 않는 질문지", tone: "unavailable" };
  const unconfirmed = work.safetyFlags.filter((flag) => flag.reviewStatus === "UNCONFIRMED").length;
  return safetyBadge({ safetyFlagCount: work.safetyFlags.length, unreviewedSafetyFlagCount: unconfirmed });
}
