import type { FinalDecision, FinalReportBlock } from "@outfoot/contracts";
// 표시와 이동만 정의합니다. 저장/확정 허용 여부는 기존 서버 계약을 따릅니다.
export const decisionLabels: Record<FinalDecision, string> = { CARE_PLANNED: "관리 검토", NEEDS_MORE_INFO: "추가 확인 필요", REFER_MEDICAL: "의료기관 우선", ON_HOLD: "보류" };
export const isSpecialClosure = (decision: FinalDecision | null) => decision === "REFER_MEDICAL" || decision === "ON_HOLD";
type FieldKey = "summary" | "precautions" | "followUp" | "closureReason" | "sourceRunId" | "direction";
export function fieldsFor(decision: FinalDecision | null): readonly FieldKey[] {
  if (decision === null) return [];
  return isSpecialClosure(decision) ? ["summary", "precautions", "followUp", "closureReason"] : ["summary", "precautions", "followUp", "sourceRunId", "direction"];
}
const targets: Record<FinalReportBlock, { label: string; to: "field" | "visit" | "analysis"; field?: string }> = {
  NO_DRAFT: { label: "먼저 초안을 저장해 주세요.", to: "field" },
  DRAFT_CONSUMED: { label: "확정된 초안입니다. 새 개정을 작성해 주세요.", to: "field" },
  SOURCE_STALE: { label: "입력 또는 분석 근거가 바뀌었습니다. 방문·분석을 확인하고 초안을 다시 저장해 주세요.", to: "analysis" },
  AI_REQUIRED: { label: "일반 결론에는 최신 AI 검토본이 필요합니다.", to: "analysis" },
  AI_UNAVAILABLE: { label: "선택한 AI 결과를 확정 근거로 사용할 수 없습니다.", to: "field", field: "sourceRunId" },
  REVIEW_FIELDS_REQUIRED: { label: "고객 요약·주의 안내·추후 확인과 종결 사유를 확인해 주세요.", to: "field", field: "summary" },
  REVISION_REASON_REQUIRED: { label: "새 개정에는 변경 사유가 필요합니다.", to: "field", field: "revisionReason" },
  SYNTHETIC_ONLY: { label: "일반 결론은 현재 승인된 합성 상담에서만 검증합니다.", to: "field" },
  MOCK_BLOCKED: { label: "현재 환경이나 합성 승인 상태에서 mock 근거를 확정할 수 없습니다.", to: "analysis" },
  SPECIAL_CLOSURE_CARE_BLOCKED: { label: "의료기관 우선·보류에는 일반 관리 방향을 넣을 수 없습니다.", to: "field", field: "direction" },
  CONSULTATION_NOT_READY: { label: "방문상담 이후 작성할 수 있습니다.", to: "visit" },
  SOURCE_CHANGED: { label: "참조 근거가 변경되었습니다.", to: "field", field: "sourceRunId" },
};
export const blockerTarget = (reason: FinalReportBlock) => targets[reason];
export type FinalPanelMode = "READ_ONLY" | "RECOVERY" | "DRAFT" | "NEW_REVISION" | "LOCKED" | "EMPTY";
export function finalPanelMode(input: { canEdit: boolean; pending: boolean; draft: { consumedBy: string | null } | null; currentRevisionId: string | null; startingRevision: boolean }): FinalPanelMode {
  if (!input.canEdit) return "READ_ONLY";
  if (input.pending) return "RECOVERY";
  if (input.draft && input.draft.consumedBy === null) return "DRAFT";
  if (input.startingRevision) return "NEW_REVISION";
  if (input.currentRevisionId) return "LOCKED";
  return "EMPTY";
}
