import type { FieldCondition, QuestionOption, QuestionnaireDefinition, QuestionnaireField, QuestionnaireQuestion, QuestionScope } from "./types.ts";

// 환자 사전질문지 v1(T07, docs/05). 문항·선택지·조건은 T04A·T04B 시안과 같고, 문구·선택지·동의 안내는 클라이언트·전문가 확인 전(O03·O07)입니다.
// 이 버전으로 받은 제출은 버전과 함께 보존하므로 이 파일의 문항 ID·저장값·조건을 바꾸지 않습니다. 바꿔야 하면 새 버전을 추가합니다.

const none = "없음";
const unknown = "모름";
const opts = (...labels: string[]): QuestionOption[] => labels.map((label) => (label === none ? { value: label, label, exclusive: true } : { value: label, label }));
const toes: QuestionOption[] = [
  ["L1", "왼쪽 엄지"], ["L2", "왼쪽 둘째"], ["L3", "왼쪽 셋째"], ["L4", "왼쪽 넷째"], ["L5", "왼쪽 새끼"],
  ["R1", "오른쪽 엄지"], ["R2", "오른쪽 둘째"], ["R3", "오른쪽 셋째"], ["R4", "오른쪽 넷째"], ["R5", "오른쪽 새끼"],
].map(([value, label]) => ({ value, label: `${value} · ${label}` }));

type Spec = {
  id: string; scope: QuestionScope; label: string; required: boolean; help?: string; staffNote?: string;
  kind: QuestionnaireField["kind"]; options?: QuestionOption[]; optionsFrom?: string; maxLength?: number; min?: number; max?: number; visibleWhen?: FieldCondition;
  /** 보조 칸(문항 아래에 붙는 선택 입력). */
  extra?: Omit<QuestionnaireField, "question" | "supplementary">[];
};

