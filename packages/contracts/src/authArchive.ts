import {z} from 'zod';
import {loginIdSchema} from './index.ts';
const uuid=z.uuid().transform(v=>v.toLowerCase()),time=z.iso.datetime({offset:true});
export const archiveEventSchema=z.strictObject({eventId:uuid,occurredAt:time,
 kind:z.enum(['LOGIN_SUCCEEDED','PASSWORD_MISMATCH','UNKNOWN']),coverage:z.enum(['SUCCESS_ONLY','CONFIRMED_PASSWORD_MISMATCH','UNKNOWN']),
 actorUserId:uuid.nullable(),targetAuthId:uuid.nullable(),targetUserId:uuid.nullable(),organizationId:uuid.nullable(),affiliationEvidence:z.enum(['AT_EVENT','UNKNOWN'])
}).superRefine((e,c)=>{
 const bad=()=>c.addIssue({code:'custom',message:'HISTORICAL_EVIDENCE_INVALID'});
 if(e.affiliationEvidence==='UNKNOWN'?(e.organizationId!==null||e.targetUserId!==null||e.actorUserId!==null):(e.organizationId===null||e.targetUserId===null))bad();
 if(e.kind==='PASSWORD_MISMATCH'&&(e.actorUserId!==null||e.targetAuthId===null||e.coverage!=='CONFIRMED_PASSWORD_MISMATCH'))bad();
 if(e.kind==='LOGIN_SUCCEEDED'&&(e.targetAuthId===null||e.coverage!=='SUCCESS_ONLY'||(e.actorUserId!==null&&e.actorUserId!==e.targetUserId)))bad();
 if(e.kind==='UNKNOWN'&&(e.actorUserId!==null||e.coverage!=='UNKNOWN'))bad();
});
export const archiveBatchSchema=z.strictObject({schemaVersion:z.literal(1),transformVersion:z.literal('synthetic-v1'),batchId:uuid,fixtureId:uuid,
 sourceSystem:z.literal('SUPABASE'),sourceInstance:uuid,stream:z.enum(['AUTH_LOG','PASSWORD_HOOK']),dataOrigin:z.literal('SYNTHETIC'),events:z.array(archiveEventSchema).min(1).max(100)
}).refine(b=>new Set(b.events.map(e=>e.eventId)).size===b.events.length,'DUPLICATE_EVENT')
 .refine(b=>b.events.every(e=>e.kind==='UNKNOWN'||(b.stream==='PASSWORD_HOOK'?e.kind==='PASSWORD_MISMATCH':e.kind==='LOGIN_SUCCEEDED')),'SOURCE_KIND_MISMATCH');
export type ArchiveBatch=z.output<typeof archiveBatchSchema>;
export const archiveProvenanceSchema=z.strictObject({sourceSystem:z.literal('SUPABASE'),sourceInstance:uuid,stream:z.enum(['AUTH_LOG','PASSWORD_HOOK']),originalEventId:uuid,
 importedAt:time,coverage:z.enum(['SUCCESS_ONLY','CONFIRMED_PASSWORD_MISMATCH','UNKNOWN']),dataOrigin:z.literal('SYNTHETIC'),affiliationEvidence:z.literal('AT_EVENT')});
export const migrationManifestSchema=z.strictObject({schemaVersion:z.literal(1),manifestId:uuid,sourceInstance:uuid,targetInstance:uuid,dataOrigin:z.literal('SYNTHETIC'),
 mappings:z.array(z.strictObject({userId:uuid,organizationId:uuid,oldAuthId:uuid,newAuthId:uuid,evidenceId:uuid})).min(1).max(100)
}).refine(m=>['userId','oldAuthId','newAuthId','evidenceId'].every(k=>new Set(m.mappings.map(r=>r[k as keyof typeof r])).size===m.mappings.length),'AMBIGUOUS_MAPPING');
const mappingInventorySchema=z.array(z.strictObject({userId:uuid,organizationId:uuid,authId:uuid,loginId:z.lazy(()=>loginIdSchema)})).min(1).max(100)
 .refine(rows=>['userId','authId','loginId'].every(key=>new Set(rows.map(r=>r[key as keyof typeof r])).size===rows.length),'AMBIGUOUS_INVENTORY');
/** In-memory, synthetic inventories only. The manifest stores no login identifier or credential. */
export function validateMigrationMapping(value:unknown,source:unknown,target:unknown):boolean{
 const parsed=migrationManifestSchema.safeParse(value),s=mappingInventorySchema.safeParse(source),t=mappingInventorySchema.safeParse(target);if(!parsed.success||!s.success||!t.success)return false;
 return parsed.data.mappings.every(m=>{
  const a=s.data.filter(s=>s.authId===m.oldAuthId||s.userId===m.userId),b=t.data.filter(s=>s.authId===m.newAuthId||s.userId===m.userId);
  return a.length===1&&b.length===1&&a[0]!.authId===m.oldAuthId&&b[0]!.authId===m.newAuthId&&a[0]!.userId===m.userId&&b[0]!.userId===m.userId&&a[0]!.organizationId===m.organizationId&&b[0]!.organizationId===m.organizationId&&a[0]!.loginId===b[0]!.loginId;
 });
}
export interface MappingInventory{userId:string;organizationId:string;authId:string;loginId:string}
