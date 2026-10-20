import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {withApiRole} from '../../../packages/server-adapters/src/postgres/stores.ts';
import {stopChild,type createWorkerFixture} from './worker-fixture.ts';
type Check=(name:string,run:()=>Promise<void>)=>Promise<void>;
export async function fileScenarios(x:Awaited<ReturnType<typeof createWorkerFixture>>,check:Check){
 for(const legacy of [false,true]){
  const c=await x.prepare();let mediaId=c.mediaId;
  if(legacy){
   assert.equal((await x.call('/media/'+mediaId,'DELETE',{version:2},x.staff.cookie)).status,200);
   mediaId=randomUUID();const base=`${x.f.org}/${c.id}/${mediaId}`,objectPath=base+'/'+randomUUID();
   // New synthetic legacy-history fixture, never modifies an uploaded v2 original or reads Supabase.
   await x.f.owner`insert into public.media_assets(id,organization_id,consultation_id,source,uploaded_by,request_key,media_type,laterality,mime_type,size_bytes,checksum,quarantine_bucket,quarantine_path,object_bucket,object_path)
    values(${mediaId},${x.f.org},${c.id},'STAFF',${x.staff.user.id},${randomUUID()},'FOOTPRINT','LEFT','image/png',${x.png.length},${x.checksum},'outfoot-quarantine',${base},'outfoot-media',${objectPath})`;
   await x.track();
   const quarantine={provider:'S3' as const,bucket:x.s3.config.quarantineBucket,objectPath:base},object={provider:'S3' as const,bucket:x.s3.config.finalBucket,objectPath};await x.s3.upload(quarantine);
   await x.s3.adapter.inspectAndPromote({quarantine,object,size:x.png.length,mime:'image/png',sha256:x.checksum});
   const receipt=await x.f.owner.begin(async tx=>{await tx`set local role outfoot_storage_verifier`;return (await tx`select file_storage.record_verified(${mediaId},${x.checksum},${x.png.length},2,3,'primary-s3',${object.bucket},${object.objectPath},'SYNTHETIC_RELOCATION')::text id`)[0]!.id;});
   await withApiRole(x.db.sql,async tx=>{await tx`select file_storage.activate_pending(${mediaId},${receipt},2,3)`;await tx`update public.media_assets set state='READY',version=2,width=2,height=3,completed_at=now() where id=${mediaId}`;});
   assert.equal((await x.call('/media/'+mediaId+'/assessment','PATCH',{version:0,quality:'USABLE',reason:null},x.staff.cookie)).status,200);
   await x.approve(c.id,'footprint');await x.approve(c.id,'ai');
  }
  const label=legacy?'synthetic legacy v1':'API uploaded v2',w=x.spawnWorker();
  try{
   const f=await x.requestJob(c.id,'footprint'),fr=await x.terminal('footprint',f.job.id),a=await x.requestJob(c.id,'ai'),ar=await x.terminal('ai',a.job.id);
   await check(label+' actual Worker stores both original results and expected input version',async()=>{
    assert.equal(fr.status,'SUCCEEDED');assert.equal(ar.status,'SUCCEEDED');assert.equal(fr.input_snapshot.schemaVersion,legacy?'footprint-input-v1':'footprint-input-v2');
    assert.equal(fr.input_snapshot.feet.LEFT.media.object.provider,legacy?'SUPABASE_STORAGE':'S3');
   });
   await check(label+' physical relocation concurrent with query preserves hashes currentness and originals',async()=>{
    const version=await x.version(c.id),base=`${x.f.org}/${c.id}/${mediaId}`,quarantine={provider:'S3' as const,bucket:x.s3.config.quarantineBucket,objectPath:base},object={provider:'S3' as const,bucket:x.s3.config.finalBucket,objectPath:base+'/'+randomUUID()};
    await x.s3.track([quarantine,object]);await x.s3.upload(quarantine);
    await x.s3.adapter.inspectAndPromote({quarantine,object,size:x.png.length,mime:'image/png',sha256:x.checksum});
    const receipt=await x.f.owner.begin(async tx=>{await tx`set local role outfoot_storage_verifier`;return (await tx`select file_storage.record_verified(${mediaId},${x.checksum},${x.png.length},2,3,'primary-s3',${object.bucket},${object.objectPath},'SYNTHETIC_RELOCATION')::text id`)[0]!.id;});
    await Promise.all([x.f.owner.begin(async tx=>{await tx`set local role outfoot_storage_relocator`;await tx`select file_storage.activate_relocation(${mediaId},${receipt},1)`;}),x.call(`/consultations/${c.id}/footprint-jobs`),x.call(`/consultations/${c.id}/ai-jobs`)]);
    for(const [kind,j] of [['footprint',f.job],['ai',a.job]] as const){const r=await x.call(`/consultations/${c.id}/${kind}-jobs/${j.id}`);assert.equal(r.json.data.jobs[0].currentness,'CURRENT');assert.equal(r.json.data.jobs[0].inputSnapshotHash,j.inputSnapshotHash);}
    assert.equal(await x.version(c.id),version);assert.deepEqual(await x.row('footprint',f.job.id),fr);assert.deepEqual(await x.row('ai',a.job.id),ar);
    const url=await x.call('/media/'+mediaId+'/download');assert.deepEqual(Buffer.from(await(await fetch(url.json.data.url)).arrayBuffer()),x.png);
   });
   await check(label+' visit revision and file quality changes invalidate full inputs without rewriting results',async()=>{
    const work=(await x.call('/consultations/'+c.id+'/work','GET',undefined,x.staff.cookie)).json.data;
    assert.equal((await x.call('/consultations/'+c.id+'/visit','PUT',{version:work.consultation.version,completionState:'DRAFT',confirmedTypes:['NAIL','PAIN_INSOLE'],fields:{V04:1},additionalAnswers:{},confirmations:{}},x.staff.cookie)).status,200);
    assert.equal((await x.call('/media/'+mediaId+'/assessment','PATCH',{version:1,quality:'NEEDS_REVIEW',reason:null},x.staff.cookie)).status,200);
    for(const [kind,j] of [['footprint',f.job],['ai',a.job]] as const)assert.equal((await x.call(`/consultations/${c.id}/${kind}-jobs/${j.id}`)).json.data.jobs[0].currentness,'STALE');
    assert.deepEqual(await x.row('footprint',f.job.id),fr);assert.deepEqual(await x.row('ai',a.job.id),ar);
   });
  }finally{await stopChild(w.child);}
 }
}
