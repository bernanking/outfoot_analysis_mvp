import { consultationWorkResponseSchema, visitSaveResponseSchema, type ConsultationWorkResponse, type VisitSaveRequest, type VisitSaveResponse } from "@outfoot/contracts";
import { requestData } from "./http";

// 원답·방문 기록은 직원 API에서 현재 기관·담당 권한으로 읽고 저장합니다. 초안은 화면 메모리에만 둡니다.
export function getConsultationWork(id: string): Promise<ConsultationWorkResponse> {
  return requestData(`/consultations/${encodeURIComponent(id)}/work`, consultationWorkResponseSchema);
}
export function saveConsultationVisit(id: string, body: VisitSaveRequest): Promise<VisitSaveResponse> {
  return requestData(`/consultations/${encodeURIComponent(id)}/visit`, visitSaveResponseSchema, { method: "PUT", body });
}
