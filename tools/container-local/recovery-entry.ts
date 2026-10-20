// Test-image entry point only. No imports from this file enter production images.
import {readFile,open,writeFile,access} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {runFootprintJob,runAiJob,footprintWorkerProvider,aiWorkerProvider,FootprintPreDispatchTransient,AiPreDispatchTransient} from '@outfoot/api-core';
import {createWorkerDatabase,parseWorkerDatabaseConfig,createPostgresFootprintWorkerStore,createPostgresAiWorkerStore} from '../../packages/server-adapters/src/postgres/worker.ts';
import {startPolling} from '../../apps/worker/src/runner.ts';
const [kind,phase]=process.argv.slice(2);
if(!['footprint','ai','recovery'].includes(kind??'')||!['A','B','C','WAIT','RUN','SAFE','PERMS'].includes(phase??''))throw Error('TEST_ARGUMENT');
const db=createWorkerDatabase(parseWorkerDatabaseConfig(JSON.parse(await readFile('/run/outfoot/worker.json','utf8')),'local'));
const delay=(ms:number)=>new Promise<void>(r=>setTimeout(r,ms));
const pause=async(point:string,job:{id:string;lockToken:string})=>{if(point!==phase)return;await writeFile('/journal/point.json',JSON.stringify({point,...job}),{mode:0o600});while(true){try{await access('/journal/release');break;}catch{await delay(100);}}};
const record=async(k:string,id:string)=>{const f=await open('/journal/calls','a',0o600);try{await f.write(JSON.stringify({kind:k,id})+'\n');await f.sync();}finally{await f.close();}};
const config={appEnv:'local' as const,mockEnabled:true};
const foot=createPostgresFootprintWorkerStore(db.sql),ai=createPostgresAiWorkerStore(db.sql);
const run={
 footprint:()=>runFootprintJob({store:{...foot,claim:async()=>{const j=await foot.claim();if(j)await pause('A',j);return j;},startDispatch:async(id,lockToken)=>{const ok=await foot.startDispatch(id,lockToken);if(ok)await pause('B',{id,lockToken});return ok;},finish:async(...a)=>{await pause('C',{id:a[0],lockToken:a[1]});return foot.finish(...a);}},provider:j=>{const p=footprintWorkerProvider(config,j)!;return {...p,analyze:async(...a)=>{await record('footprint',j.id);await pause('WAIT',j);return p.analyze(...a);}};}}),
 ai:()=>runAiJob({store:{...ai,claim:async()=>{const j=await ai.claim();if(j)await pause('A',j);return j;},startDispatch:async(id,lockToken)=>{const ok=await ai.startDispatch(id,lockToken);if(ok)await pause('B',{id,lockToken});return ok;},finish:async(...a)=>{await pause('C',{id:a[0],lockToken:a[1]});return ai.finish(...a);}},provider:j=>{const p=aiWorkerProvider(config,j)!;return {...p,generate:async(...a)=>{await record('ai',j.id);await pause('WAIT',j);return p.generate(...a);}};}})
};
try{
 if(!await db.probe())throw Error('TEST_TARGET');
 if(phase==='PERMS'){
  for(const role of ['outfoot_owner','outfoot_api','outfoot_auth','outfoot_storage_verifier','outfoot_storage_relocator','outfoot_archive_importer'])await assert.rejects(db.sql.unsafe('set role '+role),{code:'42501'});
  for(const table of ['public.app_users','public.footprint_synthetic_approvals','public.ai_synthetic_approvals','public.audit_logs','file_storage.locations','staff_auth.session'])await assert.rejects(db.sql.begin(async tx=>{await tx`set local role outfoot_worker`;await tx.unsafe('select * from '+table);}),{code:'42501'});
  await assert.rejects(db.sql`create table public.m06b_forbidden(id int)`,{code:'42501'});console.log('PERMISSIONS_DENIED');
 }else if(kind==='recovery'){
  const runner=startPolling(run,()=>{});await writeFile('/journal/ready','ready',{mode:0o600});let stopped=false;
  const stop=async()=>{if(stopped)return;stopped=true;runner.stop();await runner.done;await db.close();};process.once('SIGINT',()=>{void stop();});process.once('SIGTERM',()=>{void stop();});await runner.done;
 }else if(phase==='SAFE'){
  if(kind==='footprint')await runFootprintJob({store:foot,provider:()=>{throw new FootprintPreDispatchTransient();}});
  else await runAiJob({store:ai,provider:()=>{throw new AiPreDispatchTransient();}});
 }else await run[kind as 'footprint'|'ai']();
}catch{console.error('TEST_WORKER_FAILED');process.exitCode=1;}finally{await db.close();}
