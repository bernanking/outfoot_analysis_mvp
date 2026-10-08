import {
  publicQuestionnaireOpenResponseSchema, publicQuestionnairePaths, publicQuestionnaireSubmitResponseSchema,
  type PublicQuestionnaireOpenResponse, type PublicQuestionnaireSubmitRequest, type PublicQuestionnaireSubmitResponse,
} from "@outfoot/contracts";
import { requestData, type RequestOptions } from "./http";

// 공개 질문지 API(T07). 환자 화면에서 쓰며 직원 토큰을 붙이지 않고(auth: none) 직원 세션 처리기에도 알리지 않습니다.
// 질문지 토큰은 경로·쿼리가 아니라 JSON 본문으로 보냅니다(게이트웨이 경로 기록에 남지 않게, P40). 토큰은 화면 메모리에만 둡니다.

const publicOptions = (options: Pick<RequestOptions, "config" | "fetcher"> = {}): RequestOptions => ({ ...options, method: "POST", auth: "none", notifyAuthFailure: false });

export function openPublicQuestionnaire(token: string, options?: Pick<RequestOptions, "config" | "fetcher">): Promise<PublicQuestionnaireOpenResponse> {
  return requestData(publicQuestionnairePaths.open, publicQuestionnaireOpenResponseSchema, { ...publicOptions(options), body: { token } });
}

export function submitPublicQuestionnaire(body: PublicQuestionnaireSubmitRequest, options?: Pick<RequestOptions, "config" | "fetcher">): Promise<PublicQuestionnaireSubmitResponse> {
  return requestData(publicQuestionnairePaths.submit, publicQuestionnaireSubmitResponseSchema, { ...publicOptions(options), body });
}
