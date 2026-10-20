import assert from 'node:assert/strict';
import {connectTarget,loadTarget} from './target.ts';
import {fileScenarios} from './worker-file-scenarios.ts';
import {failureScenarios} from './worker-failure-scenarios.ts';
import {raceScenarios} from './worker-race-scenarios.ts';
import {stateScenarios} from './worker-state-scenarios.ts';
import {crashScenarios} from './worker-crash-scenarios.ts';
import {createWorkerFixture,stopChild,until,type Kind} from './worker-fixture.ts';
import {createWorkerDatabase,parseWorkerDatabaseConfig} from '../../../packages/server-adapters/src/postgres/worker.ts';
let count=0,stage='prepare';
const check=async(name:string,run:()=>Promise<void>)=>{stage=name;await run();count++;console.log('PASS '+name);};
try{
 const x=await createWorkerFixture();
 try{
  const c=await x.prepare();
  await check('restricted Worker role checks identity functions and denies all unrelated access',async()=>{
   const db=createWorkerDatabase(parseWorkerDatabaseConfig(await x.readWorkerConfig(),'local'));
   try{
    assert.equal(await db.probe(),true);
    for(const role of ['outfoot_owner','outfoot_api','outfoot_auth','outfoot_storage_verifier','outfoot_storage_relocator'])await assert.rejects(db.sql.unsafe('set role '+role),{code:'42501'});
    for(const table of ['public.app_users','public.footprint_synthetic_approvals','public.ai_synthetic_approvals','public.audit_logs','file_storage.locations','staff_auth.session'])await assert.rejects(db.sql.begin(async tx=>{await tx`set local role outfoot_worker`;await tx.unsafe('select * from '+table);}),{code:'42501'});
    await assert.rejects(db.sql`create table public.m05_forbidden(id int)`,{code:'42501'});
   }finally{await db.close();}
  });
  await check('Node internal execution routes remain forbidden for anonymous and current employee',async()=>{
   for(const kind of ['footprint','ai'])for(const cookie of ['',x.staff.cookie])assert.equal((await x.call('/internal/'+kind+'-jobs/run','POST',{},cookie)).status,403);
  });
  const f=await x.requestJob(c.id,'footprint');
  await check('API request keys converge and conflict and input remains server owned',async()=>{
   const path='/consultations/'+c.id+'/footprint-jobs';
   const duplicate=await x.call(path,'POST',f.body,x.staff.cookie);assert.equal(duplicate.json.data.job.id,f.job.id);
   assert.equal((await x.call(path,'POST',{...f.body,version:f.body.version+1},x.staff.cookie)).status,409);
   assert.equal((await x.call(path,'POST',{...f.body,dataOrigin:'SYNTHETIC'},x.staff.cookie)).status,400);
  });
  const w=x.spawnWorker();
  await check('production JS independent periodic Worker finishes uploaded v2 footprint after request ends',async()=>{
   const r=await x.terminal('footprint',f.job.id);assert.equal(r.status,'SUCCEEDED');assert.equal(r.attempt,1);assert.equal(r.dispatch_state,'RESPONSE_STORED');assert.equal(r.input_snapshot.schemaVersion,'footprint-input-v2');assert.equal(r.result.provenance.kind,'MOCK');
   assert.equal(r.result.feet.LEFT.measurements.footLengthMm.value,null);
  });
  await check('SUMMARY_ONLY AI actual Worker persists draft raw validation and evidence',async()=>{
   const a=await x.requestJob(c.id,'ai');const r=await x.terminal('ai',a.job.id);assert.equal(r.status,'SUCCEEDED');assert.equal(r.result.mode,'SUMMARY_ONLY');assert.equal(r.result.reviewState,'UNREVIEWED_DRAFT');
   const rows=await x.f.owner`select validation from public.ai_job_responses where job_id=${a.job.id}`;assert.equal(rows.length,1);
  });
  await check('two production Workers share claims and both job kinds continue',async()=>{
   const second=x.spawnWorker();const c2=await x.prepare(),a=await x.requestJob(c2.id,'ai'),b=await x.requestJob(c2.id,'footprint');
   for(const [kind,id] of [['ai',a.job.id],['footprint',b.job.id]] as const){const r=await x.terminal(kind,id);assert.equal(r.status,'SUCCEEDED');assert.equal(r.attempt,1);const [n]=await x.f.owner.unsafe(`select count(*)::int n from public.${kind}_job_events where job_id=$1 and event='DISPATCHED'`,[id]);assert.equal(n!.n,1);}
   await stopChild(second.child,'SIGINT');assert.equal(second.child.exitCode,0);
  });
  await stopChild(w.child);assert.equal(w.child.exitCode,0);
  await check('safe shutdown leaves no production worker sessions and no sensitive log data',async()=>{
   const [r]=await x.f.owner`select count(*)::int n from pg_stat_activity where application_name='outfoot-node-worker'`;assert.equal(r!.n,0);
   const text=w.logs.join('');assert.ok(text.includes('worker_stopped'));assert.ok(!/password|input_snapshot|raw_response|postgres:\/\/|X-Amz-/i.test(text));
  });
  await check('production SIGTERM drains both in-flight result transactions before closing pools',async()=>{
   const one=await x.prepare(),two=await x.prepare(),f=await x.requestJob(one.id,'footprint'),a=await x.requestJob(two.id,'ai');
   const held=await connectTarget(await loadTarget(),'outfoot_bootstrap');let worker:ReturnType<typeof x.spawnWorker>|undefined;
   try{
    await held`select pg_advisory_lock(505031)`;
    await x.f.owner.unsafe(`create function public.m05_pause_finish() returns trigger language plpgsql as $$ begin
     if new.id in ('${f.job.id}'::uuid,'${a.job.id}'::uuid) and new.status='SUCCEEDED' then perform pg_advisory_xact_lock(505031); end if; return new; end $$`);
    await x.f.owner`revoke all on function public.m05_pause_finish() from public`;
    for(const kind of ['footprint','ai'])await x.f.owner.unsafe(`create trigger m05_pause_finish before update on public.${kind}_jobs for each row execute function public.m05_pause_finish()`);
    worker=x.spawnWorker();
    await until(async()=>{const [n]=await x.f.owner`select count(*)::int n from pg_stat_activity where application_name='outfoot-node-worker' and wait_event='advisory'`;return n!.n;},n=>n===2);
    worker.child.kill('SIGTERM');await until(async()=>worker!.logs.join('').includes('worker_stopping'),Boolean);
    assert.equal(worker.child.exitCode,null);await held`select pg_advisory_unlock(505031)`;
    await until(async()=>worker!.child.exitCode,v=>v!==null);assert.equal(worker.child.exitCode,0);
    assert.equal((await x.row('footprint',f.job.id)).status,'SUCCEEDED');assert.equal((await x.row('ai',a.job.id)).status,'SUCCEEDED');
    assert.ok(worker.logs.join('').includes('worker_stopped'));
   }finally{
    await held`select pg_advisory_unlock_all()`;await held.end({timeout:2});if(worker)await stopChild(worker.child);
    for(const kind of ['footprint','ai'])await x.f.owner.unsafe(`drop trigger if exists m05_pause_finish on public.${kind}_jobs`);
    await x.f.owner`drop function if exists public.m05_pause_finish()`;
   }
  });
  await check('missing configuration fails production startup without connecting elsewhere',async()=>{
   const invalid=x.spawnWorker({OUTFOOT_WORKER_DATABASE_CONFIG:'/missing-m05-config'});await until(async()=>invalid.child.exitCode,v=>v!==null);assert.equal(invalid.child.exitCode,1);
  });
  for(const kind of ['footprint','ai'] as Kind[]){
   await check(kind+' disabled mock configuration rejects stored mock jobs before dispatch',async()=>{
    const c2=await x.prepare(),j=await x.requestJob(c2.id,kind);
    // TLS local exception is not allowed in production. Provider policy is also tested below using the trusted disabled switch.
    const blocked=x.spawnWorker({FOOTPRINT_MOCK_ENABLED:'false',AI_MOCK_ENABLED:'false'});const row=await x.terminal(kind,j.job.id);assert.equal(row.error_code,'CONFIG_BLOCKED');assert.equal(row.dispatch_state,'NOT_SENT');await stopChild(blocked.child);
   });
  }
  const subset=process.argv.slice(2)[0];
  if(!subset)await crashScenarios(x,check);
  if(!subset||subset==='--states')await stateScenarios(x,check);
  if(!subset||subset==='--races')await raceScenarios(x,check);
  if(!subset||subset==='--failures')await failureScenarios(x,check);
  if(!subset||subset==='--files')await fileScenarios(x,check);
  console.log('M05 actual Worker scenarios: '+count);
 }finally{await x.close();console.log('CLEANUP M05 owned fixture/processes');}
}catch(e){console.error('M05_CHECK_FAILED '+stage+' '+((e as {code?:string}).code??'')+' '+(e instanceof Error?e.name:'unknown'));process.exitCode=1;}
