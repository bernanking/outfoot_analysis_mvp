import type { ConsultationProgressStage, ConsultationStatus, QuestionnaireLinkState } from "@outfoot/contracts";

export type WorkStepKey = "intake" | "questionnaire" | "visit" | "capture" | "analysis" | "result";
const segment: Record<WorkStepKey, string> = { intake: "intake", questionnaire: "questionnaire", visit: "visit", capture: "media", analysis: "analysis", result: "result" };
const stepPath = (key: WorkStepKey, id: string) => `/consultations/${id}/${segment[key]}`;
export const workSteps = ([
  ["intake", "접수·질문지 링크", "접수"], ["questionnaire", "사전답변", "사전답변"], ["visit", "방문상담", "방문상담"],
  ["capture", "족문분석", "족문분석"], ["analysis", "AI 종합분석", "AI 종합분석"], ["result", "최종결과", "최종결과"],
] as const).map(([key, label, shortLabel]) => ({
  key, label, shortLabel, routeName: `consultation-${segment[key]}`, path: (id: string) => stepPath(key, id),
}));

export const consultationProgressLabel = {
  INTAKE: "접수", QUESTIONNAIRE: "사전질문", VISIT: "방문상담", FOOTPRINT: "족문분석", ANALYSIS: "AI 종합분석",
} satisfies Record<ConsultationProgressStage, string>;

export function progressLabelFor(status: ConsultationStatus, stage?: ConsultationProgressStage): string {
  return consultationProgressLabel[stage ?? (status === "ANALYSIS_REVIEW" || status === "FINALIZED" ? "ANALYSIS" : status === "IN_VISIT" ? "VISIT" : status)];
}

const progressGroups: ReadonlyArray<{ status: keyof typeof consultationProgressLabel; routes: readonly [WorkStepKey, ...WorkStepKey[]] }> = [
  { status: "INTAKE", routes: ["intake"] },
  { status: "QUESTIONNAIRE", routes: ["questionnaire"] },
  { status: "VISIT", routes: ["visit"] },
  { status: "FOOTPRINT", routes: ["capture"] },
  { status: "ANALYSIS", routes: ["analysis", "result"] },
];
export const workProgressSteps = progressGroups.map(({ status, routes }, index) => ({
  status, key: routes[0], routes, label: consultationProgressLabel[status], number: index + 1, path: (id: string) => stepPath(routes[0], id),
}));

export function defaultStepFor(status: ConsultationStatus, linkState: QuestionnaireLinkState | null, stage?: ConsultationProgressStage): WorkStepKey {
  if (status === "FINALIZED") return "result";
  if (stage === "FOOTPRINT") return "capture";
  if (stage === "ANALYSIS" || status === "ANALYSIS_REVIEW") return "analysis";
  if (status === "IN_VISIT") return "visit";
  if (status === "QUESTIONNAIRE" && linkState === "SUBMITTED") return "visit";   // 설계 4절 ‘방문 시작 가능’ → ③(2026-10-18 Codex 지적 16)
  return "intake";
}
export function stepFromRouteName(name: string): WorkStepKey | null {
  return workSteps.find((step) => step.routeName === name)?.key ?? null;
}
