import {randomBytes,randomUUID} from 'node:crypto';
import {hashPassword} from 'better-auth/crypto';
import {connectTarget,loadTarget} from './target.ts';
/** Explicit synthetic setup only. No existing Auth/hash/account is inspected. */
export async function createAuthFixture(administratorOnly=false,organizationId:string=randomUUID(),otherAdministrator=false){
 const owner=await connectTarget(await loadTarget(),'outfoot_bootstrap');
 if(!/^[a-f0-9-]{36}$/.test(organizationId))throw Error('AUTH_FIXTURE_INVALID');
 const org=organizationId,otherOrg=randomUUID();
 const staff=(administratorOnly?(otherAdministrator?[0,3]:[0]):[0,1,2,3,4]).map((n)=>({id:randomUUID(),authId:randomUUID(),loginId:'m03b'+randomBytes(6).toString('hex'),password:randomBytes(20).toString('base64url'),org:n===3?otherOrg:org,role:n===0||administratorOnly&&n===3?'ADMIN':'PRACTITIONER',status:n===4?'PENDING':'ACTIVE'}));
 const authIds=staff.map(s=>s.authId),userIds=staff.map(s=>s.id);
 const cleanup=async()=>{
  await owner.begin(async tx=>{
   await tx.unsafe('alter table staff_auth_audit.events disable trigger immutable');
   await tx`delete from staff_auth_audit.events where auth_id=any(${authIds}::uuid[])`;
   await tx.unsafe('alter table staff_auth_audit.events enable trigger immutable');
   await tx`delete from staff_auth."user" where id=any(${authIds}::uuid[])`;
   await tx`delete from public.app_users where id=any(${userIds}::uuid[])`;
   await tx`delete from public.organizations where id=any(${[org,otherOrg]}::uuid[])`;
  });
 };
 try{
  if(!(await owner`select pg_try_advisory_lock(17003,2) as ok`)[0]!.ok)throw Error('AUTH_FIXTURE_BUSY');
  await owner`insert into public.organizations(id,name) values(${org},'M03B 합성 기관'),(${otherOrg},'M03B 합성 다른 기관')`;
  for(const s of staff){
   const hash=await hashPassword(s.password);
   await owner.begin(async tx=>{
    await tx`insert into public.app_users(id,organization_id,auth_user_id,login_id,display_name,role,status) values(${s.id},${s.org},${s.authId},${s.loginId},'M03B 합성 직원',${s.role},${s.status})`;
    await tx`insert into staff_auth."user"(id,name,email,"emailVerified",username) values(${s.authId},'M03B synthetic',${s.loginId+'@staff.outfoot.test'},true,${s.loginId})`;
    await tx`insert into staff_auth.account("accountId","providerId","userId",password,"updatedAt") values(${s.authId},'credential',${s.authId},${hash},now())`;
   });
  }
  return {owner,staff,org,otherOrg,cleanup:async()=>{try{await cleanup();}finally{await owner.end({timeout:2});}}};
 }catch(e){try{await cleanup();}finally{await owner.end({timeout:2});}throw e;}
}
