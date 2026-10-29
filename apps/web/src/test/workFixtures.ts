import { consultationWorkResponseSchema, type ConsultationWorkResponse } from "@outfoot/contracts";
import { currentQuestionnaire, deriveSafetyFlags } from "@outfoot/questionnaire-definitions";
import { syntheticMe } from "./session";

export const workId = "00000000-0000-4000-8000-000000000102";
export const workTime = "2026-10-08T03:00:00.000Z";
export function workFixture(options: { submission?: Partial<NonNullable<ConsultationWorkResponse["submission"]>> | null; safetyFlags?: ConsultationWorkResponse["safetyFlags"]; canSave?: boolean } = {}): ConsultationWorkResponse {
  const submission = options.submission === null ? null : {
    id: "00000000-0000-4000-8000-000000000801", definitionVersion: currentQuestionnaire.version, submittedAt: workTime,
    answers: { C01: ["NAIL", "PAIN_INSOLE"], C02: "합성 원답 주호소", C03: "1~3개월", C04: 0, C05: ["출혈"], C06: ["없음"], C07: "아니오", C08: ["없음"], C09: ["항응고·항혈소판"], C10: "없음", N01: ["L1"], N01_REP: "L1" },
    ...options.submission,
  };
  return consultationWorkResponseSchema.parse({
    consultation: { id: workId, sequence: 1, status: "IN_VISIT", finalDecision: null, version: 4, createdAt: workTime, updatedAt: workTime,
      patient: { id: "00000000-0000-4000-8000-0000000000a2", name: "합성 환자 다", phone: { status: "NOT_PROVIDED" } },
      practitioner: { id: syntheticMe().user.id, displayName: "시술자 이", role: "PRACTITIONER", status: "ACTIVE" },
      concernTypes: { patientSelected: ["NAIL", "PAIN_INSOLE"], practitionerConfirmed: [] }, questionnaireLink: null,
      permissions: { canEdit: true, canManageLink: false, canReassign: false } },
    submission, visit: null, permissions: { canSave: options.canSave ?? true }, safetyFlags: options.safetyFlags ?? deriveSafetyFlags(submission, null),
  });
}
