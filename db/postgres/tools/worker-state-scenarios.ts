import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {runFootprintJob,runAiJob,footprintWorkerProvider,aiWorkerProvider,FootprintPreDispatchTransient,AiPreDispatchTransient} from '@outfoot/api-core';
import {createWorkerDatabase,parseWorkerDatabaseConfig,createPostgresFootprintWorkerStore,createPostgresAiWorkerStore} from '../../../packages/server-adapters/src/postgres/worker.ts';
import {stopChild,sleep,type createWorkerFixture} from './worker-fixture.ts';
type Check=(name:string,run:()=>Promise<void>)=>Promise<void>;
export async function stateScenarios(x:Awaited<ReturnType<typeof createWorkerFixture>>,check:Check){
 const db=createWorkerDatabase(parseWorkerDatabaseConfig(await x.readWorkerConfig(),'local'));
 const config={appEnv:'local' as const,mockEnabled:true};
 try{
  for(const kind of ['footprint','ai'] as const){
   const f=createPostgresFootprintWorkerStore(db.sql),a=createPostgresAiWorkerStore(db.sql),store=kind==='footprint'?f:a;
   await check(kind+' actual periodic runAfter gating without timestamp advance',async()=>{
    const c=await x.prepare(),j=await x.requestJob(c.id,kind);
    await x.f.owner.unsafe(`update public.${kind}_jobs set run_after=clock_timestamp()+interval '3 seconds' where id=$1`,[j.job.id]);
    const w=x.spawnWorker();await sleep(800);assert.equal((await x.row(kind,j.job.id)).attempt,0);
    assert.equal((await x.terminal(kind,j.job.id)).status,'SUCCEEDED');await stopChild(w.child);
   });
   await check(kind+' safe pre-dispatch exception has 60/300s schedule and three total attempts',async()=>{
    const c=await x.prepare(),j=await x.requestJob(c.id,kind);
    for(let n=1;n<=3;n++){
     if(kind==='footprint')await runFootprintJob({store:f,provider:()=>{throw new FootprintPreDispatchTransient();}});
     else await runAiJob({store:a,provider:()=>{throw new AiPreDispatchTransient();}});
     const r=await x.row(kind,j.job.id);assert.equal(r.attempt,n);assert.equal(r.dispatch_state,'NOT_SENT');
     if(n<3){assert.equal(r.status,'QUEUED');const remaining=new Date(r.run_after).getTime()-Date.now();assert.ok(remaining>(n===1?58000:298000));assert.equal(await store.claim(),null);
      // Explicit synthetic clock advance, separate from crash test's default real-time expiry.
      await x.f.owner.unsafe(`update public.${kind}_jobs set run_after=clock_timestamp()-interval '1 second' where id=$1`,[j.job.id]);
     }else{assert.equal(r.error_code,'MAX_ATTEMPTS');assert.equal(r.status,'FAILED');}
    }
    assert.equal(await store.claim(),null);
   });
   await check(kind+' lease reclaims consume the same three-attempt cap with explicit clock injection',async()=>{
    const c=await x.prepare(),j=await x.requestJob(c.id,kind);
    for(let n=1;n<=3;n++){
     const claimed=await store.claim();assert.equal(claimed!.id,j.job.id);assert.equal((await x.row(kind,j.job.id)).attempt,n);
     await x.f.owner.unsafe(`update public.${kind}_jobs set locked_until=clock_timestamp()-interval '1 second' where id=$1`,[j.job.id]);
     assert.equal(await store.claim(),null);
     const state=await x.row(kind,j.job.id);assert.equal(state.attempt,n);
     if(n<3){assert.equal(state.status,'QUEUED');await x.f.owner.unsafe(`update public.${kind}_jobs set run_after=clock_timestamp()-interval '1 second' where id=$1`,[j.job.id]);}
     else{assert.equal(state.status,'FAILED');assert.equal(state.error_code,'MAX_ATTEMPTS');}
    }
   });
   await check(kind+' wrong token expired lease and late owner cannot dispatch or store',async()=>{
    const c=await x.prepare(),j=await x.requestJob(c.id,kind),claimed=await store.claim();assert.equal(claimed!.id,j.job.id);
    assert.equal(await store.startDispatch(j.job.id,randomUUID()),false);
    assert.equal(await store.finish(j.job.id,randomUUID(),null,'PROVIDER_FAILED'),false);
    await x.f.owner.unsafe(`update public.${kind}_jobs set locked_until=clock_timestamp()-interval '1 second' where id=$1`,[j.job.id]);
    assert.equal(await store.startDispatch(j.job.id,claimed!.lockToken),false);assert.equal(await store.finish(j.job.id,claimed!.lockToken,null,'PROVIDER_FAILED'),false);
    assert.equal(await store.claim(),null);
    await x.f.owner.unsafe(`update public.${kind}_jobs set run_after=clock_timestamp()-interval '1 second' where id=$1`,[j.job.id]);
    const next=await store.claim();assert.notEqual(next!.lockToken,claimed!.lockToken);assert.equal(await store.finish(j.job.id,claimed!.lockToken,null,'PROVIDER_FAILED'),false);
    assert.equal(await store.finish(j.job.id,next!.lockToken,null,'CONFIG_BLOCKED'),true);
   });
   await check(kind+' production provider policy blocks approved mock and missing approval is NOT_CONFIGURED',async()=>{
    const c=await x.prepare(),j=await x.requestJob(c.id,kind),prod={appEnv:'production' as const,mockEnabled:true};
    if(kind==='footprint')await runFootprintJob({store:f,provider:v=>footprintWorkerProvider(prod,v)});else await runAiJob({store:a,provider:v=>aiWorkerProvider(prod,v)});
    assert.equal((await x.row(kind,j.job.id)).error_code,'CONFIG_BLOCKED');
    const no=await x.prepare();await x.f.owner.unsafe(`delete from public.${kind}_synthetic_approvals where consultation_id=$1`,[no.id]);
    const none=await x.requestJob(no.id,kind);assert.equal(none.job.provenance.kind,'NONE');
    const w=x.spawnWorker();assert.equal((await x.terminal(kind,none.job.id)).status,'NOT_CONFIGURED');await stopChild(w.child);
   });
   await check(kind+' terminal mock failures do not retry; explicit retry preserves parent and audit',async()=>{
    const scenarios=kind==='ai'?['INPUT_INCOMPLETE','NOT_CONFIGURED','FAILED','REFUSED','INVALID_STRUCTURE','INVALID_EVIDENCE','OUTCOME_UNKNOWN','INJECTION']:['INPUT_INCOMPLETE','NOT_CONFIGURED','FAILED','OUTCOME_UNKNOWN'];
    const w=x.spawnWorker();
    try{for(const scenario of scenarios){
     const c=await x.prepare();await x.approve(c.id,kind,scenario);const j=await x.requestJob(c.id,kind),r=await x.terminal(kind,j.job.id);
     assert.equal(r.attempt,1);assert.equal(r.dispatch_state,'RESPONSE_STORED');assert.equal(r.status,scenario==='INJECTION'?'SUCCEEDED':scenario==='NOT_CONFIGURED'?'NOT_CONFIGURED':scenario==='OUTCOME_UNKNOWN'?'OUTCOME_UNKNOWN':'FAILED');
     if(['FAILED','OUTCOME_UNKNOWN'].includes(r.status)){
      await x.approve(c.id,kind,'SUCCESS');const retry=await x.requestJob(c.id,kind,{retryOf:r.id,acknowledgeDuplicate:true});
      assert.equal((await x.terminal(kind,retry.job.id)).status,'SUCCEEDED');assert.equal(retry.job.retryOf,r.id);
      assert.deepEqual(await x.row(kind,r.id),r);
      const [audit]=await x.f.owner`select count(*)::int n from public.audit_logs where entity_id=${c.id} and action=${kind==='ai'?'AI_JOB_RETRIED':'FOOTPRINT_JOB_RETRIED'}`;assert.equal(audit!.n,1);
     }
    }}finally{await stopChild(w.child);}
   });
   await check(kind+' deletion before dispatch blocks send and preserves prior sources',async()=>{
    const c=await x.prepare(),j=await x.requestJob(c.id,kind),claimed=await store.claim();assert.equal(claimed!.id,j.job.id);
    const del=await x.call('/consultations/'+c.id,'DELETE',{version:await x.version(c.id),reason:'M05 합성 삭제 경합',idempotencyKey:randomUUID()});assert.equal(del.status,200);
    assert.equal(await store.startDispatch(j.job.id,claimed!.lockToken),false);const r=await x.row(kind,j.job.id);assert.equal(r.error_code,'ACCESS_REVOKED');assert.equal(r.dispatch_state,'NOT_SENT');assert.equal(await store.claim(),null);
   });
   await check(kind+' staff deactivation after claim blocks dispatch and reactivation needs a new login',async()=>{
    const c=await x.prepare(),j=await x.requestJob(c.id,kind),claimed=await store.claim();assert.equal(claimed!.id,j.job.id);
    const [u]=await x.f.owner`select version from public.app_users where id=${x.staff.user.id}`;
    assert.equal((await x.call('/admin/users/'+x.staff.user.id,'PATCH',{version:u!.version,status:'INACTIVE'},x.adminCookie,randomUUID())).status,200);
    try{assert.equal(await store.startDispatch(j.job.id,claimed!.lockToken),false);assert.equal((await x.row(kind,j.job.id)).error_code,'ACCESS_REVOKED');}
    finally{const [v]=await x.f.owner`select version from public.app_users where id=${x.staff.user.id}`;assert.equal((await x.call('/admin/users/'+x.staff.user.id,'PATCH',{version:v!.version,status:'ACTIVE'},x.adminCookie,randomUUID())).status,200);}
    assert.ok([401,403].includes((await x.call('/me','GET',undefined,x.staff.cookie)).status));x.staff.cookie=await x.login(x.staff.user.loginId,x.staff.temporaryPassword);
   });
   await check(kind+' admin requester demotion blocks non-assigned dispatch while practitioner access remains',async()=>{
    const c=await x.prepare(),made=await x.call('/admin/users','POST',{loginId:'m05'+randomUUID().replaceAll('-','').slice(0,12),displayName:'M05 합성 관리자',role:'ADMIN'},x.adminCookie,randomUUID());assert.equal(made.status,201);
    const u=made.json.data.user,cookie=await x.login(u.loginId,made.json.data.temporaryPassword);
    const j=await x.call(`/consultations/${c.id}/${kind}-jobs`,'POST',{version:await x.version(c.id),idempotencyKey:randomUUID()},cookie);assert.equal(j.status,202);const claimed=await store.claim();assert.equal(claimed!.id,j.json.data.job.id);
    assert.equal((await x.call('/admin/users/'+u.id,'PATCH',{version:u.version,role:'PRACTITIONER'},x.adminCookie,randomUUID())).status,200);
    assert.equal(await store.startDispatch(claimed!.id,claimed!.lockToken),false);assert.equal((await x.call('/consultations/'+c.id,'GET',undefined,cookie)).status,200);
    assert.equal((await x.call('/admin/users','GET',undefined,cookie)).status,403);
   });
   await check(kind+' synthetic approval revoked after request blocks actual dispatch',async()=>{
    const c=await x.prepare(),j=await x.requestJob(c.id,kind);await x.f.owner.unsafe(`delete from public.${kind}_synthetic_approvals where consultation_id=$1`,[c.id]);
    const w=x.spawnWorker();assert.equal((await x.terminal(kind,j.job.id)).error_code,'CONFIG_BLOCKED');await stopChild(w.child);
   });
   // A malformed provider is test assembly only; production imports no injection.
   await check(kind+' untrusted provider output is terminal and originals cannot be modified',async()=>{
    const c=await x.prepare(),j=await x.requestJob(c.id,kind);
    if(kind==='footprint')await runFootprintJob({store:f,provider:v=>({...footprintWorkerProvider(config,v)!,analyze:async()=>({secret:'invalid'})})});
    else await runAiJob({store:a,provider:v=>({...aiWorkerProvider(config,v)!,generate:async()=>({kind:'RESPONSE',raw:'{}'})})});
    assert.equal((await x.row(kind,j.job.id)).error_code,'PROVIDER_OUTPUT_INVALID');assert.equal(await store.claim(),null);
    await assert.rejects(x.f.owner.unsafe(`update public.${kind}_jobs set input_hash=$2 where id=$1`,[j.job.id,'a'.repeat(64)]),{code:'23514'});
   });
  }
 }finally{await db.close();}
}
