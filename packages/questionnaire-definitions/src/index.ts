// 환자 사전질문지 정의와 판단 함수(T07). 웹 작성 화면·서버 검증·직원 화면이 같은 정의를 씁니다.
// 현재 버전은 v1(문구·선택지·동의 안내 확인 전, O03·O07). 제출은 이 버전 문자열과 함께 저장합니다.
import { questionnaireV1 } from "./v1.ts";

export * from "./types.ts";
export * from "./engine.ts";
export { questionnaireV1 } from "./v1.ts";

/** 지금 새 제출에 쓰는 정의. 버전을 올리면 이전 버전 정의도 남겨 둡니다(이전 제출 표시용). */
export const currentQuestionnaire = questionnaireV1;
/** 버전 문자열로 정의를 찾습니다(없으면 undefined). */
export const questionnaireDefinitions = { [questionnaireV1.version]: questionnaireV1 } as const;
export function definitionByVersion(version: string) {
  return Object.prototype.hasOwnProperty.call(questionnaireDefinitions, version) ? questionnaireDefinitions[version as keyof typeof questionnaireDefinitions] : undefined;
}

/** 이전 시안 상태 표시(T01). 현재 정의 버전과 상태를 그대로 보여 줍니다. */
export const questionnaireDefinitionStatus = { version: questionnaireV1.version, state: questionnaireV1.status } as const;

export * from "./visit.ts";
