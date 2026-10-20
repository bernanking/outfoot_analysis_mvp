import type postgres from 'postgres';
import {hashPassword} from 'better-auth/crypto';
import {createTransactionalAccountAdmin,type AtomicAccountStore} from '../../../api-core/src/modules/admin/transactionalAccounts.ts';
import {RouteError,generateTemporaryPassword,type AdminRecordsStore} from '@outfoot/api-core';
import {accountTransactionFor,listAccountsInTransaction,withApiRole} from '../../../../supabase/functions/api/database.ts';
import {createPostgresAdminRecordsStore} from '../../../../supabase/functions/api/adminRecordsDatabase.ts';

function mapped(error:unknown):never {
 const e=error as {code?:string;message?:string};
 const codes={VALIDATION_ERROR:400,FORBIDDEN:403,ACCOUNT_DISABLED:403,NOT_FOUND:404,INVALID_STATE:409,VERSION_CONFLICT:409,REQUEST_KEY_REUSED:409,SELF_CHANGE_NOT_ALLOWED:409,AUTH_ACCOUNT_CONFLICT:409} as const;
 if(e.message&&e.message in codes){const code=e.message as keyof typeof codes;if(e.code===`PT${codes[code]}`)throw new RouteError(codes[code],code);}
 throw error;
}
export function createNodeAccountAdmin(sql:postgres.Sql){
 const store:AtomicAccountStore={
  async list(p){
   return withApiRole(sql,async tx=>{
    await tx`select staff_auth.require_admin(${p.appUserId}::uuid,${p.organizationId}::uuid)`;
    // List uses the existing projection; current authority is held until it completes.
    return listAccountsInTransaction(tx,p.organizationId);
   }).catch(mapped);
  },
  async transaction(work){
   try{return await withApiRole(sql,async tx=>work({
    ...accountTransactionFor(tx),
    async claim(p,key,op,fp,target){const [r]=await tx`select staff_auth.claim_account_request(${p.appUserId}::uuid,${p.organizationId}::uuid,${key}::uuid,${op},${fp},${target}::uuid) as value`;return r!.value;},
    async reserve(p,key,target){await tx`select staff_auth.reserve_account_request(${p.appUserId}::uuid,${p.organizationId}::uuid,${key}::uuid,${target}::uuid)`;},
    async finish(p,key,result){await tx`select staff_auth.finish_account_request(${p.appUserId}::uuid,${p.organizationId}::uuid,${key}::uuid,${tx.json(result as postgres.JSONValue)})`;},
    async credential(p,target,op,encoded){await tx`select staff_auth.manage_account(${p.appUserId}::uuid,${p.organizationId}::uuid,${target}::uuid,${op},${encoded??null})`;},
   }));}catch(e){return mapped(e);}
  },
 };
 return createTransactionalAccountAdmin(store,async()=>{const password=generateTemporaryPassword();return {password,encoded:await hashPassword(password)};});
}
export function createNodeAdminRecordsStore(sql:postgres.Sql):AdminRecordsStore {
 const legacy=createPostgresAdminRecordsStore(sql);
 return {async execute(p,op,input,target,request){
  if(op!=='audit'&&op!=='logins')return legacy.execute(p,op,input,target,request);
  try{return await withApiRole(sql,async tx=>{
   const [r]=await tx`select staff_auth_audit.admin_records(${p.appUserId}::uuid,${p.organizationId}::uuid,${op},${tx.json(input as postgres.JSONValue)}) as value`;
   return r!.value;
  });}catch(e){return mapped(e);}
 }};
}
