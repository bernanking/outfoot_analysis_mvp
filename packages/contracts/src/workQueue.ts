import { z } from "zod";
import type { ConsultationStatus, QuestionnaireLinkState } from "./index.ts";

export const workQueueKeySchema = z.enum(["LINK_NEEDED", "AWAITING_QUESTIONNAIRE", "READY_FOR_VISIT", "IN_VISIT", "ANALYSIS_REVIEW"]);
export type WorkQueueKey = z.infer<typeof workQueueKeySchema>;

/** 다음 작업의 표시용 묶음. 임상 우선순위/편집 권한이 아니며, 종결은 제외합니다. SQL도 같은 규칙을 사용합니다. */
export function workQueueOf(status: ConsultationStatus, linkState: QuestionnaireLinkState | null): WorkQueueKey | null {
  if (status === "FINALIZED") return null;
  if (status === "ANALYSIS_REVIEW") return "ANALYSIS_REVIEW";
  if (status === "IN_VISIT") return "IN_VISIT";
  if (status === "QUESTIONNAIRE" && linkState === "SUBMITTED") return "READY_FOR_VISIT";
  if (status === "QUESTIONNAIRE" && linkState === "ACTIVE") return "AWAITING_QUESTIONNAIRE";
  return "LINK_NEEDED";
}

export const workQueueSummaryRequestSchema = z.strictObject({ scope: z.enum(["MINE", "ORGANIZATION"]) });
export type WorkQueueSummaryRequest = z.infer<typeof workQueueSummaryRequestSchema>;
export const workQueueSummarySchema = z.strictObject({
  scope: workQueueSummaryRequestSchema.shape.scope,
  counts: z.record(workQueueKeySchema, z.int().nonnegative()),
  total: z.int().nonnegative(),
}).refine(value => value.total === Object.values(value.counts).reduce((sum, count) => sum + count, 0), { path: ["total"], message: "작업함 합계가 건수와 다릅니다." });
export type WorkQueueSummary = z.infer<typeof workQueueSummarySchema>;
