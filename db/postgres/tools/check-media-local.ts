import {mediaFailureScenarios} from "./media-failure-scenarios.ts";
import {publicMediaScenarios} from "./media-public-scenarios.ts";
import {historyScenarios} from "./media-history-scenarios.ts";
import {ingressScenarios} from './media-ingress-scenarios.ts';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createMediaFixture} from './media-fixture.ts';
import {withApiRole} from '../../../packages/server-adapters/src/postgres/stores.ts';
import {HeadObjectCommand} from '@aws-sdk/client-s3';
import {mediaLimits,type MediaAsset} from '@outfoot/contracts';
let count=0,stage='prepare';
const check=async(name:string,work:()=>Promise<void>)=>{stage=name;await work();count++;console.log('PASS '+name);};
try{
 if(process.argv.includes('--recover')){await (await import('./media-recovery.ts')).recoverMedia();}else{
 const x=await createMediaFixture();
 try{
  const staff=await x.staff(),peer=await x.staff(),c=await x.consultation(staff.user.id),base='/consultations/'+c.id+'/media';
  const body=(extra={})=>({requestKey:randomUUID(),mediaType:'FOOTPRINT',laterality:'LEFT',toeNumber:null,mimeType:'image/png',sizeBytes:x.png.length,checksum:x.checksum,replaceAssetId:null,...extra});
  const reserve=async(b=body(),cookie=x.adminCookie)=>{const r=await x.call(base+'/upload-request','POST',b,cookie);await x.track();return r;};
  const transfer=(id:string,base64=x.png.toString('base64'),cookie=x.adminCookie)=>x.call(base+'/transfer','POST',{mediaId:id,base64},cookie);
  const complete=(id:string,cookie=x.adminCookie)=>x.call(base+'/complete','POST',{mediaId:id},cookie);
  let left:MediaAsset;const initial=body();
  await check('health distinguishes storage access from absent Worker/business readiness',async()=>{const r=await x.call('/health');assert.equal(r.json.data.runtimeChecks.storage,'CONFIGURED');assert.equal(r.json.data.runtimeChecks.businessReady,false);});
  await check('actual staff reservation transfer READY and signed read preserve exact bytes',async()=>{
   const r=await reserve(initial,staff.cookie);assert.equal(r.status,200);left=r.json.data.asset;assert.equal(r.json.data.transport,'NODE_JSON');assert.ok(r.json.data.uploadUrl.startsWith(x.server.url));
   assert.equal((await transfer(left.id,undefined,staff.cookie)).status,200);const ready=await complete(left.id,staff.cookie);assert.equal(ready.status,200);left=ready.json.data;assert.equal(left.status,'READY');
   const d=await x.call('/media/'+left.id+'/download');assert.equal(d.status,200);const response=await fetch(d.json.data.url);assert.equal(response.status,200);assert.deepEqual(Buffer.from(await response.arrayBuffer()),x.png);
  });
  await check('same key converges and changed content conflicts without duplicate audit',async()=>{
   const results=await Promise.all([reserve(initial,staff.cookie),reserve(initial,staff.cookie)]);assert.ok(results.every(r=>r.json.data.asset.id===left.id));
   assert.equal((await reserve({...initial,checksum:'a'.repeat(64)},staff.cookie)).json.error.code,'REQUEST_KEY_REUSED');
   const [r]=await x.f.owner`select count(*)::int n from public.audit_logs where entity_id=${left.id} and action='MEDIA_COMPLETED'`;assert.equal(r!.n,1);
  });
  await check('D30 peer can read but cannot modify; anonymous and scope injection are rejected',async()=>{
   assert.equal((await x.call('/media/'+left.id+'/download','GET',undefined,peer.cookie)).status,200);
   assert.equal((await reserve(body({laterality:'RIGHT'}),peer.cookie)).status,403);
   assert.equal((await reserve(body({provider:'S3'}))).status,400);
   assert.equal((await x.call(base,'GET',undefined,'')).status,401);
  });
  await check('least privilege API cannot attest map relocate or mutate histories',async()=>{
   for(const work of [()=>withApiRole(x.db.sql,tx=>tx`select file_storage.record_verified(${left.id}::uuid,${x.checksum},${x.png.length},2,3,'primary-s3',${x.s3.config.finalBucket},'x','UPLOAD')`),
    ()=>withApiRole(x.db.sql,tx=>tx`delete from file_storage.locations`),()=>withApiRole(x.db.sql,tx=>tx`select file_storage.activate_relocation(${left.id}::uuid,${randomUUID()}::uuid,1)`),()=>x.db.sql`set role outfoot_storage_verifier`])await assert.rejects(work,{code:'42501'});
   await assert.rejects(x.f.owner`update file_storage.locations set checksum=${'b'.repeat(64)} where media_id=${left.id}`,{code:'23514'});
  });
  await check('foreign organization and disabled employee cannot obtain file or transfer authority',async()=>{
   const foreign=x.f.staff[1]!,cookie=await x.login(foreign.loginId,foreign.password);
   assert.equal((await x.call('/media/'+left.id+'/download','GET',undefined,cookie)).status,404);
   assert.equal((await reserve(body(),cookie)).status,404);
   const disabled=await x.staff();
   assert.equal((await x.call('/admin/users/'+disabled.user.id,'PATCH',{version:disabled.user.version,status:'INACTIVE'},x.adminCookie,randomUUID())).status,200);
   assert.ok([401,403].includes((await x.call('/media/'+left.id+'/download','GET',undefined,disabled.cookie)).status));
  });
  let right:MediaAsset;const rightBody=body({laterality:'RIGHT'});
  await check('concurrent reservation and transfer converge to one immutable object',async()=>{
   const rs=await Promise.all([reserve(rightBody),reserve(rightBody)]);assert.equal(rs[0]!.json.data.asset.id,rs[1]!.json.data.asset.id);right=rs[0]!.json.data.asset;
   const ts=await Promise.all([transfer(right.id),transfer(right.id)]);assert.ok(ts.every(r=>r.status===200));
   const cs=await Promise.all([complete(right.id),complete(right.id)]);assert.ok(cs.every(r=>r.status===200));right=cs[0]!.json.data;
   const [r]=await x.f.owner`select count(*)::int n from file_storage.activations where media_id=${right.id}`;assert.equal(r!.n,1);
  });
  await check('decoded over-limit bytes and malformed images fail before object storage',async()=>{
   const r=await reserve(body({mediaType:'FOOT_PHOTO',laterality:'UNSPECIFIED'}));const id=r.json.data.asset.id;
   for(const value of [Buffer.alloc(mediaLimits.maxBytes+1).toString('base64'),'%%%%',Buffer.alloc(x.png.length).toString('base64')])assert.equal((await transfer(id,value)).status,400);
   const [m]=await x.f.owner`select quarantine_path from public.media_assets where id=${id}`;
   await assert.rejects(x.s3.bootstrap.send(new HeadObjectCommand({Bucket:x.s3.config.quarantineBucket,Key:m!.quarantine_path})),(e:unknown)=>(e as {$metadata?:{httpStatusCode:number}}).$metadata?.httpStatusCode===404);
  });
  await check('new S3 references persist in versioned footprint and full AI snapshots without Worker execution',async()=>{
   const current=(await x.call('/consultations/'+c.id)).json.data.consultation;
   const f=await x.call('/consultations/'+c.id+'/footprint-jobs','POST',{version:current.version,idempotencyKey:randomUUID()});assert.equal(f.status,202);
   const [row]=await x.f.owner`select input_snapshot from public.footprint_jobs where id=${f.json.data.job.id}`;
   assert.equal(row!.input_snapshot.schemaVersion,'footprint-input-v2');assert.equal(row!.input_snapshot.feet.RIGHT.media.object.refVersion,'media-ref-v2');
   await x.f.owner`update public.footprint_jobs set status='FAILED',error_code='PROVIDER_FAILED',finished_at=clock_timestamp() where id=${f.json.data.job.id}`;
   const ai=await x.call('/consultations/'+c.id+'/ai-jobs','POST',{version:current.version,idempotencyKey:randomUUID()});assert.equal(ai.status,202);
   await x.f.owner`update public.ai_jobs set status='FAILED',error_code='PROVIDER_FAILED',finished_at=clock_timestamp() where id=${ai.json.data.job.id}`;
  });
  await check('quality slots replacement removal retain original metadata and physical bytes',async()=>{
   assert.equal((await x.call('/media/'+left.id+'/assessment','PATCH',{version:0,quality:'USABLE',reason:null})).status,200);
   const r=await reserve(body({replaceAssetId:left.id}));const replacement=r.json.data.asset;
   assert.equal((await transfer(replacement.id)).status,200);assert.equal((await complete(replacement.id)).status,200);
   assert.equal((await x.call('/media/'+left.id+'/download')).status,404);
   const [m]=await x.f.owner`select object_path,state from public.media_assets where id=${left.id}`;assert.equal(m!.state,'REPLACED');
   assert.ok((await x.s3.bootstrap.send(new HeadObjectCommand({Bucket:x.s3.config.finalBucket,Key:m!.object_path}))).ContentLength);
   assert.equal((await x.call('/media/'+replacement.id,'DELETE',{version:2})).status,200);
   assert.equal((await x.call(base+'/slots/LEFT','PUT',{version:0,state:'NOT_PROVIDED',reason:null})).status,200);
  });
  await publicMediaScenarios(x,staff.user.id,check);
  await ingressScenarios(x,staff.user.id,check);
  await mediaFailureScenarios(x,staff,peer.user.id,check);
  await historyScenarios(x,staff.user.id,check,staff.cookie);
  console.log('M04B actual Auth/DB/HTTP/S3 scenarios: '+count);
 }finally{await x.close();console.log('CLEANUP owned DB/S3 fixture and processes');}
}
}catch(e){const a=e as {actual?:unknown;expected?:unknown};console.error('M04B_CHECK_FAILED '+stage+' '+((e as {code?:string}).code??'')+' '+(typeof a.actual==='number'&&typeof a.expected==='number'?`numeric ${a.actual}/${a.expected}`:a.actual!==undefined?'assertion':'setup')+' '+(e instanceof Error?e.name:'unknown')+' '+(e instanceof Error&&/^[A-Z_]+$/.test(e.message)?e.message:''));process.exitCode=1;}
