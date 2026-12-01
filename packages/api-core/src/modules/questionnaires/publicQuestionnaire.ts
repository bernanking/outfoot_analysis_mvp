import {
  publicQuestionnaireOpenRequestSchema, publicQuestionnaireOpenResponseSchema, publicQuestionnaireSubmitRequestSchema, questionnaireTokenPattern,
  type PublicQuestionnaireOpenResponse, type PublicQuestionnaireState, type PublicQuestionnaireSubmitResponse,
} from "@outfoot/contracts";
import { currentQuestionnaire, definitionByVersion, validateAnswers, type QuestionnaireDefinition } from "@outfoot/questionnaire-definitions";
import { RouteError } from "../../errors.ts";
import type { PublicQuestionnaireLink, PublicQuestionnaireStore, PublicQuestionnaireTransaction } from "../../ports.ts";
import { hashQuestionnaireToken } from "../consultations/questionnaireToken.ts";
import { parseRequestBody } from "../shared/requestBody.ts";

// 같은 상담의 제출은 상담 행 잠금으로 직렬화합니다. 다시 제출하면 같은 행의 답변과 개정 번호를 갱신합니다.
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

/** 유효 기간과 현재 상담 단계가 공개 수정 권한을 결정합니다. */
export function publicQuestionnaireStateOf(link: PublicQuestionnaireLink): PublicQuestionnaireState | null {
  if (link.consultationDeleted) return null;
  if (link.revokedAt) return "REVOKED";
  if (link.expired) return "EXPIRED";
  if (!link.organizationActive || link.consultationStatus !== "QUESTIONNAIRE") return "CLOSED";
  return link.submittedAt ? "SUBMITTED" : "OPEN";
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

/** 이전 회차의 유효한 공개 문항만 사용합니다. 조건이나 선택 기준이 빠지면 종속 답변도 다시 확인합니다. */
function initialAnswersFor(definition: QuestionnaireDefinition, raw: Record<string, unknown>) {
  const optional = { ...definition, fields: definition.fields.map(field => ({ ...field, required: false })) };
  const answers = Object.fromEntries(definition.fields.filter(field => Object.hasOwn(raw, field.id)).map(field => [field.id, raw[field.id]]));
  while (Object.keys(answers).length > 0) {
    const result = validateAnswers(optional, answers);
    if (result.ok) return Object.keys(result.answers).length > 0 ? result.answers : undefined;
    for (const field of Object.keys(result.fieldErrors)) delete answers[field];
  }
  return undefined;
}

export function createPublicQuestionnaireService(deps: PublicQuestionnaireServiceDeps): PublicQuestionnaireService {
  const definition = deps.definition ?? currentQuestionnaire;
  const newId = deps.newId ?? (() => crypto.randomUUID());

  async function findLink(token: string): Promise<PublicQuestionnaireLink> {
    const link = await deps.store.findLinkByTokenHash(await hashQuestionnaireToken(token));
    if (!link || publicQuestionnaireStateOf(link) === null) throw notFound("questionnaire:not_found");
    return link;
  }

  const editableDefinition = (previousVersion?: string) =>
    previousVersion && previousVersion !== definition.version ? definitionByVersion(previousVersion) : definition;

  return {
    async open(body) {
      if (!hasTokenShape(body)) throw notFound("questionnaire:token_format");
      const input = parseRequestBody(publicQuestionnaireOpenRequestSchema, body, fieldMessages);
      const found = await findLink(input.token);
      return deps.store.transaction(async tx => {
        const consultation = await tx.lockConsultation(found.organizationId, found.consultationId);
        if (!consultation || consultation.deleted) throw notFound("questionnaire:not_found");
        const link = await tx.readLink(found.linkId);
        const state = link && publicQuestionnaireStateOf(link);
        if (!link || !state) throw notFound("questionnaire:not_found");
        const editable = state === "OPEN" || state === "SUBMITTED";
        const previous = editable ? await tx.findSubmission(link.consultationId) : null;
        const editDefinition = editable ? editableDefinition(previous?.definitionVersion) : undefined;
        const priorVisit = state === "OPEN" && !previous && consultation.sequence > 1
          ? await tx.findLatestEarlierSubmission(link.organizationId, consultation.patientId, consultation.sequence) : null;
        const initialAnswers = priorVisit?.definitionVersion === definition.version ? initialAnswersFor(definition, priorVisit.answers) : undefined;
        return {
          data: publicQuestionnaireOpenResponseSchema.parse({
            state,
            definitionVersion: editDefinition?.version ?? null,
            expiresAt: editable ? link.expiresAt : null,
            submittedAt: editable ? previous?.submittedAt ?? link.submittedAt : null,
            revokeReason: state === "REVOKED" ? link.revokeReason : null,
            ...(initialAnswers ? { initialAnswers } : {}),
            ...(previous?.answers && editDefinition ? { revision: { version: previous.revision ?? 1, answers: previous.answers, mediaIds: previous.mediaIds } } : {}),
          }),
          logDetail: `questionnaire:open:${state.toLowerCase()}`,
        };
      });
    },

    async submit(body, requestId) {
      if (!hasTokenShape(body)) throw notFound("questionnaire:token_format");
      const input = parseRequestBody(publicQuestionnaireSubmitRequestSchema, body, fieldMessages);
      const submissionKey = input.submissionKey.toLowerCase();
      const found = await findLink(input.token);
      return deps.store.transaction(async (tx: PublicQuestionnaireTransaction) => {
        const consultation = await tx.lockConsultation(found.organizationId, found.consultationId);
        if (!consultation || consultation.deleted) throw notFound("questionnaire:consultation_gone");
        const link = await tx.readLink(found.linkId);
        if (!link) throw notFound("questionnaire:link_gone");
        const state = publicQuestionnaireStateOf(link);
        if (!state) throw notFound("questionnaire:consultation_gone");
        if (state !== "OPEN" && state !== "SUBMITTED") throw closedError[state];

        const replay = await tx.findSubmission(link.consultationId, { linkId: link.linkId, submissionKey });
        if (replay?.linkId === link.linkId && replay.submissionKey === submissionKey) {
          return { status: 200, data: { submittedAt: replay.submittedAt, created: false }, logDetail: "questionnaire:submission_replayed" };
        }
        const previous = await tx.findSubmission(link.consultationId);
        if ((input.expectedSubmissionVersion ?? null) !== (previous ? previous.revision ?? 1 : null)) {
          const code = previous && input.expectedSubmissionVersion === undefined ? "QUESTIONNAIRE_ALREADY_SUBMITTED" : "VERSION_CONFLICT";
          throw new RouteError(409, code, { detail: "questionnaire:submission_changed" });
        }
        const editDefinition = editableDefinition(previous?.definitionVersion);
        if (!editDefinition || input.definitionVersion !== editDefinition.version) {
          throw new RouteError(409, "QUESTIONNAIRE_VERSION_MISMATCH", { detail: `questionnaire:version current=${editDefinition?.version ?? "unsupported"}` });
        }
        const validated = validateAnswers(editDefinition, input.answers);
        if (!validated.ok) throw new RouteError(400, "VALIDATION_ERROR", { fieldErrors: validated.fieldErrors, detail: `questionnaire:invalid fields=${Object.keys(validated.fieldErrors).length}` });
        if (state === "OPEN" && !await tx.lockOpenLink(link.linkId)) {
          const refreshed = await tx.readLink(link.linkId);
          if (!refreshed) throw notFound("questionnaire:link_gone");
          const refreshedState = publicQuestionnaireStateOf(refreshed);
          if (refreshedState === "EXPIRED" || refreshedState === "REVOKED" || refreshedState === "CLOSED") throw closedError[refreshedState];
          if (refreshedState === "SUBMITTED") {
            const winner = await tx.findSubmission(link.consultationId, { linkId: link.linkId, submissionKey });
            if (winner?.linkId === link.linkId && winner.submissionKey === submissionKey) {
              return { status: 200, data: { submittedAt: winner.submittedAt, created: false }, logDetail: "questionnaire:submission_replayed" };
            }
            if (input.expectedSubmissionVersion === undefined) throw new RouteError(409, "QUESTIONNAIRE_ALREADY_SUBMITTED", { detail: "questionnaire:submission_changed" });
          }
          throw new RouteError(409, "VERSION_CONFLICT", { detail: "questionnaire:link_changed" });
        }

        const existingTypes = previous ? [] : await tx.readPatientConcernTypes(link.organizationId, link.consultationId);
        if (existingTypes.length && (existingTypes.length !== validated.concernTypes.length || existingTypes.some(type => !validated.concernTypes.includes(type)))) {
          throw new RouteError(409, "QUESTIONNAIRE_CONCERN_CONFLICT", { detail: "questionnaire:concern_conflict" });
        }
        const replaceMedia = input.revisionMediaIds !== undefined;
        if (replaceMedia && (!previous || input.mediaIds.length)) {
          throw new RouteError(409, "INVALID_STATE", { detail: "questionnaire:invalid_media_revision" });
        }
        const mediaIds = input.revisionMediaIds ?? input.mediaIds;
        const previousMedia = previous?.mediaIds;
        const attachmentsChanged = replaceMedia && (previousMedia === undefined || mediaIds.length !== previousMedia.length
          || mediaIds.some(id => !previousMedia.includes(id)));
        const bindAttachments = attachmentsChanged || !previous && mediaIds.length > 0;
        const media = { organizationId: link.organizationId, consultationId: link.consultationId, linkId: link.linkId,
          mediaIds, submissionId: replaceMedia ? previous?.id : undefined };
        if (mediaIds.length > 0 && (previous && !replaceMedia || !validated.concernTypes.includes("NAIL"))
          || bindAttachments && (!tx.attachSubmissionMedia
            || mediaIds.length > 0 && (!tx.validateSubmissionMedia || !await tx.validateSubmissionMedia(media)))) {
          throw new RouteError(409, "INVALID_STATE", { detail: "questionnaire:media_not_ready" });
        }
        const created = await tx.insertSubmission({
          id: previous?.id ?? newId().toLowerCase(), organizationId: link.organizationId, consultationId: link.consultationId, linkId: link.linkId,
          definitionVersion: editDefinition.version, submissionKey, answers: validated.answers,
          ...(previous ? { expectedRevision: previous.revision ?? 1 } : {}),
        });
        if (bindAttachments) await tx.attachSubmissionMedia!({ ...media, submissionId: created.id, replace: replaceMedia });
        if (!link.submittedAt) await tx.markLinkSubmitted(link.linkId);
        if (!previous && existingTypes.length === 0) await tx.insertPatientConcernTypes(link.organizationId, link.consultationId, validated.concernTypes);
        await tx.appendSubmissionAudit({
          organizationId: link.organizationId, submissionId: created.id, requestId,
          metadata: { consultationId: link.consultationId, linkId: link.linkId, definitionVersion: editDefinition.version, concernTypes: validated.concernTypes.join(",") },
        });
        return { status: 201, data: { submittedAt: created.submittedAt, created: true }, logDetail: "questionnaire:submitted" };
      });
    },
  };
}
