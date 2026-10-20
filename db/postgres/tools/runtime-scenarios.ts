import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import type postgres from 'postgres';
import {apiConfigPath} from './api-local.ts';
import {root} from './mapping.ts';
import {createApiDatabase,type DatabaseConfig} from '../../../packages/server-adapters/src/postgres/pool.ts';
export async function runtimeScenarios(config:DatabaseConfig,owner:postgres.Sql,check:(name:string,work:()=>Promise<unknown>)=>Promise<void>) {
 const directory=await mkdtemp(join(tmpdir(),'outfoot-m02b-runtime-'));
 const children: {child:ReturnType<typeof spawn>;exit:Promise<number|null>}[]=[];
 const canary='M02B_SYNTHETIC_ENV_CANARY';
 const launch=(extra:Record<string,string>={})=>{
  const child=spawn(process.execPath,['--no-experimental-strip-types',join(root,'apps/api/dist/index.js')],{stdio:['ignore','pipe','pipe'],env:{
   APP_ENV:'local',AI_MODE:'disabled',ALLOWED_ORIGINS:'http://127.0.0.1:5181',PORT:'0',OUTFOOT_DATABASE_CONFIG:apiConfigPath,OUTFOOT_WEB_ROOT:join(root,'apps/web/dist/node'),
   SUPABASE_DB_URL:canary,SUPABASE_SERVICE_ROLE_KEY:canary,PGPASSWORD:canary,...extra}});
  let output='';child.stdout!.on('data',d=>{output+=d;});child.stderr!.on('data',d=>{output+=d;});
  const exit=new Promise<number|null>(resolve=>child.once('exit',resolve));children.push({child,exit});
  const ready=async()=>{for(let i=0;i<140;i++){
   const line=output.split('\n').find(s=>s.includes('"event":"listening"'));if(line)return `http://127.0.0.1:${JSON.parse(line).port}`;
   if(child.exitCode!==null)throw Error('RUNTIME_START_FAILED');await new Promise(r=>setTimeout(r,50));
  }throw Error('RUNTIME_START_TIMEOUT');};
  return {child,exit,ready,logs:()=>output};
 };
 try {
  for(const signal of ['SIGINT','SIGTERM'] as const)await check('production Node + Vue + actual PG, Auth denial and '+signal+' cleanup',async()=>{
   const app=launch(),url=await app.ready();
   const health=await (await fetch(url+'/api/v1/health')).json();assert.equal(health.data.runtimeChecks.database.state,'CONNECTED');assert.equal(health.data.runtimeChecks.auth,'NOT_CONNECTED');
   assert.equal((await fetch(url+'/api/v1/ready')).status,503);
   const index=await fetch(url+'/login');assert.equal(index.status,200);const html=await index.text();assert.match(html,/<div id="app">/);
   const script=html.match(/src="([^"]+\.js)"/)?.[1];assert.ok(script);const asset=await fetch(url+script);assert.match(asset.headers.get('cache-control')??'',/immutable/);assert.match(asset.headers.get('content-type')??'',/javascript/);
   assert.equal((await fetch(url+'/api/v1/me',{headers:{authorization:'Bearer '+canary}})).status,500);
   for(const endpoint of ['/api/v1/internal/ai-jobs/run','/api/v1/internal/footprint-jobs/run','/api/v1/public/questionnaire/open'])assert.ok((await fetch(url+endpoint,{method:'POST'})).status>=400);
   assert.equal((await fetch(url+'/assets/missing.js')).status,404);assert.equal((await fetch(url+'/.env')).status,400);
   app.child.kill(signal);assert.equal(await app.exit,0);await assert.rejects(fetch(url+'/api/v1/health'));
   assert.ok(!app.logs().includes(config.password));assert.ok(!app.logs().includes(canary));assert.ok(!app.logs().includes('select '));
   assert.equal((await owner`select count(*)::int n from pg_stat_activity where application_name='outfoot-node-api'`)[0].n,0);
  });
  await check('production artifact survives backend loss during a DB health transaction and recovers',async()=>{
   const app=launch(),url=await app.ready();
   await owner.begin(async tx=>{
    await tx`lock table public.patients in access exclusive mode`;
    const response=fetch(url+'/api/v1/health');
    let pid:number|undefined;
    for(let n=0;n<30;n++) {
     pid=(await tx`select pid from pg_stat_activity where application_name='outfoot-node-api' and usename='outfoot_api_connection' and wait_event_type='Lock' limit 1`)[0]?.pid;
     if(pid)break;await new Promise(r=>setTimeout(r,20));
    }
    assert.ok(pid);await tx`select pg_terminate_backend(${pid})`;
    const health=await (await response).json();assert.notEqual(health.data.runtimeChecks.database.state,'CONNECTED');
   });
   assert.equal(app.child.exitCode,null);
   const health=await (await fetch(url+'/api/v1/health')).json();assert.equal(health.data.runtimeChecks.database.state,'CONNECTED');
   app.child.kill('SIGTERM');assert.equal(await app.exit,0);assert.ok(!app.logs().includes('TypeError'));
  });
  await check('production startup failures close a previously connected pool and do not expose paths or credentials',async()=>{
   const badWeb=launch({OUTFOOT_WEB_ROOT:join(directory,'missing-'+canary)});assert.equal(await badWeb.exit,1);assert.ok(!badWeb.logs().includes(canary));
   assert.equal((await owner`select count(*)::int n from pg_stat_activity where application_name='outfoot-node-api'`)[0].n,0);
   const first=launch();const url=await first.ready();const clash=launch({PORT:new URL(url).port});assert.equal(await clash.exit,1);assert.ok(clash.logs().includes('PORT_IN_USE'));
   assert.equal((await fetch(url+'/api/v1/health')).status,200);first.child.kill('SIGTERM');await first.exit;
   assert.equal((await owner`select count(*)::int n from pg_stat_activity where application_name='outfoot-node-api'`)[0].n,0);
  });
  await check('failed DB login stays live/unready without fallback; invalid expected schema is distinct',async()=>{
   for(const [overrides,state] of [[{password:'M02B_WRONG_SYNTHETIC_PASSWORD'},'UNAVAILABLE'],[{expectedMigrations:config.expectedMigrations.map((m,i)=>i===0?{...m,sha256:'a'.repeat(64)}:m)},'SCHEMA_MISSING']] as const){
    const path=join(directory,'config.json');await writeFile(path,JSON.stringify({...config,...overrides}),{mode:0o600});
    const app=launch({OUTFOOT_DATABASE_CONFIG:path});const url=await app.ready();const h=await (await fetch(url+'/api/v1/health')).json();assert.equal(h.data.runtimeChecks.database.state,state);assert.equal((await fetch(url+'/api/v1/ready')).status,503);app.child.kill('SIGTERM');assert.equal(await app.exit,0);assert.ok(!app.logs().includes(config.password));
   }
  });
  await check('actual permission failure and subsequent recovery do not cache a healthy observation',async()=>{
   const db=createApiDatabase(config);
   try{
    await owner`revoke select on outfoot_control.target_identity from outfoot_api_connection`;
    try{assert.equal((await db.probe()).state,'PERMISSION_DENIED');}finally{await owner`grant select on outfoot_control.target_identity to outfoot_api_connection`;}
    assert.equal((await db.probe()).state,'CONNECTED');
   }finally{await db.close();}
  });
  await check('occupied pool times out health, and killed transaction is not replayed',async()=>{
   const db=createApiDatabase(config);
   try{
    const busy=[db.sql`select pg_sleep(4.5)`,db.sql`select pg_sleep(4.5)`].map(p=>p.execute());
    await new Promise(r=>setTimeout(r,100));assert.equal((await db.probe()).state,'TIMEOUT');await Promise.all(busy);
    assert.equal((await db.probe()).state,'CONNECTED');
    let reached!:()=>void;const entered=new Promise<void>(resolve=>{reached=resolve;});let pid=0;
    const pending=db.sql.begin(async tx=>{await tx`set local role outfoot_api`;pid=(await tx`select pg_backend_pid() pid`)[0].pid;reached();await tx`select pg_sleep(4)`;});
    const rejection=assert.rejects(pending);await entered;
    const killed=await owner`select pg_terminate_backend(pid) ok from pg_stat_activity where pid=${pid} and usename='outfoot_api_connection' and application_name='outfoot-node-api'`;assert.equal(killed[0].ok,true);await rejection;
    assert.equal((await db.sql`select current_user role`)[0].role,'outfoot_api_connection');
    // An old callback must never execute on a reused connection after its backend closes.
    let resume!:()=>void,opened!:()=>void;const gate=new Promise<void>(r=>{resume=r;});const open=new Promise<void>(r=>{opened=r;});
    let stale:postgres.TransactionSql|undefined;let oldPid=0;
    const interrupted=db.sql.begin(async tx=>{stale=tx;oldPid=(await tx`select pg_backend_pid() pid`)[0].pid;opened();await gate;});
    const fails=assert.rejects(interrupted);await open;
    await owner`select pg_terminate_backend(pid) from pg_stat_activity where pid=${oldPid} and usename='outfoot_api_connection' and application_name='outfoot-node-api'`;
    await fails;
    await db.sql.begin(async tx=>{
     const before=(await tx`select txid_current()::text id`)[0].id;
     await assert.rejects(stale!`select 1`);resume();await new Promise(r=>setImmediate(r));
     assert.equal((await tx`select txid_current()::text id`)[0].id,before);
    });
   }finally{await db.close();}
  });
 }finally{
  for(const {child,exit} of children){if(child.exitCode===null&&child.signalCode===null){child.kill('SIGTERM');const timer=setTimeout(()=>child.kill('SIGKILL'),8000);try{await exit;}finally{clearTimeout(timer);}}}
  await rm(directory,{recursive:true,force:true});
 }
}