const specs: Spec[] = [
  // 공통 — 상담 내용
  { id: "C01", scope: "common", label: "상담받고 싶은 내용", required: true, kind: "concernTypes",
    options: [{ value: "NAIL", label: "발톱" }, { value: "PAIN_INSOLE", label: "통증·인솔" }], staffNote: "환자 화면은 발톱·통증·인솔·둘 다 중 하나를 고르고, 저장은 유형 코드 배열입니다(BOTH 코드 없음)." },
  { id: "C02", scope: "common", label: "가장 불편한 점", required: true, kind: "text", maxLength: 2000 },
  { id: "C03", scope: "common", label: "시작 시점", required: true, kind: "single", options: opts("1주 이내", "1개월 이내", "1~3개월", "3~12개월", "1년 이상", unknown) },
  { id: "C04", scope: "common", label: "현재 불편 정도", required: true, kind: "score", min: 0, max: 10,
    help: "0은 불편 없음, 10은 가장 심한 상태입니다.", staffNote: "0은 불편 없음, 10은 가장 심한 상태를 뜻합니다." },
  // 공통 — 안전 확인
  { id: "C05", scope: "common", label: "출혈·고름·상처·심한 붓기·열감", required: true, kind: "multiple", options: opts(none, "출혈", "고름", "상처", "심한 붓기", "열감") },
  { id: "C06", scope: "common", label: "갑작스러운 색·온도 변화 또는 체중부하 어려움", required: true, kind: "multiple", options: opts(none, "색 변화", "온도 변화", "체중부하 어려움") },
  { id: "C07", scope: "common", label: "최근 외상·골절 의심", required: true, kind: "single", options: opts("예", "아니오", unknown),
    extra: [{ id: "C07_DETAIL", label: "다친 시기와 부위", kind: "text", required: false, maxLength: 500, visibleWhen: { field: "C07", equals: "예" } }] },
  { id: "C08", scope: "common", label: "진단·치료 중 건강상태", required: true, kind: "multiple", options: opts(none, "당뇨", "감각저하", "순환 문제", "면역 관련", "출혈 관련", "기타", unknown) },
  { id: "C09", scope: "common", label: "관련 복용약", required: false, kind: "multiple", options: opts(none, "항응고·항혈소판", "스테로이드·면역억제", "항진균", "기타", unknown) },
  { id: "C10", scope: "common", label: "발·발목·하지 수술·입원·큰 외상", required: true, kind: "single", options: opts(none, "있음", unknown),
    extra: [{ id: "C10_DETAIL", label: "부위와 시기", kind: "text", required: false, maxLength: 500, visibleWhen: { field: "C10", equals: "있음" } }] },
  // 공통 — 생활과 목표
  { id: "C11", scope: "common", label: "주로 신는 신발", required: true, kind: "multiple", options: opts("운동화", "구두", "안전화", "등산화", "슬리퍼", "기타") },
  { id: "C12", scope: "common", label: "하루 서기·걷기 시간", required: false, kind: "single", options: opts("2시간 미만", "2~4시간", "4~8시간", "8시간 이상", unknown) },
  { id: "C13", scope: "common", label: "상담 목표", required: true, kind: "multiple", options: opts("불편 줄이기", "상태 확인", "신발 상담", "인솔 상담", "관리 방법", "기타"), staffNote: "유형별 선택지 확정 전" },
  // 발톱
  { id: "N01", scope: "nail", label: "불편한 발톱", required: true, kind: "multiple", options: toes,
    help: "왼쪽(L)·오른쪽(R)과 발가락 번호(엄지 1 ~ 새끼 5)로 고릅니다.", staffNote: "좌우와 발가락 번호를 구분합니다. 대표 발톱은 방문 시 다시 확인합니다.",
    extra: [{ id: "N01_REP", label: "가장 불편한 발톱 하나", kind: "single", required: false, optionsFrom: "N01", visibleWhen: { field: "N01", nonEmpty: true } }] },
  { id: "N02", scope: "nail", label: "현재 불편", required: true, kind: "multiple", options: opts("통증", "눌림", "붉음", "붓기", "출혈", "고름·진물", "냄새", "가려움", "외관만") },
  { id: "N03", scope: "nail", label: "발톱 변화", required: true, kind: "multiple", options: opts("두꺼움", "변색", "들뜸", "갈라짐", "부스러짐", "말림", "눌림", "검붉음", "기타") },
  { id: "N04", scope: "nail", label: "이후 변화", required: true, kind: "single", options: opts("호전", "악화", "반복", "변화 없음", unknown) },
  { id: "N05", scope: "nail", label: "통증 유발", required: true, kind: "multiple", options: opts("신발", "걷기·운동", "누름", "휴식", "정리 후", "기타"),
    visibleWhen: { field: "N02", includes: "통증" }, staffNote: "N02에서 통증을 고르면 확인하는 문항입니다." },
  { id: "N06", scope: "nail", label: "최근 발톱 외상", required: true, kind: "single", options: opts("예", "아니오", unknown),
    extra: [{ id: "N06_DETAIL", label: "다친 시기", kind: "text", required: false, maxLength: 500, visibleWhen: { field: "N06", equals: "예" } }] },
  { id: "N07", scope: "nail", label: "발톱 정리 습관", required: true, kind: "single", options: opts("일자", "둥글게", "양옆 깊게", "뜯음", "전문관리", "기타") },
  { id: "N08", scope: "nail", label: "자가 처치", required: true, kind: "multiple", options: opts(none, "파냄", "도구", "약·제품", "민간요법", "기타"),
    extra: [{ id: "N08_DETAIL", label: "최근 처치한 날짜와 방법", kind: "text", required: false, maxLength: 500, visibleWhen: { field: "N08", anyOtherThan: [none] } }] },
  { id: "N09", scope: "nail", label: "진균 검사·진단", required: true, kind: "single", options: opts(none, "검사 음성", "검사 확인", "진단만 들음", unknown) },
  { id: "N10", scope: "nail", label: "이전 관리·치료", required: true, kind: "multiple", options: opts(none, "먹는약", "바르는약", "레이저", "교정", "스케일링", "수술·제거", "민간요법"),
    extra: [{ id: "N10_DETAIL", label: "관리 기간과 효과", kind: "text", required: false, maxLength: 500, visibleWhen: { field: "N10", anyOtherThan: [none] } }] },
  { id: "N11", scope: "nail", label: "동반 피부 변화", required: false, kind: "multiple", options: opts(none, "가려움", "벗겨짐", "수포", "갈라짐", "짓무름", "냄새") },
  { id: "N12", scope: "nail", label: "땀·습기", required: false, kind: "single", options: opts("전혀", "가끔", "자주", "매우 자주", unknown) },
  { id: "N13", scope: "nail", label: "신발 앞부분", required: true, kind: "single", options: opts("넉넉", "적당", "발가락 닿음", "양옆 눌림", unknown) },
  // 통증·인솔
  { id: "P01", scope: "pain", label: "불편 부위", required: true, kind: "multiple",
    options: opts("왼쪽 발가락", "왼쪽 발바닥", "왼쪽 뒤꿈치", "왼쪽 발목", "오른쪽 발가락", "오른쪽 발바닥", "오른쪽 뒤꿈치", "오른쪽 발목", "기타") },
  { id: "P02", scope: "pain", label: "대표 불편 부위", required: true, kind: "single", optionsFrom: "P01",
    help: "위에서 고른 부위 중 가장 불편한 곳 하나를 고릅니다.", staffNote: "P01에서 고른 부위 중 하나를 방문 시 확인합니다." },
  { id: "P03", scope: "pain", label: "시작 양상", required: true, kind: "single", options: opts("갑자기", "서서히", "외상", "운동 증가", "신발 변경", unknown) },
  { id: "P04", scope: "pain", label: "느낌", required: true, kind: "multiple", options: opts("찌름", "욱신", "화끈", "저림", "당김", "뻣뻣", "피로", "불안정", "기타") },
  { id: "P05", scope: "pain", label: "가장 심할 때 불편 정도", required: true, kind: "score", min: 0, max: 10,
    help: "0은 불편 없음, 10은 가장 심한 상태입니다.", staffNote: "현재 불편 정도(C04)와 별도로 기록합니다." },
  { id: "P06", scope: "pain", label: "유발 상황", required: true, kind: "multiple", options: opts("첫발", "서기", "걷기", "달리기·운동", "계단", "휴식", "하루 말", "특정 신발") },
  { id: "P07", scope: "pain", label: "휴식 반응", required: false, kind: "single", options: opts("호전", "일부 호전", "차이 없음", "악화", unknown) },
  { id: "P08", scope: "pain", label: "붓기·열감·멍·변색·감각", required: true, kind: "multiple", options: opts(none, "붓기", "열감", "멍", "변색", "감각 변화") },
  { id: "P09", scope: "pain", label: "활동 제한", required: true, kind: "multiple", options: opts(none, "업무", "보행", "운동", "수면", "기타") },
  { id: "P10", scope: "pain", label: "관련 검사·진단", required: true, kind: "multiple", options: opts(none, "X-ray", "초음파", "MRI", "기타", unknown),
    extra: [{ id: "P10_DETAIL", label: "검사 시기와 들은 진단명", kind: "text", required: false, maxLength: 500, visibleWhen: { field: "P10", anyOtherThan: [none, unknown] } }] },
  { id: "P11", scope: "pain", label: "평소 활동", required: false, kind: "multiple", options: opts("걷기", "달리기", "운동", "장시간 서기", "기타"),
    help: "주당 횟수는 알고 있을 때만 적어 주세요.", staffNote: "주당 횟수를 함께 적을 수 있습니다.",
    extra: [{ id: "P11_WEEKLY", label: "주당 횟수", kind: "integer", required: false, min: 0, max: 50, visibleWhen: { field: "P11", nonEmpty: true } }] },
  // P12는 값이 없는 묶음 문항이고 보조 칸 세 개로 답합니다(환자가 알고 있는 값, 실측 아님).
  { id: "P12", scope: "pain", label: "신발 사이즈·알고 있는 발길이", required: false, kind: "text",
    help: "알고 있을 때만 적어 주세요. 실제 측정한 값으로 쓰지 않습니다.", staffNote: "mm 또는 모름. 환자가 알고 있는 값이며 실제 측정 결과가 아닙니다.",
    extra: [
      { id: "P12_SHOE", label: "신발 사이즈", kind: "text", required: false, maxLength: 20 },
      { id: "P12_LENGTH", label: "알고 있는 발길이 (mm)", kind: "integer", required: false, min: 1, max: 400, visibleWhen: { field: "P12_LENGTH_UNKNOWN", notTrue: true } },
      { id: "P12_LENGTH_UNKNOWN", label: "발길이 모름", kind: "toggle", required: false },
    ] },
  { id: "P13", scope: "pain", label: "신발 불편", required: true, kind: "multiple", options: opts(none, "앞쪽", "뒤꿈치 들림", "발등", "한쪽 마모", "안·바깥 쏠림", "기타") },
  { id: "P14", scope: "pain", label: "인솔 경험", required: true, kind: "single", options: opts(none, "기성 인솔", "맞춤 인솔"),
    extra: [{ id: "P14_DETAIL", label: "사용 기간과 효과·불편", kind: "text", required: false, maxLength: 500, visibleWhen: { field: "P14", oneOf: ["기성 인솔", "맞춤 인솔"] } }] },
  { id: "P15", scope: "pain", label: "목표 신발", required: true, kind: "single", options: opts("운동화", "구두", "안전화", "등산화", "골프화", "기타"),
    visibleWhen: { field: "C13", includes: "인솔 상담" }, staffNote: "인솔 상담 목표를 선택했을 때 확인합니다." },
];

