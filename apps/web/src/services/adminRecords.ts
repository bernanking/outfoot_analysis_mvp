import { recordSearchResponseSchema,auditSearchResponseSchema,adminHistoryResponseSchema,deleteConsultationResponseSchema,recentLoginsSchema,type DeleteConsultation } from "@outfoot/contracts";
import { requestData } from "./http";
export const searchAdminRecords=(body:unknown)=>requestData('/admin/records/consultations/search',recordSearchResponseSchema,{method:'POST',body});
export const searchAuditRecords=(body:unknown)=>requestData('/admin/records/audit/search',auditSearchResponseSchema,{method:'POST',body});
export const getAdminHistory=(id:string,body:unknown={})=>requestData(`/admin/records/consultations/${encodeURIComponent(id)}/history`,adminHistoryResponseSchema,{method:'POST',body});
export const deleteConsultation=(id:string,body:DeleteConsultation)=>requestData(`/consultations/${encodeURIComponent(id)}`,deleteConsultationResponseSchema,{method:'DELETE',body});
export const listRecentLogins=()=>requestData('/admin/recent-logins',recentLoginsSchema);
