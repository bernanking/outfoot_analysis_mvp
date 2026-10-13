import {
  consultationWorkResponseSchema, visitSaveRequestSchema,
  type ConsultationSubmission, type ConsultationWorkResponse, type VisitPayload, type VisitRecord, type VisitSaveResponse,
} from "@outfoot/contracts";
import { definitionByVersion, deriveSafetyFlags, sameVisitValue, validateVisitPayload } from "@outfoot/questionnaire-definitions";
import { RouteError } from "../../errors.ts";
import type { ConsultationRecord, PatientPhoneProtector, StaffPrincipal, VisitStore, VisitTransaction } from "../../ports.ts";
import { canEditConsultation } from "../consultations/access.ts";
import { consultationDetailOf } from "../consultations/consultations.ts";
import { parseRequestBody } from "../shared/requestBody.ts";

/** 방문 확인(T08). 매 저장은 별도 불변 revision이며 환자 제출 원답·환자 선택 유형을 수정하는 연산이 없습니다. */
export interface VisitService {
  get(principal: StaffPrincipal, consultationId: string): Promise<ConsultationWorkResponse>;
  save(principal: StaffPrincipal, consultationId: string, body: unknown, requestId: string): Promise<VisitSaveResponse>;
}

export interface VisitServiceDeps { store: VisitStore; phone: PatientPhoneProtector }

const fieldMessages = {
  version: "화면의 버전 정보가 없습니다. 상담을 다시 불러와 주세요.",
  completionState: "저장 상태를 확인해 주세요.",
  confirmedTypes: "환자 선택을 포함한 상담 유형을 선택해 주세요.",
  fields: "방문 입력값을 확인해 주세요.",
  additionalAnswers: "추가한 상담 유형의 답변을 확인해 주세요.",
  confirmations: "원답 확인값과 정정 이유를 확인해 주세요.",
};
const notFound = () => new RouteError(404, "NOT_FOUND", { detail: "visit:consultation_not_found" });
const invalidState = (detail: string) => new RouteError(409, "INVALID_STATE", { detail: `visit:${detail}` });
const writableStage = (status: ConsultationRecord["status"]) => status === "QUESTIONNAIRE" || status === "IN_VISIT";

function payloadOf(visit: VisitRecord): VisitPayload {
  return {
    completionState: visit.completionState, confirmedTypes: visit.confirmedTypes,
    fields: visit.fields, additionalAnswers: visit.additionalAnswers,
    // 확인자·시각은 서버가 기록한 이력입니다. 요청의 입력값 비교나 변경 필드 감사에는 포함하지 않습니다.
    confirmations: Object.fromEntries(Object.entries(visit.confirmations).map(([id, { status, value, reason, note }]) => [id, { status, value, reason, note }])),
  };
}

/** 감사에는 바뀐 항목의 ID만 담고 답변·정정 이유·메모는 담지 않습니다. */
function changedFieldIds(before: VisitRecord | null, after: VisitPayload): string[] {
  const changed = new Set<string>();
  const previousPayload = before ? payloadOf(before) : null;
  if (before?.completionState !== after.completionState) changed.add("COMPLETION_STATE");
  if (!sameVisitValue(before?.confirmedTypes, after.confirmedTypes)) changed.add("CONFIRMED_TYPES");
  for (const group of ["fields", "additionalAnswers", "confirmations"] as const) {
    const previous = previousPayload?.[group] ?? {};
    const next = after[group];
    for (const key of new Set([...Object.keys(previous), ...Object.keys(next)])) {
      if (!sameVisitValue(previous[key], next[key])) changed.add(key);
    }
  }
  return [...changed].sort();
}

