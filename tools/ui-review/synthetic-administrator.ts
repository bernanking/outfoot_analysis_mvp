/** Shared original bootstrap path. Only organization + administrator rows, never business fixtures. */
import type postgres from 'postgres';
import {hashPassword} from 'better-auth/crypto';
import type {State} from './safety.ts';

export async function createSyntheticAdministrator(sql:postgres.Sql,a:State['admin'],primary?:State['admin']):Promise<void>{
 const hash=await hashPassword(a.password);
 await sql.begin(async tx=>{
  await tx`select pg_advisory_xact_lock(17023,2)`;
  const [row]=await tx`select count(*)::int as count from public.organizations`;
  if(row.count!==(primary?1:0))throw Error(primary?'UI23_SECOND_ORG_EXISTS':'UI23_BOOTSTRAP_NOT_EMPTY');
  if(primary){
   const rows=await tx`select u.id from public.app_users u join public.organizations o on o.id=u.organization_id where o.id=${primary.organizationId} and u.id=${primary.userId} and u.auth_user_id=${primary.authId} and u.login_id=${primary.loginId} and u.role='ADMIN' and u.status='ACTIVE'`;
   if(rows.length!==1)throw Error('UI23_SECOND_ORG_TARGET');
  }
  const organizationName=primary?'UI23 합성 검수 B 기관':'UI23 합성 검수 기관';
  const displayName=primary?'UI23 합성 B 관리자':'UI23 합성 관리자';
  await tx`insert into public.organizations(id,name) values(${a.organizationId},${organizationName})`;
  await tx`insert into public.app_users(id,organization_id,auth_user_id,login_id,display_name,role,status) values(${a.userId},${a.organizationId},${a.authId},${a.loginId},${displayName},'ADMIN','ACTIVE')`;
  await tx`insert into staff_auth."user"(id,name,email,"emailVerified",username) values(${a.authId},'UI23 synthetic',${a.loginId+'@staff.outfoot.test'},true,${a.loginId})`;
  await tx`insert into staff_auth.account("accountId","providerId","userId",password,"updatedAt") values(${a.authId},'credential',${a.authId},${hash},now())`;
 });
}
