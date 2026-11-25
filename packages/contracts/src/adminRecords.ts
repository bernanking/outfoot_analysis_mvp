import { z } from "zod";
import {archiveProvenanceSchema} from "./authArchive.ts";
import { concernTypeSchema, consultationStatusSchema, finalDecisionSchema, visitRecordSchema, consultationSubmissionSchema } from "./index.ts";
import { finalReportRevisionSchema } from "./finalReports.ts";
const uuid = z.uuid().transform(v => v.toLowerCase());
const time = z.iso.datetime({ offset:true });
export const recordCursorSchema = z.strictObject({at:time,id:uuid});
export const auditCursorSchema = recordCursorSchema.extend({source:z.enum(["BUSINESS","AUTH_AUDIT","AUTH_HOOK","NODE_BETTER_AUTH","AUTH_ARCHIVE"]).optional()});
const paging = {limit:z.int().min(1).max(50).default(20),cursor:recordCursorSchema.nullable().default(null),from:z.iso.date().optional(),to:z.iso.date().optional()};
const range = (v:{from?:string;to?:string}) => !v.from || !v.to || v.from<=v.to;
export const recordSearchSchema = z.strictObject({...paging,query:z.string().trim().max(80).default(""),practitionerId:uuid.optional(),
 status:z.lazy(()=>consultationStatusSchema).optional(),concernTypes:z.array(z.lazy(()=>concernTypeSchema)).max(2).refine(v=>new Set(v).size===v.length).default([]),
 deletion:z.enum(["ALL","ACTIVE","DELETED"]).default("ALL")}).refine(range,{message:"기간을 확인해 주세요",path:["to"]});
export const auditActions = ["USER_CREATED","USER_DEACTIVATED","USER_REACTIVATED","USER_ROLE_CHANGED","USER_PASSWORD_RESET","USER_PROVISIONING_CANCELLED","USER_PASSWORD_CHANGED",
 "PATIENT_CREATED","PATIENT_UPDATED","CONSULTATION_CREATED","CONSULTATION_REASSIGNED","QUESTIONNAIRE_LINK_ISSUED","QUESTIONNAIRE_LINK_REVOKED","QUESTIONNAIRE_SUBMITTED",
 "VISIT_SAVED","MEDIA_RESERVED","MEDIA_COMPLETED","MEDIA_REMOVED","MEDIA_ASSESSED","FOOTPRINT_SLOT_UPDATED","FOOTPRINT_JOB_REQUESTED","FOOTPRINT_JOB_RETRIED",
 "AI_JOB_REQUESTED","AI_JOB_RETRIED","FINAL_REPORT_FINALIZED","FINAL_REPORT_REVISED","CONSULTATION_DELETED","FOOTPRINT_JOB_FINISHED","AI_JOB_FINISHED","LOGIN_SUCCEEDED","LOGIN_FAILED","UNKNOWN"] as const;
export const auditActorTypeSchema=z.enum(["STAFF","QUESTIONNAIRE_LINK","INTERNAL","AUTH","UNVERIFIED"]);
export const auditResultSchema=z.enum(["SUCCEEDED","FAILED","OUTCOME_UNKNOWN","REQUESTED","UNKNOWN"]);
export const auditEntityTypeSchema=z.enum(["APP_USER","PATIENT","CONSULTATION","QUESTIONNAIRE_LINK","QUESTIONNAIRE_SUBMISSION","MEDIA_ASSET","FOOTPRINT_JOB","AI_JOB","UNKNOWN"]);
export const auditSearchSchema=z.strictObject({...paging,cursor:auditCursorSchema.nullable().default(null),actorId:uuid.optional(),actorType:auditActorTypeSchema.optional(),action:z.enum(auditActions).optional(),
 entityType:auditEntityTypeSchema.optional(),entityId:uuid.optional(),result:auditResultSchema.optional(),consultationId:uuid.optional()}).refine(range,{message:"기간을 확인해 주세요",path:["to"]});
export const deleteConsultationSchema=z.strictObject({version:z.int().positive(),idempotencyKey:uuid,
 reason:z.string().trim().min(1).max(500).refine(v=>/[^\s\u200b-\u200d\ufeff]/u.test(v),"삭제 사유를 입력해 주세요")});
export const adminRecordSchema=z.strictObject({id:uuid,patientId:uuid,patientName:z.string().max(100),sequence:z.int().positive(),practitionerId:uuid,
 practitionerName:z.string().max(100),status:z.lazy(()=>consultationStatusSchema),finalDecision:z.lazy(()=>finalDecisionSchema).nullable(),concernTypes:z.array(z.lazy(()=>concernTypeSchema)),
 version:z.int().positive(),createdAt:time,updatedAt:time,deletedAt:time.nullable(),deletedBy:uuid.nullable(),deletedByName:z.string().max(100).nullable(),deletionReason:z.string().max(500).nullable()});
