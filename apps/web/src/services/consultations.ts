import {
  consultationAssigneesResponseSchema, consultationCreateResponseSchema, consultationMutationResponseSchema, consultationPaths, consultationResponseSchema,
  consultationSearchResponseSchema, questionnaireLinkIssueResponseSchema, questionnaireLinkPath, questionnaireLinkRevokeResponseSchema, questionnaireLinkTokenResponseSchema,
  type ConsultationAssigneesResponse, type ConsultationCreateRequest, type ConsultationCreateResponse, type ConsultationMutationResponse, type ConsultationResponse,
  type ConsultationSearchRequest, type ConsultationSearchResponse, type ConsultationUpdateRequest, type QuestionnaireLinkIssueResponse,
  type QuestionnaireLinkRevokeResponse, type QuestionnaireLinkTokenResponse,
} from "@outfoot/contracts";
import { requestData } from "./http";

// 상담 API(T06). 기관·권한·담당 여부는 서버가 요청마다 업무 DB로 판단하며, 이 모듈은 기관 ID·역할을 보내지 않습니다.
// 검색어(환자 이름·전화번호)는 URL이 아니라 요청 본문으로 보냅니다(경로 기록·브라우저 주소에 남기지 않음).
// 질문지 링크 원문은 메모리에서만 다루고 브라우저 저장소·주소·로그에 넣지 않습니다.

export function searchConsultations(body: ConsultationSearchRequest = {}): Promise<ConsultationSearchResponse> {
  return requestData(consultationPaths.search, consultationSearchResponseSchema, { method: "POST", body });
}

export function getConsultation(consultationId: string): Promise<ConsultationResponse> {
  return requestData(consultationPaths.consultation(consultationId), consultationResponseSchema);
}

/** 같은 requestKey로 다시 보내면 서버가 새 회차를 만들지 않고 처음 만든 상담을 돌려줍니다(created=false). */
export function createConsultation(patientId: string, body: ConsultationCreateRequest): Promise<ConsultationCreateResponse> {
  return requestData(consultationPaths.create(patientId), consultationCreateResponseSchema, { method: "POST", body });
}

/** 담당자 변경(관리자). 화면에서 본 version을 보냅니다. */
export function reassignConsultation(consultationId: string, body: ConsultationUpdateRequest): Promise<ConsultationMutationResponse> {
  return requestData(consultationPaths.consultation(consultationId), consultationMutationResponseSchema, { method: "PATCH", body });
}

export function listAssignees(): Promise<ConsultationAssigneesResponse> {
  return requestData(consultationPaths.assignees, consultationAssigneesResponseSchema);
}

/** 링크 발급·재발급. expectedOpenLinkId는 화면이 본 열린 링크(사용 가능·만료, 없으면 null)입니다. */
export function issueQuestionnaireLink(consultationId: string, expectedOpenLinkId: string | null): Promise<QuestionnaireLinkIssueResponse> {
  return requestData(consultationPaths.questionnaireLinks(consultationId), questionnaireLinkIssueResponseSchema, { method: "POST", body: { expectedOpenLinkId } });
}

export function getQuestionnaireLinkToken(consultationId: string, linkId: string): Promise<QuestionnaireLinkTokenResponse> {
  return requestData(consultationPaths.questionnaireLinkToken(consultationId, linkId), questionnaireLinkTokenResponseSchema);
}

export function revokeQuestionnaireLink(consultationId: string, linkId: string): Promise<QuestionnaireLinkRevokeResponse> {
  return requestData(consultationPaths.revokeQuestionnaireLink(consultationId, linkId), questionnaireLinkRevokeResponseSchema, { method: "POST", body: {} });
}

/** 환자에게 전달할 링크. 기준 주소는 지금 웹의 출처이고(로컬·원격 공통, 고정 주소 없음) 토큰은 URL 조각(#)에 둡니다(P39). */
export function questionnaireLinkUrl(token: string, origin: string = window.location.origin): string {
  return `${origin}${questionnaireLinkPath(token)}`;
}
