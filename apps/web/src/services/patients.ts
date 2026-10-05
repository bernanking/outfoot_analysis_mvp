import {
  patientConsultationsResponseSchema, patientMutationResponseSchema, patientPaths, patientResponseSchema, patientSearchResponseSchema,
  type PatientConsultationsResponse, type PatientCreateRequest, type PatientMutationResponse, type PatientResponse, type PatientSearchRequest,
  type PatientSearchResponse, type PatientUpdateRequest,
} from "@outfoot/contracts";
import { requestData } from "./http";

// 환자 API(T05). 기관·권한은 서버가 요청마다 업무 DB로 판단하며, 이 모듈은 기관 ID를 보내지 않습니다.
// 검색어(이름·전화번호)는 URL이 아니라 요청 본문으로 보냅니다(경로 기록·브라우저 주소에 남기지 않음).
// 같은 전화번호 환자가 있으면 ApiError(code PATIENT_DUPLICATE_CANDIDATES, duplicateCandidates)로 알리며, 화면이 사용자 확인을 받아 다시 보냅니다.

export function searchPatients(body: PatientSearchRequest = {}): Promise<PatientSearchResponse> {
  return requestData(patientPaths.search, patientSearchResponseSchema, { method: "POST", body });
}

export function createPatient(body: PatientCreateRequest): Promise<PatientResponse> {
  return requestData(patientPaths.create, patientResponseSchema, { method: "POST", body });
}

export function getPatient(patientId: string): Promise<PatientResponse> {
  return requestData(patientPaths.patient(patientId), patientResponseSchema);
}

/** 화면에서 본 version과 수정할 전체 값을 보냅니다. 값이 모두 같으면 서버가 변경 없이 돌려줍니다(재전송 안전). */
export function updatePatient(patientId: string, body: PatientUpdateRequest): Promise<PatientMutationResponse> {
  return requestData(patientPaths.patient(patientId), patientMutationResponseSchema, { method: "PATCH", body });
}

export function listPatientConsultations(patientId: string): Promise<PatientConsultationsResponse> {
  return requestData(patientPaths.consultations(patientId), patientConsultationsResponseSchema);
}
