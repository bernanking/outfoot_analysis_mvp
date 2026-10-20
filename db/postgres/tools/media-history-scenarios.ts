import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {prepareFootprintInput,prepareAiInput} from '@outfoot/api-core';
import type {createMediaFixture} from './media-fixture.ts';
import {withApiRole} from '../../../packages/server-adapters/src/postgres/stores.ts';
import {consultationOperations} from '../../../supabase/functions/api/database.ts';
import {readFootprintInput} from '../../../supabase/functions/api/footprintDatabase.ts';
import {readAiInput} from '../../../supabase/functions/api/aiDatabase.ts';
import {currentQuestionnaire} from '../../../packages/questionnaire-definitions/src/index.ts';
import {syntheticAnswers} from '../../../scripts/check-questionnaires.mjs';
type Check=(name:string,work:()=>Promise<void>)=>Promise<void>;
export async function historyScenarios(x:Awaited<ReturnType<typeof createMediaFixture>>,practitioner:string,check:Check,staffCookie:string){
 const c=await x.consultation(practitioner),id=randomUUID(),path=`${x.f.org}/${c.id}/${id}`,objectPath=path+'/'+randomUUID();
 // Explicit synthetic legacy-history injection; never presented as normal upload or migrated real data.
 await x.f.owner`insert into public.media_assets(id,organization_id,consultation_id,source,uploaded_by,request_key,media_type,laterality,mime_type,size_bytes,checksum,quarantine_bucket,quarantine_path,object_bucket,object_path)
 values(${id},${x.f.org},${c.id},'STAFF',${x.f.staff[0]!.id},${randomUUID()},'FOOTPRINT','LEFT','image/png',${x.png.length},${x.checksum},'outfoot-quarantine',${path},'outfoot-media',${objectPath})`;
 await x.track();
 const quarantine={provider:'S3' as const,bucket:x.s3.config.quarantineBucket,objectPath:path},object={provider:'S3' as const,bucket:x.s3.config.finalBucket,objectPath};
 await x.s3.upload(quarantine);
 const attest=async(ref:typeof object)=>{
  const d=await x.s3.adapter.inspectAndPromote({quarantine,object:ref,size:x.png.length,mime:'image/png',sha256:x.checksum});
  return x.f.owner.begin(async tx=>{await tx`set local role outfoot_storage_verifier`;const [r]=await tx`select file_storage.record_verified(${id},${x.checksum},${x.png.length},${d.width},${d.height},'primary-s3',${ref.bucket},${ref.objectPath},'SYNTHETIC_RELOCATION')::text as id`;return String(r!.id);});
 };
 const receipt=await attest(object);
 await withApiRole(x.db.sql,async tx=>{await tx`select file_storage.activate_pending(${id},${receipt},2,3)`;await tx`update public.media_assets set state='READY',version=2,width=2,height=3,completed_at=now() where id=${id}`;});
 const capture=()=>withApiRole(x.db.sql,async tx=>{
  const context=await consultationOperations().transactionFor(tx).lockConsultation(x.f.org,c.id);assert.ok(context);
  return {footprint:await prepareFootprintInput((await readFootprintInput(tx,context)).snapshot),ai:await prepareAiInput((await readAiInput(tx,context)).snapshot)};
 });
 const before=await capture();let fjob='',ajob='';
 await check('synthetic legacy v1 remains readable through a verified S3 registry mapping',async()=>{
  assert.equal(before.footprint.snapshot.schemaVersion,'footprint-input-v1');assert.equal(before.footprint.snapshot.feet.LEFT.media!.object.provider,'SUPABASE_STORAGE');
  const d=await x.call('/media/'+id+'/download');assert.equal(d.status,200);assert.deepEqual(Buffer.from(await (await fetch(d.json.data.url)).arrayBuffer()),x.png);
  const request={version:c.version,idempotencyKey:randomUUID()};
  const r=await x.call('/consultations/'+c.id+'/footprint-jobs','POST',request);assert.equal(r.status,202);fjob=r.json.data.job.id;
  // Synthetic terminal state injection: no dispatch, lease, Worker or provider execution.
  await x.f.owner`update public.footprint_jobs set status='FAILED',error_code='PROVIDER_FAILED',finished_at=clock_timestamp() where id=${fjob}`;
  const a=await x.call('/consultations/'+c.id+'/ai-jobs','POST',{...request,idempotencyKey:randomUUID()});assert.equal(a.status,202);ajob=a.json.data.job.id;
  await x.f.owner`update public.ai_jobs set status='FAILED',error_code='PROVIDER_FAILED',finished_at=clock_timestamp() where id=${ajob}`;
 });
 const stable=await capture(),moved={...object,objectPath:path+'/'+randomUUID()};await x.s3.track([moved]);
 await check('physical relocation preserves v1 footprint and full AI hashes and actual CURRENT queries',async()=>{
  const r=await attest(moved);
  const relocation=()=>x.f.owner.begin(async tx=>{await tx`set local role outfoot_storage_relocator`;await tx`select file_storage.activate_relocation(${id},${r},1)`;});
  const concurrent=await Promise.allSettled([relocation(),relocation(),x.call('/media/'+id+'/download')]);
  assert.equal(concurrent.slice(0,2).filter(v=>v.status==='fulfilled').length,1);assert.equal(concurrent.slice(0,2).filter(v=>v.status==='rejected').length,1);
  const read=concurrent[2];assert.ok(read?.status==='fulfilled'&&read.value&&'json' in read.value);assert.equal(read.value.status,200);
  assert.deepEqual(Buffer.from(await(await fetch(read.value.json.data.url)).arrayBuffer()),x.png);
  const after=await capture();assert.deepEqual(after,stable);
  for(const [kind,job] of [['footprint',fjob],['ai',ajob]]){const response=await x.call(`/consultations/${c.id}/${kind}-jobs/${job}`);assert.equal(response.status,200);assert.equal(response.json.data.jobs[0].currentness,'CURRENT');}
  const d=await x.call('/media/'+id+'/download');assert.equal(d.status,200);assert.deepEqual(Buffer.from(await (await fetch(d.json.data.url)).arrayBuffer()),x.png);
  await assert.rejects(x.f.owner.begin(async tx=>{await tx`set local role outfoot_storage_relocator`;await tx`select file_storage.activate_relocation(${id},${r},1)`;}),{code:'23514'});
 });
 await check('wrong checksum file and unverified receipt cannot activate and originals are immutable',async()=>{
  await assert.rejects(x.f.owner.begin(async tx=>{await tx`set local role outfoot_storage_verifier`;await tx`select file_storage.record_verified(${id},${'f'.repeat(64)},${x.png.length},2,3,'primary-s3',${object.bucket},${object.objectPath},'SYNTHETIC_RELOCATION')`;}),{code:'23514'});
  await assert.rejects(x.f.owner.begin(async tx=>{await tx`set local role outfoot_storage_relocator`;await tx`select file_storage.activate_relocation(${id},${randomUUID()},2)`;}),{code:'23514'});
  await assert.rejects(x.f.owner`update public.footprint_jobs set input_hash=${'f'.repeat(64)} where id=${fjob}`,{code:'23514'});
  await assert.rejects(x.f.owner`update file_storage.activations set revision=99 where media_id=${id}`,{code:'23514'});
 });
 await check('semantic quality changes still mark both historic results STALE',async()=>{
  assert.equal((await x.call('/media/'+id+'/assessment','PATCH',{version:0,quality:'USABLE',reason:null})).status,200);
  const after=await capture();assert.notEqual(after.footprint.inputSnapshotHash,stable.footprint.inputSnapshotHash);assert.notEqual(after.ai.inputSnapshotHash,stable.ai.inputSnapshotHash);
  for(const [kind,job] of [['footprint',fjob],['ai',ajob]])assert.equal((await x.call(`/consultations/${c.id}/${kind}-jobs/${job}`)).json.data.jobs[0].currentness,'STALE');
  const [stored]=await x.f.owner`select input_hash,input_snapshot from public.footprint_jobs where id=${fjob}`;assert.equal(stored!.input_hash,before.footprint.inputSnapshotHash);assert.deepEqual(stored!.input_snapshot,before.footprint.snapshot);
 });
 const link=(await x.call('/consultations/'+c.id+'/questionnaire-links','POST',{expectedOpenLinkId:null})).json.data;
 assert.equal((await x.call('/public/questionnaire/submit','POST',{token:link.token,submissionKey:randomUUID(),definitionVersion:currentQuestionnaire.version,answers:syntheticAnswers('M04B',['NAIL','PAIN_INSOLE']),mediaIds:[]},'')).status,201);
 const work=(await x.call('/consultations/'+c.id+'/work')).json.data;
 const visit={version:work.consultation.version,completionState:'DRAFT',confirmedTypes:['NAIL','PAIN_INSOLE'],fields:{V04:0},additionalAnswers:{},confirmations:{}};
 assert.equal((await x.call('/consultations/'+c.id+'/visit','PUT',visit,staffCookie)).status,200);
 // Own synthetic provenance approval, not clinical permission and not enabling a provider.
 await x.f.owner`insert into public.ai_synthetic_approvals(organization_id,consultation_id,version,scenario) select organization_id,id,analysis_input_version,'SUCCESS' from public.consultations where id=${c.id}`;
 const reportPath='/consultations/'+c.id+'/final-reports';
 const state=async()=>(await x.call(reportPath,'GET',undefined,staffCookie)).json.data;
 const content={decision:'ON_HOLD',internalConclusion:'M04B_INTERNAL_NOT_FOR_PRINT',customer:{summary:'합성 과거 고객 안내',direction:'',precautions:'합성 안내 검증용',followUpDate:null,followUpReason:'합성 미정 사유'},closureReason:'합성 보류 검증',revisionReason:'',sourceRunId:null};
 const save=async(value=content)=>{const v=await state();return x.call('/consultations/'+c.id+'/final-report-draft','PUT',{version:v.version,draftVersion:v.draft?.version??0,baseRevisionId:v.currentRevisionId,idempotencyKey:randomUUID(),content:value},staffCookie);};
 const finish=async()=>{const v=await state();return x.call(reportPath,'POST',{version:v.version,draftVersion:v.draft.version,baseRevisionId:v.currentRevisionId,idempotencyKey:randomUUID(),reviewed:true},staffCookie);};
 await check('draft becomes stale on real quality change and finalization rechecks the full input',async()=>{
  assert.equal((await save()).status,200);
  assert.equal((await x.call('/media/'+id+'/assessment','PATCH',{version:1,quality:'NEEDS_REVIEW',reason:null})).status,200);
  assert.equal((await finish()).status,409);
  await x.f.owner`insert into public.ai_synthetic_approvals(organization_id,consultation_id,version,scenario) select organization_id,id,analysis_input_version,'SUCCESS' from public.consultations where id=${c.id}`;
  assert.equal((await save()).status,200);assert.equal((await finish()).status,201);
 });
 await check('physical relocation preserves immutable final revision and customer-only print DTO',async()=>{
  const v=await state(),revision=v.currentRevisionId;
  const url='/consultations/'+c.id+'/print-view/'+revision,prior=(await x.call(url)).json.data;
  const third={...object,objectPath:path+'/'+randomUUID()};await x.s3.track([third]);const receipt=await attest(third);
  await x.f.owner.begin(async tx=>{await tx`set local role outfoot_storage_relocator`;await tx`select file_storage.activate_relocation(${id},${receipt},2)`;});
  assert.deepEqual((await x.call(url)).json.data,prior);assert.ok(!JSON.stringify(prior).includes('M04B_INTERNAL_NOT_FOR_PRINT'));
  assert.equal(prior.dataOrigin??prior.basis?.dataOrigin??prior.provenance?.dataOrigin,'SYNTHETIC');
  assert.equal((await save({...content,revisionReason:'합성 새 개정',customer:{...content.customer,summary:'합성 새 안내'}})).status,200);
  assert.equal((await x.call(url)).json.data.isCurrentRevision,true);assert.equal((await finish()).status,201);
  const old=(await x.call(url)).json.data;assert.equal(old.isCurrentRevision,false);assert.deepEqual(old.customer,prior.customer);assert.deepEqual(old.identity,prior.identity);
 });
}
