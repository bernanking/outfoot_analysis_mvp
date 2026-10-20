import {it,expect} from 'vitest';
import {createTransactionalAccountAdmin,type AtomicAccountStore,type AtomicAccountTransaction} from './transactionalAccounts.ts';
import type {AccountRecord,StaffPrincipal} from '../../ports.ts';
const id='10000000-0000-4000-8000-000000000001',target='20000000-0000-4000-8000-000000000001';
const p={appUserId:id,organizationId:id,role:'ADMIN'} as StaffPrincipal;
const actor={id,organizationId:id,status:'ACTIVE',role:'ADMIN'} as AccountRecord;
const user={id:target,organizationId:id,authUserId:target,loginId:'synthetic',displayName:'합성',status:'ACTIVE',role:'PRACTITIONER',version:2,passwordChangeRequired:true,authSyncRequired:false,createdAt:'2026-10-17T00:00:00Z'} as AccountRecord;
it('completed reset replays without generating another credential or mutation',async()=>{
 const tx={lockAccounts:async()=>[actor,user],organizationStatus:async()=> 'ACTIVE',claim:async()=>({targetId:target,result:{user:{...user,organizationId:undefined,authUserId:undefined},temporaryPassword:null,credentialDelivery:'NOT_REDELIVERABLE'}})} as unknown as AtomicAccountTransaction;
 const store={transaction:async<T>(fn:(t:AtomicAccountTransaction)=>Promise<T>)=>fn(tx)} as AtomicAccountStore;
 const api=createTransactionalAccountAdmin(store,async()=>{throw Error('must not prepare a new credential on replay');});
 const result=await api.resetPassword(p,target,{version:1},'request',id);
 expect(result.temporaryPassword).toBeNull();
});
it('current role is checked even for a previously successful request',async()=>{
 const tx={lockAccounts:async()=>[{...actor,role:'PRACTITIONER'},user],organizationStatus:async()=> 'ACTIVE'} as unknown as AtomicAccountTransaction;
 const store={transaction:async<T>(fn:(t:AtomicAccountTransaction)=>Promise<T>)=>fn(tx)} as AtomicAccountStore;
 const api=createTransactionalAccountAdmin(store,async()=>{throw Error('unexpected');});
 await expect(api.resetPassword(p,target,{version:2},'request',id)).rejects.toMatchObject({status:403,code:'FORBIDDEN'});
});
