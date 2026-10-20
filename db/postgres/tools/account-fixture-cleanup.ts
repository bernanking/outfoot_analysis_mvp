import type {createAuthFixture} from './auth-fixture.ts';
/** Only the unique organizations allocated by this invocation are eligible. */
export async function cleanupAccountFixture(f:Awaited<ReturnType<typeof createAuthFixture>>){
 await f.owner.begin(async tx=>{
  await tx.unsafe('alter table staff_auth.account_requests disable trigger account_request_immutable');
  await tx`delete from staff_auth.account_requests where organization_id=any(${[f.org,f.otherOrg]}::uuid[])`;
  await tx.unsafe('alter table staff_auth.account_requests enable trigger account_request_immutable');
  await tx.unsafe('alter table staff_auth_audit.events disable trigger immutable');
  await tx`delete from staff_auth_audit.events where organization_id=any(${[f.org,f.otherOrg]}::uuid[]) or auth_id in(select auth_user_id from public.app_users where organization_id=any(${[f.org,f.otherOrg]}::uuid[]))`;
  await tx.unsafe('alter table staff_auth_audit.events enable trigger immutable');
  await tx.unsafe('alter table public.audit_logs disable trigger all');
  await tx`delete from public.audit_logs where organization_id=any(${[f.org,f.otherOrg]}::uuid[])`;
  await tx.unsafe('alter table public.audit_logs enable trigger all');
  await tx`delete from staff_auth."user" where id in(select auth_user_id from public.app_users where organization_id=any(${[f.org,f.otherOrg]}::uuid[]) and id<>all(${f.staff.map(u=>u.id)}::uuid[]))`;
  await tx`delete from public.app_users where organization_id=any(${[f.org,f.otherOrg]}::uuid[]) and id<>all(${f.staff.map(u=>u.id)}::uuid[])`;
 });
}
