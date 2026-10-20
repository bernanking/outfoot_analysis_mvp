import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {runFootprintJob,runAiJob,footprintWorkerProvider,aiWorkerProvider} from '@outfoot/api-core';
import {createWorkerDatabase,parseWorkerDatabaseConfig,createPostgresFootprintWorkerStore,createPostgresAiWorkerStore} from '../../../packages/server-adapters/src/postgres/worker.ts';
import {workerWireFault} from './worker-wire-fault.ts';
import {until,stopChild,type createWorkerFixture} from './worker-fixture.ts';
type Check=(name:string,run:()=>Promise<void>)=>Promise<void>;
export async function failureScenarios(x:Awaited<ReturnType<typeof createWorkerFixture>>,check:Check){
 const c=await x.readWorkerConfig(),config={appEnv:'local' as const,mockEnabled:true};
 for(const kind of ['footprint','ai'] as const){
  for(const phase of ['dispatch','finish'] as const)await check(kind+' actual '+phase+' COMMIT acknowledgement socket loss never replays provider',async()=>{
   const consult=await x.prepare(),j=await x.requestJob(consult.id,kind),wire=await workerWireFault(phase+'_'+kind+'_job');assert.equal(wire.systemId,c.systemId);
   const db=createWorkerDatabase(parseWorkerDatabaseConfig({...c,port:wire.port},'local'));let calls=0;
   try{
    if(kind==='footprint')await assert.rejects(runFootprintJob({store:createPostgresFootprintWorkerStore(db.sql),provider:v=>{const p=footprintWorkerProvider(config,v)!;return {...p,analyze:async(...a)=>{calls++;return p.analyze(...a);}};}}));
    else await assert.rejects(runAiJob({store:createPostgresAiWorkerStore(db.sql),provider:v=>{const p=aiWorkerProvider(config,v)!;return {...p,generate:async(...a)=>{calls++;return p.generate(...a);}};}}));
    assert.equal(wire.dropped(),true);assert.equal(calls,phase==='dispatch'?0:1);
    const stored=await x.row(kind,j.job.id);assert.equal(stored.dispatch_state,phase==='dispatch'?'SENDING':'RESPONSE_STORED');assert.equal(stored.status,phase==='dispatch'?'RUNNING':'SUCCEEDED');
    if(phase==='dispatch')await x.f.owner.unsafe(`update public.${kind}_jobs set locked_until=clock_timestamp()-interval '1 second' where id=$1`,[j.job.id]);
    const w=x.spawnWorker();const final=await x.terminal(kind,j.job.id);assert.equal(final.status,phase==='dispatch'?'OUTCOME_UNKNOWN':'SUCCEEDED');await stopChild(w.child);assert.equal(calls,phase==='dispatch'?0:1);
   }finally{await db.close();await wire.close();}
  });
  for(const target of ['result','audit'])await check(kind+' '+target+' save failure rolls back result event and audit; recovery preserves unknown dispatch',async()=>{
   const consult=await x.prepare(),j=await x.requestJob(consult.id,kind),db=createWorkerDatabase(parseWorkerDatabaseConfig(c,'local'));let calls=0;
   const table=target==='audit'?'audit_logs':kind+'_jobs',condition=target==='audit'?`entity_id <> '${j.job.id}'::uuid`:`id <> '${j.job.id}'::uuid or status <> 'SUCCEEDED'`;
   await x.f.owner.unsafe(`alter table public.${table} add constraint m05_owned_save_failure check (${condition}) not valid`);
   try{
    if(kind==='footprint')await assert.rejects(runFootprintJob({store:createPostgresFootprintWorkerStore(db.sql),provider:v=>{const p=footprintWorkerProvider(config,v)!;return {...p,analyze:async(...a)=>{calls++;return p.analyze(...a);}};}}));
    else await assert.rejects(runAiJob({store:createPostgresAiWorkerStore(db.sql),provider:v=>{const p=aiWorkerProvider(config,v)!;return {...p,generate:async(...a)=>{calls++;return p.generate(...a);}};}}));
    const r=await x.row(kind,j.job.id);assert.equal(r.status,'RUNNING');assert.equal(r.dispatch_state,'SENDING');assert.equal(r.result,null);assert.equal(calls,1);
    const [audit]=await x.f.owner`select count(*)::int n from public.audit_logs where entity_id=${j.job.id}`;assert.equal(audit!.n,0);
   }finally{await x.f.owner.unsafe(`alter table public.${table} drop constraint m05_owned_save_failure`);await db.close();}
   await x.f.owner.unsafe(`update public.${kind}_jobs set locked_until=clock_timestamp()-interval '1 second' where id=$1`,[j.job.id]);
   const w=x.spawnWorker();assert.equal((await x.terminal(kind,j.job.id)).status,'OUTCOME_UNKNOWN');await stopChild(w.child);assert.equal(calls,1);
  });
 }
 await check('actual DB socket outage is logged as failure and periodic processing resumes after reconnect',async()=>{
  const wire=await workerWireFault(''),dir=await mkdtemp(join(tmpdir(),'outfoot-m05-wire-')),path=join(dir,'worker.json');
  await writeFile(path,JSON.stringify({...c,port:wire.port}),{mode:0o600});const w=x.spawnWorker({OUTFOOT_WORKER_DATABASE_CONFIG:path});
  try{
   await until(async()=>w.logs.join(''),s=>s.includes('worker_started'));wire.disconnect();
   await until(async()=>w.logs.join(''),s=>s.includes('poll_failed'));
   const consult=await x.prepare(),j=await x.requestJob(consult.id,'footprint');assert.equal((await x.row('footprint',j.job.id)).attempt,0);
   wire.reconnect();assert.equal((await x.terminal('footprint',j.job.id,45000)).status,'SUCCEEDED');
  }finally{await stopChild(w.child);await wire.close();await rm(dir,{recursive:true,force:true});}
 });
}