export const recordSearchResponseSchema=z.strictObject({records:z.array(adminRecordSchema).max(50),nextCursor:recordCursorSchema.nullable()});
export const deleteConsultationResponseSchema=z.strictObject({record:adminRecordSchema,replayed:z.boolean()});
export const auditRecordSchema=z.strictObject({id:uuid,occurredAt:time,actorType:auditActorTypeSchema,actorId:uuid.nullable(),actorName:z.string().max(100).nullable(),
 action:z.enum(auditActions),entityType:auditEntityTypeSchema,entityId:uuid,consultationId:uuid.nullable(),result:auditResultSchema,requestId:z.string().max(100).nullable(),
 source:z.enum(["BUSINESS","AUTH_AUDIT","AUTH_HOOK","NODE_BETTER_AUTH","AUTH_ARCHIVE"]),archive:z.lazy(()=>archiveProvenanceSchema).optional(),summary:z.array(z.strictObject({label:z.string().max(50),value:z.string().max(150)})).max(30)})
 .refine(v=>(v.source==="AUTH_ARCHIVE")===(v.archive!==undefined),{message:"과거 출처를 구분해야 합니다"})
 .refine(v=>v.action!=="LOGIN_FAILED"||(v.actorType==="UNVERIFIED"&&v.actorId===null&&v.actorName===null&&["AUTH_HOOK","NODE_BETTER_AUTH","AUTH_ARCHIVE"].includes(v.source)&&v.result==="FAILED"&&v.entityType==="APP_USER"&&v.consultationId===null),{message:"인증 실패의 대상 계정과 미확인 행위자를 구분해야 합니다"});
export const auditSearchResponseSchema=z.strictObject({records:z.array(auditRecordSchema).max(50),nextCursor:auditCursorSchema.nullable(),
 authenticationCoverage:z.enum(["SUCCESS_ONLY","PASSWORD_FAILURES"]),
 passwordFailureCollection:z.strictObject({runtimeStatus:z.literal("UNVERIFIED"),lastCollectedAt:time.nullable()}).optional()})
 .refine(v=>(v.authenticationCoverage==="PASSWORD_FAILURES")===(v.passwordFailureCollection!==undefined),{message:"실패 감사 조회 범위와 수집 상태를 구분해야 합니다"});
const base={id:uuid,at:time};
export const adminHistoryItemSchema=z.discriminatedUnion("kind",[
 z.strictObject({...base,kind:z.literal("VISIT"),record:z.lazy(()=>visitRecordSchema)}),
 z.strictObject({...base,kind:z.literal("SUBMISSION"),record:z.lazy(()=>consultationSubmissionSchema)}),
 z.strictObject({...base,kind:z.literal("FINAL_REPORT"),record:z.lazy(()=>finalReportRevisionSchema)}),
 z.strictObject({...base,kind:z.literal("MEDIA"),mediaType:z.string().max(30),laterality:z.enum(["LEFT","RIGHT","UNSPECIFIED"]),toeNumber:z.int().min(1).max(5).nullable(),state:z.string().max(30),version:z.int().positive(),replaceAssetId:uuid.nullable()}),
 z.strictObject({...base,kind:z.literal("ASSESSMENT"),mediaId:uuid,laterality:z.enum(["LEFT","RIGHT","UNSPECIFIED"]),quality:z.string().max(30),reason:z.string().max(500).nullable(),version:z.int().positive(),recordedBy:uuid}),
 z.strictObject({...base,kind:z.literal("SLOT"),laterality:z.enum(["LEFT","RIGHT"]),state:z.enum(["NOT_PROVIDED","CAPTURE_UNAVAILABLE"]),reason:z.string().max(500).nullable(),version:z.int().positive(),recordedBy:uuid}),
 z.strictObject({...base,kind:z.enum(["AI_JOB","FOOTPRINT_JOB"]),status:z.string().max(30),dispatchState:z.string().max(30),origin:z.enum(["MOCK","NONE","REAL"]),inputHash:z.string().regex(/^[a-f0-9]{64}$/),retryOf:uuid.nullable(),attempt:z.int().nonnegative(),errorCode:z.string().max(80).nullable()}),
]);
export const historySearchSchema=z.strictObject({limit:paging.limit,cursor:paging.cursor,itemId:uuid.optional(),visitVersion:z.int().positive().optional(),assessmentMediaId:uuid.optional(),assessmentVersion:z.int().positive().optional(),slotLaterality:z.enum(["LEFT","RIGHT"]).optional(),slotVersion:z.int().positive().optional()}).refine(v=>(v.assessmentMediaId===undefined)===(v.assessmentVersion===undefined)&&(v.slotLaterality===undefined)===(v.slotVersion===undefined),{message:"개정 참조 쌍을 확인해 주세요"});
export type AdminHistorySearch=z.input<typeof historySearchSchema>;
export const adminHistoryResponseSchema=z.strictObject({record:adminRecordSchema,items:z.array(adminHistoryItemSchema).max(50),nextCursor:recordCursorSchema.nullable()});
export const recentLoginsSchema=z.strictObject({users:z.array(z.strictObject({id:uuid,lastLoginAt:time.nullable()})).max(1000),source:z.enum(["AUTH_LOGIN_AUDIT","NODE_LOGIN_AUDIT"])});
export type RecordSearch=z.output<typeof recordSearchSchema>;
export type AuditSearch=z.output<typeof auditSearchSchema>;
export type AdminRecord=z.output<typeof adminRecordSchema>;
export type AuditRecord=z.output<typeof auditRecordSchema>;
export type DeleteConsultation=z.output<typeof deleteConsultationSchema>;
export type RecordCursor=z.output<typeof recordCursorSchema>;
export type AdminHistory=z.output<typeof adminHistoryResponseSchema>;
