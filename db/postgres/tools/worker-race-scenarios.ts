import assert from 'node:assert/strict';
import {fork} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createWorkerDatabase,parseWorkerDatabaseConfig,createPostgresFootprintWorkerStore,createPostgresAiWorkerStore} from '../../../packages/server-adapters/src/postgres/worker.ts';
import {until,stopChild,sleep,type createWorkerFixture,type Kind} from './worker-fixture.ts';
type Check=(name:string,run:()=>Promise<void>)=>Promise<void>;
export async function raceScenarios(x:Awaited<ReturnType<typeof createWorkerFixture>>,check:Check){
 const db=createWorkerDatabase(parseWorkerDatabaseConfig(await x.readWorkerConfig(),'local'));
 const dir=await mkdtemp(join(tmpdir(),'outfoot-m05-races-'));
 async function hold(kind:Kind,phase='WAIT'){
  const child=fork('db/postgres/tools/worker-child.ts',[kind,phase,join(dir,randomUUID())],{execArgv:['--experimental-transform-types','--no-warnings'],stdio:['ignore','pipe','pipe','ipc']});x.children.push(child);
  let message:{point?:string;done?:boolean;failed?:boolean}|undefined;child.on('message',m=>{message=m as typeof message;});child.stdout?.on('data',()=>{});child.stderr?.on('data',()=>{});
  await until(async()=>message,m=>m?.point===phase);
  return {child,release:async()=>{child.send({resume:true});await until(async()=>message,m=>m?.done===true||m?.failed===true);assert.equal(message!.done,true);await until(async()=>child.exitCode,v=>v!==null);}};
 }
 const content=(sourceRunId:string|null)=>({decision:'NEEDS_MORE_INFO',internalConclusion:'M05 synthetic internal',customer:{summary:'합성 업무 검토',direction:'',precautions:'합성 검증용 문구',followUpDate:null,followUpReason:'합성 미정 사유'},closureReason:'',revisionReason:'',sourceRunId});
 async function save(c:string,source:string){
  const s=(await x.call('/consultations/'+c+'/final-reports','GET',undefined,x.staff.cookie)).json.data;
  const r=await x.call('/consultations/'+c+'/final-report-draft','PUT',{version:s.version,draftVersion:s.draft?.version??0,baseRevisionId:s.currentRevisionId,idempotencyKey:randomUUID(),content:content(source)},x.staff.cookie);assert.equal(r.status,200);
 }
 async function finalize(c:string){const s=(await x.call('/consultations/'+c+'/final-reports','GET',undefined,x.staff.cookie)).json.data;return x.call('/consultations/'+c+'/final-reports','POST',{version:s.version,draftVersion:s.draft.version,baseRevisionId:s.currentRevisionId,idempotencyKey:randomUUID(),reviewed:true},x.staff.cookie);}
 try{
  for(const kind of ['footprint','ai'] as const){
   const store=kind==='footprint'?createPostgresFootprintWorkerStore(db.sql):createPostgresAiWorkerStore(db.sql);
   await check(kind+' reassignment after claim prevents transmission using current staff rights',async()=>{
    const c=await x.prepare(),j=await x.requestJob(c.id,kind),claimed=await store.claim(),peer=await x.createStaff();
    assert.equal(claimed!.id,j.job.id);
    assert.equal((await x.call('/consultations/'+c.id,'PATCH',{version:await x.version(c.id),practitionerId:peer.user.id})).status,200);
    assert.equal(await store.startDispatch(j.job.id,claimed!.lockToken),false);assert.equal((await x.row(kind,j.job.id)).error_code,'ACCESS_REVOKED');
   });
   await check(kind+' organization update serializes with dispatch and blocks inactive organization',async()=>{
    const c=await x.prepare(),j=await x.requestJob(c.id,kind),claimed=await store.claim();assert.equal(claimed!.id,j.job.id);
    let release!:()=>void,locked!:()=>void;const gate=new Promise<void>(r=>{release=r;}),ready=new Promise<void>(r=>{locked=r;});
    const change=x.f.owner.begin(async tx=>{await tx`update public.organizations set status='INACTIVE' where id=${x.f.org}`;locked();await gate;});
    try{await ready;let finished=false;const dispatch=store.startDispatch(j.job.id,claimed!.lockToken).finally(()=>{finished=true;});await sleep(100);assert.equal(finished,false);release();await change;assert.equal(await dispatch,false);assert.equal((await x.row(kind,j.job.id)).error_code,'ACCESS_REVOKED');}
    finally{release();await change;await x.f.owner`update public.organizations set status='ACTIVE' where id=${x.f.org}`;}
   });
   await check(kind+' file replacement completes during provider wait and stored snapshot remains stale original',async()=>{
    const c=await x.prepare(),j=await x.requestJob(c.id,kind),p=await hold(kind),base='/consultations/'+c.id+'/media';
    const reserved=await x.call(base+'/upload-request','POST',{requestKey:randomUUID(),mediaType:'FOOTPRINT',laterality:'LEFT',toeNumber:null,mimeType:'image/png',sizeBytes:x.png.length,checksum:x.checksum,replaceAssetId:c.mediaId},x.staff.cookie);assert.equal(reserved.status,200);const id=reserved.json.data.asset.id;await x.track();
    assert.equal((await x.call(base+'/transfer','POST',{mediaId:id,base64:x.png.toString('base64')},x.staff.cookie)).status,200);
    assert.equal((await x.call(base+'/complete','POST',{mediaId:id},x.staff.cookie)).status,200);
    await p.release();const result=await x.row(kind,j.job.id);assert.equal(result.status,'SUCCEEDED');assert.equal(result.input_hash,j.job.inputSnapshotHash);
    assert.equal((await x.call(`/consultations/${c.id}/${kind}-jobs/${j.job.id}`)).json.data.jobs[0].currentness,'STALE');
   });
   await check(kind+' deletion while provider waits does not hold DB locks or resurrect consultation',async()=>{
    const c=await x.prepare(),j=await x.requestJob(c.id,kind),p=await hold(kind);
    assert.equal((await x.call('/consultations/'+c.id,'DELETE',{version:await x.version(c.id),reason:'M05 합성 전송 후 삭제',idempotencyKey:randomUUID()})).status,200);
    await p.release();const r=await x.row(kind,j.job.id);assert.equal(r.status,'SUCCEEDED');assert.equal(r.dispatch_state,'RESPONSE_STORED');
    assert.equal((await x.call(`/consultations/${c.id}/${kind}-jobs`)).status,404);
    const [state]=await x.f.owner`select deleted_at from public.consultations where id=${c.id}`;assert.ok(state!.deleted_at);
   });
  }
  for(const order of ['RESULT_FIRST','FINAL_FIRST'])await check(order+' footprint finish and finalization preserve committed basis and immutable customer report',async()=>{
   const c=await x.prepare(),w=x.spawnWorker(),f=await x.requestJob(c.id,'footprint');await x.terminal('footprint',f.job.id);
   const a=await x.requestJob(c.id,'ai');await x.terminal('ai',a.job.id);await stopChild(w.child);
   await save(c.id,a.job.id);const before=await x.version(c.id),next=await x.requestJob(c.id,'footprint'),p=await hold('footprint');
   if(order==='RESULT_FIRST'){
    await p.release();assert.equal(await x.version(c.id),before);
    const state=await x.call(`/consultations/${c.id}/ai-jobs/${a.job.id}`);assert.equal(state.json.data.jobs[0].currentness,'STALE');
    assert.equal((await finalize(c.id)).status,409);
    const [r]=await x.f.owner`select count(*)::int n from public.final_report_revisions where consultation_id=${c.id}`;assert.equal(r!.n,0);
   }else{
    const final=await finalize(c.id);assert.equal(final.status,201);const revision=final.json.data.revision;
    const printPath=`/consultations/${c.id}/print-view/${revision.id}`,prior=(await x.call(printPath)).json.data;
    await p.release();assert.equal((await x.row('footprint',next.job.id)).status,'SUCCEEDED');
    const after=(await x.call(printPath)).json.data;assert.deepEqual(after.customer,prior.customer);assert.deepEqual(after.identity,prior.identity);assert.equal(after.inputCurrentness,'STALE');
    const [r]=await x.f.owner`select report from public.final_report_revisions where id=${revision.id}`;assert.deepEqual(r!.report,revision);
    assert.equal((await x.call('/consultations/'+c.id)).json.data.consultation.status,'FINALIZED');
   }
  });
 }finally{await db.close();await rm(dir,{recursive:true,force:true});}
}
