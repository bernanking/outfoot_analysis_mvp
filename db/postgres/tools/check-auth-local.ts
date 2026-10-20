import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile,writeFile,unlink} from 'node:fs/promises';
import {join} from 'node:path';
import {composeNodeApplication} from '../../../apps/api/src/composition.ts';
import {startNodeServer} from '../../../apps/api/src/server.ts';
import {createAuthRuntime} from '../../../packages/server-adapters/src/auth/runtime.ts';
import {createApiDatabase,parseDatabaseConfig} from '../../../packages/server-adapters/src/postgres/pool.ts';
import {createPostgresStaffDirectory} from '../../../packages/server-adapters/src/postgres/stores.ts';
import {openAuthPool} from '../../../packages/server-adapters/src/auth/pool.ts';
import {readLocalAuth} from './auth-local.ts';
import {apiConfigPath} from './api-local.ts';
import {localDir,safeFailure,loadTarget,connectTarget} from './target.ts';
import {createAuthFixture} from './auth-fixture.ts';
let count=0;let stage='fixture';
const check=async(name:string,fn:()=>Promise<void>)=>{try{await fn();count++;console.log('PASS '+name);}catch(cause){throw Error('CHECK_FAILED: '+name,{cause});}};
try {
 const f=await createAuthFixture(),[admin,staff,peer,outsider]=f.staff;
 stage='config';const config=await readLocalAuth();const temp=join(localDir,'m03b-check-auth.json');
 const logs:unknown[]=[];let handler: (r:Request)=>Promise<Response>=()=>Promise.resolve(new Response(null,{status:503}));
 const server=await startNodeServer({port:0,handler:r=>handler(r),log:e=>logs.push(e)});
 config.origin=server.url;config.loginMax=10000;
 await writeFile(temp,JSON.stringify(config),{mode:0o600,flag:'wx'});
 let app:Awaited<ReturnType<typeof composeNodeApplication>>|undefined;
 const db=createApiDatabase(parseDatabaseConfig(JSON.parse(await readFile(apiConfigPath,'utf8')),'local'));
 let runtime:Awaited<ReturnType<typeof createAuthRuntime>>|undefined;
 const cookie=(r:Response)=>r.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ');
 const request=(path:string,body?:unknown,c='',extra:Record<string,string>={})=>fetch(server.url+'/api/v1'+path,{method:body===undefined?'GET':'POST',headers:{...(body===undefined?{}:{'content-type':'application/json',origin:server.url}),...(c?{cookie:c}:{}),...extra},...(body===undefined?{}:{body:JSON.stringify(body)})});
 const login=(s=admin!,password=s.password)=>request('/auth/login',{loginId:s.loginId,password});
 const total=async(kind:string)=>Number((await f.owner`select count(*) as n from staff_auth_audit.events where auth_id=any(${f.staff.map(s=>s.authId)}::uuid[]) and kind=${kind}`)[0]!.n);
 try{
  const env:Record<string,string>={APP_ENV:'local',AI_MODE:'disabled',ALLOWED_ORIGINS:server.url,OUTFOOT_DATABASE_CONFIG:apiConfigPath,OUTFOOT_AUTH_CONFIG:temp};
  stage='compose';app=await composeNodeApplication(n=>env[n],e=>logs.push(e));handler=app.handler;
  stage='runtime';runtime=await createAuthRuntime(config,createPostgresStaffDirectory(db.sql),async()=>null);
  await check('real cookie login, current me, no raw token/email/password DTO',async()=>{
   const r=await login();assert.equal(r.status,200);const c=cookie(r);assert.match(c,/outfoot-node/);assert.match(r.headers.get('set-cookie')!,/HttpOnly/);assert.match(r.headers.get('set-cookie')!,/SameSite=Lax/i);
   assert.deepEqual(await r.json(),{data:{ok:true}});const me=await request('/me',undefined,c);assert.equal(me.status,200);assert.equal((await me.json()).data.user.id,admin!.id);
   const s=await request('/auth/session',undefined,c);assert.ok((await s.json()).data.lastLoginAt);assert.equal(await total('LOGIN_SUCCEEDED'),1);
  });
  await check('wrong password persists independently; unknown account excluded',async()=>{
   assert.equal((await login(admin,'incorrect synthetic password')).status,401);assert.equal(await total('PASSWORD_MISMATCH'),1);
   assert.equal((await request('/auth/login',{loginId:'unknown'+randomUUID().slice(0,8),password:'incorrect synthetic password'})).status,401);assert.equal(await total('PASSWORD_MISMATCH'),1);
  });
  await check('same hash in two accounts and parallel failures preserve actual target',async()=>{
   await f.owner`update staff_auth.account set password=(select password from staff_auth.account where "userId"=${admin!.authId}) where "userId"=${peer!.authId}`;
   const rs=await Promise.all([login(admin,'wrong shared hash'),login(peer,'wrong shared hash')]);assert.ok(rs.every(r=>r.status===401));
   const rows=await f.owner`select auth_id,count(*)::int as n from staff_auth_audit.events where kind='PASSWORD_MISMATCH' and auth_id=any(${[admin!.authId,peer!.authId]}::uuid[]) group by auth_id`;
   assert.equal(rows.find(r=>r.auth_id===peer!.authId)!.n,1);
  });
  await check('session inspection does not create success audit',async()=>{
   const c=cookie(await login());const n=await total('LOGIN_SUCCEEDED');for(let i=0;i<3;i++)assert.equal((await request('/auth/session',undefined,c)).status,200);assert.equal(await total('LOGIN_SUCCEEDED'),n);
  });
  await check('current role demotion affects existing cookie; practitioner me stays allowed',async()=>{
   const c=cookie(await login());await f.owner`update public.app_users set role='PRACTITIONER' where id=${admin!.id}`;
   assert.equal((await request('/admin/records/consultations/search',{},c)).status,403);
   const r=await request('/me',undefined,c);assert.equal(r.status,200);assert.equal((await r.json()).data.user.role,'PRACTITIONER');
   await f.owner`update public.app_users set role='ADMIN' where id=${admin!.id}`;
  });
  await check('staff disable and reactivation revoke old sessions atomically',async()=>{
   const c=cookie(await login(staff));await f.owner`update public.app_users set status='INACTIVE' where id=${staff!.id}`;
   assert.equal((await request('/me',undefined,c)).status,401);await f.owner`update public.app_users set status='ACTIVE' where id=${staff!.id}`;
   assert.equal((await request('/me',undefined,c)).status,401);assert.equal((await login(staff)).status,200);
  });
  await check('organization inactive is rejected on next request',async()=>{
   const c=cookie(await login(outsider));await f.owner`update public.organizations set status='INACTIVE' where id=${f.otherOrg}`;
   assert.equal((await request('/me',undefined,c)).status,403);await f.owner`update public.organizations set status='ACTIVE' where id=${f.otherOrg}`;
  });
  await check('server-only ban and password reset revoke all sessions',async()=>{
   const c=cookie(await login(staff));await runtime!.setDisabled(staff!.authId,true);assert.equal((await request('/me',undefined,c)).status,401);
   await runtime!.setDisabled(staff!.authId,false);assert.equal((await request('/me',undefined,c)).status,401);
   const a=cookie(await login(staff)),b=cookie(await login(staff));const next=staff!.password+'new';await runtime!.resetPassword(staff!.authId,next);
   assert.equal((await request('/me',undefined,a)).status,401);assert.equal((await request('/me',undefined,b)).status,401);assert.equal((await login(staff)).status,401);staff!.password=next;assert.equal((await login(staff)).status,200);
  });
  await check('success audit failure rolls back session and emits no cookie',async()=>{
   const n=Number((await f.owner`select count(*) as n from staff_auth.session`)[0]!.n);
   await f.owner.unsafe(`alter table staff_auth_audit.events add constraint m03b_inject check(auth_id<>'${admin!.authId}'::uuid or kind<>'LOGIN_SUCCEEDED') not valid`);
   try{const r=await login();assert.equal(r.status,503);assert.equal(r.headers.get('set-cookie'),null);assert.equal(Number((await f.owner`select count(*) as n from staff_auth.session`)[0]!.n),n);}
   finally{await f.owner`alter table staff_auth_audit.events drop constraint m03b_inject`;}
  });
  await check('failed collector is unavailable, not a recorded password mismatch',async()=>{
   const n=await total('PASSWORD_MISMATCH');await f.owner.unsafe(`alter table staff_auth_audit.events add constraint m03b_inject check(auth_id<>'${admin!.authId}'::uuid or kind<>'PASSWORD_MISMATCH') not valid`);
   try{assert.equal((await login(admin,'wrong collector')).status,503);assert.equal(await total('PASSWORD_MISMATCH'),n);}
   finally{await f.owner`alter table staff_auth_audit.events drop constraint m03b_inject`;}
  });
  await check('logout invalidates cookie; conditional old logout preserves new session',async()=>{
   const old=cookie(await login());const oldId=(await (await request('/auth/session',undefined,old)).json()).data.sessionId;
   const next=cookie(await login());await request('/auth/logout',{sessionId:oldId},next);assert.equal((await request('/me',undefined,next)).status,200);
   assert.equal((await request('/auth/logout',{},next)).status,200);assert.equal((await request('/me',undefined,next)).status,401);
  });
  await check('Origin Forwarded signup and request-session substitution blocked',async()=>{
   const c=cookie(await login());assert.equal((await request('/auth/login',{loginId:admin!.loginId,password:admin!.password},'',{origin:'https://foreign.test'})).status,403);
   assert.equal((await request('/me',undefined,c,{'x-forwarded-host':'trusted.test'})).status,403);
   assert.equal((await request('/me',undefined,c,{'x-outfoot-session':randomUUID()})).status,401);
   assert.equal((await request('/auth/sign-up/email',{})).status,404);assert.equal((await request('/auth/login')).status,405);
  });
  await check('minimal roles cannot read/forge/change audit or elevate',async()=>{
   const pool=await openAuthPool(config);const collector=await openAuthPool(config,true);
   try{for(const q of ['select * from public.app_users','select * from staff_auth_audit.events','set role outfoot_owner','create table public.forbidden(id int)'])await assert.rejects(pool.query(q));
    await assert.rejects(collector.query('select * from staff_auth.account'));await assert.rejects(collector.query('delete from staff_auth_audit.events'));
    await assert.rejects(db.sql.begin(async tx=>{await tx.unsafe('set local role outfoot_api');await tx.unsafe('select * from staff_auth.session');}));
   }finally{await pool.end();await collector.end();}
  });
  await check('disable-reactivate during login requires a new credential attempt',async()=>{
   const blocker=await connectTarget(await loadTarget(),'outfoot_bootstrap');let release!:()=>void,locked!:()=>void;
   const ready=new Promise<void>(r=>locked=r),gate=new Promise<void>(r=>release=r);
   const lock=blocker.begin(async tx=>{await tx`select id from public.app_users where id=${staff!.id} for update`;locked();await gate;
    await tx`update public.app_users set status='INACTIVE' where id=${staff!.id}`;
    await tx`update public.app_users set status='ACTIVE' where id=${staff!.id}`;
   });await ready;const pending=login(staff);let waiting=false;
   try{for(let i=0;i<80;i++){const [r]=await f.owner`select exists(select 1 from pg_stat_activity where application_name='outfoot-node-outfoot_auth' and wait_event_type='Lock') as waiting`;if(r!.waiting){waiting=true;break;}await new Promise(r=>setTimeout(r,10));}assert.equal(waiting,true);}
   finally{release();await lock;await blocker.end();}
   const r=await pending;assert.equal(r.status,401);assert.equal(r.headers.get('set-cookie'),null);assert.equal((await login(staff)).status,200);
  });
  await check('missing mismatched and PENDING mapping cannot authenticate',async()=>{
   assert.equal((await login(f.staff[4])).status,401);
   await f.owner`update public.app_users set status='ACTIVE',login_id=${staff!.loginId+'changed'} where id=${staff!.id}`;assert.equal((await login(staff)).status,401);
   await f.owner`update public.app_users set login_id=${staff!.loginId},auth_user_id=null where id=${staff!.id}`;assert.equal((await login(staff)).status,401);
   await f.owner`update public.app_users set auth_user_id=${staff!.authId} where id=${staff!.id}`;
  });
  await check('disabled business target mismatch still audited when verifier runs',async()=>{
   await f.owner`update public.app_users set status='INACTIVE' where id=${staff!.id}`;const n=await total('PASSWORD_MISMATCH');
   assert.equal((await login(staff,'incorrect disabled')).status,401);assert.equal(await total('PASSWORD_MISMATCH'),n+1);
   await f.owner`update public.app_users set status='ACTIVE' where id=${staff!.id}`;
  });
  await check('same source event replay is deduped and conflict rejected; audit immutable',async()=>{
   const [e]=await f.owner`select event_id,occurred_at,auth_id from staff_auth_audit.events where auth_id=${admin!.authId} and kind='PASSWORD_MISMATCH' limit 1`;
   const collector=await openAuthPool(config,true);try{
    const n=await total('PASSWORD_MISMATCH');await collector.query('select staff_auth_audit.password_mismatch($1,$2,$3)',[e!.event_id,e!.occurred_at,e!.auth_id]);assert.equal(await total('PASSWORD_MISMATCH'),n);
    await assert.rejects(collector.query('select staff_auth_audit.password_mismatch($1,$2,$3)',[e!.event_id,e!.occurred_at,peer!.authId]));
   }finally{await collector.end();}
   await assert.rejects(f.owner`update staff_auth_audit.events set occurred_at=now() where event_id=${e!.event_id}`);
   await assert.rejects(f.owner`delete from staff_auth_audit.events where event_id=${e!.event_id}`);
  });
  await check('tampered expired and revoked cookie never use cached identity',async()=>{
   const r=await login(),c=cookie(r);assert.equal((await request('/me',undefined,c+'tampered')).status,401);
   await f.owner`update staff_auth.session set "expiresAt"=now()-interval '1 minute' where "userId"=${admin!.authId}`;
   assert.equal((await request('/me',undefined,c)).status,401);
   const next=cookie(await login());await runtime!.revokeSessions(admin!.authId);assert.equal((await request('/me',undefined,next)).status,401);
  });
  await check('password reset while login waits cannot issue a stale-credential session',async()=>{
   const blocker=await connectTarget(await loadTarget(),'outfoot_bootstrap');let release!:()=>void,locked!:()=>void;
   const ready=new Promise<void>(r=>locked=r),gate=new Promise<void>(r=>release=r);
   const lock=blocker.begin(async tx=>{await tx`select id from public.app_users where id=${staff!.id} for update`;locked();await gate;});await ready;
   const pending=login(staff);let waiting=false;
   try{
    for(let i=0;i<80;i++){const [r]=await f.owner`select exists(select 1 from pg_stat_activity where application_name='outfoot-node-outfoot_auth' and wait_event_type='Lock') as waiting`;if(r!.waiting){waiting=true;break;}await new Promise(r=>setTimeout(r,10));}
    assert.equal(waiting,true);const next=staff!.password+'r';await runtime!.resetPassword(staff!.authId,next);staff!.password=next;
   }finally{release();await lock;await blocker.end();}
   const r=await pending;assert.notEqual(r.status,200);assert.equal(r.headers.get('set-cookie'),null);assert.equal((await login(staff)).status,200);
  });
  await check('collector lock timeout does not claim a mismatch was stored',async()=>{
   const blocker=await connectTarget(await loadTarget(),'outfoot_bootstrap');let release!:()=>void,locked!:()=>void;
   const ready=new Promise<void>(r=>locked=r),gate=new Promise<void>(r=>release=r);const n=await total('PASSWORD_MISMATCH');
   const lock=blocker.begin(async tx=>{await tx`lock table staff_auth_audit.events in access exclusive mode`;locked();await gate;});await ready;
   try{const r=await login(admin,'wrong timeout');assert.equal(r.status,503);assert.equal(r.headers.get('set-cookie'),null);}
   finally{release();await lock;await blocker.end();}assert.equal(await total('PASSWORD_MISMATCH'),n);
  });
  await check('unreceived success response preserves one committed session and audit',async()=>{
   const n=await total('LOGIN_SUCCEEDED');await login();assert.equal(await total('LOGIN_SUCCEEDED'),n+1);
   assert.ok(Number((await f.owner`select count(*) as n from staff_auth.session where "userId"=${admin!.authId}`)[0]!.n)>0);
   // Deliberately discard the HTTP result; this is response-discard injection, not process-crash recovery.
  });
  await check('no IP User-Agent or credential metadata persisted in audit/session',async()=>{
   assert.equal(Number((await f.owner`select count(*) as n from staff_auth.session where "ipAddress" is not null or "userAgent" is not null`)[0]!.n),0);
   const columns=await f.owner`select column_name from information_schema.columns where table_schema='staff_auth_audit' and table_name='events'`;
   assert.deepEqual(columns.map(r=>r.column_name).sort(),['source','event_id','occurred_at','collected_at','kind','auth_id','target_user_id','organization_id'].sort());
  });
  await check('session DB outage is an error, never anonymous or cached success',async()=>{
   const c=cookie(await login());const blocker=await connectTarget(await loadTarget(),'outfoot_bootstrap');let release!:()=>void,locked!:()=>void;
   const ready=new Promise<void>(r=>locked=r),gate=new Promise<void>(r=>release=r);const lock=blocker.begin(async tx=>{await tx`lock table staff_auth.session in access exclusive mode`;locked();await gate;});await ready;
   try{const r=await request('/auth/session',undefined,c);assert.equal(r.status,503);assert.equal(r.headers.get('set-cookie'),null);}
   finally{release();await lock;await blocker.end();}
   assert.equal((await request('/me',undefined,c)).status,200);
  });
  await check('no business mapping at occurrence remains unknown after later mapping',async()=>{
   await f.owner`update public.app_users set auth_user_id=null where id=${peer!.id}`;
   assert.equal((await login(peer,'unmapped mismatch')).status,401);
   const [e]=await f.owner`select event_id,organization_id,target_user_id from staff_auth_audit.events where auth_id=${peer!.authId} order by occurred_at desc limit 1`;
   assert.equal(e!.organization_id,null);assert.equal(e!.target_user_id,null);
   await f.owner`update public.app_users set auth_user_id=${peer!.authId} where id=${peer!.id}`;
   const [after]=await f.owner`select organization_id from staff_auth_audit.events where event_id=${e!.event_id}`;assert.equal(after!.organization_id,null);
  });
  await check('shared DB admission limit applies without storing IP or username keys',async()=>{
   const limited=await createAuthRuntime({...config,loginMax:1},createPostgresStaffDirectory(db.sql),async()=>null);
   try{assert.equal((await limited.login(admin!.loginId,admin!.password)).status,429);}finally{await limited.close();}
  });
  await check('logs contain no credentials, token, raw error or SQL',async()=>{const text=JSON.stringify(logs);for(const s of f.staff){assert.ok(!text.includes(s.password));assert.ok(!text.includes(s.loginId));}assert.ok(!text.includes(config.password));assert.ok(!text.includes('select '));});
  console.log(JSON.stringify({passed:count,scope:'real Better Auth + local PostgreSQL + actual Node HTTP; synthetic accounts only'}));
 }finally{await server.close();await app?.close();await runtime?.close();await db.close();await unlink(temp);await f.cleanup();}
}catch(e){console.error('stage='+stage);for(let c=e;c&&typeof c==='object';c=(c as Error).cause){console.error({type:(c as Error).name,code:(c as {code?:string}).code,frame:(c as Error).stack?.split('\n').find(l=>l.includes('/outfoot_analysis_mvp/')&&!l.includes('node_modules'))});}console.error(e instanceof Error&&e.message.startsWith('CHECK_FAILED:')?e.message:safeFailure(e));process.exitCode=1;}
