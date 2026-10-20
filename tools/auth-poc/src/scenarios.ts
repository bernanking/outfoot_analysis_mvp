import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {hash as bcryptHash} from 'bcryptjs';
import type {Sql} from 'postgres';
import {createExperiment} from './experiment.ts';
import {readPrivate,type State} from './target.ts';
import {acquireFixture} from './fixture.ts';

export type Context={state:State;control:Sql;app:Awaited<ReturnType<typeof createExperiment>>;org:string;staff:string;uid:string;password:string;cookie:string;check:(name:string,fn:()=>Promise<void>)=>Promise<void>};
export const cookies=(r:Response)=>r.headers.getSetCookie().map(s=>s.split(';')[0]).join('; ');
export async function authScenarios(c:Context){
 const {app,control,check,uid,password,org,staff}=c;
 let cookie=c.cookie;
 const events=async(kind?:string)=>Number((await control`select count(*) n from poc_audit.events where ${kind??null}::text is null or kind=${kind??null}`)[0].n);
 const login=(username='synthetic-admin',pass=password)=>app.request('/poc/auth/sign-in/username',{username,password:pass});
 const adminHeaders=()=>new Headers({cookie,origin:'http://127.0.0.1:5183'});
 await check('fixture refuses another owner and startup failure releases partially opened pools',async()=>{
  await assert.rejects(acquireFixture(c.state),{message:'BUSY'});
  const before=Number((await control`select count(*) n from pg_stat_activity where usename='poc_auth'`)[0].n);
  try{
   await control`alter role poc_api connection limit 0`;
   await assert.rejects(createExperiment(c.state,{origin:'http://127.0.0.1:5183',secret:await readPrivate('auth.secret')}));
  }finally{await control`alter role poc_api connection limit -1`;}
  assert.equal(Number((await control`select count(*) n from pg_stat_activity where usename='poc_auth'`)[0].n),before);
  assert.equal(Number((await control`select count(*) n from poc_app.staff`)[0].n),1);
 });
 await check('P24 invalid identifiers, public signup/admin/impersonation/email reset are closed',async()=>{
  for(const username of ['ab','a..b','_abc','abc_','a'.repeat(33),'가나다'])assert.equal((await login(username)).status,400);
  for(const path of ['/sign-up/email','/sign-in/email','/admin/create-user','/admin/impersonate-user','/request-password-reset','/is-username-available'])assert.equal((await app.request('/poc/auth'+path,{email:'synthetic@invalid.test'})).status,404);
 });
 await check('unregistered users, wrong origin and forwarded/host tricks do not create password failure facts',async()=>{
  const n=await events();assert.equal((await login('not-registered')).status,401);
  assert.equal((await app.request('/poc/me',undefined,cookie,{origin:'https://other.invalid'})).status,403);
  for(const header of ['forwarded','x-forwarded-host','x-forwarded-proto','x-forwarded-for'])assert.equal((await app.request('/poc/me',undefined,cookie,{[header]:'untrusted'})).status,403);
  const r=await app.handler(new Request('http://untrusted.invalid/poc/me',{headers:{cookie}}));assert.equal(r.status,403);
  assert.equal((await app.handler(new Request('http://127.0.0.1:5183/poc/auth/sign-out',{method:'POST',headers:{cookie,'content-type':'application/json'},body:'{}'}))).status,403);
  assert.equal(await events(),n);
 });
 await check('different failures stay distinct; trusted event replay deduplicates and conflicting reuse fails',async()=>{
  const before=await events('PASSWORD_MISMATCH');await login('synthetic-admin',password+'x');await login('synthetic-admin',password+'x');assert.equal(await events('PASSWORD_MISMATCH'),before+2);
  const row=(await control`select * from poc_audit.events where kind='PASSWORD_MISMATCH' limit 1`)[0];
  await app.collector.query('select poc_audit.append_event($1,$2,$3,$4,$5)',[row.source,row.event_id,row.occurred_at,row.kind,row.auth_id]);assert.equal(await events('PASSWORD_MISMATCH'),before+2);
  await assert.rejects(app.collector.query('select poc_audit.append_event($1,$2,$3,$4,$5)',[row.source,row.event_id,row.occurred_at,'LOGIN_SUCCEEDED',row.auth_id]),{code:'23505'});
 });
 await check('audit DTO keeps unverified actor separate and rejects direct modification/collection',async()=>{
  const r=await app.request('/poc/audit',undefined,cookie);assert.equal(r.status,200);const dto=await r.json();
  const failed=dto.events.filter((e:{kind:string})=>e.kind==='PASSWORD_MISMATCH');assert.ok(failed.length);assert.equal(failed[0].actorType,'UNVERIFIED');assert.equal(failed[0].actorId,null);assert.equal(failed[0].targetUserId,staff);
  assert.equal(Object.keys(failed[0]).sort().join(','),'actorId,actorType,collectedAt,eventId,kind,occurredAt,source,targetUserId');
  for(const sql of ['select * from poc_audit.events','delete from poc_audit.events','update poc_audit.events set kind=kind'])await assert.rejects(app.collector.query(sql),{code:'42501'});
  await assert.rejects(control`update poc_audit.events set kind=kind`,{code:'42501'});
  await assert.rejects(app.apiPool.query('select * from poc_auth.account'),{code:'42501'});
 });
 await check('recent login is unchanged by failure, /me, DB session refresh and collection time',async()=>{
  const before=(await (await app.request('/poc/me',undefined,cookie)).json()).lastLogin;assert.ok(before);
  await login('synthetic-admin',password+'wrong');
  await control`update poc_auth.session set "updatedAt"=now()-interval '5 minutes',"expiresAt"=now()+interval '30 minutes' where "userId"=${uid}`;
  const r=await app.request('/poc/auth/get-session',undefined,cookie);assert.equal(r.status,200);
  assert.equal((await (await app.request('/poc/me',undefined,cookie)).json()).lastLogin,before);
 });
 await check('tampered, expired and logged-out cookies are rejected with no stale session fallback',async()=>{
  assert.equal((await app.request('/poc/me',undefined,cookie.replace('=','=corrupt'))).status,401);
  await control`update poc_auth.session set "expiresAt"=now()-interval '1 second' where "userId"=${uid}`;
  assert.equal((await app.request('/poc/me',undefined,cookie)).status,401);
  cookie=cookies(await login());assert.ok(cookie);
  assert.equal((await app.request('/poc/auth/sign-out',{},cookie)).status,200);
  assert.equal((await app.request('/poc/me',undefined,cookie)).status,401);cookie=cookies(await login());
 });
 await check('current business role/state and organization override library admin role',async()=>{
  await control`update poc_app.staff set login_id='mismatched-id' where id=${staff}`;
  try{const r=await app.request('/poc/me',undefined,cookie);assert.equal(r.status,403);assert.equal((await r.json()).error,'MAPPING_MISMATCH');}
  finally{await control`update poc_app.staff set login_id='synthetic-admin' where id=${staff}`;}
  await control`update poc_app.staff set role='PRACTITIONER' where id=${staff}`;
  assert.equal((await app.request('/poc/audit',undefined,cookie)).status,403);
  assert.equal((await (await app.request('/poc/me',undefined,cookie)).json()).role,'PRACTITIONER');
  await control`update poc_app.staff set status='INACTIVE' where id=${staff}`;assert.equal((await app.request('/poc/me',undefined,cookie)).status,403);
  await control`update poc_app.staff set status='ACTIVE',role='ADMIN' where id=${staff}`;
  await control`update poc_app.organizations set status='INACTIVE' where id=${org}`;assert.equal((await app.request('/poc/me',undefined,cookie)).status,403);
  await control`update poc_app.organizations set status='ACTIVE' where id=${org}`;
 });
 const p2='Synthetic-'+randomUUID();let uid2='',cookie2='';const org2=randomUUID(),staff2=randomUUID();
 await check('second institution sees only its own audit; mapping uniqueness and PENDING are enforced',async()=>{
  uid2=(await app.auth.api.createUser({body:{email:'synthetic-other@auth-poc.invalid',password:p2,name:'합성 타기관',data:{username:'synthetic-other'}}})).user.id;
  await control`insert into poc_app.organizations values(${org2},'ACTIVE')`;
  await control`insert into poc_app.staff(id,auth_id,organization_id,login_id,role,status) values(${staff2},${uid2},${org2},'synthetic-other','ADMIN','PENDING')`;
  cookie2=cookies(await login('synthetic-other',p2));assert.equal((await app.request('/poc/me',undefined,cookie2)).status,403);
  await control`update poc_app.staff set status='ACTIVE' where id=${staff2}`;
  const dto=await (await app.request('/poc/audit',undefined,cookie2)).json();assert.ok(dto.events.every((e:{targetUserId:string})=>e.targetUserId===staff2));
  await assert.rejects(control`insert into poc_app.staff(id,auth_id,organization_id,login_id,role,status) values(${randomUUID()},${uid2},${org2},'duplicate-map','ADMIN','ACTIVE')`,{code:'23505'});
  await control`update poc_app.staff set auth_id=null where id=${staff2}`;assert.equal((await app.request('/poc/me',undefined,cookie2)).status,403);
  await control`update poc_app.staff set auth_id=${uid2} where id=${staff2}`;
 });
 await check('ban removes sessions; unban does not resurrect old cookies',async()=>{
  await app.auth.api.banUser({body:{userId:uid2},headers:adminHeaders()});assert.equal((await app.request('/poc/me',undefined,cookie2)).status,401);
  assert.equal((await login('synthetic-other',p2)).status,403);
  const before=await events('PASSWORD_MISMATCH');await login('synthetic-other',p2+'wrong');assert.equal(await events('PASSWORD_MISMATCH'),before);
  await app.auth.api.unbanUser({body:{userId:uid2},headers:adminHeaders()});assert.equal((await app.request('/poc/me',undefined,cookie2)).status,401);
  cookie2=cookies(await login('synthetic-other',p2));assert.equal((await app.request('/poc/me',undefined,cookie2)).status,200);
 });
 await check('admin password reset alone retains session; explicit revoke is required and verified',async()=>{
  const fresh='Synthetic-'+randomUUID();await app.auth.api.setUserPassword({body:{userId:uid2,newPassword:fresh},headers:adminHeaders()});
  assert.equal((await app.request('/poc/me',undefined,cookie2)).status,200);assert.equal((await login('synthetic-other',p2)).status,401);
  assert.equal((await login('synthetic-other',fresh)).status,200);
  await app.auth.api.revokeUserSessions({body:{userId:uid2},headers:adminHeaders()});assert.equal((await app.request('/poc/me',undefined,cookie2)).status,401);
 });
 await check('unmapped Auth failure stays institution-unattributed even after later mapping',async()=>{
  const u=(await app.auth.api.createUser({body:{email:'synthetic-unmapped@auth-poc.invalid',password:p2,name:'합성 미매핑',data:{username:'synthetic-unmapped'}}})).user.id;
  await login('synthetic-unmapped',p2+'wrong');const row=(await control`select * from poc_audit.events where auth_id=${u}`)[0];assert.equal(row.organization_id,null);assert.equal(row.target_user_id,null);
  await control`insert into poc_app.staff(id,auth_id,organization_id,login_id,role,status) values(${randomUUID()},${u},${org},'synthetic-unmapped','PRACTITIONER','ACTIVE')`;
  assert.equal((await control`select organization_id from poc_audit.events where event_id=${row.event_id}`)[0].organization_id,null);
  const dto=await (await app.request('/poc/audit',undefined,cookie)).json();assert.ok(!dto.events.some((x:{eventId:string})=>x.eventId===row.event_id));
 });
 await check('identical synthetic hashes do not make the actual Auth-verified target ambiguous',async()=>{
  const u=(await app.auth.api.createUser({body:{email:'synthetic-shared-hash@auth-poc.invalid',password:p2,name:'합성 동일 해시',data:{username:'synthetic-shared-hash'}}})).user.id;
  await control`update poc_auth.account set password=(select password from poc_auth.account where "userId"=${uid} and "providerId"='credential') where "userId"=${u} and "providerId"='credential'`;
  const before=await events('PASSWORD_MISMATCH');
  assert.equal((await login('synthetic-admin',password+'wrong')).status,401);
  assert.equal(await events('PASSWORD_MISMATCH'),before+1);
  const latest=(await control`select auth_id from poc_audit.events where kind='PASSWORD_MISMATCH' order by collected_at desc limit 1`)[0];assert.equal(latest.auth_id,uid);
  const parallel=await Promise.all([login('synthetic-admin',password+'wrong'),login('synthetic-shared-hash',password+'wrong')]);assert.ok(parallel.every(r=>r.status===401));
  assert.equal(await events('PASSWORD_MISMATCH'),before+3);
  assert.equal(Number((await control`select count(*) n from poc_audit.events where auth_id=${u} and kind='PASSWORD_MISMATCH'`)[0].n),1);
  await app.auth.api.removeUser({body:{userId:u},headers:adminHeaders()});
 });
 await check('synthetic legacy event keeps its source and event identity without rewriting history',async()=>{
  const eid=randomUUID(),at=new Date(Date.now()-86400000);const args=['LEGACY_SYNTHETIC',eid,at,'LOGIN_SUCCEEDED',uid];
  await app.collector.query('select poc_audit.append_event($1,$2,$3,$4,$5)',args);await app.collector.query('select poc_audit.append_event($1,$2,$3,$4,$5)',args);
  assert.equal(Number((await control`select count(*) n from poc_audit.events where source='LEGACY_SYNTHETIC' and event_id=${eid}`)[0].n),1);
 });
 await check('real candidate accepts chosen UUID; partial credential creation needs explicit compensation',async()=>{
  const chosen=randomUUID();const created=await app.auth.api.createUser({body:{email:'synthetic-id@auth-poc.invalid',password:p2,name:'합성 ID',data:{id:chosen,username:'synthetic-id'}}});
  // Observed behavior is part of the decision evidence, not an assumption about old account migration.
  assert.equal(created.user.id,chosen);
  // Drop the first returned value as an application-response-loss experiment.
  // A retry must reconcile the reserved UUID rather than creating another identity.
  await assert.rejects(app.auth.api.createUser({body:{email:'synthetic-id@auth-poc.invalid',password:p2,name:'합성 ID',data:{id:chosen,username:'synthetic-id'}}}));
  const recovered=await app.auth.api.getUser({query:{id:chosen},headers:adminHeaders()});assert.equal(recovered.id,chosen);
  assert.equal(Number((await control`select count(*) n from poc_auth.account where "userId"=${chosen} and "providerId"='credential'`)[0].n),1);
  await control`alter table poc_auth.account add constraint poc_fail_creation check("providerId"<>'credential') not valid`;
  try{await assert.rejects(app.auth.api.createUser({body:{email:'synthetic-partial@auth-poc.invalid',password:p2,name:'합성 부분생성',data:{username:'synthetic-partial'}}}));}
  finally{await control`alter table poc_auth.account drop constraint poc_fail_creation`;}
  const partial=await control`select id from poc_auth.user where username='synthetic-partial'`;assert.equal(partial.length,1);
  assert.equal(Number((await control`select count(*) n from poc_auth.account where "userId"=${partial[0].id}`)[0].n),0);
  await assert.rejects(app.auth.api.createUser({body:{email:'synthetic-partial@auth-poc.invalid',password:p2,name:'합성 부분생성',data:{username:'synthetic-partial'}}}));
  await app.auth.api.removeUser({body:{userId:partial[0].id},headers:adminHeaders()});
  const repaired=await app.auth.api.createUser({body:{email:'synthetic-partial@auth-poc.invalid',password:p2,name:'합성 복구',data:{id:partial[0].id,username:'synthetic-partial'}}});assert.equal(repaired.user.id,partial[0].id);
 });
 await check('session storage failure is not a successful login; collector failure and timeout fail the request',async()=>{
  const n=await events('LOGIN_SUCCEEDED');await control`alter table poc_auth.session add constraint poc_fail_session check(false) not valid`;
  try{assert.ok((await login()).status>=500);}finally{await control`alter table poc_auth.session drop constraint poc_fail_session`;}
  assert.equal(await events('LOGIN_SUCCEEDED'),n);
  await control`alter table poc_audit.events add constraint poc_fail_audit check(false) not valid`;
  try{assert.ok((await login('synthetic-admin',password+'wrong')).status>=500);assert.equal((await login()).status,503);}
  finally{await control`alter table poc_audit.events drop constraint poc_fail_audit`;}
  assert.equal(await events('LOGIN_SUCCEEDED'),n);
  // Candidate session commit and collector are separate: an undisclosed session can remain after collection failure.
  assert.ok(Number((await control`select count(*) n from poc_auth.session where "userId"=${uid}`)[0].n)>0);
  await control.begin(async tx=>{await tx`lock table poc_audit.events in access exclusive mode`;assert.ok((await login('synthetic-admin',password+'wrong')).status>=500);});
  const before=await events('PASSWORD_MISMATCH');assert.equal((await login('synthetic-admin',password+'wrong')).status,401);assert.equal(await events('PASSWORD_MISMATCH'),before+1);
 });
 await check('DB unavailability returns unavailable, not anonymous success or cached business authority',async()=>{
  await control`alter role poc_auth connection limit 0`;
  const separate=await createExperiment(c.state,{origin:'http://127.0.0.1:5183',secret:await readPrivate('auth.secret')}).catch(()=>null);
  try{assert.equal(separate,null);}finally{await control`alter role poc_auth connection limit -1`;await separate?.close();}
  await control.begin(async tx=>{await tx`lock table poc_auth.session in access exclusive mode`;assert.equal((await app.request('/poc/me',undefined,cookie)).status,503);});
 });
 await check('cookie cache revocation delay is reproduced; authoritative lookup bypasses it',async()=>{
  const cached=await createExperiment(c.state,{origin:'http://127.0.0.1:5183',secret:await readPrivate('auth.secret'),cache:true});
  try{
   const r=await cached.request('/poc/auth/sign-in/username',{username:'synthetic-admin',password});const ck=cookies(r);assert.ok(ck.includes('session_data'));
   await control`delete from poc_auth.session where "userId"=${uid}`;
   assert.ok((await (await cached.request('/poc/auth/get-session',undefined,ck)).json())?.session);
   assert.equal((await cached.request('/poc/me',undefined,ck)).status,401);
  }finally{await cached.close();}cookie=cookies(await login());
 });
 await check('candidate rate limit rejects before verification; synthetic shared bucket stores no IP or UA',async()=>{
  const rate=await createExperiment(c.state,{origin:'http://127.0.0.1:5183',secret:await readPrivate('auth.secret'),rateLimit:true});
  try{const before=await events('PASSWORD_MISMATCH');for(let i=0;i<2;i++)assert.equal((await rate.request('/poc/auth/sign-in/username',{username:'synthetic-admin',password:password+'bad'})).status,401);
   assert.equal((await rate.request('/poc/auth/sign-in/username',{username:'synthetic-admin',password:password+'bad'})).status,429);assert.equal(await events('PASSWORD_MISMATCH'),before+2);
  }finally{await rate.close();}
  assert.equal(Number((await control`select count(*) n from poc_auth.session where coalesce("ipAddress",'')<>'' or coalesce("userAgent",'')<>''`)[0].n),0);
 });
 await check('synthetic bcrypt import requires explicit verifier; UUID/mapping stay stable and reset changes hash family',async()=>{
  const legacy='Synthetic-'+randomUUID(),hash=await bcryptHash(legacy,10);await control`update poc_auth.account set password=${hash} where "userId"=${uid2} and "providerId"='credential'`;
  assert.notEqual((await login('synthetic-other',legacy)).status,200);
  const migrated=await createExperiment(c.state,{origin:'http://127.0.0.1:5183',secret:await readPrivate('auth.secret'),legacyBcrypt:true});
  try{assert.equal((await migrated.request('/poc/auth/sign-in/username',{username:'synthetic-other',password:legacy})).status,200);}finally{await migrated.close();}
  assert.equal((await control`select auth_id from poc_app.staff where id=${staff2}`)[0].auth_id,uid2);
  assert.equal((await control`select password from poc_auth.account where "userId"=${uid2}`)[0].password,hash); // no implicit rehash claim
  await app.auth.api.setUserPassword({body:{userId:uid2,newPassword:p2},headers:adminHeaders()});
  assert.ok(!(await control`select password from poc_auth.account where "userId"=${uid2}`)[0].password.startsWith('$2'));
 });
 await check('HTTPS configuration emits Secure/HttpOnly/SameSite; this is not a TLS transport test',async()=>{
  const https=await createExperiment(c.state,{origin:'https://127.0.0.1:5183',secret:await readPrivate('auth.secret')});
  try{const r=await https.request('/poc/auth/sign-in/username',{username:'synthetic-admin',password});assert.equal(r.status,200);const h=r.headers.get('set-cookie')??'';for(const flag of ['Secure','HttpOnly','SameSite=Lax','Path=/poc'])assert.ok(h.includes(flag));}
  finally{await https.close();}
 });
}
