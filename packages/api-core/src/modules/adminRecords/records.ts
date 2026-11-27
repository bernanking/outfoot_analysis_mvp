import { z } from "zod";
import { adminHistoryResponseSchema,auditActions,auditRecordSchema,auditSearchResponseSchema,auditSearchSchema,deleteConsultationResponseSchema,deleteConsultationSchema,historySearchSchema,recentLoginsSchema,recordSearchResponseSchema,recordSearchSchema,type AuditRecord } from "@outfoot/contracts";
import type { StaffPrincipal } from "../../ports.ts";
import { RouteError } from "../../errors.ts";
export type AdminOperation="records"|"audit"|"history"|"delete"|"logins";
export interface AdminRecordsStore { execute(principal:StaffPrincipal,operation:AdminOperation,input:Record<string,unknown>,targetId?:string,requestId?:string):Promise<unknown> }
const keys:Partial<Record<typeof auditActions[number],readonly string[]>>={
 USER_CREATED:["role","resumed"],USER_DEACTIVATED:["from","to"],USER_REACTIVATED:["from","to"],USER_ROLE_CHANGED:["from","to"],USER_PROVISIONING_CANCELLED:["authUserDeleted"],
 PATIENT_CREATED:["duplicateAcknowledged","duplicateCandidateCount"],PATIENT_UPDATED:["fields","changedFields","duplicateAcknowledged","duplicateCandidateCount"],
 CONSULTATION_CREATED:["patientId","sequence","practitionerId","assignment"],CONSULTATION_REASSIGNED:["fromPractitionerId","toPractitionerId"],
 QUESTIONNAIRE_LINK_ISSUED:["consultationId","replacedLinkId","expiresAt","ttlHours","ttlMonths","statusChange"],QUESTIONNAIRE_LINK_REVOKED:["consultationId","reason"],QUESTIONNAIRE_SUBMITTED:["consultationId","linkId","definitionVersion","concernTypes"],
 VISIT_SAVED:["revision","completionState","fieldIds"],MEDIA_RESERVED:["mediaType","laterality"],MEDIA_COMPLETED:["mediaType","laterality","replacedAssetId"],MEDIA_REMOVED:["mediaType"],MEDIA_ASSESSED:["quality","revision"],FOOTPRINT_SLOT_UPDATED:["laterality","state","revision"],
 FOOTPRINT_JOB_REQUESTED:["jobId","inputVersion","inputHash","origin"],FOOTPRINT_JOB_RETRIED:["jobId","retryOf","inputVersion","inputHash","origin"],AI_JOB_REQUESTED:["jobId","inputVersion","inputHash","origin"],AI_JOB_RETRIED:["jobId","retryOf","inputVersion","inputHash","origin"],
 FINAL_REPORT_FINALIZED:["reportId","revision","inputHash"],FINAL_REPORT_REVISED:["reportId","revision","inputHash","previousRevisionId"],CONSULTATION_DELETED:["version","reasonRecorded"],
 FOOTPRINT_JOB_FINISHED:["status","dispatchState","attempt","origin","errorCode"],AI_JOB_FINISHED:["status","dispatchState","attempt","origin","errorCode"],
 LOGIN_SUCCEEDED:[],LOGIN_FAILED:["reason","collectedAt"],
};
const enumValues=new Set(["ADMIN","PRACTITIONER","ACTIVE","INACTIVE","PENDING","SELF","ASSIGNED","NAIL","PAIN_INSOLE","NAIL,PAIN_INSOLE","PAIN_INSOLE,NAIL","DRAFT","COMPLETE","FOOT_PHOTO","NAIL_PHOTO","FOOTPRINT","LEFT","RIGHT","UNSPECIFIED","USABLE","UNUSABLE","NEEDS_REVIEW","NOT_PROVIDED","CAPTURE_UNAVAILABLE","MOCK","NONE","REAL","FAILED","SUCCEEDED","NOT_CONFIGURED","OUTCOME_UNKNOWN","NOT_SENT","SENDING","RESPONSE_STORED","ACCESS_REVOKED","CONFIG_BLOCKED","MAX_ATTEMPTS","REVOKED_BY_STAFF","REPLACED","INTAKE>QUESTIONNAIRE","PROVIDER_FAILED","PROVIDER_OUTPUT_INVALID","INPUT_INCOMPLETE","SAFETY_REFUSAL"]);
function safeValue(key:string,value:unknown):string|null {
 if(typeof value==="boolean")return String(value);
 if(typeof value!=="string"||value.length>150)return null;
 if(key.endsWith("Id")||key==="retryOf")return z.uuid().safeParse(value).success?value:null;
 if(key==="inputHash")return /^[a-f0-9]{64}$/.test(value)?value:null;
 if(["version","inputVersion","revision","sequence","attempt","ttlHours","ttlMonths","duplicateCandidateCount"].includes(key))return /^\d{1,10}$/.test(value)?value:null;
 if(key==="expiresAt"||key==="collectedAt")return z.iso.datetime({offset:true}).safeParse(value).success?value:null;
 if(key==="reason"&&value==="PASSWORD_MISMATCH")return value;
 if(key==="fieldIds")return /^(?:[A-Z][A-Z0-9_]{1,39})(?:,[A-Z][A-Z0-9_]{1,39})*$/.test(value)?value:null;
 if(["fields","changedFields"].includes(key))return value.split(",").every(k=>["name","phone","sex","birthYear","ageAtRegistration"].includes(k))?value:null;
 if(key==="definitionVersion")return /^v[0-9]+-(?:draft-)?[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(value)?value:null;
 return enumValues.has(value)?value:null;
}
/** Raw metadata never crosses the API boundary; unknown events intentionally have no summary. */
export function projectAudit(raw:Record<string,unknown>):AuditRecord {
 const action=auditActions.includes(raw.action as typeof auditActions[number])?raw.action as typeof auditActions[number]:"UNKNOWN";
 const metadata=raw.metadata&&typeof raw.metadata==="object"&&!Array.isArray(raw.metadata)?raw.metadata as Record<string,unknown>:{};
 const summary=(keys[action]??[]).flatMap(label=>{const value=safeValue(label,metadata[label]);return value===null?[]:[{label,value}];});
 const result=action==="UNKNOWN"?"UNKNOWN":action.endsWith("REQUESTED")||action.endsWith("RETRIED")?"REQUESTED":action==="LOGIN_FAILED"?"FAILED":action.endsWith("FINISHED")?
   metadata.status==="SUCCEEDED"?"SUCCEEDED":metadata.status==="OUTCOME_UNKNOWN"?"OUTCOME_UNKNOWN":"FAILED":"SUCCEEDED";
 const {id,occurredAt,actorType,actorId,actorName,entityId,consultationId,requestId,source}=raw;
 const entityType=["APP_USER","PATIENT","CONSULTATION","QUESTIONNAIRE_LINK","QUESTIONNAIRE_SUBMISSION","MEDIA_ASSET","FOOTPRINT_JOB","AI_JOB"].includes(String(raw.entityType))?raw.entityType:"UNKNOWN";
 return auditRecordSchema.parse({id,occurredAt,actorType,actorId,actorName,action,entityType,entityId,consultationId,requestId,source,result,summary,...(source==="AUTH_ARCHIVE"?{archive:raw.archive}:{})});
}
function parse<T extends z.ZodType>(schema:T,body:unknown):z.output<T>{const r=schema.safeParse(body);if(!r.success)throw new RouteError(400,"VALIDATION_ERROR");return r.data;}
export function createAdminRecordsService(store:AdminRecordsStore) {
 const run=(p:StaffPrincipal,op:AdminOperation,input:Record<string,unknown>,id?:string,requestId?:string)=>{
  if(p.role!=="ADMIN"&&(op!=="delete"||p.role!=="PRACTITIONER"))throw new RouteError(403,"FORBIDDEN");return store.execute(p,op,input,id,requestId);
 };
 return {
  async search(p:StaffPrincipal,body:unknown){return recordSearchResponseSchema.parse(await run(p,"records",parse(recordSearchSchema,body)));},
  async audit(p:StaffPrincipal,body:unknown){const raw=await run(p,"audit",parse(auditSearchSchema,body)) as {records:Record<string,unknown>[];nextCursor:unknown;authenticationCoverage:string};return auditSearchResponseSchema.parse({...raw,records:raw.records.map(projectAudit)});},
  async history(p:StaffPrincipal,id:string,body:unknown){return adminHistoryResponseSchema.parse(await run(p,"history",parse(historySearchSchema,body),id));},
  async remove(p:StaffPrincipal,id:string,body:unknown,requestId:string){return deleteConsultationResponseSchema.parse(await run(p,"delete",parse(deleteConsultationSchema,body),id,requestId));},
  async logins(p:StaffPrincipal){return recentLoginsSchema.parse(await run(p,"logins",{}));},
 };
}
export type AdminRecordsService=ReturnType<typeof createAdminRecordsService>;
