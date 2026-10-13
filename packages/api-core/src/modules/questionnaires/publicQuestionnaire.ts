import {
  publicQuestionnaireOpenRequestSchema, publicQuestionnaireSubmitRequestSchema, questionnaireTokenPattern,
  type PublicQuestionnaireOpenResponse, type PublicQuestionnaireState, type PublicQuestionnaireSubmitResponse,
} from "@outfoot/contracts";
import { currentQuestionnaire, validateAnswers, type QuestionnaireDefinition } from "@outfoot/questionnaire-definitions";
import { RouteError } from "../../errors.ts";
import type { PublicQuestionnaireLink, PublicQuestionnaireStore, PublicQuestionnaireTransaction, QuestionnaireSubmissionRecord } from "../../ports.ts";
import { hashQuestionnaireToken } from "../consultations/questionnaireToken.ts";
import { parseRequestBody } from "../shared/requestBody.ts";

// 공개 질문지(T07, 구현 제안 P40~P42). 환자는 직원 인증 없이 링크 토큰으로만 들어오며, 토큰은 JSON 본문으로 받습니다(경로·쿼리에 없음).
// - 토큰 원문은 저장·기록하지 않고 SHA-256으로만 링크를 찾습니다. 형식이 틀리거나 없는 토큰·지운 상담은 같은 404로 답합니다(존재 여부 구분 없음).
// - 응답에는 환자·상담 정보와 기존 답변을 담지 않습니다. 상태(OPEN·SUBMITTED·EXPIRED·REVOKED·CLOSED)와 작성할 질문지 버전만 줍니다.
// - 제출은 상담 행 공유 잠금 → 열린 링크 배타 잠금 순서로 한 트랜잭션에서 원답 저장·링크 제출 기록·환자 선택 유형·감사 기록을 합니다.
//   같은 제출 키 재전송(응답 유실·두 번 누름)은 처음 결과(200 created=false)를, 다른 제출 키는 409를 돌려줍니다. 상담마다 제출은 한 번입니다(P42).
// - 제출이 없는 기존 상담의 환자 유형은 C01과 정확히 같을 때만 재사용합니다. 다르면 409로 거부하며 기존 유형을 바꾸거나 합치지 않습니다(P42 호환 제안).
// - 원답은 서버가 같은 버전 정의로 다시 검증·정리한 값만 저장합니다(숨은 조건부 답변·알 수 없는 문항·허용되지 않은 값 거부).

export interface PublicQuestionnaireServiceDeps {
  store: PublicQuestionnaireStore;
  /** 새 제출에 쓰는 정의(기본 현재 버전). 테스트에서만 바꿉니다. */
  definition?: QuestionnaireDefinition;
  newId?: () => string;
}

export interface PublicQuestionnaireService {
  open(body: unknown): Promise<{ data: PublicQuestionnaireOpenResponse; logDetail: string }>;
  submit(body: unknown, requestId: string): Promise<{ status: 200 | 201; data: PublicQuestionnaireSubmitResponse; logDetail: string }>;
}

const fieldMessages: Record<string, string> = {
  token: "링크 정보가 올바르지 않습니다.",
  submissionKey: "제출 정보가 올바르지 않습니다. 화면을 새로 고친 뒤 다시 시도해 주세요.",
  definitionVersion: "질문지 정보가 올바르지 않습니다. 화면을 새로 고친 뒤 다시 시도해 주세요.",
  answers: "답변 형식이 올바르지 않습니다.",
};
const notFound = (detail: string) => new RouteError(404, "NOT_FOUND", { detail });

/** 링크 상태 판단. 제출이 가장 먼저이고(제출 뒤 만료돼도 제출됨), 지운 상담은 상태를 알리지 않습니다(null → 404). */
export function publicQuestionnaireStateOf(link: PublicQuestionnaireLink): PublicQuestionnaireState | null {
  if (link.consultationDeleted) return null;
  if (link.submittedAt) return "SUBMITTED";
  if (link.revokedAt) return "REVOKED";
  if (link.expired) return "EXPIRED";
  if (!link.organizationActive || link.consultationStatus !== "QUESTIONNAIRE") return "CLOSED";
  return "OPEN";
}

