import type { ConcernType, ConsultationStatus, FinalDecision, PatientAddress, PatientDetail, PatientSex, PatientSummary } from "@outfoot/contracts";

// 환자 화면(T05) 표시 형식. 성별 값·문구는 O03 확정 전 구현 제안입니다.

export const patientListColumns = [
  { key: "date", label: "등록일", class: "num" },
  { key: "name", label: "이름" },
  { key: "phone", label: "전화번호", class: "num" },
  { key: "sex", label: "성별", class: "desktop-only" },
  { key: "rounds", label: "회차", class: "desktop-only num" },
];

export const sexOptions: ReadonlyArray<{ value: PatientSex; label: string }> = [
  { value: "FEMALE", label: "여성" }, { value: "MALE", label: "남성" }, { value: "UNDISCLOSED", label: "응답 안 함" },
];
export const sexLabel = (sex: PatientSex | null) => sex === null ? "미입력" : sexOptions.find((option) => option.value === sex)!.label;

export function ageText(patient: Pick<PatientSummary, "birthYear" | "ageAtRegistration">): string {
  if (patient.birthYear !== null) return `${patient.birthYear}년생`;
  if (patient.ageAtRegistration !== null) return `등록 시 ${patient.ageAtRegistration}세`;
  return "나이 미입력";
}

export function phoneText(phone: PatientSummary["phone"] | PatientDetail["phone"]): string {
  if (phone.status === "AVAILABLE") return phone.masked;
  return phone.status === "NOT_PROVIDED" ? "전화번호 없음" : "전화번호 확인 불가";
}

const regionNames = new Intl.DisplayNames("ko", { type: "region" });
export function addressText(address: PatientAddress): string {
  const street = [address.addressLine1, address.addressLine2];
  if (address.residence === "DOMESTIC") return [address.postalCode, ...street].filter(Boolean).join(" ");
  return [...street, address.city, address.region, address.postalCode, regionNames.of(address.country)].filter(Boolean).join(", ");
}

const dateFormat = new Intl.DateTimeFormat("ko-KR", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Asia/Seoul" });
const dateTimeFormat = new Intl.DateTimeFormat("ko-KR", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Asia/Seoul" });
export const formatDate = (iso: string) => dateFormat.format(new Date(iso));
export const formatDateTime = (iso: string) => dateTimeFormat.format(new Date(iso));

export const consultationStatusLabel: Record<ConsultationStatus, string> = {
  INTAKE: "접수", QUESTIONNAIRE: "사전질문", IN_VISIT: "방문상담", ANALYSIS_REVIEW: "분석 검토", FINALIZED: "종결",
};
export const consultationStatusTone: Record<ConsultationStatus, "neutral" | "info" | "success"> = {
  INTAKE: "neutral", QUESTIONNAIRE: "neutral", IN_VISIT: "info", ANALYSIS_REVIEW: "info", FINALIZED: "success",
};
// 최종 결론 표시는 상담 작업 화면(결과 탭)의 문구와 같게 둡니다(결론 값 자체는 docs/09 제안).
export const decisionLabel: Record<FinalDecision, string> = {
  CARE_PLANNED: "관리 검토", NEEDS_MORE_INFO: "추가 확인 필요", REFER_MEDICAL: "의료기관 우선", ON_HOLD: "보류",
};

const concernLabel: Record<ConcernType, string> = { NAIL: "발톱", PAIN_INSOLE: "통증·인솔" };
export const concernText = (types: readonly ConcernType[]) => types.length === 0 ? "" : types.map((type) => concernLabel[type]).join(" + ");