/** 값 없는 묶음 문항(P12)은 답변 칸을 만들지 않고 보조 칸만 둡니다. */
const groupOnly = new Set(["P12"]);
const questions: QuestionnaireQuestion[] = specs.map(({ id, scope, label, required, help, staffNote }) => ({ id, scope, label, required, ...(help ? { help } : {}), ...(staffNote ? { staffNote } : {}) }));
const fields: QuestionnaireField[] = specs.flatMap((spec) => [
  ...(groupOnly.has(spec.id) ? [] : [{
    id: spec.id, question: spec.id, label: spec.label, kind: spec.kind, required: spec.required,
    ...(spec.options ? { options: spec.options } : {}), ...(spec.optionsFrom ? { optionsFrom: spec.optionsFrom } : {}),
    ...(spec.maxLength !== undefined ? { maxLength: spec.maxLength } : {}), ...(spec.min !== undefined ? { min: spec.min } : {}), ...(spec.max !== undefined ? { max: spec.max } : {}),
    ...(spec.visibleWhen ? { visibleWhen: spec.visibleWhen } : {}),
  } satisfies QuestionnaireField]),
  ...(spec.extra ?? []).map((extra) => ({ ...extra, question: spec.id, supplementary: true })),
]);
const idsOf = (scope: QuestionScope) => specs.filter((spec) => spec.scope === scope).map((spec) => spec.id);
const nail = idsOf("nail");
const pain = idsOf("pain");

