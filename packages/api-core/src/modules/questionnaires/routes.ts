import { publicQuestionnairePaths, publicQuestionnaireSubmitMaxBytes } from "@outfoot/contracts";
import type { ApiRoute, RouteServices } from "../../app.ts";
import { RouteError } from "../../errors.ts";
import type { PublicQuestionnaireService } from "./publicQuestionnaire.ts";

// 공개 질문지 경로(T07). 접근 방식 questionnaire: 직원 인증을 받지 않고(Authorization을 읽지 않음) 본문의 질문지 토큰을 처리기가 확인합니다.
// 직원 경로는 질문지 토큰을 받지 않고, 이 경로는 직원 권한을 주지 않습니다. 토큰은 경로·쿼리에 없어 경로 기록에 남지 않습니다(로그에는 경로 이름만).

function service(services: RouteServices): PublicQuestionnaireService {
  if (!services.publicQuestionnaire) throw new RouteError(500, "CONFIG_INVALID", { detail: "공개 질문지 설정 없음" });
  return services.publicQuestionnaire;
}

export const publicQuestionnaireRoutes: readonly ApiRoute[] = [
  {
    name: "public.questionnaire.open", method: "POST", path: publicQuestionnairePaths.open, access: "questionnaire",
    handle: async ({ services, readJson }) => {
      const { data, logDetail } = await service(services).open(await readJson());
      return { status: 200, body: { data }, logDetail };
    },
  },
  {
    name: "public.questionnaire.submit", method: "POST", path: publicQuestionnairePaths.submit, access: "questionnaire", maxBodyBytes: publicQuestionnaireSubmitMaxBytes,
    handle: async ({ services, readJson, requestId }) => {
      const { status, data, logDetail } = await service(services).submit(await readJson(), requestId);
      return { status, body: { data }, logDetail };
    },
  },
];