const closedError: Record<Exclude<PublicQuestionnaireState, "OPEN" | "SUBMITTED">, RouteError> = {
  EXPIRED: new RouteError(409, "QUESTIONNAIRE_EXPIRED", { detail: "questionnaire:expired" }),
  REVOKED: new RouteError(409, "QUESTIONNAIRE_REVOKED", { detail: "questionnaire:revoked" }),
  CLOSED: new RouteError(409, "QUESTIONNAIRE_CLOSED", { detail: "questionnaire:closed" }),
};

/** 토큰 형식이 틀리면 대상 없음(404)으로 답합니다. 형식 오류를 따로 알려 존재 여부 탐색에 쓰이지 않게 합니다. 값은 오류에 넣지 않습니다. */
function hasTokenShape(body: unknown): boolean {
  return body !== null && typeof body === "object" && typeof (body as { token?: unknown }).token === "string" && questionnaireTokenPattern.test((body as { token: string }).token);
}

export function createPublicQuestionnaireService(deps: PublicQuestionnaireServiceDeps): PublicQuestionnaireService {
  const definition = deps.definition ?? currentQuestionnaire;
  const newId = deps.newId ?? (() => crypto.randomUUID());

  async function findLink(token: string): Promise<PublicQuestionnaireLink> {
    const link = await deps.store.findLinkByTokenHash(await hashQuestionnaireToken(token));
    if (!link || publicQuestionnaireStateOf(link) === null) throw notFound("questionnaire:not_found");
    return link;
  }

  /** 이미 제출된 링크: 같은 제출 키면 처음 결과, 다르면 409(덮어쓰지 않음). */
  function settledSubmission(existing: QuestionnaireSubmissionRecord | null, submissionKey: string) {
    if (existing && existing.submissionKey === submissionKey) {
      return { status: 200 as const, data: { submittedAt: existing.submittedAt, created: false }, logDetail: "questionnaire:submission_replayed" };
    }
    throw new RouteError(409, "QUESTIONNAIRE_ALREADY_SUBMITTED", { detail: "questionnaire:already_submitted" });
  }

  return {
    async open(body) {
      if (!hasTokenShape(body)) throw notFound("questionnaire:token_format");
      const input = parseRequestBody(publicQuestionnaireOpenRequestSchema, body, fieldMessages);
      const link = await findLink(input.token);
      const state = publicQuestionnaireStateOf(link)!;
      return {
        data: {
          state,
          definitionVersion: state === "OPEN" ? definition.version : null,
          expiresAt: state === "OPEN" ? link.expiresAt : null,
          submittedAt: state === "SUBMITTED" ? link.submittedAt : null,
          revokeReason: state === "REVOKED" ? link.revokeReason : null,
        },
        logDetail: `questionnaire:open:${state.toLowerCase()}`,
      };
    },

    async submit(body, requestId) {
      if (!hasTokenShape(body)) throw notFound("questionnaire:token_format");
      const input = parseRequestBody(publicQuestionnaireSubmitRequestSchema, body, fieldMessages);
      const submissionKey = input.submissionKey.toLowerCase();
      const found = await findLink(input.token);
      // 답 검증은 잠금 전에 미리 계산하고(순수 함수), 결과 적용은 링크 상태 판단 뒤에 합니다(제출된 링크의 재전송은 답과 무관하게 처음 결과).
      const validated = input.definitionVersion === definition.version ? validateAnswers(definition, input.answers) : null;
      return deps.store.transaction(async (tx: PublicQuestionnaireTransaction) => {
        const consultation = await tx.lockConsultation(found.organizationId, found.consultationId);
        if (!consultation || consultation.deleted) throw notFound("questionnaire:consultation_gone");
        let link = await tx.readLink(found.linkId);
        if (!link) throw notFound("questionnaire:link_gone");
        for (let attempt = 0; attempt < 2; attempt += 1) {
          const state = publicQuestionnaireStateOf(link);
          if (state === null) throw notFound("questionnaire:consultation_gone");
          if (state === "SUBMITTED") return settledSubmission(await tx.findSubmission(link.consultationId), submissionKey);
          if (state !== "OPEN") throw closedError[state];
          if (!validated) throw new RouteError(409, "QUESTIONNAIRE_VERSION_MISMATCH", { detail: `questionnaire:version current=${definition.version}` });
          if (!validated.ok) throw new RouteError(400, "VALIDATION_ERROR", { fieldErrors: validated.fieldErrors, detail: `questionnaire:invalid fields=${Object.keys(validated.fieldErrors).length}` });
          // 상담마다 제출은 한 번(P42): 다른 링크로 이미 제출됐으면(이론상 재발급이 막혀 생기지 않음) 덮어쓰지 않습니다.
          const previous = await tx.findSubmission(link.consultationId);
          if (previous) return settledSubmission(previous, submissionKey);
          if (await tx.lockOpenLink(link.linkId)) {
            // T07 이전 합성·기존 상담에는 제출 없이 환자 선택 유형만 있을 수 있습니다. 잠금 뒤 집합을 비교하고, 충돌은 어떤 쓰기보다 먼저 거부합니다.
            const existingTypes = await tx.readPatientConcernTypes(link.organizationId, link.consultationId);
            if (existingTypes.length > 0 && (existingTypes.length !== validated.concernTypes.length || existingTypes.some((type) => !validated.concernTypes.includes(type)))) {
              throw new RouteError(409, "QUESTIONNAIRE_CONCERN_CONFLICT", { detail: "questionnaire:concern_conflict" });
            }
            if (input.mediaIds.length > 0 && (!validated.concernTypes.includes("NAIL") || !tx.validateSubmissionMedia || !tx.attachSubmissionMedia || !await tx.validateSubmissionMedia({ organizationId: link.organizationId, consultationId: link.consultationId, linkId: link.linkId, mediaIds: input.mediaIds }))) {
              throw new RouteError(409, "INVALID_STATE", { detail: "questionnaire:media_not_ready" });
            }
            const created = await tx.insertSubmission({
              id: newId().toLowerCase(), organizationId: link.organizationId, consultationId: link.consultationId, linkId: link.linkId,
              definitionVersion: definition.version, submissionKey, answers: validated.answers,
            });
            if (input.mediaIds.length > 0) await tx.attachSubmissionMedia!({ organizationId: link.organizationId, consultationId: link.consultationId, linkId: link.linkId, submissionId: created.id, mediaIds: input.mediaIds });
            const submittedAt = await tx.markLinkSubmitted(link.linkId);
            if (existingTypes.length === 0) await tx.insertPatientConcernTypes(link.organizationId, link.consultationId, validated.concernTypes);
            await tx.appendSubmissionAudit({
              organizationId: link.organizationId, submissionId: created.id, requestId,
              metadata: { consultationId: link.consultationId, linkId: link.linkId, definitionVersion: definition.version, concernTypes: validated.concernTypes.join(",") },
            });
            return { status: 201 as const, data: { submittedAt, created: true }, logDetail: "questionnaire:submitted" };
          }
          // 잠금을 기다리는 동안 다른 요청이 제출·폐기했습니다. 바뀐 상태를 다시 읽어 한 번 더 판단합니다(제출됐으면 같은 키 재전송 여부).
          const reread = await tx.readLink(link.linkId);
          if (!reread) throw notFound("questionnaire:link_gone");
          link = reread;
        }
        throw new RouteError(409, "QUESTIONNAIRE_CLOSED", { detail: "questionnaire:link_unstable" });
      });
    },
  };
}
