import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {fork} from 'node:child_process';
import {migrationManifestSchema,validateMigrationMapping} from '../../../packages/contracts/src/authArchive.ts';
import {writeFile,unlink} from 'node:fs/promises';
import {join} from 'node:path';
import {composeNodeApplication} from '../../../apps/api/src/composition.ts';
import {startNodeServer} from '../../../apps/api/src/server.ts';
import {createAuthFixture} from './auth-fixture.ts';
import {createArchiveFixture} from './archive-fixture.ts';
import {readLocalAuth} from './auth-local.ts';
import {apiConfigPath} from './api-local.ts';
import {connectTarget,loadTarget,localDir,safeFailure} from './target.ts';
let count=0,stage='setup';
const check=async(name:string,fn:()=>Promise<void>)=>{stage=name;await fn();count++;console.log('PASS '+name);};
try{
 const f=await createAuthFixture(),a=await createArchiveFixture(f),admin=f.staff[0]!;
 const logs:unknown[]=[],config=await readLocalAuth(),temp=join(localDir,'m03d-auth-check.json');
 let handler:(r:Request)=>Promise<Response>=async()=>new Response(null,{status:503});
 const server=await startNodeServer({port:0,handler:r=>handler(r),log:e=>logs.push(e)});
 let app:Awaited<ReturnType<typeof composeNodeApplication>>|undefined;
 const request=(path:string,method='GET',body?:unknown,c='')=>fetch(server.url+'/api/v1'+path,{method,headers:{origin:server.url,...(body===undefined?{}:{'content-type':'application/json'}),...(c?{cookie:c}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})});
 const login=async(s:typeof admin,password=s.password)=>{const r=await request('/auth/login','POST',{loginId:s.loginId,password});return {status:r.status,cookie:r.headers.getSetCookie().map(v=>v.split(';')[0]).join('; ')};};
 let ac='';
 const audit=async(body:unknown={},cookie=ac)=>{const r=await request('/admin/records/audit/search','POST',body,cookie);return {status:r.status,json:await r.json()};};
 const rows=async()=>Number((await f.owner`select count(*) from staff_auth_audit.archive_events where fixture_id=${a.fixtureId}`)[0]!.count);
 try{
  config.origin=server.url;config.loginMax=1000;await writeFile(temp,JSON.stringify(config),{flag:'wx',mode:0o600});
  const env:Record<string,string>={APP_ENV:'local',AI_MODE:'disabled',ALLOWED_ORIGINS:server.url,OUTFOOT_DATABASE_CONFIG:apiConfigPath,OUTFOOT_AUTH_CONFIG:temp};
  app=await composeNodeApplication(k=>env[k],e=>logs.push(e));handler=app.handler;
  ac=(await login(admin)).cookie;assert.ok(ac);assert.equal((await login(admin,'wrong synthetic password')).status,401);
  const beforeLogins=await (await request('/admin/recent-logins','GET',undefined,ac)).json();
  const beforeState=await f.owner`select id,"authVersion" from staff_auth."user" where id=${admin.authId}`;
  const sessionsBefore=await f.owner`select id from staff_auth.session where "userId"=${admin.authId} order by id`;
  await check('unapproved input and unowned copied fixture cannot import',async()=>{
   await assert.rejects(a.execute(a.first,true));await assert.rejects(a.approve(structuredClone(a.first)));assert.equal(await rows(),0);
  });
  await a.approve(a.first);
  await check('dry-run validates without events or completed ledger',async()=>{assert.equal((await a.execute(a.first)).state,'VALIDATED');assert.equal(await rows(),0);assert.equal((await a.status(a.first)).state,'ABSENT');});
  await check('explicit apply persists normalized event and completed immutable ledger',async()=>{assert.equal((await a.execute(a.first,true)).inserted,1);assert.equal(await rows(),1);assert.equal((await a.status(a.first)).state,'COMPLETED');});
  await check('lost response: read ledger then replay same input without new event',async()=>{assert.equal((await a.status(a.first)).state,'COMPLETED');assert.equal((await a.execute(a.first,true)).replayed,true);assert.equal(await rows(),1);});
  await check('new batch same original event is deduplicated',async()=>{await a.approve(a.duplicate);assert.equal((await a.execute(a.duplicate,true)).duplicates,1);assert.equal(await rows(),1);});
  await check('same event identity changed content conflicts, preserving prior record',async()=>{await a.approve(a.conflict);await assert.rejects(a.execute(a.conflict,true));assert.equal((await a.status(a.conflict)).state,'ABSENT');assert.equal(await rows(),1);});
  await check('approved batch cannot be changed after approval or completion',async()=>{await assert.rejects(a.execute({...a.first,events:[{...a.first.events[0]!,occurredAt:'2025-02-01T00:00:00Z'}]},true));assert.equal(await rows(),1);});
  await check('same original UUID in different instances and streams remains separate',async()=>{for(const b of [a.otherInstance,a.success]){await a.approve(b);assert.equal((await a.execute(b,true)).inserted,1);}assert.equal(await rows(),3);});
  await check('unknown affiliation, foreign affiliation and unknown kinds preserved',async()=>{for(const b of [a.unknown,a.foreign,a.unrecognized]){await a.approve(b);await a.execute(b,true);}assert.equal(await rows(),6);});
  await check('concurrent identical batches and distinct events stay consistent',async()=>{await a.approve(a.many);const rs=await Promise.all([a.execute(a.many,true),a.execute(a.many,true)]);assert.equal(rs.filter(r=>r.replayed).length,1);assert.equal(await rows(),61);});
  await check('event storage failure rolls back entire batch and ledger',async()=>{
   await a.approve(a.interrupted);await f.owner.unsafe(`alter table staff_auth_audit.archive_events add constraint m03d_event_fault check(batch_id<>'${a.interrupted.batchId}'::uuid) not valid`);
   try{await assert.rejects(a.execute(a.interrupted,true));assert.equal((await a.status(a.interrupted)).state,'ABSENT');assert.equal(await rows(),61);}finally{await f.owner.unsafe('alter table staff_auth_audit.archive_events drop constraint m03d_event_fault');}
  });
  await check('ledger failure also rolls back already inserted event',async()=>{
   await f.owner.unsafe(`alter table staff_auth_audit.archive_batches add constraint m03d_batch_fault check(batch_id<>'${a.interrupted.batchId}'::uuid) not valid`);
   try{await assert.rejects(a.execute(a.interrupted,true));assert.equal(await rows(),61);assert.equal((await a.status(a.interrupted)).state,'ABSENT');}finally{await f.owner.unsafe('alter table staff_auth_audit.archive_batches drop constraint m03d_batch_fault');}
  });
  await check('backend interruption between event and ledger: no partial data, explicit resume',async()=>{
   const blocker=await connectTarget(await loadTarget(),'outfoot_bootstrap');let release!:()=>void,ready!:()=>void;
   const gate=new Promise<void>(r=>release=r),locked=new Promise<void>(r=>ready=r);
   await f.owner.unsafe(`create function staff_auth_audit.m03d_pause() returns trigger language plpgsql set search_path=pg_catalog as $$begin if new.batch_id='${a.interrupted.batchId}'::uuid then perform pg_advisory_xact_lock(17003,45);end if;return new;end$$;create trigger m03d_pause before insert on staff_auth_audit.archive_batches for each row execute function staff_auth_audit.m03d_pause()`);
   const lock=blocker.begin(async tx=>{await tx`select pg_advisory_xact_lock(17003,45)`;ready();await gate;});await locked;
   const pending=a.execute(a.interrupted,true).then(()=>false,()=>true);
   try{let pid:number|undefined;for(let i=0;i<100;i++){const [r]=await f.owner`select pid from pg_stat_activity where application_name='outfoot-m03d-import' and wait_event='advisory'`;if(r){pid=r.pid;break;}await new Promise(r=>setTimeout(r,15));}assert.ok(pid);await f.owner`select pg_terminate_backend(${pid})`;assert.equal(await pending,true);}
   finally{release();await lock;await blocker.end();await f.owner.unsafe('drop trigger m03d_pause on staff_auth_audit.archive_batches;drop function staff_auth_audit.m03d_pause()');}
   assert.equal((await a.status(a.interrupted)).state,'ABSENT');assert.equal(await rows(),61);assert.equal((await a.execute(a.interrupted,true)).inserted,1);
  });
  await check('limited importer has no table writes, Auth reads or role escalation',async()=>{
   for(const q of ['select * from staff_auth.session','select * from staff_auth_audit.events','select * from staff_auth_audit.archive_events','delete from staff_auth_audit.archive_batches','insert into staff_auth_audit.archive_approvals(batch_id,fixture_id,payload_hash) values(gen_random_uuid(),gen_random_uuid(),decode(repeat(\'00\',32),\'hex\'))','set role outfoot_owner','set role outfoot_api','create table public.m03d_illegal(id int)'])await assert.rejects(a.run(async tx=>tx.unsafe(q)));
  });
  await check('API/Auth/collector/PUBLIC cannot import or access archived tables',async()=>{
   for(const r of ['outfoot_api','outfoot_auth','outfoot_auth_collector']){
    const [p]=await f.owner`select has_function_privilege(${r},'staff_auth_audit.import_archive(jsonb,boolean)','execute') as e,has_table_privilege(${r},'staff_auth_audit.archive_events','insert,update,delete,select') as t`;assert.equal(p!.e,false);assert.equal(p!.t,false);
    await assert.rejects(f.owner.begin(async tx=>{await tx.unsafe('set local role '+r);return tx`select staff_auth_audit.import_archive(${tx.json(a.first)},true)`;}));
   }
   const [p]=await f.owner`select count(*)::int n from pg_proc p join pg_namespace n on n.oid=p.pronamespace cross join lateral aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where n.nspname='staff_auth_audit' and p.proname in ('import_archive','archive_status') and a.grantee=0`;assert.equal(p!.n,0);
  });
  await check('archive tables RLS and definer ownership/search path use least privilege',async()=>{
   const roles=await f.owner`select rolsuper,rolbypassrls,rolcreaterole,rolcreatedb,rolcanlogin from pg_roles where rolname='outfoot_archive_importer'`;assert.equal(roles.length,1);assert.ok(Object.values(roles[0]!).every(v=>v===false));
   const tables=await f.owner`select relrowsecurity from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='staff_auth_audit' and c.relname in ('archive_events','archive_batches','archive_approvals')`;assert.equal(tables.length,3);assert.ok(tables.every(r=>r.relrowsecurity));
   const funcs=await f.owner`select p.prosecdef,p.proconfig,pg_get_userbyid(p.proowner) as owner from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='staff_auth_audit' and p.proname in ('import_archive','archive_status','admin_rows')`;assert.equal(funcs.length,3);assert.ok(funcs.every(r=>r.prosecdef&&r.owner==='outfoot_owner'&&r.proconfig.includes('search_path=pg_catalog')));
  });
  await check('events original time attribution source and completed ledger immutable',async()=>{
   for(const table of ['archive_events','archive_batches','archive_approvals']){await assert.rejects(f.owner.unsafe(`delete from staff_auth_audit.${table} where fixture_id=$1`,[a.fixtureId]));await assert.rejects(f.owner.unsafe(`update staff_auth_audit.${table} set fixture_id=fixture_id where fixture_id=$1`,[a.fixtureId]));}
  });
  await check('real admin HTTP distinguishes native and imported synthetic history',async()=>{
   const r=await audit({limit:50});assert.equal(r.status,200);const records=r.json.data.records;assert.ok(records.some((e:{source:string})=>e.source==='NODE_BETTER_AUTH'));const e=records.find((e:{source:string})=>e.source==='AUTH_ARCHIVE');assert.ok(e.archive);assert.equal(e.archive.dataOrigin,'SYNTHETIC');assert.equal(e.actorId,null);assert.equal(e.actorType,'UNVERIFIED');assert.equal(e.entityId,admin.id);
  });
  await check('source-qualified paging includes identical original IDs, no duplicates or omissions',async()=>{
   let cursor=null;const ids=new Set<string>();let historical=0;
   do{const r=await audit({limit:7,cursor});assert.equal(r.status,200);for(const e of r.json.data.records){const key=e.source+':'+e.id;assert.ok(!ids.has(key));ids.add(key);if(e.source==='AUTH_ARCHIVE')historical++;}cursor=r.json.data.nextCursor;}while(cursor);
   assert.equal(historical,60);
  });
  await check('foreign admin sees only original institution attribution and not unknown records',async()=>{
   const foreign=f.staff[3]!;await f.owner`update public.app_users set role='ADMIN' where id=${foreign.id}`;
   const fc=(await login(foreign)).cookie;const r=await audit({limit:50},fc);assert.equal(r.status,200);const old=r.json.data.records.filter((e:{source:string})=>e.source==='AUTH_ARCHIVE');assert.equal(old.length,1);assert.equal(old[0].archive.originalEventId,a.foreign.events[0]!.eventId);assert.equal(old[0].entityId,admin.id);
  });
  await check('filters and unknown event safe projection without raw payload',async()=>{const r=await audit({action:'UNKNOWN'});assert.equal(r.status,200);assert.equal(r.json.data.records.length,1);assert.deepEqual(r.json.data.records[0].summary,[]);assert.equal(r.json.data.records[0].result,'UNKNOWN');assert.equal((await audit({limit:101})).status,400);});
  await check('later mapping never backfills unknown original affiliation',async()=>{const [r]=await f.owner`select organization_id,target_user_id from staff_auth_audit.archive_events where fixture_id=${a.fixtureId} and original_event_id=${a.unknown.events[0]!.eventId}`;assert.equal(r!.organization_id,null);assert.equal(r!.target_user_id,null);assert.equal((await audit({entityId:admin.id})).status,200);});
  await check('anonymous/practitioner/current demotion denied; permitted me remains',async()=>{assert.equal((await audit({},'')).status,401);const pc=(await login(f.staff[1]!)).cookie;assert.equal((await audit({},pc)).status,403);await f.owner`update public.app_users set role='PRACTITIONER' where id=${admin.id}`;try{assert.equal((await audit()).status,403);assert.equal((await request('/me','GET',undefined,ac)).status,200);}finally{await f.owner`update public.app_users set role='ADMIN' where id=${admin.id}`;}});
  await check('inactive institution denies current admin session',async()=>{await f.owner`update public.organizations set status='INACTIVE' where id=${f.org}`;try{assert.equal((await audit()).status,403);}finally{await f.owner`update public.organizations set status='ACTIVE' where id=${f.org}`;}});
  await check('archive did not mutate native successful login clock, sessions or authVersion',async()=>{
   // The administrator has not logged in again since the baseline observation.
   const now=await (await request('/admin/recent-logins','GET',undefined,ac)).json();assert.equal(now.data.users.find((u:{id:string})=>u.id===admin.id).lastLoginAt,beforeLogins.data.users.find((u:{id:string})=>u.id===admin.id).lastLoginAt);
   assert.deepEqual(await f.owner`select id,"authVersion" from staff_auth."user" where id=${admin.authId}`,beforeState);assert.deepEqual(await f.owner`select id from staff_auth.session where "userId"=${admin.authId} order by id`,sessionsBefore);
  });
  await check('DTO and logs exclude raw credentials and prohibited metadata',async()=>{const r=await audit();const output=JSON.stringify({logs,body:r.json});for(const value of [admin.password,admin.loginId,config.password,config.secret])if(value)assert.ok(!output.includes(value));for(const key of ['passwordHash','targetAuthId','ipAddress','userAgent','payload'])assert.ok(!JSON.stringify(r.json).includes('"'+key+'"'));});
  await check('different concurrent batches serialize shared event identity',async()=>{
   await a.approve(a.racing);await a.approve(a.racingDuplicate);const rs=await Promise.all([a.execute(a.racing,true),a.execute(a.racingDuplicate,true)]);assert.equal(rs.reduce((n,r)=>n+r.inserted,0),1);assert.equal(rs.reduce((n,r)=>n+r.duplicates,0),1);
  });
  await check('fresh importer processes replay completed batch after discarded response',async()=>{
   // The parent retains only its own immutable generated payload and temporary credential.
   const launch=()=>{const child=fork(new URL('./archive-child.ts',import.meta.url),[],{stdio:['ignore','ignore','ignore','ipc']});const done=new Promise<number|null>(r=>child.once('exit',r));let result:unknown;child.on('message',r=>{result=r;});child.send({...a.childCredential(),batch:a.unrecognized});return{child,done,result:()=>result};};
   // Use an already completed owned batch to verify independent-process replay first.
   const first=launch();assert.equal(await first.done,0);assert.equal((first.result() as {ok:boolean}).ok,true);
   // A new child receiving the same input cannot duplicate a completed batch even if its reply is lost.
   const second=launch();await second.done;const third=launch();assert.equal(await third.done,0);assert.equal((third.result() as {result:{replayed:boolean}}).result.replayed,true);
  });
  await check('synthetic mapping against owned DB identities preserves business identity and rejects mismatches',async()=>{
   const [u]=await f.owner`select id,organization_id,auth_user_id,login_id from public.app_users where id=${admin.id}`;
   const oldAuthId=randomUUID(),source=[{userId:u!.id,organizationId:u!.organization_id,authId:oldAuthId,loginId:u!.login_id}],target=[{...source[0]!,authId:u!.auth_user_id}];
   const manifest=migrationManifestSchema.parse({schemaVersion:1,manifestId:randomUUID(),sourceInstance:a.first.sourceInstance,targetInstance:randomUUID(),dataOrigin:'SYNTHETIC',mappings:[{userId:u!.id,organizationId:u!.organization_id,oldAuthId,newAuthId:u!.auth_user_id,evidenceId:a.fixtureId}]});
   assert.equal(validateMigrationMapping(manifest,source,target),true);assert.equal(validateMigrationMapping(manifest,source,[{...target[0]!,organizationId:f.otherOrg}]),false);assert.equal(validateMigrationMapping(manifest,source,[{...target[0]!,loginId:'mismatch'}]),false);
   const hash=(m:unknown)=>createHash('sha256').update(JSON.stringify(migrationManifestSchema.parse(m))).digest('hex');assert.equal(hash(manifest),hash(structuredClone(manifest)));assert.notEqual(hash(manifest),hash({...manifest,mappings:[{...manifest.mappings[0]!,newAuthId:oldAuthId}]}));
  });
  await check('injected identical native/archive internal UUID and timestamp paginate by source',async()=>{
   // Deliberately manufactured collision on owned data, distinct from the normal importer.
   await f.owner`insert into staff_auth_audit.archive_events(id,fixture_id,batch_id,source_system,source_instance,stream,original_event_id,event_hash,occurred_at,kind,coverage,actor_user_id,target_auth_id,target_user_id,organization_id,affiliation_evidence)
    select e.event_id,${a.fixtureId},${a.first.batchId},'SUPABASE',${a.first.sourceInstance},'AUTH_LOG',${randomUUID()},sha256(convert_to('synthetic-collision','UTF8')),e.occurred_at,'LOGIN_SUCCEEDED','SUCCESS_ONLY',e.target_user_id,e.auth_id,e.target_user_id,e.organization_id,'AT_EVENT' from staff_auth_audit.events e where e.auth_id=${admin.authId} and e.kind='LOGIN_SUCCEEDED' limit 1`;
   let cursor=null;const keys=new Set<string>(),ids=new Map<string,number>();do{const r=await audit({limit:1,cursor});assert.equal(r.status,200);for(const e of r.json.data.records){const k=e.source+':'+e.id;assert.ok(!keys.has(k));keys.add(k);ids.set(e.id,(ids.get(e.id)??0)+1);}cursor=r.json.data.nextCursor;}while(cursor);assert.ok([...ids.values()].includes(2));
  });
  await check('currently inactive administrator cannot query history, reactivation requires new login',async()=>{
   await f.owner`update public.app_users set status='INACTIVE' where id=${admin.id}`;try{assert.ok([401,403].includes((await audit()).status));}finally{await f.owner`update public.app_users set status='ACTIVE' where id=${admin.id}`;}
   assert.equal((await audit()).status,401);ac=(await login(admin)).cookie;assert.equal((await audit()).status,200);
  });
  await check('logout invalidates subsequent historical query',async()=>{assert.equal((await request('/auth/logout','POST',{},ac)).status,200);assert.equal((await audit()).status,401);});
  console.log('M03D actual PostgreSQL/Auth/HTTP checks: '+count);
 }finally{await server.close();await app?.close();await unlink(temp).catch(()=>undefined);try{await a.cleanup();}finally{await f.cleanup();}}
}catch(e){console.error('M03D_CHECK_FAILED '+stage+' '+safeFailure(e));process.exitCode=1;}
