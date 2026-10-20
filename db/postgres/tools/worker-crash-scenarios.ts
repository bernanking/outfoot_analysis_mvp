import assert from 'node:assert/strict';
import {fork} from 'node:child_process';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import type {createWorkerFixture,Kind} from './worker-fixture.ts';
import {until,stopChild} from './worker-fixture.ts';
import {createWorkerDatabase,parseWorkerDatabaseConfig,createPostgresFootprintWorkerStore,createPostgresAiWorkerStore} from '../../../packages/server-adapters/src/postgres/worker.ts';
type Check=(name:string,run:()=>Promise<void>)=>Promise<void>;
export async function crashScenarios(x:Awaited<ReturnType<typeof createWorkerFixture>>,check:Check){
 const dir=await mkdtemp(join(tmpdir(),'outfoot-m05-crash-'));
 const db=createWorkerDatabase(parseWorkerDatabaseConfig(await x.readWorkerConfig(),'local'));
 const cases:{kind:Kind;phase:string;id:string;token:string;file:string;started:number}[]=[];
 try{
  for(const kind of ['footprint','ai'] as const)for(const phase of ['A','B','C'])await check(`${kind} OS SIGKILL at ${phase} with durable mock call count`,async()=>{
   const c=await x.prepare(),j=await x.requestJob(c.id,kind),file=join(dir,kind+phase+'.calls');
   let message:{point:string;id:string;lockToken:string}|undefined;
   const child=fork('db/postgres/tools/worker-child.ts',[kind,phase,file],{execArgv:['--experimental-transform-types','--no-warnings'],stdio:['ignore','pipe','pipe','ipc']});x.children.push(child);
   child.stdout?.on('data',()=>{});child.stderr?.on('data',()=>{});child.on('message',m=>{message=m as typeof message;});
   await until(async()=>message,m=>m?.point===phase);assert.equal(message!.id,j.job.id);
   const stored=await x.row(kind,j.job.id);assert.equal(stored.attempt,1);assert.equal(stored.dispatch_state,phase==='A'?'NOT_SENT':'SENDING');
   await stopChild(child,'SIGKILL');assert.equal(child.signalCode,'SIGKILL');
   const calls=await readFile(file,'utf8').catch(()=> '');assert.equal(calls.split('\n').filter(Boolean).length,phase==='C'?1:0);
   cases.push({kind,phase,id:j.job.id,token:message!.lockToken,file,started:Date.now()});
  });
  await check('both default 120s leases expire under real periodic instrumented recovery; A waits real 60s retry',async()=>{
   // No timestamp mutation here: all six killed processes retain the default SQL lease.
   const recoveryFile=join(dir,'recovery.calls');
   const child=fork('db/postgres/tools/worker-recovery-child.ts',[recoveryFile],{execArgv:['--experimental-transform-types','--no-warnings'],stdio:['ignore','pipe','pipe','ipc']});x.children.push(child);child.stdout?.on('data',()=>{});child.stderr?.on('data',()=>{});
   for(const item of cases){
    const result=await x.terminal(item.kind,item.id,210000);
    assert.equal(result.status,item.phase==='A'?'SUCCEEDED':'OUTCOME_UNKNOWN');
    assert.equal(result.attempt,item.phase==='A'?2:1);
    assert.equal(result.dispatch_state,item.phase==='A'?'RESPONSE_STORED':'SENDING');
    const calls=await readFile(item.file,'utf8').catch(()=> '');assert.equal(calls.split('\n').filter(Boolean).length,item.phase==='C'?1:0);
    const recovered=(await readFile(recoveryFile,'utf8').catch(()=> '')).split('\n').filter(Boolean).map(line=>JSON.parse(line));
    assert.equal(recovered.filter(v=>v.id===item.id).length,item.phase==='A'?1:0);
    // Both the durable call journal and DB event history distinguish send from recovery.
    const [events]=await x.f.owner.unsafe(`select count(*)::int n from public.${item.kind}_job_events where job_id=$1 and event='DISPATCHED'`,[item.id]);assert.equal(events!.n,1);
    const store=item.kind==='ai'?createPostgresAiWorkerStore(db.sql):createPostgresFootprintWorkerStore(db.sql);
    assert.equal(await store.finish(item.id,item.token,null,'PROVIDER_FAILED'),false);
   }
   assert.ok(Date.now()-Math.min(...cases.map(v=>v.started))>=120000);await stopChild(child);
  });
 }finally{await db.close();await rm(dir,{recursive:true,force:true});}
}