export const questionnaireV1: QuestionnaireDefinition = {
  version: "v1-draft-2026-10-07",
  status: "DRAFT_REVIEW_REQUIRED",
  questions,
  fields,
  // 단계 구성은 T04B 화면 제안(P15)과 같습니다. 발톱 사진(N14)은 파일 저장(T09) 전이라 안내만 둡니다.
  steps: [
    { title: "안내", kind: "intro", scope: "all", questionIds: [] },
    { title: "상담 내용", kind: "questions", scope: "common", questionIds: ["C01", "C02", "C03", "C04"] },
    { title: "안전 확인", kind: "questions", scope: "common", questionIds: ["C05", "C06", "C07", "C08", "C09", "C10"] },
    { title: "생활과 목표", kind: "questions", scope: "common", questionIds: ["C11", "C12", "C13"] },
    { title: "발톱 상태", kind: "questions", scope: "nail", questionIds: nail.slice(0, 4) },
    { title: "발톱 통증과 관리", kind: "questions", scope: "nail", questionIds: nail.slice(4, 10) },
    { title: "발톱 주변과 신발", kind: "questions", scope: "nail", questionIds: nail.slice(10) },
    { title: "불편 부위와 느낌", kind: "questions", scope: "pain", questionIds: pain.slice(0, 5) },
    { title: "생활 속 불편", kind: "questions", scope: "pain", questionIds: pain.slice(5, 10) },
    { title: "신발과 인솔", kind: "questions", scope: "pain", questionIds: pain.slice(10) },
    { title: "사진", kind: "photo", scope: "nail", questionIds: [] },
    { title: "답변 확인", kind: "review", scope: "all", questionIds: [] },
  ],
};
