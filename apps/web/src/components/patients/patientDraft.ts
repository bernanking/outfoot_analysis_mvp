import {
  formatPatientPhone, normalizePatientPhone, patientAgeSchema, patientBirthYearSchema, patientNameSchema,
  type PatientDetail, type PatientSex,
} from "@outfoot/contracts";

// 환자 입력 초안(등록·수정 화면 공통). 서버와 같은 공용 규칙(packages/contracts)으로 먼저 확인해 안내하고, 최종 판단은 서버가 합니다.
// 초안은 화면 메모리에만 두며 브라우저 저장소·URL에 넣지 않습니다.

export type AgeMode = "BIRTH_YEAR" | "AGE";
export interface PatientDraft {
  name: string;
  phone: string;
  sex: "" | PatientSex;
  ageMode: AgeMode;
  birthYear: string;
  age: string;
}
export interface PatientFields {
  name: string;
  phone: string;
  sex: PatientSex | null;
  birthYear: number | null;
  ageAtRegistration: number | null;
}

export const emptyDraft = (): PatientDraft => ({ name: "", phone: "", sex: "", ageMode: "BIRTH_YEAR", birthYear: "", age: "" });

/** 상세 값으로 수정 초안을 만듭니다. 복호화하지 못했거나 없는 번호는 비워 두고 다시 입력하게 합니다. */
export function draftFromDetail(patient: PatientDetail): PatientDraft {
  return {
    name: patient.name,
    phone: patient.phone.status === "AVAILABLE" ? patient.phone.number : "",
    sex: patient.sex ?? "",
    ageMode: patient.ageAtRegistration !== null && patient.birthYear === null ? "AGE" : "BIRTH_YEAR",
    birthYear: patient.birthYear === null ? "" : String(patient.birthYear),
    age: patient.ageAtRegistration === null ? "" : String(patient.ageAtRegistration),
  };
}

const sameDraft = (a: PatientDraft, b: PatientDraft) => (Object.keys(a) as Array<keyof PatientDraft>).every((key) => a[key].trim() === b[key].trim());
export const draftChanged = (draft: PatientDraft, initial: PatientDraft) => !sameDraft(draft, initial);

const integer = (text: string) => (/^\d{1,4}$/.test(text.trim()) ? Number(text.trim()) : Number.NaN);

/** 초안을 요청 값으로 바꿉니다. 항목별 안내(입력값 원문 없음)가 있으면 fields는 null입니다. */
export function readDraft(draft: PatientDraft, normalizePhone = normalizePatientPhone): { fields: PatientFields | null; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const name = patientNameSchema.safeParse(draft.name);
  if (!name.success) errors.name = "이름을 1~50자로 입력해 주세요.";
  const phone = normalizePhone(draft.phone);
  if (draft.phone.trim() === "") errors.phone = "전화번호를 입력해 주세요.";
  else if (phone === null) errors.phone = "전화번호 형식을 확인해 주세요.";
  let birthYear: number | null = null;
  let ageAtRegistration: number | null = null;
  if (draft.ageMode === "BIRTH_YEAR" && draft.birthYear.trim() !== "") {
    const parsed = patientBirthYearSchema.safeParse(integer(draft.birthYear));
    if (parsed.success) birthYear = parsed.data;
    else errors.birthYear = "출생연도는 1900년부터 올해까지 4자리 숫자로 입력해 주세요.";
  }
  if (draft.ageMode === "AGE" && draft.age.trim() !== "") {
    const parsed = patientAgeSchema.safeParse(integer(draft.age));
    if (parsed.success) ageAtRegistration = parsed.data;
    else errors.ageAtRegistration = "나이는 0~150 사이 숫자로 입력해 주세요.";
  }
  if (Object.keys(errors).length > 0 || !name.success || phone === null) return { fields: null, errors };
  return { fields: { name: name.data, phone: formatPatientPhone(phone), sex: draft.sex === "" ? null : draft.sex, birthYear, ageAtRegistration }, errors };
}
