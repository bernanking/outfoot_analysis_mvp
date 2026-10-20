import type postgres from 'postgres';
import {canonicalAiJson} from '@outfoot/api-core';
import {createPostgresStaffDirectory,createPostgresConsultationStore,createPostgresVisitStore,withApiRole} from '../../../supabase/functions/api/database.ts';
import {createPostgresMediaStore} from '../../../supabase/functions/api/mediaDatabase.ts';
export async function projectionHash(sql:postgres.Sql,org:string,id:string,authId:string) {
 const staff=await createPostgresStaffDirectory(sql).findByAuthUserId(authId);
 const consultation=await createPostgresConsultationStore(sql).get(org,id);
 const visit=await createPostgresVisitStore(sql).transaction(tx=>tx.readVisit(org,id));
 const media=await createPostgresMediaStore(sql).transaction(tx=>tx.listMedia(org,id));
 const data=await withApiRole(sql,async tx=>(await tx`select input_snapshot,request_payload from public.ai_jobs where organization_id=${org}::uuid and consultation_id=${id}::uuid order by id`));
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(canonicalAiJson({staff,consultation,visit,media,data:[...data]})));
 return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
}
