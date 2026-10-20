import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createServer,request as httpRequest} from 'node:http';
import {HeadObjectCommand} from '@aws-sdk/client-s3';
import type {createMediaFixture} from './media-fixture.ts';
import {connectTarget,loadTarget} from './target.ts';
import {commitFault} from './media-commit-fault.ts';
import {currentQuestionnaire} from '../../../packages/questionnaire-definitions/src/index.ts';
import {syntheticAnswers} from '../../../scripts/check-questionnaires.mjs';
type Check=(name:string,work:()=>Promise<void>)=>Promise<void>;
export async function mediaFailureScenarios(x:Awaited<ReturnType<typeof createMediaFixture>>,staff:{user:{id:string};cookie:string},peer:string,check:Check){
 const reserve=async(actor=staff,publicLink=false)=>{const c=await x.consultation(actor.user.id),base='/consultations/'+c.id+'/media';
  const link=publicLink?(await x.call('/consultations/'+c.id+'/questionnaire-links','POST',{expectedOpenLinkId:null})).json.data:undefined;
  const route=link?'/public/questionnaire/media':base,extra=link?{token:link.token}:{};
  const r=await x.call(route+'/upload-request','POST',{...extra,requestKey:randomUUID(),mediaType:'FOOT_PHOTO',laterality:'LEFT',mimeType:'image/png',sizeBytes:x.png.length,checksum:x.checksum});assert.equal(r.status,200);const id=r.json.data.asset.id;await x.track();
  assert.equal((await x.call(route+'/transfer','POST',{...extra,mediaId:id,base64:x.png.toString('base64')})).status,200);
  return {c,base,id,link,complete:()=>x.call(route+'/complete','POST',{...extra,mediaId:id},actor.cookie)};};
 const stored=async(id:string)=>{const [r]=await x.f.owner`select m.state,(select count(*)::int from file_storage.activations where media_id=m.id) as activations,(select count(*)::int from public.audit_logs where entity_id=m.id and action='MEDIA_COMPLETED') as audits,m.object_path from public.media_assets m where m.id=${id}`;return r!;};
 for(const kind of ['READY','AUDIT'] as const)await check(kind+' failure rolls READY activation version and audit back while retaining immutable final bytes',async()=>{
  const p=await reserve(),table=kind==='READY'?'media_assets':'audit_logs',constraint='m04b_fault_'+randomUUID().replaceAll('-','');
  await x.f.owner.unsafe(`alter table public.${table} add constraint ${constraint} check (${kind==='READY'?`id <> '${p.id}'::uuid or state <> 'READY'`:`entity_id <> '${p.id}'::uuid or action <> 'MEDIA_COMPLETED'`}) not valid`);
  try{assert.equal((await p.complete()).status,500);const r=await stored(p.id);assert.equal(r.state,'PENDING');assert.equal(r.activations,0);assert.equal(r.audits,0);
   assert.equal((await x.s3.bootstrap.send(new HeadObjectCommand({Bucket:x.s3.config.finalBucket,Key:r.object_path}))).ContentLength,x.png.length);
  }finally{await x.f.owner.unsafe(`alter table public.${table} drop constraint ${constraint}`);}
  assert.equal((await p.complete()).status,200);assert.equal((await stored(p.id)).audits,1);
 });
 await check('real HTTP response socket loss after commit is recovered by same completion without duplicate audit',async()=>{
  const p=await reserve(),proxy=createServer((req,res)=>{
   const upstream=httpRequest(x.server.url+req.url,{method:req.method,headers:{...req.headers,host:new URL(x.server.url).host}},r=>{r.resume();r.on('end',()=>res.destroy());});
   upstream.on('error',()=>res.destroy());req.pipe(upstream);
  });await new Promise<void>(r=>proxy.listen(0,'127.0.0.1',r));
  try{await assert.rejects(fetch('http://127.0.0.1:'+(proxy.address() as {port:number}).port+'/api/v1'+p.base+'/complete',{method:'POST',headers:{origin:x.server.url,cookie:staff.cookie,'content-type':'application/json'},body:JSON.stringify({mediaId:p.id})}));}
  finally{proxy.closeAllConnections();await new Promise<void>(r=>proxy.close(()=>r()));}
  assert.equal((await stored(p.id)).state,'READY');assert.equal((await p.complete()).status,200);assert.equal((await stored(p.id)).audits,1);
 });
 await check('actual PostgreSQL COMMIT acknowledgement loss preserves READY and replay does not duplicate audit',async()=>{
  const p=await reserve();await commitFault(x,p.base+'/complete',p.id,staff.cookie);
 });
 // Pause only this synthetic verifier INSERT after actual S3 promotion. No business row transaction is held during S3 I/O.
 for(const kind of ['ASSIGNEE','ORGANIZATION','DELETE','STAFF','LINK','SUBMIT'] as const)await check('completion rechecks '+kind+' changed during real storage phase',async()=>{
  const actor=kind==='STAFF'?await x.staff():staff;
  const p=await reserve(actor,kind==='LINK'||kind==='SUBMIT'),blocker=await connectTarget(await loadTarget(),'outfoot_bootstrap');let release!:()=>void,ready!:()=>void;
  const gate=new Promise<void>(r=>release=r),locked=new Promise<void>(r=>ready=r);
  await x.f.owner.unsafe(`create function file_storage.m04b_pause() returns trigger language plpgsql set search_path=pg_catalog as $$begin if new.media_id='${p.id}'::uuid then perform pg_advisory_xact_lock(17004,40);end if;return new;end$$;create trigger m04b_pause before insert on file_storage.locations for each row execute function file_storage.m04b_pause()`);
  const hold=blocker.begin(async tx=>{await tx`select pg_advisory_xact_lock(17004,40)`;ready();await gate;});await locked;const pending=p.complete();
  try{
   let waiting=false;for(let i=0;i<80;i++){waiting=(await x.f.owner`select 1 from pg_locks where locktype='advisory' and classid=17004 and objid=40 and not granted`).length>0;if(waiting)break;await new Promise(r=>setTimeout(r,20));}assert.ok(waiting);
   const detail=(await x.call('/consultations/'+p.c.id)).json.data.consultation;
   if(kind==='ASSIGNEE')assert.equal((await x.call('/consultations/'+p.c.id,'PATCH',{version:detail.version,practitionerId:peer})).status,200);
   if(kind==='ORGANIZATION')await x.f.owner`update public.organizations set status='INACTIVE' where id=${x.f.org}`;
   if(kind==='DELETE')assert.equal((await x.call('/consultations/'+p.c.id,'DELETE',{version:detail.version,idempotencyKey:randomUUID(),reason:'M04B 합성 삭제 경합'})).status,200);
   if(kind==='STAFF'){const [u]=await x.f.owner`select version from public.app_users where id=${actor.user.id}`;assert.equal((await x.call('/admin/users/'+actor.user.id,'PATCH',{version:u!.version,status:'INACTIVE'},x.adminCookie,randomUUID())).status,200);}
   if(kind==='LINK')assert.equal((await x.call('/consultations/'+p.c.id+'/questionnaire-links/'+p.link.consultation.questionnaireLink.id+'/revoke','POST',{})).status,200);
   if(kind==='SUBMIT')assert.equal((await x.call('/public/questionnaire/submit','POST',{token:p.link.token,submissionKey:randomUUID(),definitionVersion:currentQuestionnaire.version,answers:syntheticAnswers('M04B',['NAIL','PAIN_INSOLE']),mediaIds:[]},'')).status,201);
   release();await hold;const r=await pending;assert.ok([401,403,404,409].includes(r.status));assert.equal((await stored(p.id)).state,'PENDING');assert.equal((await stored(p.id)).activations,0);
  }finally{release();await hold;await pending;await blocker.end({timeout:2});await x.f.owner.unsafe('drop trigger m04b_pause on file_storage.locations;drop function file_storage.m04b_pause()');if(kind==='ORGANIZATION')await x.f.owner`update public.organizations set status='ACTIVE' where id=${x.f.org}`;}
 });
 await check('concurrent replacement completions cannot replace a superseded original twice',async()=>{
  const old=await reserve();assert.equal((await old.complete()).status,200);
  const replacement=async()=>{const r=await x.call(old.base+'/upload-request','POST',{requestKey:randomUUID(),mediaType:'FOOT_PHOTO',laterality:'LEFT',mimeType:'image/png',sizeBytes:x.png.length,checksum:x.checksum,replaceAssetId:old.id},staff.cookie);assert.equal(r.status,200);const id=r.json.data.asset.id;await x.track();assert.equal((await x.call(old.base+'/transfer','POST',{mediaId:id,base64:x.png.toString('base64')},staff.cookie)).status,200);return id;};
  const a=await replacement(),b=await replacement();
  const responses=await Promise.all([x.call(old.base+'/complete','POST',{mediaId:a},staff.cookie),x.call(old.base+'/complete','POST',{mediaId:b})]);
  assert.equal(responses.filter(r=>r.status===200).length,1);assert.equal(responses.filter(r=>r.status===409).length,1);
  const states=await x.f.owner`select state from public.media_assets where id in(${a},${b})`;
  assert.equal(states.filter(r=>r.state==='READY').length,1);assert.equal(states.filter(r=>r.state==='PENDING').length,1);
  assert.equal((await stored(old.id)).state,'REPLACED');
 });
}
