// Real Docker API boundary tests. Legacy rows and gates below are explicitly synthetic SQL injection.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {HeadObjectCommand} from '@aws-sdk/client-s3';
import {fixture,until} from './fixture.ts';
import {buckets,s3Client,connect,compose,sleep,docker} from './target.ts';
import {createS3MediaStorage} from '../../packages/server-adapters/src/storage/s3.ts';
import {sha} from '../storage-local/src/fixture.ts';
import {ingressScenarios} from '../../db/postgres/tools/media-ingress-scenarios.ts';
import {publicMediaScenarios} from '../../db/postgres/tools/media-public-scenarios.ts';
import {createStaff,job,preparedFinal,finalBody,finalize,visit,remove,fail} from './e2e-support.ts';
import {recoveryImage} from './recovery-image.ts';
import {currentQuestionnaire} from '../../packages/questionnaire-definitions/src/index.ts';
import {syntheticAnswers} from '../../scripts/check-questionnaires.mjs';
import {mediaLimits} from '@outfoot/contracts';
let stage='setup',count=0;const check=async(name:string,fn:()=>Promise<void>)=>{stage=name;await fn();count++;console.log('PASS boundary '+name);};
try{
 const x=await fixture(),client=await s3Client(x.s),checksum=sha(x.png),peer=await createStaff(x);
 const adapter=createS3MediaStorage({endpoint:'https://127.0.0.1:'+x.s.ports.s3,region:'us-east-1',credentials:x.s.s3.app,quarantineBucket:buckets.quarantine,finalBucket:buckets.final,forcePathStyle:true});
 let harness:Awaited<ReturnType<typeof recoveryImage>>|undefined;
 try{
  const reusable={...x,f:{owner:x.owner,org:x.org},server:{url:x.origin},s3:{bootstrap:client,config:{quarantineBucket:buckets.quarantine,finalBucket:buckets.final}},checksum,track:async()=>{}};
  await ingressScenarios(reusable as unknown as Parameters<typeof ingressScenarios>[0],x.staff.user.id,check);
  await publicMediaScenarios(reusable as unknown as Parameters<typeof publicMediaScenarios>[0],x.staff.user.id,check);
  const reserve=async(publicLink=false)=>{const c=await x.consultation(),base='/consultations/'+c.id+'/media',link=publicLink?(await x.call('/consultations/'+c.id+'/questionnaire-links','POST',{expectedOpenLinkId:null})).json.data:undefined,route=link?'/public/questionnaire/media':base,extra=link?{token:link.token}:{};
   const r=await x.call(route+'/upload-request','POST',{...extra,requestKey:randomUUID(),mediaType:'FOOT_PHOTO',laterality:'LEFT',mimeType:'image/png',sizeBytes:x.png.length,checksum},link?'':x.staff.cookie);assert.equal(r.status,200);const id=r.json.data.asset.id;assert.equal((await x.call(route+'/transfer','POST',{...extra,mediaId:id,base64:x.png.toString('base64')},link?'':x.staff.cookie)).status,200);return{c,base,id,link,complete:()=>x.call(route+'/complete','POST',{...extra,mediaId:id},link?'':x.staff.cookie)};};
  const stored=async(id:string)=>(await x.owner`select m.state,(select count(*)::int from file_storage.activations where media_id=m.id) activations,(select count(*)::int from audit_logs where entity_id=m.id and action='MEDIA_COMPLETED') audits,m.object_path from media_assets m where m.id=${id}`)[0]!;
  await check('concurrent reservation transfer and completion converge with one activation and audit',async()=>{const c=await x.consultation(),base='/consultations/'+c.id+'/media',body={requestKey:randomUUID(),mediaType:'FOOT_PHOTO',laterality:'LEFT',mimeType:'image/png',sizeBytes:x.png.length,checksum};const rs=await Promise.all([x.call(base+'/upload-request','POST',body),x.call(base+'/upload-request','POST',body)]);assert.ok(rs.every(r=>r.status===200));const id=rs[0]!.json.data.asset.id;assert.equal(rs[1]!.json.data.asset.id,id);assert.equal((await x.call(base+'/upload-request','POST',{...body,checksum:'a'.repeat(64)})).status,409);for(const [action,extra] of [['transfer',{base64:x.png.toString('base64')}],['complete',{}]] as const){const replies=await Promise.all([x.call(base+'/'+action,'POST',{mediaId:id,...extra}),x.call(base+'/'+action,'POST',{mediaId:id,...extra})]);assert.ok(replies.every(r=>r.status===200));}const r=await stored(id);assert.equal(r.activations,1);assert.equal(r.audits,1);});
  await check('decoded byte limit invalid image and client storage assertions are rejected',async()=>{
   const c=await x.consultation(),base='/consultations/'+c.id+'/media',body={requestKey:randomUUID(),mediaType:'FOOT_PHOTO',laterality:'LEFT',mimeType:'image/png',sizeBytes:x.png.length,checksum};
   for(const extra of [{provider:'S3'},{objectPath:'injected'},{verified:true}])assert.equal((await x.call(base+'/upload-request','POST',{...body,...extra},x.staff.cookie)).status,400);
   const r=await x.call(base+'/upload-request','POST',body,x.staff.cookie);assert.equal(r.status,200);const id=r.json.data.asset.id;
   for(const base64 of [Buffer.alloc(mediaLimits.maxBytes+1).toString('base64'),'%%%%',Buffer.alloc(x.png.length).toString('base64')])assert.equal((await x.call(base+'/transfer','POST',{mediaId:id,base64},x.staff.cookie)).status,400);
   const [m]=await x.owner`select quarantine_path from media_assets where id=${id}`;await assert.rejects(client.send(new HeadObjectCommand({Bucket:buckets.quarantine,Key:m!.quarantine_path})),(e:unknown)=>(e as {$metadata?:{httpStatusCode:number}}).$metadata?.httpStatusCode===404);
  });
  await check('deleted consultation denies new URLs while issued short-lived URL remains separate',async()=>{const c=await x.prepare(),r=await x.call('/media/'+c.mediaId+'/download'),url=r.json.data.url;assert.equal(new URL(url).searchParams.get('X-Amz-Expires'),'60');assert.equal((await remove(x,c.id)).status,200);assert.equal((await x.call('/media/'+c.mediaId+'/download')).status,404);assert.deepEqual(Buffer.from(await(await fetch(url)).arrayBuffer()),x.png);});
  await check('expired and reissued links cannot reuse old file authority',async()=>{const p=await reserve(true);await x.owner`update questionnaire_links set expires_at=clock_timestamp()+interval '300 milliseconds' where id=${p.link.consultation.questionnaireLink.id}`;await sleep(400);assert.equal((await p.complete()).status,409);const next=await x.call(`/consultations/${p.c.id}/questionnaire-links`,'POST',{expectedOpenLinkId:p.link.consultation.questionnaireLink.id});assert.equal(next.status,201);assert.equal((await x.call('/public/questionnaire/media/list','POST',{token:p.link.token},'')).status,409);assert.equal((await x.call('/public/questionnaire/media/download','POST',{token:next.json.data.token,mediaId:p.id},'')).status,404);});
  await check('actual API connection cannot fabricate registry evidence or read Auth secrets',async()=>{
   const out=await docker(['exec',x.s.containers.api!,'node','--input-type=module','-e',`import{readFile}from'node:fs/promises';import pg from'pg';const c=JSON.parse(await readFile('/run/outfoot/api.json','utf8'));const p=new pg.Client({host:c.host,port:c.port,database:c.database,user:c.username,password:c.password,ssl:{rejectUnauthorized:true,ca:c.ca}});try{await p.connect();await p.query('set role outfoot_api');for(const q of ["select password from staff_auth.account","delete from file_storage.locations","set role outfoot_storage_verifier","select file_storage.activate_relocation('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002',1)","select file_storage.record_verified('00000000-0000-4000-8000-000000000001','x',1,1,1,'x','x','x','UPLOAD')"]){try{await p.query(q);throw Error('UNEXPECTED_ALLOW')}catch(e){if(e.code!=='42501')throw Error('DENIAL_MISMATCH')}}console.log('DENIED')}finally{await p.end()}`]);assert.equal(out,'DENIED');
  });
  for(const kind of ['READY','AUDIT'])await check(kind+' failure after final S3 storage rolls DB changes back and replays safely',async()=>{
   const p=await reserve(),table=kind==='READY'?'media_assets':'audit_logs';await x.owner.unsafe(`alter table ${table} add constraint m06b_media_fault check(${kind==='READY'?`id<>'${p.id}'::uuid or state<>'READY'`:`entity_id<>'${p.id}'::uuid or action<>'MEDIA_COMPLETED'`}) not valid`);
   try{assert.equal((await p.complete()).status,500);const r=await stored(p.id);assert.equal(r.state,'PENDING');assert.equal(r.activations,0);assert.equal(r.audits,0);assert.equal((await client.send(new HeadObjectCommand({Bucket:buckets.final,Key:r.object_path}))).ContentLength,x.png.length);}finally{await x.owner.unsafe(`alter table ${table} drop constraint m06b_media_fault`);}
   assert.equal((await p.complete()).status,200);assert.equal((await p.complete()).status,200);assert.equal((await stored(p.id)).audits,1);
  });
  for(const kind of ['ASSIGNEE','ORGANIZATION','DELETE','LINK','SUBMIT'] as const)await check('completion rechecks '+kind+' after unlocked storage phase',async()=>{
   const p=await reserve(kind==='LINK'||kind==='SUBMIT'),blocker=await connect(x.s);let release!:()=>void,ready!:()=>void;const gate=new Promise<void>(r=>release=r),locked=new Promise<void>(r=>ready=r);
   await x.owner.unsafe(`create function file_storage.m06b_pause() returns trigger language plpgsql set search_path=pg_catalog as $$begin if new.media_id='${p.id}'::uuid then perform pg_advisory_xact_lock(17006,42);end if;return new;end$$;create trigger m06b_pause before insert on file_storage.locations for each row execute function file_storage.m06b_pause()`);
   const hold=blocker.begin(async tx=>{await tx`select pg_advisory_xact_lock(17006,42)`;ready();await gate;});await locked;const pending=p.complete();
   try{
    await until(async()=>(await x.owner`select 1 from pg_locks where locktype='advisory' and classid=17006 and objid=42 and not granted`).length,Boolean);
    if(kind==='ASSIGNEE')assert.equal((await x.call('/consultations/'+p.c.id,'PATCH',{version:await x.version(p.c.id),practitionerId:peer.user.id})).status,200);
    if(kind==='ORGANIZATION')await x.owner`update organizations set status='INACTIVE' where id=${x.org}`;
    if(kind==='DELETE')assert.equal((await remove(x,p.c.id)).status,200);
    if(kind==='LINK')assert.equal((await x.call(`/consultations/${p.c.id}/questionnaire-links/${p.link.consultation.questionnaireLink.id}/revoke`,'POST',{})).status,200);
    if(kind==='SUBMIT')assert.equal((await x.call('/public/questionnaire/submit','POST',{token:p.link.token,submissionKey:randomUUID(),definitionVersion:currentQuestionnaire.version,answers:syntheticAnswers('M06B',['NAIL','PAIN_INSOLE']),mediaIds:[]},'')).status,201);
    release();await hold;assert.ok([401,403,404,409].includes((await pending).status));assert.equal((await stored(p.id)).state,'PENDING');assert.equal((await stored(p.id)).activations,0);
   }finally{release();await hold;await pending;await blocker.end({timeout:2});await x.owner.unsafe('drop trigger m06b_pause on file_storage.locations;drop function file_storage.m06b_pause()');if(kind==='ORGANIZATION')await x.owner`update organizations set status='ACTIVE' where id=${x.org}`;}
  });
  for(const legacy of [false,true]){
   const c=await x.prepare(!legacy);let mediaId=c.mediaId;
   const promote=async(id:string,key:string)=>{const path=`${x.org}/${c.id}/${id}`,q={provider:'S3' as const,bucket:buckets.quarantine,objectPath:path},o={provider:'S3' as const,bucket:buckets.final,objectPath:key};await adapter.stageBytes({quarantine:q,bytes:x.png,size:x.png.length,mime:'image/png',sha256:checksum});const v=await adapter.inspectAndPromote({quarantine:q,object:o,size:x.png.length,mime:'image/png',sha256:checksum});return x.owner.begin(async tx=>{await tx`set local role outfoot_storage_verifier`;return String((await tx`select file_storage.record_verified(${id},${checksum},${x.png.length},${v.width},${v.height},'primary-s3',${buckets.final},${key},'SYNTHETIC_RELOCATION')::text id`)[0]!.id);});};
   if(legacy){mediaId=randomUUID();const path=`${x.org}/${c.id}/${mediaId}`,key=path+'/'+randomUUID();await x.owner`insert into media_assets(id,organization_id,consultation_id,source,uploaded_by,request_key,media_type,laterality,mime_type,size_bytes,checksum,quarantine_bucket,quarantine_path,object_bucket,object_path) values(${mediaId},${x.org},${c.id},'STAFF',${x.staff.user.id},${randomUUID()},'FOOTPRINT','LEFT','image/png',${x.png.length},${checksum},'outfoot-quarantine',${path},'outfoot-media',${key})`;const receipt=await promote(mediaId,key);await x.owner.begin(async tx=>{await tx`set local role outfoot_api`;await tx`select file_storage.activate_pending(${mediaId!},${receipt},2,3)`;await tx`update media_assets set state='READY',version=2,width=2,height=3,completed_at=now() where id=${mediaId!}`;});assert.equal((await x.call('/media/'+mediaId+'/assessment','PATCH',{version:0,quality:'USABLE',reason:null},x.staff.cookie)).status,200);}
   const f=await job(x,c.id,'footprint'),a=await job(x,c.id,'ai');
   await check((legacy?'legacy v1':'uploaded v2')+' actual jobs and physical relocation preserve full input hashes',async()=>{
    assert.equal(f.status,'SUCCEEDED');assert.equal(a.status,'SUCCEEDED');const before=await x.owner`select input_snapshot,input_hash,result from footprint_jobs where id=${f.id}`;assert.equal(before[0]!.input_snapshot.schemaVersion,legacy?'footprint-input-v1':'footprint-input-v2');const version=await x.version(c.id),receipt=await promote(mediaId!,`${x.org}/${c.id}/${mediaId}/${randomUUID()}`);
    const move=()=>x.owner.begin(async tx=>{await tx`set local role outfoot_storage_relocator`;await tx`select file_storage.activate_relocation(${mediaId!},${receipt},1)`;});const rs=await Promise.allSettled([move(),move(),x.call('/media/'+mediaId+'/download')]);assert.equal(rs.slice(0,2).filter(r=>r.status==='fulfilled').length,1);
    for(const [k,j] of [['footprint',f],['ai',a]] as const){const r=(await x.call(`/consultations/${c.id}/${k}-jobs/${j.id}`)).json.data.jobs[0];assert.equal(r.currentness,'CURRENT');assert.equal(r.inputSnapshotHash,j.inputSnapshotHash);}assert.equal(await x.version(c.id),version);assert.deepEqual(await x.owner`select input_snapshot,input_hash,result from footprint_jobs where id=${f.id}`,before);
    const url=(await x.call('/media/'+mediaId+'/download')).json.data.url;assert.deepEqual(Buffer.from(await(await fetch(url)).arrayBuffer()),x.png);
    await assert.rejects(x.owner.begin(async tx=>{await tx`set local role outfoot_storage_verifier`;await tx`select file_storage.record_verified(${mediaId!},${'f'.repeat(64)},${x.png.length},2,3,'primary-s3',${buckets.final},${`${x.org}/${c.id}/${mediaId}/${randomUUID()}`},'SYNTHETIC_RELOCATION')`;}),{code:'23514'});
   });
   await check((legacy?'legacy v1':'uploaded v2')+' semantic visit and quality change remains STALE',async()=>{assert.equal((await visit(x,c.id)).status,200);assert.equal((await x.call('/media/'+mediaId+'/assessment','PATCH',{version:1,quality:'NEEDS_REVIEW',reason:null},x.staff.cookie)).status,200);for(const [k,j] of [['footprint',f],['ai',a]] as const)assert.equal((await x.call(`/consultations/${c.id}/${k}-jobs/${j.id}`)).json.data.jobs[0].currentness,'STALE');});
  }
  harness=await recoveryImage(x.s);
  for(const kind of ['footprint','ai'] as const){
   for(const phase of ['A','WAIT'] as const)await check(kind+' deletion '+phase+' preserves dispatch truth and does not hold business locks',async()=>{
    const c=await x.prepare();await compose(x.s,['stop','worker','worker2']);const r=await x.call(`/consultations/${c.id}/${kind}-jobs`,'POST',{version:await x.version(c.id),idempotencyKey:randomUUID()},x.staff.cookie);assert.equal(r.status,202);const child=await harness!.launch(kind,phase);await until(async()=>(await child.read('point.json')).length,Boolean);
    assert.equal((await remove(x,c.id)).status,200);await child.release();assert.equal(await docker(['wait',child.id]),'0');const [v]=await x.owner.unsafe(`select status,dispatch_state,error_code from ${kind}_jobs where id=$1`,[r.json.data.job.id]);assert.equal(v!.dispatch_state,phase==='A'?'NOT_SENT':'RESPONSE_STORED');if(phase==='A')assert.equal(v!.error_code,'ACCESS_REVOKED');else assert.equal(v!.status,'SUCCEEDED');assert.equal((await x.call('/consultations/'+c.id)).status,404);await compose(x.s,['start','worker','worker2']);
   });
  }
  for(const order of ['RESULT_FIRST','FINAL_FIRST'])await check(order+' result storage and finalization bind correct immutable evidence',async()=>{
   const c=await preparedFinal(x);await compose(x.s,['stop','worker','worker2']);const r=await x.call(`/consultations/${c.id}/footprint-jobs`,'POST',{version:await x.version(c.id),idempotencyKey:randomUUID()},x.staff.cookie);assert.equal(r.status,202);const child=await harness!.launch('footprint','WAIT');await until(async()=>(await child.read('point.json')).length,Boolean);
   if(order==='RESULT_FIRST'){await child.release();assert.equal(await docker(['wait',child.id]),'0');assert.equal((await x.call(`/consultations/${c.id}/final-reports`,'POST',await finalBody(x,c.id),x.staff.cookie)).status,409);}else{const revision=await finalize(x,c.id),url=`/consultations/${c.id}/print-view/${revision.id}`,before=(await x.call(url)).json.data;await child.release();assert.equal(await docker(['wait',child.id]),'0');const after=(await x.call(url)).json.data;assert.deepEqual(after.customer,before.customer);assert.deepEqual(after.identity,before.identity);assert.equal(after.inputCurrentness,'STALE');}
   await compose(x.s,['start','worker','worker2']);
  });
  await check('current assignee changed before finalize cannot use old draft rights',async()=>{const c=await preparedFinal(x),body=await finalBody(x,c.id);assert.equal((await x.call('/consultations/'+c.id,'PATCH',{version:await x.version(c.id),practitionerId:peer.user.id})).status,200);assert.equal((await x.call(`/consultations/${c.id}/final-reports`,'POST',body,x.staff.cookie)).status,403);});
  await check('simultaneous visit edit and finalization serialize without stale confirmation',async()=>{
   const c=await preparedFinal(x),body=await finalBody(x,c.id),version=await x.version(c.id);const [f,v]=await Promise.all([x.call(`/consultations/${c.id}/final-reports`,'POST',body,x.staff.cookie),visit(x,c.id,4,version)]);
   assert.ok(f.status===201&&[403,409].includes(v.status)||f.status===409&&v.status===200);const n=Number((await x.owner`select count(*) from final_report_revisions where consultation_id=${c.id}`)[0]!.count);assert.equal(n,f.status===201?1:0);
  });
  await check('file READY completion racing finalization cannot confirm changed input',async()=>{
   const c=await preparedFinal(x),base='/consultations/'+c.id+'/media',r=await x.call(base+'/upload-request','POST',{requestKey:randomUUID(),mediaType:'FOOTPRINT',laterality:'LEFT',mimeType:'image/png',sizeBytes:x.png.length,checksum,replaceAssetId:c.mediaId},x.staff.cookie);assert.equal(r.status,200);const id=r.json.data.asset.id;assert.equal((await x.call(base+'/transfer','POST',{mediaId:id,base64:x.png.toString('base64')},x.staff.cookie)).status,200);const body=await finalBody(x,c.id);
   const [f,m]=await Promise.all([x.call(`/consultations/${c.id}/final-reports`,'POST',body,x.staff.cookie),x.call(base+'/complete','POST',{mediaId:id},x.staff.cookie)]);assert.ok(f.status===201&&[403,409].includes(m.status)||f.status===409&&m.status===200);
  });
  console.log('M06B additional boundary scenarios: '+count);
 }finally{await harness?.close();await compose(x.s,['start','worker','worker2']);await sleep(200);adapter.close();client.destroy();await x.close();console.log('CLEAN M06B boundaries');}
}catch(e){fail(e,stage);}
