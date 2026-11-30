// 방문 입력과 사전 답변의 편집 위치를 정한다. 조건부 보조 답변은 해당 질문과 함께 표시한다.
type VisitBlock = { key: string; title?: string; questions: string[]; fields: string[] };
type VisitSection = { key: string; title: string; blocks: VisitBlock[] };
export const visitSections: VisitSection[] = [
  { key: "today", title: "오늘의 상담", blocks: [
    { key: "types", title: "추가 상담 유형", questions: ["C01"], fields: [] },
    { key: "symptom", title: "불편한 점과 변화", questions: ["C02", "C03"], fields: ["V02", "V03", "V03_NOTE"] },
    { key: "score", title: "불편 정도", questions: ["C04"], fields: ["V04"] },
    { key: "goal", title: "상담 목표", questions: ["C13"], fields: ["V02_GOAL"] },
  ] },
  { key: "safety", title: "주의사항 확인", blocks: [
    { key: "health", questions: ["C05", "C06", "C07", "C08", "C09", "C10"], fields: ["V10_SAFETY"] },
  ] },
  { key: "observe", title: "부위별 확인", blocks: [
    { key: "shoes", title: "신발과 생활 습관", questions: ["C11", "C12", "P11", "P13", "N13", "P15"], fields: ["V07", "V07_SIZE", "V07_PRESSURE", "V06", "PV08"] },
    { key: "care", title: "이전 치료와 관리", questions: ["N08", "N09", "N10", "P10"], fields: ["V08", "NV06"] },
    { key: "nail-site", title: "발톱 · 불편한 부위", questions: ["N01", "N02", "N04", "N05"], fields: ["NV01", "NV01_REP", "NV02", "NV02_PRESSURE", "NV02_LOCATION"] },
    { key: "nail-condition", title: "발톱과 주변 피부", questions: ["N03", "N11", "N12", "N06", "N07"], fields: ["NV03", "NV03_NOTE", "NV04", "NV05", "NV07"] },
    { key: "pain-site", title: "통증·인솔 · 불편한 부위", questions: ["P01", "P02"], fields: ["PV01", "PV01_REP"] },
    { key: "pain-severity", title: "통증과 활동", questions: ["P03", "P04", "P05", "P06", "P07", "P08", "P09"], fields: ["PV02_NOW", "PV02_MAX", "PV02"] },
    { key: "movement", title: "발 상태와 걸음걸이", questions: [], fields: ["PV03", "PV04", "PV05", "PV06"] },
    { key: "measure", title: "발 크기 측정", questions: ["P12"], fields: ["PV07_STATE", "PV07_LEFT_LENGTH", "PV07_LEFT_WIDTH", "PV07_RIGHT_LENGTH", "PV07_RIGHT_WIDTH", "PV07_METHOD"] },
    { key: "observations", title: "시술자 기록", questions: [], fields: ["V09_FACT", "V09_JUDGEMENT"] },
  ] },
  { key: "decision", title: "상담 결과와 다음 계획", blocks: [
    { key: "direction", questions: [], fields: ["V10", "V10_REASON"] },
    { key: "nail-plan", title: "발톱 관리 계획", questions: [], fields: ["NV08", "NV08_REASON", "NV09", "NV10"] },
    { key: "insole-plan", title: "통증·인솔 관리 계획", questions: ["P14"], fields: ["PV11", "PV12"] },
  ] },
];

export const visitLabels: Record<string, string> = {
  V02: "오늘 가장 불편한 점", V02_GOAL: "오늘 상담 목표", V03: "설문 작성 후 변화", V03_NOTE: "달라진 내용",
  V04: "오늘의 불편 정도", V07: "주로 신는 신발과 착용감", V08: "이전에 받은 치료와 효과",
  V09_FACT: "직접 확인한 내용", V09_JUDGEMENT: "시술자 의견", V10: "오늘의 진행 방향",
  V10_REASON: "이유", V10_SAFETY: "고객에게 안내한 내용", NV01: "확인한 발톱", NV01_REP: "가장 불편한 발톱",
  NV02: "지금 발톱이 불편한 정도", NV02_PRESSURE: "발톱을 눌렀을 때", NV06: "발톱 무좀 검사·진단 시기와 치료 반응",
  NV08: "발톱 관리 가능 여부", NV08_REASON: "이렇게 판단한 이유", PV01: "확인한 부위", PV01_REP: "가장 불편한 부위",
  PV02_NOW: "지금 이 부위가 불편한 정도", PV02_MAX: "가장 심할 때의 불편 정도", PV05: "검사 결과 또는 미실시", PV07_STATE: "발 크기 측정 여부",
};
