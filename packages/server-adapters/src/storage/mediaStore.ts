import type postgres from 'postgres';
import {RouteError,type MediaStore} from '@outfoot/api-core';
import {createPostgresMediaStore,mediaOperations} from '../../../../supabase/functions/api/mediaDatabase.ts';
import {withApiRole} from '../postgres/stores.ts';
/** Same SQL and service rules. Node adds the existing T15 organization/patient identity lock before consultation. */
export function createNodeMediaStore(sql:postgres.Sql):MediaStore{
 const base=createPostgresMediaStore(sql),ops=mediaOperations();
 return {...base,transaction:work=>withApiRole(sql,async tx=>{
  const media=ops.transactionFor(tx);
  return work({...media,async lockConsultation(org,id){
   const [r]=await tx`select public.lock_final_identity(${org}::uuid,${id}::uuid) as identity`;
   if(!r?.identity)return null;
   if(r.identity.organizationStatus!=='ACTIVE')throw new RouteError(403,'ACCOUNT_DISABLED');
   return media.lockConsultation(org,id);
  }});
 })};
}
