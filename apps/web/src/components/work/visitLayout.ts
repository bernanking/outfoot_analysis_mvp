// visitLayout.ts — 문항 의미·필수 여부는 정의 패키지 그대로, 배치만 정합니다(시안 VisitTab의 구역 구성).
export type VisitSectionKey = "today" | "safety" | "life" | "observe" | "decision";
export const visitSections = [
  { key: "today", title: "1. 오늘 달라진 점", primary: ["V02", "V02_GOAL", "V03", "V04"] },
  { key: "safety", title: "2. 안전정보 확인", primary: [] },
  { key: "life", title: "3. 생활·신발", primary: ["V06", "V07", "V07_SIZE", "V07_PRESSURE", "V08"] },
  { key: "observe", title: "4. 부위별 관찰", primary: ["NV01", "NV01_REP", "NV02", "NV03", "PV01", "PV02_NOW", "PV02_MAX", "PV07_STATE", "V09_FACT", "V09_JUDGEMENT"] },
  { key: "decision", title: "5. 오늘의 진행 결정", primary: ["V10", "V10_REASON", "V10_SAFETY"] },
] as const satisfies ReadonlyArray<{ key: VisitSectionKey; title: string; primary: readonly string[] }>;
const explicit: Record<string, VisitSectionKey> = { V03_NOTE: "today" };
export function sectionOf(fieldId: string): VisitSectionKey {
  if (explicit[fieldId]) return explicit[fieldId];
  const found = visitSections.find((section) => (section.primary as readonly string[]).includes(fieldId));
  if (found) return found.key;
  if (/^V0[6-8]/.test(fieldId)) return "life";
  if (/^V10/.test(fieldId)) return "decision";
  return "observe";
}
