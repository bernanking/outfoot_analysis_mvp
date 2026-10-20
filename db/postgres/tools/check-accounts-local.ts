import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {writeFile,unlink,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {composeNodeApplication} from '../../../apps/api/src/composition.ts';
import {startNodeServer} from '../../../apps/api/src/server.ts';
import {createApiDatabase,parseDatabaseConfig} from '../../../packages/server-adapters/src/postgres/pool.ts';
import {openAuthPool} from '../../../packages/server-adapters/src/auth/pool.ts';
import {readLocalAuth} from './auth-local.ts';
import {apiConfigPath} from './api-local.ts';
import {localDir,safeFailure,loadTarget,connectTarget} from './target.ts';
import {createAuthFixture} from './auth-fixture.ts';
import {cleanupAccountFixture} from './account-fixture-cleanup.ts';
let count=0;
const check=async(name:string,fn:()=>Promise<void>)=>{try{await fn();count++;console.log('PASS '+name);}catch(cause){throw Error('CHECK_FAILED: '+name,{cause});}};
const unique=()=> 'm03c'+randomBytes(7).toString('hex');
try{
 const f=await createAuthFixture(true),admin=f.staff[0]!;
 const config=await readLocalAuth(),temp=join(localDir,'m03c-check-auth.json');
 let handler:(r:Request)=>Promise<Response>=async()=>new Response(null,{status:503});
 const logs:unknown[]=[];const server=await startNodeServer({port:0,handler:r=>handler(r),log:e=>logs.push(e)});
 config.origin=server.url;config.loginMax=10000;await writeFile(temp,JSON.stringify(config),{mode:0o600,flag:'wx'});
 let pauseInstalled=false;
 let app:Awaited<ReturnType<typeof composeNodeApplication>>|undefined;
 const db=createApiDatabase(parseDatabaseConfig(JSON.parse(await readFile(apiConfigPath,'utf8')),'local'));
 const cookie=(r:Response)=>r.headers.getSetCookie().map(v=>v.split(';')[0]).join('; ');
 const request=(path:string,method='GET',body?:unknown,c='',key?:string)=>fetch(server.url+'/api/v1'+path,{method,signal:AbortSignal.timeout(15000),headers:{origin:server.url,...(body===undefined?{}:{'content-type':'application/json'}),...(c?{cookie:c}:{}),...(key?{'idempotency-key':key}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})});
 const login=(loginId:string,password:string)=>request('/auth/login','POST',{loginId,password});
 let ac='';
 async function call(path:string,method='GET',body?:unknown,key?:string,c=ac){const r=await request(path,method,body,c,key);return {status:r.status,json:await r.json()};}
 const create=async(role='PRACTITIONER',loginId=unique(),key=randomUUID())=>{const r=await call('/admin/users','POST',{loginId,displayName:'M03C 합성 직원',role},key);assert.equal(r.status,201);return r.json.data;};
 const update=async(u:{id:string;version:number},change:Record<string,string>)=>{const r=await call('/admin/users/'+u.id,'PATCH',{version:u.version,...change},randomUUID());assert.equal(r.status,200);return r.json.data.user;};
 try{
  const env:Record<string,string>={APP_ENV:'local',AI_MODE:'disabled',ALLOWED_ORIGINS:server.url,OUTFOOT_DATABASE_CONFIG:apiConfigPath,OUTFOOT_AUTH_CONFIG:temp,OUTFOOT_PHONE_ENCRYPTION_KEY:randomBytes(32).toString('base64'),OUTFOOT_PHONE_LOOKUP_KEY:randomBytes(32).toString('base64')};
  app=await composeNodeApplication(n=>env[n],e=>logs.push(e));handler=app.handler;
  const signed=await login(admin.loginId,admin.password);assert.equal(signed.status,200);ac=cookie(signed);
  await check('current administrator list and trusted recent login',async()=>{
   assert.equal((await call('/admin/users')).status,200);const r=await call('/admin/recent-logins');assert.equal(r.status,200);assert.equal(r.json.data.source,'NODE_LOGIN_AUDIT');assert.ok(r.json.data.users[0].lastLoginAt);
  });
  const name=unique(),key=randomUUID(),body={loginId:' '+name.toUpperCase()+' ',displayName:'M03C 합성 직원',role:'PRACTITIONER'};
  let created:Awaited<ReturnType<typeof create>>;
  await check('create via actual business API then real credential login',async()=>{
   const r=await call('/admin/users','POST',body,key);assert.equal(r.status,201);created=r.json.data;assert.equal(created.user.loginId,name);assert.equal((await login(name,created.temporaryPassword)).status,200);
  });
  await check('same creation key replays without credential or duplicate account/audit',async()=>{
   const r=await call('/admin/users','POST',body,key);assert.equal(r.status,201);assert.equal(r.json.data.user.id,created.user.id);assert.equal(r.json.data.temporaryPassword,null);
   assert.equal(Number((await f.owner`select count(*) from public.audit_logs where entity_id=${created.user.id} and action='USER_CREATED'`)[0]!.count),1);
   assert.equal((await call('/admin/users','POST',{...body,role:'ADMIN'},key)).json.error.code,'REQUEST_KEY_REUSED');
  });
  await check('concurrent duplicate names create at most one account',async()=>{
   const loginId=unique();const rs=await Promise.all([0,1,2].map(()=>call('/admin/users','POST',{loginId,displayName:'M03C concurrent',role:'PRACTITIONER'},randomUUID())));assert.equal(rs.filter(r=>r.status===201).length,1);assert.equal(rs.filter(r=>r.status===409).length,2);
  });
  await check('concurrent same key creates one account and delivers a credential at most once',async()=>{
   const loginId=unique(),k=randomUUID(),b={loginId,displayName:'M03C duplicate request',role:'PRACTITIONER'};
   const rs=await Promise.all([call('/admin/users','POST',b,k),call('/admin/users','POST',b,k)]);assert.ok(rs.every(r=>r.status===201));assert.equal(rs[0].json.data.user.id,rs[1].json.data.user.id);assert.equal(rs.filter(r=>r.json.data.temporaryPassword!==null).length,1);
  });
  await check('missing key, invalid body, self and practitioner management rejected',async()=>{
   assert.equal((await call('/admin/users','POST',body)).status,400);
   assert.equal((await call('/admin/users','POST',{...body,organizationId:f.org},randomUUID())).status,400);
   assert.equal((await call('/admin/users/'+admin.id,'PATCH',{version:1,status:'INACTIVE'},randomUUID())).json.error.code,'SELF_CHANGE_NOT_ALLOWED');
   const c=cookie(await login(name,created.temporaryPassword));assert.equal((await call('/admin/users','GET',undefined,undefined,c)).status,403);assert.equal((await call('/admin/users','GET',undefined,undefined,'')).status,401);
  });
  await check('reset atomically revokes all sessions; replay never resets again',async()=>{
   const old1=cookie(await login(name,created.temporaryPassword)),old2=cookie(await login(name,created.temporaryPassword));const k=randomUUID();
   const r=await call('/admin/users/'+created.user.id+'/password-reset','POST',{version:created.user.version},k);assert.equal(r.status,200);
   assert.equal((await call('/me','GET',undefined,undefined,old1)).status,401);assert.equal((await call('/me','GET',undefined,undefined,old2)).status,401);
   assert.equal((await login(name,created.temporaryPassword)).status,401);assert.equal((await login(name,r.json.data.temporaryPassword)).status,200);
   const replay=await call('/admin/users/'+created.user.id+'/password-reset','POST',{version:created.user.version},k);assert.equal(replay.status,200);assert.equal(replay.json.data.temporaryPassword,null);
   assert.equal((await login(name,r.json.data.temporaryPassword)).status,200);created=r.json.data;
  });
  await check('disable and reactivate require new login, old cookies remain revoked',async()=>{
   const c=cookie(await login(name,created.temporaryPassword));created.user=await update(created.user,{status:'INACTIVE'});
   assert.equal((await call('/me','GET',undefined,undefined,c)).status,401);assert.equal((await login(name,created.temporaryPassword)).status,401);
   created.user=await update(created.user,{status:'ACTIVE'});assert.equal((await call('/me','GET',undefined,undefined,c)).status,401);assert.equal((await login(name,created.temporaryPassword)).status,200);
  });
  await check('demotion rejects management but preserves practitioner session',async()=>{
   const second=await create('ADMIN'),c=cookie(await login(second.user.loginId,second.temporaryPassword));await update(second.user,{role:'PRACTITIONER'});
   assert.equal((await call('/admin/users','GET',undefined,undefined,c)).status,403);assert.equal((await call('/me','GET',undefined,undefined,c)).status,200);assert.equal((await call('/patients/search','POST',{},undefined,c)).status,200);assert.equal((await call('/consultation-assignees','GET',undefined,undefined,c)).status,200);
  });
  async function failAudit(action:string,work:()=>Promise<void>){
   assert.match(action,/^[A-Z_]+$/);assert.match(f.org,/^[a-f0-9-]+$/);
   await f.owner.unsafe(`alter table public.audit_logs add constraint m03c_audit_fault check(not(organization_id='${f.org}'::uuid and action='${action}')) not valid`);
   try{await work();}finally{await f.owner.unsafe('alter table public.audit_logs drop constraint m03c_audit_fault');}
  }
  await check('creation audit failure leaves owned PENDING; resume settles original request',async()=>{
   const loginId=unique(),k=randomUUID(),b={loginId,displayName:'M03C interrupted',role:'PRACTITIONER'};
   await failAudit('USER_CREATED',async()=>assert.equal((await call('/admin/users','POST',b,k)).status,502));
   const [pending]=await f.owner`select id,auth_user_id,status from public.app_users where organization_id=${f.org} and login_id=${loginId}`;
   assert.equal(pending!.status,'PENDING');assert.equal((await f.owner`select id from staff_auth."user" where id=${pending!.auth_user_id}`).length,0);
   const r=await call('/admin/users/'+pending!.id+'/provisioning','POST',undefined,randomUUID());assert.equal(r.status,200);assert.equal((await login(loginId,r.json.data.temporaryPassword)).status,200);
   const replay=await call('/admin/users','POST',b,k);assert.equal(replay.status,201);assert.equal(replay.json.data.temporaryPassword,null);
  });
  await check('failure before credential INSERT permits cancellation without touching other Auth users',async()=>{
   const loginId=unique(),k=randomUUID();
   await f.owner.unsafe(`alter table staff_auth."user" add constraint m03c_user_fault check(username<>'${loginId}') not valid`);
   try{assert.equal((await call('/admin/users','POST',{loginId,displayName:'M03C cancel',role:'PRACTITIONER'},k)).status,502);}finally{await f.owner.unsafe('alter table staff_auth."user" drop constraint m03c_user_fault');}
   const [pending]=await f.owner`select id from public.app_users where organization_id=${f.org} and login_id=${loginId}`;
   const cancelKey=randomUUID();const path='/admin/users/'+pending!.id+'/provisioning';assert.equal((await call(path,'DELETE',undefined,cancelKey)).status,200);assert.equal((await call(path,'DELETE',undefined,cancelKey)).status,200);
   assert.equal((await f.owner`select id from public.app_users where id=${pending!.id}`).length,0);
  });
  await check('preexisting unowned Auth identity is never adopted reset or deleted',async()=>{
   const loginId=unique(),k=randomUUID();
   await failAudit('USER_CREATED',async()=>{await call('/admin/users','POST',{loginId,displayName:'M03C ownership',role:'PRACTITIONER'},k);});
   const [pending]=await f.owner`select id,auth_user_id from public.app_users where login_id=${loginId}`;
   // Fault injection: an unowned identity occupies the reserved UUID; no credential is read/copied.
   await f.owner`insert into staff_auth."user"(id,name,email,"emailVerified",username) values(${pending!.auth_user_id},'M03C injected',${loginId+'@staff.outfoot.test'},true,${loginId})`;
   for(const method of ['POST','DELETE'])assert.equal((await call('/admin/users/'+pending!.id+'/provisioning',method,undefined,randomUUID())).json.error.code,'AUTH_ACCOUNT_CONFLICT');
   assert.equal((await f.owner`select id from staff_auth."user" where id=${pending!.auth_user_id}`).length,1);
  });
  await check('backend interruption after Auth insert rolls back mapping and audit; same key recovers',async()=>{
   const loginId=unique(),k=randomUUID(),b={loginId,displayName:'M03C interrupted backend',role:'PRACTITIONER'};
   const blocker=await connectTarget(await loadTarget(),'outfoot_bootstrap');let release!:()=>void,ready!:()=>void;
   const gate=new Promise<void>(r=>release=r),locked=new Promise<void>(r=>ready=r);
   await f.owner.unsafe(`create function public.m03c_interrupt() returns trigger language plpgsql set search_path=pg_catalog as $$begin if new.organization_id='${f.org}'::uuid and new.action='USER_CREATED' then perform pg_advisory_xact_lock(17003,34);end if;return new;end$$;create trigger m03c_interrupt before insert on public.audit_logs for each row execute function public.m03c_interrupt()`);
   const lock=blocker.begin(async tx=>{await tx`select pg_advisory_xact_lock(17003,34)`;ready();await gate;});await locked;
   const pending=call('/admin/users','POST',b,k);
   try{
    let pid:number|undefined;for(let i=0;i<80;i++){
     const [r]=await f.owner`select a.pid from pg_stat_activity a join pg_locks l on l.pid=a.pid where a.application_name='outfoot-node-api' and l.locktype='advisory' and l.classid=17003 and l.objid=34 and not l.granted`;
     if(r){pid=r.pid;break;}await new Promise(r=>setTimeout(r,10));
    }assert.ok(pid);await f.owner`select pg_terminate_backend(${pid})`;assert.equal((await pending).status,502);
   }finally{release();await lock;await blocker.end();await f.owner.unsafe('drop trigger m03c_interrupt on public.audit_logs;drop function public.m03c_interrupt()');}
   const [u]=await f.owner`select id,auth_user_id,status from public.app_users where organization_id=${f.org} and login_id=${loginId}`;
   assert.equal(u!.status,'PENDING');assert.equal((await f.owner`select id from staff_auth."user" where id=${u!.auth_user_id}`).length,0);
   assert.equal((await f.owner`select id from public.audit_logs where entity_id=${u!.id}`).length,0);
   const r=await call('/admin/users','POST',b,k);assert.equal(r.status,201);assert.equal((await login(loginId,r.json.data.temporaryPassword)).status,200);
  });
  await check('reset audit failure rolls back password version and all session deletions',async()=>{
   const c=cookie(await login(name,created.temporaryPassword));const k=randomUUID(),b={version:created.user.version};
   await failAudit('USER_PASSWORD_RESET',async()=>assert.equal((await call('/admin/users/'+created.user.id+'/password-reset','POST',b,k)).status,502));
   assert.equal((await call('/me','GET',undefined,undefined,c)).status,200);assert.equal((await login(name,created.temporaryPassword)).status,200);
   assert.equal((await f.owner`select version from public.app_users where id=${created.user.id}`)[0]!.version,created.user.version);
   const r=await call('/admin/users/'+created.user.id+'/password-reset','POST',b,k);assert.equal(r.status,200);created=r.json.data;
  });
  await check('status audit failure rolls back business state ban and session invalidation',async()=>{
   const c=cookie(await login(name,created.temporaryPassword));await failAudit('USER_DEACTIVATED',async()=>assert.equal((await call('/admin/users/'+created.user.id,'PATCH',{version:created.user.version,status:'INACTIVE'},randomUUID())).status,502));
   assert.equal((await call('/me','GET',undefined,undefined,c)).status,200);assert.equal((await login(name,created.temporaryPassword)).status,200);
  });
  await check('concurrent resets enforce version and preserve exactly one successful credential',async()=>{
   const rs=await Promise.all([0,1].map(()=>call('/admin/users/'+created.user.id+'/password-reset','POST',{version:created.user.version},randomUUID())));
   assert.equal(rs.filter(r=>r.status===200).length,1);assert.equal(rs.filter(r=>r.json.error?.code==='VERSION_CONFLICT').length,1);created=rs.find(r=>r.status===200)!.json.data;assert.equal((await login(name,created.temporaryPassword)).status,200);
  });
  await check('concurrent disable and reactivation serialize without reviving an old session',async()=>{
   const c=cookie(await login(name,created.temporaryPassword));const rs=await Promise.all([call('/admin/users/'+created.user.id,'PATCH',{version:created.user.version,status:'INACTIVE'},randomUUID()),call('/admin/users/'+created.user.id,'PATCH',{version:created.user.version,status:'ACTIVE'},randomUUID())]);
   assert.ok(rs.every(r=>r.status===200||r.status===409));const row=(await call('/admin/users')).json.data.users.find((u:{id:string})=>u.id===created.user.id);created.user=row.status==='ACTIVE'?row:await update(row,{status:'ACTIVE'});assert.equal((await call('/me','GET',undefined,undefined,c)).status,401);
  });
  await check('login verified before administrator reset cannot issue a late session',async()=>{
   const blocker=await connectTarget(await loadTarget(),'outfoot_bootstrap');let release!:()=>void,ready!:()=>void;const gate=new Promise<void>(r=>release=r),locked=new Promise<void>(r=>ready=r);
   const [u]=await f.owner`select auth_user_id from public.app_users where id=${created.user.id}`;assert.match(u!.auth_user_id,/^[a-f0-9-]+$/);
   await f.owner.unsafe(`create function staff_auth.m03c_pause() returns trigger language plpgsql set search_path=pg_catalog as $$begin if new."userId"='${u!.auth_user_id}'::uuid then perform pg_advisory_xact_lock(17003,33);end if;return new;end$$;create trigger m03c_pause before insert on staff_auth.session for each row execute function staff_auth.m03c_pause()`);
   pauseInstalled=true;
   const lock=blocker.begin(async tx=>{await tx`select pg_advisory_xact_lock(17003,33)`;ready();await gate;});await locked;
   const pending=login(name,created.temporaryPassword);let waiting=false;
   try{
    for(let i=0;i<80;i++){waiting=Boolean((await f.owner`select exists(select 1 from pg_stat_activity where application_name='outfoot-node-outfoot_auth' and wait_event='advisory') as waiting`)[0]!.waiting);if(waiting)break;await new Promise(r=>setTimeout(r,10));}assert.ok(waiting);
    const r=await call('/admin/users/'+created.user.id+'/password-reset','POST',{version:created.user.version},randomUUID());assert.equal(r.status,200);created=r.json.data;
   }finally{release();await lock;await blocker.end();}
   try{const r=await pending;assert.notEqual(r.status,200);assert.equal(r.headers.get('set-cookie'),null);}finally{await f.owner.unsafe('drop trigger m03c_pause on staff_auth.session;drop function staff_auth.m03c_pause()');pauseInstalled=false;}
   assert.equal((await login(name,created.temporaryPassword)).status,200);
  });
  await check('concurrent administrators cannot demote one another to zero active administrators',async()=>{
   const second=await create('ADMIN'),c=cookie(await login(second.user.loginId,second.temporaryPassword));
   const [current]=await f.owner`select version from public.app_users where id=${admin.id}`;
   const rs=await Promise.all([call('/admin/users/'+second.user.id,'PATCH',{version:second.user.version,role:'PRACTITIONER'},randomUUID()),call('/admin/users/'+admin.id,'PATCH',{version:current!.version,role:'PRACTITIONER'},randomUUID(),c)]);
   assert.equal(rs.filter(r=>r.status===200).length,1);assert.equal(rs.filter(r=>r.status===403).length,1);
   // Restore through the surviving administrator's business API, not direct SQL.
   if((await call('/admin/users')).status===403){const v=(await call('/admin/users','GET',undefined,undefined,c)).json.data.users.find((u:{id:string})=>u.id===admin.id);assert.equal((await call('/admin/users/'+admin.id,'PATCH',{version:v.version,role:'ADMIN'},randomUUID(),c)).status,200);}
  });
  await check('cross-organization target and audit access denied; unknown affiliation never backfilled',async()=>{
   const foreign=await create('ADMIN');
   await f.owner`update public.app_users set organization_id=${f.otherOrg} where id=${foreign.user.id}`;
   const fc=cookie(await login(foreign.user.loginId,foreign.temporaryPassword));assert.ok(fc);
   assert.equal((await call('/admin/users/'+foreign.user.id,'PATCH',{version:foreign.user.version,status:'INACTIVE'},randomUUID())).status,404);
   const r=await call('/admin/records/audit/search','POST',{},undefined,fc);assert.equal(r.status,200);assert.ok(r.json.data.records.every((e:{entityId:string})=>e.entityId===foreign.user.id));
   // Put this fixture back for scoped cleanup. Historical event affiliation remains otherOrg.
   await f.owner`update public.app_users set organization_id=${f.org} where id=${foreign.user.id}`;
   const ev=await f.owner`select organization_id from staff_auth_audit.events where target_user_id=${foreign.user.id} and kind='LOGIN_SUCCEEDED'`;assert.equal(ev[0]!.organization_id,f.otherOrg);
  });
  await check('real password mismatch reaches admin DTO, never a verified actor',async()=>{
   assert.equal((await login(name,'wrong synthetic credential')).status,401);
   const r=await call('/admin/records/audit/search','POST',{action:'LOGIN_FAILED'});assert.equal(r.status,200);assert.equal(r.json.data.authenticationCoverage,'PASSWORD_FAILURES');
   const e=r.json.data.records.find((v:{entityId:string})=>v.entityId===created.user.id);assert.ok(e);assert.equal(e.actorType,'UNVERIFIED');assert.equal(e.actorId,null);assert.equal(e.source,'NODE_BETTER_AUTH');
   assert.ok(!JSON.stringify(r.json).includes('passwordHash'));assert.ok(!JSON.stringify(r.json).includes('@staff'));
  });
  await check('unmapped real mismatch is not retroactively assigned to the administrator organization',async()=>{
   const [row]=await f.owner`select auth_user_id from public.app_users where id=${created.user.id}`;
   await f.owner`update public.app_users set auth_user_id=null where id=${created.user.id}`;
   try{assert.equal((await login(name,'wrong unmapped password')).status,401);}finally{await f.owner`update public.app_users set auth_user_id=${row!.auth_user_id} where id=${created.user.id}`;}
   const [e]=await f.owner`select event_id,organization_id,target_user_id from staff_auth_audit.events where auth_id=${row!.auth_user_id} and organization_id is null order by collected_at desc limit 1`;
   assert.ok(e);assert.equal(e!.target_user_id,null);
   const result=await call('/admin/records/audit/search','POST',{action:'LOGIN_FAILED',limit:50});assert.ok(!result.json.data.records.some((r:{id:string})=>r.id===e!.event_id));
  });
  await check('success-only recent login ignores failed login and session reads',async()=>{
   const first=await call('/admin/recent-logins');await login(name,'wrong another');await call('/auth/session');const next=await call('/admin/recent-logins');assert.deepEqual(next.json,first.json);
  });
  await check('source-aware cursor pages every event once',async()=>{
   let cursor=null;const seen=new Set();for(let i=0;i<100;i++){const r=await call('/admin/records/audit/search','POST',{limit:2,cursor});assert.equal(r.status,200);for(const row of r.json.data.records){const key=row.source+row.id;assert.ok(!seen.has(key));seen.add(key);}cursor=r.json.data.nextCursor;if(!cursor)break;}assert.ok(seen.size>10);
  });
  await check('synthetic same timestamp and UUID across sources do not collide in pagination',async()=>{
   const [u]=await f.owner`select auth_user_id from public.app_users where id=${created.user.id}`;const eid=randomUUID(),at=new Date('2026-10-17T00:00:00.000Z'),collector=await openAuthPool(config,true);
   try{await collector.query('select staff_auth_audit.password_mismatch($1,$2,$3)',[eid,at,u!.auth_user_id]);await collector.query('select staff_auth_audit.password_mismatch($1,$2,$3)',[eid,at,u!.auth_user_id]);}finally{await collector.end();}
   await f.owner`insert into public.audit_logs(id,organization_id,actor_user_id,action,entity_type,entity_id,metadata,occurred_at) values(${eid},${f.org},${admin.id},'USER_PASSWORD_RESET','APP_USER',${created.user.id},'{}',${at})`;
   let cursor=null;const sources=[];for(let i=0;i<100;i++){const r=await call('/admin/records/audit/search','POST',{entityId:created.user.id,limit:1,cursor});assert.equal(r.status,200);for(const row of r.json.data.records)if(row.id===eid)sources.push(row.source);cursor=r.json.data.nextCursor;if(!cursor)break;}assert.deepEqual(sources.sort(),['BUSINESS','NODE_BETTER_AUTH']);
  });
  await check('API cannot read hashes/sessions or forge authentication events',async()=>{
   for(const sql of ['select * from staff_auth.account','select * from staff_auth.session','select * from staff_auth_audit.events','select staff_auth_audit.password_mismatch(gen_random_uuid(),now(),gen_random_uuid())','set local role outfoot_owner'])await assert.rejects(db.sql.begin(async tx=>{await tx.unsafe('set local role outfoot_api');await tx.unsafe(sql);}));
   const ap=await openAuthPool(config);try{await assert.rejects(ap.query('select * from public.app_users'));await assert.rejects(ap.query('select staff_auth.require_admin($1,$2)',[admin.id,f.org]));}finally{await ap.end();}
  });
  await check('current inactive administrator or institution is denied at SQL and HTTP boundaries',async()=>{
   const u=await create('ADMIN'),c=cookie(await login(u.user.loginId,u.temporaryPassword));await update(u.user,{status:'INACTIVE'});
   assert.equal((await call('/admin/users','GET',undefined,undefined,c)).status,401);
   await assert.rejects(db.sql.begin(async tx=>{await tx.unsafe('set local role outfoot_api');await tx`select staff_auth.require_admin(${u.user.id}::uuid,${f.org}::uuid)`;}));
   await f.owner`update public.organizations set status='INACTIVE' where id=${f.org}`;
   try{
    assert.equal((await call('/admin/users')).status,403);
    await assert.rejects(db.sql.begin(async tx=>{await tx.unsafe('set local role outfoot_api');await tx`select staff_auth.require_admin(${admin.id}::uuid,${f.org}::uuid)`;}));
   }finally{await f.owner`update public.organizations set status='ACTIVE' where id=${f.org}`;}
  });
  await check('management definer ownership search_path PUBLIC and RLS remain restricted',async()=>{
   const rows=await f.owner`select p.proname,p.prosecdef,p.proconfig,r.rolname as owner,exists(select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where a.grantee=0 and a.privilege_type='EXECUTE') as public_execute from pg_proc p join pg_namespace n on n.oid=p.pronamespace join pg_roles r on r.oid=p.proowner where (n.nspname='staff_auth' and p.proname in('require_admin','claim_account_request','reserve_account_request','finish_account_request','manage_account')) or (n.nspname='staff_auth_audit' and p.proname='admin_records')`;
   assert.equal(rows.length,6);assert.ok(rows.every(r=>r.prosecdef&&r.owner==='outfoot_owner'&&r.proconfig.includes('search_path=pg_catalog')&&!r.public_execute));
   const tables=await f.owner`select relrowsecurity from pg_class where oid in('staff_auth.account_requests'::regclass,'staff_auth.account_ownership'::regclass)`;assert.ok(tables.every(r=>r.relrowsecurity));
  });
  await check('request and authentication histories are immutable and contain no credentials',async()=>{
   await assert.rejects(f.owner`update staff_auth.account_requests set result='{}' where organization_id=${f.org} and result is not null`);
   await assert.rejects(f.owner`delete from staff_auth_audit.events where organization_id=${f.org}`);
   const rows=await f.owner`select result from staff_auth.account_requests where organization_id=${f.org}`;assert.ok(!JSON.stringify(rows).includes(created.temporaryPassword));assert.ok(!JSON.stringify(logs).includes(admin.password));assert.ok(!JSON.stringify(logs).includes(created.temporaryPassword));
  });
  console.log(JSON.stringify({passed:count,scope:'actual local Better Auth/PostgreSQL/Node account API; synthetic accounts'}));
 }finally{
  handler=async()=>new Response(null,{status:503});await server.close();await app?.close();await db.close();await unlink(temp);
  if(pauseInstalled)await f.owner.unsafe('drop trigger m03c_pause on staff_auth.session;drop function staff_auth.m03c_pause()');
  await cleanupAccountFixture(f);await f.owner`delete from staff_auth.login_admission`;await f.cleanup();
 }
}catch(e){let c=e;const safe=[];for(let i=0;i<4&&c instanceof Error;i++,c=c.cause){safe.push(c.message.startsWith('CHECK_FAILED:')?c.message:c.name==='AssertionError'?c.message.slice(0,120):safeFailure(c));}console.error(safe.join('\n'));process.exitCode=1;}
