/* eslint-disable @typescript-eslint/no-explicit-any -- bounded synthetic history DTOs, never emitted */
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {join} from 'node:path';
import {PutObjectCommand,GetObjectCommand} from '@aws-sdk/client-s3';
import {sourceTarget as source,type State} from './target.ts';
import {primaryRestore} from './restore-store.ts';
import {createRestoreSuite,type Control,type Manifest} from './restore-suite.ts';
import {png,sha} from '../storage-local/src/fixture.ts';
import {until} from './fixture.ts';
import {prepareFootprintInput} from '../../packages/api-core/src/modules/footprints/input.ts';
import {fail} from './e2e-support.ts';
const suite=createRestoreSuite('history');let stage='history setup',count=0;
const check=async(name:string,fn:()=>Promise<void>)=>{stage=name;await fn();count++;console.log('PASS recovery history '+name);};
function client(port:number){const origin='http://127.0.0.1:'+port;let cookie='';const request=(path:string,method='GET',body?:unknown)=>fetch(origin+'/api/v1'+path,{method,signal:AbortSignal.timeout(20000),headers:{origin,...(cookie?{cookie}:{}),...(body===undefined?{}:{'content-type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)})});return{async call(path:string,method='GET',body?:unknown){const r=await request(path,method,body);return{status:r.status,json:await r.json()};},async login(a:{loginId:string;password:string}){const r=await request('/auth/login','POST',a);assert.equal(r.status,200);cookie=r.headers.getSetCookie().map(v=>v.split(';')[0]).join('; ');}};}
try{
 let q:any,s:State,h:any,c:Control,m:Manifest,base:string;
 if(process.argv.includes('--resume')){q=JSON.parse(await source.privateRead(join(primaryRestore.controlDir,'scenario.json')));s=await source.load();h=JSON.parse(await source.privateRead(join(suite.controlDir,'scenario.json')));c=await suite.loadControl();m=await suite.validateBackup(c);base='/consultations/'+h.consultationId;assert.equal(h.batch,c.batch);await suite.stopped(source,s);}
 else{
 const firstControl=await primaryRestore.loadControl(),first=await primaryRestore.restored.load();await primaryRestore.restored.stop(first);await primaryRestore.stopped(primaryRestore.restored,first);
 q=JSON.parse(await source.privateRead(join(primaryRestore.controlDir,'scenario.json')));s=await source.up();
 // Source Worker remains fenced. Only API may run while every recovery instance is stopped.
 await suite.privateWrite(join(source.dir,'restore-fence.json'),{batch:firstControl.batch,source:s.token,mode:'HISTORY_API_ONLY'});await source.waitServices(s);await source.compose(s,['start','api']);await until(()=>fetch('http://127.0.0.1:'+s.ports.api+'/api/v1/live').then(r=>r.status).catch(()=>0),v=>v===200);
 const api=client(s.ports.api);await api.login({loginId:q.staff.loginId,password:q.staff.password});const db=await source.connect(s),storage=await source.s3Client(s);const checksum=sha(png),id=q.public.id,org=q.orgs[0];base='/consultations/'+id;
 h={sourceBatch:firstControl.batch,orgs:q.orgs,staff:q.staff,admin:q.admin,consultationId:id,archive:q.archive};
 try{
 await check('new writes in first recovery never reached original DB',async()=>{assert.equal((await db`select count(*)::int n from patients where id=${q.targetOnlyPatient}`)[0]!.n,0);await source.attest(s);});
 let current=(await api.call(base)).json.data.consultation.version;
 assert.equal((await api.call(base+'/visit','PUT',{version:current,completionState:'DRAFT',confirmedTypes:['NAIL','PAIN_INSOLE'],fields:{V04:0},additionalAnswers:{},confirmations:{}})).status,200);
 await check('API replacement removal quality and slot history with preserved final bytes',async()=>{
  async function upload(replaceAssetId:string|null){const r=await api.call(base+'/media/upload-request','POST',{requestKey:randomUUID(),mediaType:'FOOT_PHOTO',laterality:'RIGHT',toeNumber:null,mimeType:'image/png',sizeBytes:png.length,checksum,replaceAssetId});assert.equal(r.status,200);const mediaId=r.json.data.asset.id;assert.equal((await api.call(base+'/media/transfer','POST',{mediaId,base64:png.toString('base64')})).status,200);assert.equal((await api.call(base+'/media/complete','POST',{mediaId})).status,200);return mediaId;}
  h.replaced=await upload(null);assert.equal((await api.call('/media/'+h.replaced+'/assessment','PATCH',{version:0,quality:'USABLE',reason:null})).status,200);h.removed=await upload(h.replaced);assert.equal((await api.call('/media/'+h.removed,'DELETE',{version:2})).status,200);assert.equal((await api.call(base+'/media/slots/RIGHT','PUT',{version:0,state:'CAPTURE_UNAVAILABLE',reason:'M06C 합성 촬영 불가'})).status,200);
 });
 await check('explicit synthetic legacy v1 reference actual bytes and API snapshot hash',async()=>{
  h.legacyMedia=randomUUID();const path=org+'/'+id+'/'+h.legacyMedia,key=path+'/'+randomUUID();
  await db`insert into media_assets(id,organization_id,consultation_id,source,uploaded_by,request_key,media_type,laterality,mime_type,size_bytes,checksum,quarantine_bucket,quarantine_path,object_bucket,object_path) values(${h.legacyMedia},${org},${id},'STAFF',${q.staff.id},${randomUUID()},'FOOTPRINT','LEFT','image/png',${png.length},${checksum},'outfoot-quarantine',${path},'outfoot-media',${key})`;
  await storage.send(new PutObjectCommand({Bucket:source.buckets.final,Key:key,Body:png,IfNoneMatch:'*',ContentType:'image/png'}));const bytes=await storage.send(new GetObjectCommand({Bucket:source.buckets.final,Key:key}));assert.equal(sha(await bytes.Body!.transformToByteArray()),checksum);
  const receipt=await db.begin(async tx=>{await tx`set local role outfoot_storage_verifier`;return (await tx`select file_storage.record_verified(${h.legacyMedia},${checksum},${png.length},2,3,'primary-s3',${source.buckets.final},${key},'SYNTHETIC_RELOCATION')::text id`)[0]!.id;});
  await db.begin(async tx=>{await tx`set local role outfoot_api`;await tx`select file_storage.activate_pending(${h.legacyMedia},${receipt},2,3)`;await tx`update media_assets set state='READY',version=2,width=2,height=3,completed_at=now() where id=${h.legacyMedia}`;});
  assert.equal((await api.call('/media/'+h.legacyMedia+'/assessment','PATCH',{version:0,quality:'USABLE',reason:null})).status,200);current=(await api.call(base)).json.data.consultation.version;
  await db`insert into footprint_synthetic_approvals(organization_id,consultation_id,version,scenario) values(${org},${id},${current},'SUCCESS')`;
  h.jobRequest={version:current,idempotencyKey:randomUUID()};const r=await api.call(base+'/footprint-jobs','POST',h.jobRequest);assert.equal(r.status,202);h.jobId=r.json.data.job.id;
  const [j]=await db`select input_snapshot,input_hash from footprint_jobs where id=${h.jobId}`;assert.equal(j!.input_snapshot.schemaVersion,'footprint-input-v1');assert.equal((await prepareFootprintInput(j!.input_snapshot)).inputSnapshotHash,j!.input_hash);h.jobBefore=(await api.call(base+'/footprint-jobs/'+h.jobId)).json.data.jobs[0];h.version=current;
 });
 await check('same-byte physical relocation keeps v1 snapshot hash currentness and consultation version',async()=>{
  const key=org+'/'+id+'/'+h.legacyMedia+'/'+randomUUID();await storage.send(new PutObjectCommand({Bucket:source.buckets.final,Key:key,Body:png,IfNoneMatch:'*',ContentType:'image/png'}));
  const receipt=await db.begin(async tx=>{await tx`set local role outfoot_storage_verifier`;return(await tx`select file_storage.record_verified(${h.legacyMedia},${checksum},${png.length},2,3,'primary-s3',${source.buckets.final},${key},'SYNTHETIC_RELOCATION')::text id`)[0]!.id;});
  await db.begin(async tx=>{await tx`set local role outfoot_storage_relocator`;await tx`select file_storage.activate_relocation(${h.legacyMedia},${receipt},1)`;});assert.equal((await api.call(base)).json.data.consultation.version,h.version);assert.deepEqual((await api.call(base+'/footprint-jobs/'+h.jobId)).json.data.jobs[0],h.jobBefore);
 });
 }finally{storage.destroy();await db.end({timeout:2});}
 await source.compose(s,['stop','api']);c=await suite.initialize(s);h.batch=c.batch;await suite.privateWrite(join(suite.controlDir,'scenario.json'),h);const backupStart=Date.now();m=await suite.makeBackup(c,s,q.orgs);h.backupSeconds=(Date.now()-backupStart)/1000;
 // A post-cutoff business write is deliberately excluded and detected, never silently recovered.
 await suite.privateWrite(join(source.dir,'restore-fence.json'),{batch:c.batch,source:s.token,mode:'HISTORY_API_ONLY'});await source.compose(s,['start','api']);await until(()=>fetch('http://127.0.0.1:'+s.ports.api+'/api/v1/live').then(r=>r.status).catch(()=>0),v=>v===200);await api.login(q.admin);
 const later=await api.call('/patients','POST',{name:'M06C cutoff 이후 합성 자료',phone:'01070706125'});assert.equal(later.status,201);h.postCutoff=later.json.data.patient.id;h.postCutoffAt=new Date().toISOString();await source.compose(s,['stop','api']);await suite.privateWrite(join(source.dir,'restore-fence.json'),{batch:c.batch,source:s.token});await source.stop(s);await suite.privateWrite(join(suite.controlDir,'scenario.json'),h);
 }
 stage='independent history target preparation';const start=Date.now(),target=await suite.restored.up();stage='history DB apply';await suite.applyRestore(c,target);await suite.restoreObjects(c,target);await suite.compareInventory(c,target,m);await suite.verifyKeys(target);await suite.allowApi(c,target);h.restoreSeconds=(Date.now()-start)/1000;await suite.privateWrite(join(suite.controlDir,'scenario.json'),h);
 const restoredApi=client(target.ports.api);await until(()=>fetch('http://127.0.0.1:'+target.ports.api+'/api/v1/live').then(r=>r.status).catch(()=>0),v=>v===200);await restoredApi.login({loginId:q.staff.loginId,password:q.staff.password});const targetDb=await suite.restored.connect(target);
 try{
 await check('second independent full restore retains v1 job and all physical history without execution',async()=>{assert.deepEqual((await restoredApi.call(base+'/footprint-jobs/'+h.jobId)).json.data.jobs[0],h.jobBefore);assert.equal((await restoredApi.call(base)).json.data.consultation.version,h.version);assert.equal((await restoredApi.call('/media/'+h.legacyMedia+'/download')).status,200);const states=await targetDb`select id,state from media_assets where id in (${h.replaced},${h.removed})`;assert.equal(states.find(r=>r.id===h.replaced)?.state,'REPLACED');assert.equal(states.find(r=>r.id===h.removed)?.state,'REMOVED');await suite.verifyObjects(c,target);await suite.stopped(suite.restored,target,['worker','worker2']);});
 await check('post-cutoff patient and authentication events loss is detected as outside backup',async()=>{assert.equal((await targetDb`select count(*)::int n from patients where id=${h.postCutoff}`)[0]!.n,0);assert.equal((await restoredApi.call('/patients/'+h.postCutoff)).status,404);assert.ok(Date.parse(h.postCutoffAt)>Date.parse(m.cutoff));});
 await check('restored idempotency same request converges and different content conflicts',async()=>{const r=await restoredApi.call(base+'/footprint-jobs','POST',h.jobRequest);assert.equal(r.status,200);assert.equal(r.json.data.job.id,h.jobId);assert.equal((await restoredApi.call(base+'/footprint-jobs','POST',{...h.jobRequest,version:h.jobRequest.version+1})).status,409);});
 await check('invalid registry evidence and unknown mapping cannot activate or overwrite originals',async()=>{await assert.rejects(targetDb.begin(async tx=>{await tx`set local role outfoot_storage_verifier`;await tx`select file_storage.record_verified(${h.legacyMedia},${'0'.repeat(64)},73,2,3,'primary-s3',${source.buckets.final},${q.orgs[1]+'/'+h.consultationId+'/'+h.legacyMedia+'/'+randomUUID()},'SYNTHETIC_RELOCATION')`;}));await assert.rejects(targetDb`update file_storage.locations set checksum=${'0'.repeat(64)} where media_id=${h.legacyMedia}`);await assert.rejects(targetDb.begin(async tx=>{await tx`set local role outfoot_api`;await tx`select file_storage.activate_pending(${h.legacyMedia},${randomUUID()},2,3)`;}));});
 }finally{await targetDb.end({timeout:2});}
 await suite.privateWrite(join(suite.controlDir,'results.json'),{checks:count,backupSeconds:h.backupSeconds,restoreSeconds:h.restoreSeconds,cutoff:m.cutoff,postCutoffAt:h.postCutoffAt,tables:m.inventory.tables.length,rows:m.inventory.tables.reduce((n,t)=>n+t.count,0),objects:m.files.length,bytes:m.files.reduce((n,f)=>n+f.bytes,0)});console.log('M06C history/cutoff checks: '+count);
}catch(e){if(e instanceof Error&&/^M06[A-C]_[A-Z_]+$/.test(e.message))console.error(e.message);fail(e,stage);}
