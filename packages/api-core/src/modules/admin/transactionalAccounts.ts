import {z} from 'zod';
import {adminUserCreateRequestSchema,adminUserUpdateRequestSchema,adminPasswordResetRequestSchema,adminUserCredentialResponseSchema,adminUserMutationResponseSchema,adminProvisioningCancelResponseSchema,type AdminUserCredentialResponse} from '@outfoot/contracts';
import {RouteError} from '../../errors.ts';
import type {AccountTransaction,AccountRecord,StaffPrincipal,AuditAction} from '../../ports.ts';
import {parseAccountBody,lockForAccountAdmin,toAdminUser,type AccountAdmin} from './accounts.ts';

export type AccountOperation='CREATE'|'RESUME'|'CANCEL'|'RESET'|'UPDATE';
export interface AccountRequest {targetId:string|null;result:unknown|null}
/** All methods belong to ONE database transaction. No network provider calls. */
export interface AtomicAccountTransaction extends AccountTransaction {
 claim(p:StaffPrincipal,key:string,operation:AccountOperation,fingerprint:string,targetId:string|null):Promise<AccountRequest>;
 reserve(p:StaffPrincipal,key:string,targetId:string):Promise<void>;
 finish(p:StaffPrincipal,key:string,result:unknown):Promise<void>;
 credential(p:StaffPrincipal,targetId:string,operation:'PROVISION'|'RESET'|'DISABLE'|'ENABLE'|'CANCEL',prepared?:string):Promise<void>;
}
export interface AtomicAccountStore {
 transaction<T>(work:(tx:AtomicAccountTransaction)=>Promise<T>):Promise<T>;
 list(p:StaffPrincipal):Promise<AccountRecord[]>;
}
type Prepared={password:string;encoded:string};
const invalid=()=>new RouteError(409,'INVALID_STATE');
const keyOf=(key?:string)=>{const r=z.uuid().safeParse(key);if(!r.success)throw new RouteError(400,'VALIDATION_ERROR');return r.data.toLowerCase();};
async function fingerprint(value:unknown){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(value)))),b=>b.toString(16).padStart(2,'0')).join('');}
const requireTarget=(target:AccountRecord|null)=>{if(!target)throw new RouteError(404,'NOT_FOUND');return target;};

/** Same policies/routes as legacy accounts, with an explicit atomic credential port.
 * Prepared hashes never enter business storage or audit. Password preparation is
 * between transactions; every write rechecks current authority and ledger.
 */