export function createVisitService(deps: VisitServiceDeps): VisitService {
  /** 읽기·쓰기 모두 직원 → 상담 순으로 잠가 현재 역할과 일관된 상담/원답/방문 기록을 봅니다. */
  async function lockCurrent(tx: VisitTransaction, principal: StaffPrincipal, consultationId: string) {
    const rows = await tx.lockStaff(principal.organizationId, [principal.appUserId]);
    const member = rows.find((row) => row.id === principal.appUserId);
    if (!member || member.status !== "ACTIVE" || member.organizationStatus !== "ACTIVE") {
      throw new RouteError(403, "ACCOUNT_DISABLED", { detail: "visit:actor_or_organization_inactive" });
    }
    const current = await tx.lockConsultation(principal.organizationId, consultationId);
    if (!current) throw notFound();
    return { current, actor: { appUserId: member.id, role: member.role } };
  }

  async function workOf(
    tx: VisitTransaction, principal: StaffPrincipal, consultationId: string,
    actor: { appUserId: string; role: StaffPrincipal["role"] }, submission: ConsultationSubmission | null, visit: VisitRecord | null,
  ): Promise<ConsultationWorkResponse> {
    const view = await tx.view(principal.organizationId, consultationId);
    if (!view) throw notFound();
    const consultation = await consultationDetailOf(view, actor, deps.phone);
    if (visit) consultation.concernTypes.practitionerConfirmed = [...visit.confirmedTypes];
    return consultationWorkResponseSchema.parse({
      consultation, submission, visit,
      permissions: {
        canSave: consultation.permissions.canEdit && writableStage(view.status) && submission !== null && definitionByVersion(submission.definitionVersion) !== undefined,
      },
      safetyFlags: submission ? deriveSafetyFlags(submission, visit) : [],
    });
  }

  return {
    async get(principal, consultationId) {
      return deps.store.transaction(async (tx) => {
        const { actor } = await lockCurrent(tx, principal, consultationId);
        const submission = await tx.readSubmission(principal.organizationId, consultationId);
        const visit = await tx.readVisit(principal.organizationId, consultationId);
        return workOf(tx, principal, consultationId, actor, submission, visit);
      });
    },

    async save(principal, consultationId, body, requestId) {
      const { version, ...payload } = parseRequestBody(visitSaveRequestSchema, body, fieldMessages);
      return deps.store.transaction(async (tx) => {
        const { actor, current } = await lockCurrent(tx, principal, consultationId);
        // 같은 내용 재전송도 현재 권한·단계가 없으면 성공으로 답하지 않습니다.
        if (!canEditConsultation(actor, current.practitionerId)) throw new RouteError(403, "FORBIDDEN", { detail: "visit:not_assignee" });
        if (!writableStage(current.status)) throw invalidState("stage_not_writable");
        const submission = await tx.readSubmission(principal.organizationId, consultationId);
        if (!submission) throw invalidState("questionnaire_not_submitted");
        if (!definitionByVersion(submission.definitionVersion)) throw invalidState("questionnaire_version_unsupported");
        const validated = validateVisitPayload(payload, submission);
        if (!validated.valid) {
          throw new RouteError(400, "VALIDATION_ERROR", { fieldErrors: validated.fieldErrors, detail: "visit:validation" });
        }
        const latest = await tx.readVisit(principal.organizationId, consultationId);
        // 객체 키·복수선택의 순서만 다르면 같은 값입니다(웹 변경 감지와 같은 공유 기준).
        if (latest && sameVisitValue(payloadOf(latest), payload)) {
          return { work: await workOf(tx, principal, consultationId, actor, submission, latest), changed: false };
        }
        if (current.version !== version) throw new RouteError(409, "VERSION_CONFLICT", { detail: "visit:version" });

        const visit = await tx.insertVisit({
          organizationId: principal.organizationId, consultationId, submissionId: submission.id, definitionVersion: submission.definitionVersion,
          version: (latest?.version ?? 0) + 1, recordedBy: actor.appUserId, payload,
        });
        // 첫 명시적 저장 때만 QUESTIONNAIRE → IN_VISIT. 이후 저장은 같은 단계에서 버전만 증가합니다.
        const updated = await tx.updateConsultation(consultationId, current.status === "QUESTIONNAIRE" ? { status: "IN_VISIT" } : {}, version);
        if (!updated) throw new RouteError(409, "VERSION_CONFLICT", { detail: "visit:version_after_lock" });
        await tx.appendAudit({
          organizationId: principal.organizationId, actorUserId: actor.appUserId, requestId,
          action: "VISIT_SAVED", entityType: "CONSULTATION", entityId: consultationId,
          metadata: { revision: String(visit.version), completionState: payload.completionState, fieldIds: changedFieldIds(latest, payload).join(",") },
        });
        return { work: await workOf(tx, principal, consultationId, actor, submission, visit), changed: true };
      });
    },
  };
}
