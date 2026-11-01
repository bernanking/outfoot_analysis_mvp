import { expect, it } from "vitest";
import { finalReportBlockSchema } from "@outfoot/contracts";
import { blockerTarget, fieldsFor, finalPanelMode } from "./finalReportForm";
it.each([null, "CARE_PLANNED", "NEEDS_MORE_INFO", "REFER_MEDICAL", "ON_HOLD"] as const)("%s의 작성 칸은 표시 규칙만 따른다", decision => {
  const fields = fieldsFor(decision);
  if (decision === null) expect(fields).toEqual([]);
  else {
    expect(fields).toEqual(expect.arrayContaining(["summary", "precautions", "followUp"]));
    const special = decision === "REFER_MEDICAL" || decision === "ON_HOLD";
    expect(fields.includes("closureReason")).toBe(special); expect(fields.includes("sourceRunId")).toBe(!special); expect(fields.includes("direction")).toBe(!special);
  }
});
it("실제 계약의 모든 차단 사유에 사용자용 설명과 존재하는 단계/작성 책임을 제공한다", () => {
  for (const reason of finalReportBlockSchema.options) {
    expect(blockerTarget(reason).label.length).toBeGreaterThan(5); expect(["field", "visit", "analysis"]).toContain(blockerTarget(reason).to);
  }
  expect(blockerTarget("SOURCE_STALE").to).toBe("analysis"); expect(blockerTarget("REVISION_REASON_REQUIRED").field).toBe("revisionReason");
  expect(blockerTarget("CONSULTATION_NOT_READY").to).toBe("visit");
});
it.each([
  [{ canEdit: false, pending: true, draft: null, currentRevisionId: "r", startingRevision: true }, "READ_ONLY"],
  [{ canEdit: true, pending: true, draft: null, currentRevisionId: "r", startingRevision: false }, "RECOVERY"],
  [{ canEdit: true, pending: false, draft: { consumedBy: null }, currentRevisionId: "r", startingRevision: true }, "DRAFT"],
  [{ canEdit: true, pending: false, draft: { consumedBy: "r" }, currentRevisionId: "r", startingRevision: false }, "LOCKED"],
  [{ canEdit: true, pending: false, draft: { consumedBy: "r" }, currentRevisionId: "r", startingRevision: true }, "NEW_REVISION"],
  [{ canEdit: true, pending: false, draft: null, currentRevisionId: null, startingRevision: false }, "EMPTY"],
] as const)("화면 상태 %o → %s (dirty는 입력하지 않음)", (input, mode) => expect(finalPanelMode(input)).toBe(mode));
