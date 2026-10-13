import type { ConsultationStatus, QuestionnaireLinkState, StaffRole } from "@outfoot/contracts";
import type { QuestionnaireLinkRecord } from "../../ports.ts";

// 상담 권한 판단(T06, docs/03 권한표, 구현 제안 P38). 화면 표시(permissions·canEdit)와 쓰기 트랜잭션의 재확인이 같은 함수를 씁니다.
// 입력은 업무 DB 현재 값(요청자 역할·ID, 상담 담당자)이며 JWT 역할 클레임이나 본문 값이 아닙니다.

/** 상담 입력 수정: 종결 전 관리자 또는 담당 시술자(docs/03). 종결본 개정은 별도 T15 범위입니다. */
export function canEditConsultation(actor: { appUserId: string; role: StaffRole }, practitionerId: string, status?: ConsultationStatus): boolean {
  return status !== "FINALIZED" && (actor.role === "ADMIN" || actor.appUserId === practitionerId);
}

/**
 * 질문지 링크를 발급할 수 있는 상담 단계(T06): 접수(INTAKE)·사전질문(QUESTIONNAIRE)만. 방문 상담 이후 단계에서 링크를 다시 쓸지는 T07·T08에서 정합니다.
 * 발급은 상담 단계를 다른 단계로 건너뛰게 하지 않습니다(접수 → 사전질문만, P38).
 */
export const linkIssuableStatuses: readonly ConsultationStatus[] = ["INTAKE", "QUESTIONNAIRE"];

/** 담당자 변경: 관리자만, 종결 전(종결 상담의 담당·확정자 기록은 T15 범위). */
export function canReassignConsultation(actor: { role: StaffRole }, status: ConsultationStatus): boolean {
  return actor.role === "ADMIN" && status !== "FINALIZED";
}

/** 링크 상태: 제출 > 폐기 > 만료 > 사용 가능 순으로 판단합니다. 만료는 DB 현재 시각 기준(expired)입니다. */
export function questionnaireLinkState(link: Pick<QuestionnaireLinkRecord, "submittedAt" | "revokedAt" | "expired">): QuestionnaireLinkState {
  if (link.submittedAt) return "SUBMITTED";
  if (link.revokedAt) return "REVOKED";
  if (link.expired) return "EXPIRED";
  return "ACTIVE";
}