export function createTransactionalAccountAdmin(store:AtomicAccountStore,prepare:()=>Promise<Prepared>):AccountAdmin {
 async function operation(p:StaffPrincipal,kind:AccountOperation,id:string|null,body:unknown,requestId:string,key?:string){
  const input=kind==='CREATE'?parseAccountBody(adminUserCreateRequestSchema,body):kind==='UPDATE'?parseAccountBody(adminUserUpdateRequestSchema,body):kind==='RESET'?parseAccountBody(adminPasswordResetRequestSchema,body):{};
  const requestKey=keyOf(key),hash=await fingerprint([kind,id,input]);
  if(id===p.appUserId)throw new RouteError(409,'SELF_CHANGE_NOT_ALLOWED');
  const first=await store.transaction(async tx=>{
   const {target}=await lockForAccountAdmin(tx,p,id);
   const r=await tx.claim(p,requestKey,kind,hash,id);
   if(r.result!==null)return r;
   if(kind==='CREATE'){
    if(r.targetId)return r;
    const data=parseAccountBody(adminUserCreateRequestSchema,input);
    const reserved=await tx.insertPending({organizationId:p.organizationId,authUserId:crypto.randomUUID(),...data});
    if(!reserved){const existing=await tx.findByLoginId(data.loginId);throw new RouteError(409,existing?.organizationId===p.organizationId&&existing.status==='PENDING'?'ACCOUNT_PROVISIONING_INCOMPLETE':'LOGIN_ID_TAKEN');}
    await tx.reserve(p,requestKey,reserved.id);return {...r,targetId:reserved.id};
   }
   requireTarget(target);return r;
  });
  if(first.result!==null)return decode(kind,first.result,true);
  const targetId=first.targetId!;
  const prepared=['CREATE','RESUME','RESET'].includes(kind)?await prepare():null;
  try{return await store.transaction(async tx=>{
   const {target}=await lockForAccountAdmin(tx,p,targetId);
   const r=await tx.claim(p,requestKey,kind,hash,id);
   if(r.result!==null)return decode(kind,r.result,true);
   const current=requireTarget(target);
   let result:unknown;
   const audit=async(action:AuditAction,metadata:Record<string,string|boolean>)=>tx.appendAudit({organizationId:p.organizationId,actorUserId:p.appUserId,entityType:'APP_USER',entityId:targetId,action,metadata,requestId});
   if(kind==='CREATE'||kind==='RESUME'){
    if(current.status!=='PENDING'||!current.authUserId)throw invalid();
    await tx.credential(p,targetId,'PROVISION',prepared!.encoded);
    const next=await tx.update(targetId,{status:'ACTIVE',authSyncRequired:false},{bumpVersion:true});
    await audit('USER_CREATED',{role:next.role,resumed:kind==='RESUME'});
    result={user:toAdminUser(next),temporaryPassword:prepared!.password};
   }else if(kind==='CANCEL'){
    if(current.status!=='PENDING')throw invalid();
    await tx.credential(p,targetId,'CANCEL');
    if(!await tx.deletePending(targetId))throw invalid();
    await audit('USER_PROVISIONING_CANCELLED',{});result={id:targetId,cancelled:true};
   }else{
    if(current.status==='PENDING'||!current.authUserId)throw invalid();
    if(kind==='RESET'){
     if(current.version!==parseAccountBody(adminPasswordResetRequestSchema,input).version)throw new RouteError(409,'VERSION_CONFLICT');
     await tx.credential(p,targetId,'RESET',prepared!.encoded);
     const next=await tx.update(targetId,{passwordChangeRequired:true},{bumpVersion:true});
     await audit('USER_PASSWORD_RESET',{});result={user:toAdminUser(next),temporaryPassword:prepared!.password};
    }else{
     const change=parseAccountBody(adminUserUpdateRequestSchema,input);
     const changed=change.status!==undefined?current.status!==change.status:current.role!==change.role;
     if(changed&&current.version!==change.version)throw new RouteError(409,'VERSION_CONFLICT');
     if(change.status!==undefined)await tx.credential(p,targetId,change.status==='INACTIVE'?'DISABLE':'ENABLE');
     const next=changed||current.authSyncRequired?await tx.update(targetId,{...(change.status?{status:change.status}:{role:change.role}),...(change.status?{authSyncRequired:false}:{})},{bumpVersion:changed}):current;
     if(changed)await audit(change.status?change.status==='INACTIVE'?'USER_DEACTIVATED':'USER_REACTIVATED':'USER_ROLE_CHANGED',{from:change.status?current.status:current.role,to:change.status??change.role!});
     result={user:toAdminUser(next),changed,authSync:change.status?'APPLIED':'NOT_REQUIRED'};
    }
   }
   const durable=['CREATE','RESUME','RESET'].includes(kind)?{...(result as AdminUserCredentialResponse),temporaryPassword:null,credentialDelivery:'NOT_REDELIVERABLE'}:result;
   await tx.finish(p,requestKey,durable);
   return decode(kind,result);
  });}catch(e){
   if(e instanceof RouteError)throw e;
   // Includes ambiguous COMMIT: caller must replay SAME key; never auto-retry a write.
   throw new RouteError(502,kind==='CREATE'||kind==='RESUME'?'ACCOUNT_PROVISIONING_INCOMPLETE':kind==='RESET'?'PASSWORD_RESET_FAILED':'AUTH_ADMIN_FAILED');
  }
 }
 function decode(kind:AccountOperation,value:unknown,replayed=false){
  if(kind==='UPDATE')return adminUserMutationResponseSchema.parse(replayed?{...(value as object),replayed:true}:value);
  if(kind==='CANCEL')return adminProvisioningCancelResponseSchema.parse(value);
  if(!adminUserCredentialResponseSchema.safeParse(value).success)throw invalid();
  return adminUserCredentialResponseSchema.parse(value);
 }
 return {
  list:async p=>({users:(await store.list(p)).map(toAdminUser)}),
  create:async(p,b,r,k)=>adminUserCredentialResponseSchema.parse(await operation(p,'CREATE',null,b,r,k)),
  completeProvisioning:async(p,id,r,k)=>adminUserCredentialResponseSchema.parse(await operation(p,'RESUME',id,{},r,k)),
  cancelProvisioning:async(p,id,r,k)=>adminProvisioningCancelResponseSchema.parse(await operation(p,'CANCEL',id,{},r,k)),
  resetPassword:async(p,id,b,r,k)=>adminUserCredentialResponseSchema.parse(await operation(p,'RESET',id,b,r,k)),
  update:async(p,id,b,r,k)=>adminUserMutationResponseSchema.parse(await operation(p,'UPDATE',id,b,r,k)),
 };
}
