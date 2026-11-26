import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {apiConfigPath} from './api-local.ts';
import {projectionHash} from './sql-projection.ts';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import type postgres from 'postgres';
import {createPatientService,createConsultationService,createPublicQuestionnaireService,createVisitService,createWebCryptoPhoneProtector,
 createFootprintJobService,createAiJobService,createFinalReportService,createAdminRecordsService,type StaffPrincipal} from '@outfoot/api-core';
import * as stores from '../../../packages/server-adapters/src/postgres/stores.ts';
import {currentQuestionnaire} from '@outfoot/questionnaire-definitions';
import {syntheticAnswers} from '../../../scripts/check-questionnaires.mjs';

// No Auth, Storage or Worker is instantiated. Test-only principals and metadata
// fixtures exercise existing SQL/core contracts through the restricted API login.
export async function adapterScenarios(sql:postgres.Sql,owner:postgres.Sql,check:(name:string,work:()=>Promise<unknown>)=>Promise<void>) {
 const run=randomUUID(),org=randomUUID(),other=randomUUID();let seeded=false;
 const staff=(role:'ADMIN'|'PRACTITIONER',organizationId=org):StaffPrincipal=>({authUserId:randomUUID(),appUserId:randomUUID(),organizationId,organizationName:'M02B SYNTHETIC',role,loginId:'m02b'+randomBytes(5).toString('hex'),displayName:'M02B synthetic',passwordChangeRequired:false});
 const admin=staff('ADMIN'),practitioner=staff('PRACTITIONER'),peer=staff('PRACTITIONER'),outsider=staff('ADMIN',other);
 const phone=createWebCryptoPhoneProtector({encryptionKey:randomBytes(32),lookupKey:randomBytes(32)});
 const patients=createPatientService({store:stores.createPostgresPatientStore(sql),phone});
 const consultations=createConsultationService({store:stores.createPostgresConsultationStore(sql),phone});
 const questionnaires=createPublicQuestionnaireService({store:stores.createPostgresPublicQuestionnaireStore(sql)});
 const visits=createVisitService({store:stores.createPostgresVisitStore(sql),phone});
 const footprint=createFootprintJobService(stores.createPostgresFootprintJobStore(sql),{appEnv:'local',mockEnabled:true});
 const ai=createAiJobService(stores.createPostgresAiJobStore(sql),{appEnv:'local',mockEnabled:true});
 const reports=createFinalReportService(stores.createPostgresFinalReportStore(sql),{appEnv:'local',mockEnabled:true});
 const records=createAdminRecordsService(stores.createPostgresAdminRecordsStore(sql));
 const media=stores.createPostgresMediaStore(sql);
 const request=()=>randomUUID();
 const denied=(p:Promise<unknown>,code:string)=>assert.rejects(p,e=>(e as {code?:string}).code===code);
 try {
  await owner`insert into public.organizations(id,name) values(${org},${'M02B SYNTHETIC '+run}),(${other},${'M02B SYNTHETIC '+run})`;seeded=true;
  for(const p of [admin,practitioner,peer,outsider])await owner`insert into public.app_users(id,organization_id,auth_user_id,login_id,display_name,role) values(${p.appUserId},${p.organizationId},${p.authUserId},${p.loginId},${p.displayName},${p.role})`;
  await check('staff lookup and account list use current DB identity and Date/null conversions',async()=>{
   const directory=stores.createPostgresStaffDirectory(sql);
   assert.equal((await directory.findByAuthUserId(practitioner.authUserId))?.role,'PRACTITIONER');
   assert.equal(await directory.findByAuthUserId(randomUUID()),null);
   const accounts=await stores.createPostgresAccountStore(sql).listByOrganization(org);assert.equal(accounts.length,3);assert.ok(accounts.every(a=>typeof a.createdAt==='string'));
   await owner`update public.app_users set status='INACTIVE' where id=${peer.appUserId}`;
   assert.equal((await directory.findByAuthUserId(peer.authUserId))?.status,'INACTIVE');
   await owner`update public.app_users set status='ACTIVE' where id=${peer.appUserId}`;
  });
  const input={name:'M02B 합성 고객',phone:'01000001234'};
  const patient=(await patients.create(practitioner,input,request())).patient;
  await check('phone bytea encryption roundtrip, lookup, duplicates and cross-organization isolation',async()=>{
   assert.equal((await patients.get(practitioner,patient.id)).data.patient.phone.status,'AVAILABLE');
   assert.equal((await patients.search(practitioner,{query:input.phone})).data.patients.length,1);
   await denied(patients.create(practitioner,input,request()),'PATIENT_DUPLICATE_CANDIDATES');
   assert.equal((await patients.search(outsider,{query:input.phone})).data.patients.length,0);
   await denied(patients.get(outsider,patient.id),'NOT_FOUND');
   const [p]=await owner`select phone_encrypted,phone_lookup_hash from public.patients where id=${patient.id}`;
   assert.ok(p.phone_encrypted instanceof Uint8Array);assert.ok(!Buffer.from(p.phone_encrypted).includes(Buffer.from(input.phone)));assert.match(p.phone_lookup_hash,/^[a-f0-9]{64}$/);
  });
  const createBody={expectedSequence:1,requestKey:request()};
  const c=(await consultations.create(practitioner,patient.id,createBody,request())).data.consultation;
  await check('consultation duplicate keys and sequence conflicts preserve one immutable intake',async()=>{
   const repeated=await Promise.all([1,2].map(()=>consultations.create(practitioner,patient.id,createBody,request())));
   assert.ok(repeated.every(r=>r.data.consultation.id===c.id));
   await denied(consultations.create(practitioner,patient.id,{...createBody,expectedSequence:2},request()),'REQUEST_KEY_REUSED');
   await denied(consultations.create(practitioner,patient.id,{...createBody,requestKey:request()},request()),'SEQUENCE_CONFLICT');
   assert.equal((await consultations.search(practitioner,{query:"' OR 1=1 --"})).data.consultations.length,0);
   await denied(consultations.issueLink(peer,c.id,{expectedOpenLinkId:null},request()),'FORBIDDEN');
  });
  const link=await consultations.issueLink(practitioner,c.id,{expectedOpenLinkId:null},request());
  const submission={token:link.token,submissionKey:request(),definitionVersion:currentQuestionnaire.version,answers:syntheticAnswers('M02B',['NAIL','PAIN_INSOLE'])};
  await check('public questionnaire SQL/core submission, concurrent replay and JSON arrays preserve patient answers',async()=>{
   const responses=await Promise.all([1,2].map(()=>questionnaires.submit(submission,request())));
   assert.equal(responses.filter(r=>r.status===201).length,1);
   const [s]=await owner`select answers,definition_version from public.questionnaire_submissions where consultation_id=${c.id}`;
   assert.deepEqual(s.answers,submission.answers);assert.equal(s.definition_version,currentQuestionnaire.version);
   await denied(questionnaires.submit({...submission,submissionKey:request()},request()),'QUESTIONNAIRE_ALREADY_SUBMITTED');
  });
  const revisedAnswers={...submission.answers,C02:'합성 수정 답변'};
  await check('questionnaire revision updates one answer row and rejects stale revisions',async()=>{
   assert.equal((await questionnaires.open({token:link.token})).data.revision?.version,1);
   const edit={...submission,answers:revisedAnswers,submissionKey:request(),expectedSubmissionVersion:1};
   assert.equal((await questionnaires.submit(edit,request())).status,201);
   await denied(questionnaires.submit({...edit,submissionKey:request()},request()),'VERSION_CONFLICT');
   assert.equal((await questionnaires.submit(submission,request())).status,200);
   const stored=await owner`select answers,revision from public.questionnaire_submissions where consultation_id=${c.id}`;
   assert.equal(stored.length,1);
   assert.equal(stored[0].revision,2);
   assert.deepEqual(stored[0].answers,revisedAnswers);
  });
  const payload={completionState:'DRAFT',confirmedTypes:['NAIL','PAIN_INSOLE'],fields:{V04:0},additionalAnswers:{},confirmations:{}};
  const work=await visits.get(practitioner,c.id);
  await visits.save(practitioner,c.id,{version:work.consultation.version,...payload},request());
  await check('visit revisions, zero/null/array values and original answers remain distinct',async()=>{
   const v=await visits.get(practitioner,c.id);assert.equal(v.visit?.version,1);assert.equal(v.visit?.fields.V04,0);
   assert.deepEqual(v.visit?.confirmedTypes,['NAIL','PAIN_INSOLE']);
   await visits.save(practitioner,c.id,{version:v.consultation.version,...payload,fields:{V04:1}},request());
   const rows=await owner`select version,fields from public.visit_records where consultation_id=${c.id} order by version`;
   assert.deepEqual(rows.map(r=>r.fields.V04),[0,1]);
   assert.deepEqual((await owner`select answers from public.questionnaire_submissions where consultation_id=${c.id}`)[0].answers,revisedAnswers);
   await denied(visits.save(practitioner,c.id,{version:v.consultation.version,...payload,fields:{V04:2}},request()),'VERSION_CONFLICT');
  });
  const version=(await visits.get(practitioner,c.id)).consultation.version;
  await owner`insert into public.ai_synthetic_approvals(organization_id,consultation_id,version,scenario) values(${org},${c.id},${version},'SUCCESS')`;
  await owner`insert into public.footprint_synthetic_approvals(organization_id,consultation_id,version,scenario) values(${org},${c.id},${version},'SUCCESS')`;
  const fpRequest={version,idempotencyKey:request()},aiRequest={version,idempotencyKey:request()};
  const fp=(await footprint.request(practitioner,c.id,fpRequest,request())).job;
  const aj=(await ai.request(practitioner,c.id,aiRequest,request())).job;
  await check('analysis request JSON snapshots, duplicate keys, origins and NOT_SENT are preserved without worker execution',async()=>{
   assert.equal(fp.provenance.kind,'MOCK');assert.equal(aj.provenance.kind,'MOCK');
   assert.equal(fp.status,'QUEUED');assert.equal(aj.dispatchState,'NOT_SENT');assert.equal(aj.attempt,0);
   assert.equal((await ai.request(practitioner,c.id,aiRequest,request())).job.id,aj.id);
   await denied(ai.request(practitioner,c.id,{...aiRequest,version:version+1},request()),'REQUEST_KEY_REUSED');
   const [j]=await owner`select input_snapshot,request_payload from public.ai_jobs where id=${aj.id}`;
   assert.equal(typeof j.input_snapshot,'object');assert.equal(j.input_snapshot.dataOrigin,'SYNTHETIC');assert.equal(j.request_payload.version,version);
   assert.equal((await ai.list(practitioner,c.id)).jobs[0].currentness,'CURRENT');
  });
  const mediaId=randomUUID();
  await check('media metadata retains legacy stable references and left/right quality/slot revisions (no object IO)',async()=>{
   await media.transaction(async tx=>{
    await tx.lockStaff(org,[practitioner.appUserId]);await tx.lockConsultation(org,c.id);
    const path=`${org}/${c.id}/${mediaId}`;
    const asset=await tx.insertMedia({id:mediaId,organizationId:org,consultationId:c.id,source:'STAFF',questionnaireLinkId:null,uploadedBy:practitioner.appUserId,
     requestKey:request(),mediaType:'FOOTPRINT',laterality:'LEFT',toeNumber:null,mimeType:'image/png',sizeBytes:100,checksum:'a'.repeat(64),replaceAssetId:null,
     quarantine:{provider:'SUPABASE_STORAGE',bucket:'outfoot-quarantine',objectPath:path},object:{provider:'SUPABASE_STORAGE',bucket:'outfoot-media',objectPath:path+'/'+randomUUID()}});
    assert.equal(asset.state,'PENDING');assert.equal(asset.width,null);
   });
   // Separate SQL attestation fixture, never an actual Storage success claim.
   const configuration='test-'+run.replaceAll('-',''),asset=await media.findMedia(org,mediaId);
   await owner`insert into file_storage.configurations(id,provider,final_bucket) values(${configuration},'S3','synthetic-sql-only')`;
   const [receipt]=await owner`select file_storage.record_verified(${mediaId},${'a'.repeat(64)},100,10,10,${configuration},'synthetic-sql-only',${asset!.object.objectPath},'UPLOAD') as id`;
   await media.transaction(async tx=>{
    await tx.lockStaff(org,[practitioner.appUserId]);await tx.lockConsultation(org,c.id);
    // Explicit metadata-only fixture. No image inspection/Storage success is claimed.
    await tx.completeMedia(mediaId,{width:10,height:10,storageReceipt:String(receipt!.id)});
    await tx.insertMediaAssessment({mediaId,organizationId:org,consultationId:c.id,quality:'USABLE',reason:null,version:1,recordedBy:practitioner.appUserId});
    await tx.insertFootprintSlot({organizationId:org,consultationId:c.id,laterality:'RIGHT',state:'CAPTURE_UNAVAILABLE',reason:'합성 촬영 불가',version:1,recordedBy:practitioner.appUserId});
    await tx.bumpConsultationVersion(c.id);
   });
   const ready=await media.findMedia(org,mediaId);assert.equal(ready?.laterality,'LEFT');assert.equal(ready?.assessment.version,1);assert.equal(ready?.object.provider,'SUPABASE_STORAGE');
   assert.equal(await media.findMedia(other,mediaId),null);
   assert.equal((await ai.list(practitioner,c.id)).jobs[0].currentness,'STALE');
   assert.equal((await footprint.list(practitioner,c.id)).jobs[0].currentness,'STALE');
  });
  await check('Node and real Deno share identical SQL projections for UUID/JSON/arrays/dates/null/media references',async()=>{
   const expected=await projectionHash(sql,org,c.id,practitioner.authUserId);
   const result=await promisify(execFile)('npx',['--offline','deno@2.1.4','run','--cached-only','--config','supabase/functions/api/deno.json','--allow-read='+apiConfigPath,'--allow-env','--allow-net=127.0.0.1','db/postgres/tools/compat.deno.mts',apiConfigPath,org,c.id,practitioner.authUserId],{timeout:20000,maxBuffer:100000});
   assert.equal(result.stdout.trim(),expected);
  });
  await check('snapshot immutability and direct audit/report/worker access remain denied with API login',async()=>{
   await denied(stores.withApiRole(sql,tx=>tx`update public.ai_jobs set input_snapshot='{}' where id=${aj.id}`),'42501');
   await denied(stores.withApiRole(sql,tx=>tx`update public.audit_logs set metadata='{}' where organization_id=${org}`),'42501');
   await denied(stores.withApiRole(sql,tx=>tx`select public.claim_ai_job()`),'42501');
   await denied(stores.withApiRole(sql,tx=>tx`select * from public.ai_job_responses`),'42501');
  });
  // Synthetic interruption injection only. No dispatch/provider call; retain the
  // existing immutable snapshot and record retry against an explicit terminal job.
  await owner`update public.ai_jobs set status='FAILED',error_code='PROVIDER_FAILED',finished_at=clock_timestamp() where id=${aj.id}`;
  await check('manual retry requires acknowledgement and preserves parent/input',async()=>{
   const v=(await visits.get(practitioner,c.id)).consultation.version;
   const retry=await ai.request(practitioner,c.id,{version:v,idempotencyKey:request(),retryOf:aj.id,acknowledgeDuplicate:true},request());
   assert.equal(retry.job.retryOf,aj.id);assert.ok(retry.job.retryAcknowledgedAt);assert.equal(retry.job.attempt,0);
   assert.equal((await ai.list(practitioner,c.id,aj.id)).jobs[0].inputSnapshotHash,aj.inputSnapshotHash);
  });
  const content={decision:'ON_HOLD',internalConclusion:'M02B_PRIVATE',customer:{summary:'합성 고객 안내',direction:'',precautions:'합성 주의 안내',followUpDate:null,followUpReason:'합성 미정'},closureReason:'합성 보류',revisionReason:'',sourceRunId:null};
  const saveBody=async(value=content)=>{const v=await reports.list(practitioner,c.id);return {version:v.version,draftVersion:v.draft?.version??0,baseRevisionId:v.currentRevisionId,idempotencyKey:request(),content:value};};
  const finalizeBody=async()=>{const v=await reports.list(practitioner,c.id);return {version:v.version,draftVersion:v.draft!.version,baseRevisionId:v.currentRevisionId,idempotencyKey:request(),reviewed:true};};
  await check('final draft duplicates and current input recheck reject stale basis',async()=>{
   const b=await saveBody();const values=await Promise.all([1,2].map(()=>reports.save(practitioner,c.id,b)));assert.ok(values.every(r=>r.draft?.version===1));
   await denied(reports.save(admin,c.id,b),'FORBIDDEN');
   const v=await visits.get(practitioner,c.id);await visits.save(practitioner,c.id,{version:v.consultation.version,...payload,fields:{V04:2}},request());
   await denied(reports.finalize(practitioner,c.id,await finalizeBody(),request()),'INVALID_STATE');
   await reports.save(practitioner,c.id,await saveBody());
  });
  await check('audit failure rolls final state/revision/request back atomically',async()=>{
   const b=await finalizeBody();const name='m02b_failure_'+run.replaceAll('-','');
   await owner.unsafe(`alter table public.audit_logs add constraint ${name} check (organization_id <> '${org}'::uuid or action <> 'FINAL_REPORT_FINALIZED') not valid`);
   try{await denied(reports.finalize(practitioner,c.id,b,request()),'23514');assert.equal((await reports.list(practitioner,c.id)).currentRevisionId,null);}
   finally{await owner.unsafe(`alter table public.audit_logs drop constraint ${name}`);}
   assert.equal((await owner`select count(*)::int n from public.final_report_requests where idempotency_key=${b.idempotencyKey}`)[0].n,0);
  });
  const finalBody=await finalizeBody();
  const final=(await reports.finalize(practitioner,c.id,finalBody,request())).revision!;
  await check('final replay, new revision CAS and old print identity are immutable',async()=>{
   assert.equal((await reports.finalize(practitioner,c.id,finalBody,request())).revision?.id,final.id);
   const original=await reports.print(practitioner,c.id,final.id);assert.ok(!JSON.stringify(original).includes('M02B_PRIVATE'));
   await reports.save(practitioner,c.id,await saveBody({...content,revisionReason:'합성 개정',customer:{...content.customer,summary:'새 합성 안내'}}));
   assert.equal((await reports.list(practitioner,c.id)).currentRevisionId,final.id);
   const b=await finalizeBody();const results=await Promise.allSettled([reports.finalize(practitioner,c.id,b,request()),reports.finalize(practitioner,c.id,{...b,idempotencyKey:request()},request())]);
   assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
   const old=await reports.print(practitioner,c.id,final.id);assert.equal(old.customer.summary,original.customer.summary);assert.equal(old.isCurrentRevision,false);
   await denied(stores.withApiRole(sql,tx=>tx`update public.final_report_revisions set report='{}' where id=${final.id}`),'42501');
  });
  await check('admin search/history pagination, current role checks and deferred Auth paths',async()=>{
   assert.equal((await records.search(admin,{limit:1})).records[0].id,c.id);
   assert.ok((await records.history(admin,c.id,{})).items.some(i=>i.kind==='FINAL_REPORT'));
   await denied(records.search(practitioner,{}),'FORBIDDEN');
   await denied(records.history(outsider,c.id,{}),'NOT_FOUND');
   await denied(records.audit(admin,{}),'0A000');await denied(records.logins(admin),'0A000');
   await owner`update public.app_users set role='PRACTITIONER' where id=${admin.appUserId}`;
   try{await denied(records.search(admin,{}),'FORBIDDEN');}finally{await owner`update public.app_users set role='ADMIN' where id=${admin.appUserId}`;}
  });
  const deletion={version:(await reports.list(practitioner,c.id)).version,idempotencyKey:request(),reason:'M02B 합성 삭제'};
  await check('logical delete replay, deleted access and sequence non-reuse preserve originals',async()=>{
   const r=await records.remove(admin,c.id,deletion,request());assert.ok(r.record.deletedAt);
   assert.equal((await records.remove(admin,c.id,deletion,request())).replayed,true);
   await denied(records.remove(admin,c.id,{...deletion,reason:'다른 사유'},request()),'REQUEST_KEY_REUSED');
   await denied(consultations.get(practitioner,c.id),'NOT_FOUND');await denied(reports.print(practitioner,c.id,final.id),'NOT_FOUND');
   await denied(consultations.create(practitioner,patient.id,createBody,request()),'REQUEST_KEY_REUSED');
   assert.equal((await consultations.create(practitioner,patient.id,{expectedSequence:2,requestKey:request()},request())).data.consultation.sequence,2);
   assert.equal((await owner`select count(*)::int n from public.final_report_revisions where consultation_id=${c.id}`)[0].n,2);
   assert.equal((await owner`select count(*)::int n from public.audit_logs where organization_id=${org} and action='CONSULTATION_DELETED'`)[0].n,1);
  });
  await check('inactive actor/organization checks reject writes; failed transaction leaves no new patient',async()=>{
   await owner`update public.app_users set status='INACTIVE' where id=${practitioner.appUserId}`;
   try{await denied(patients.create(practitioner,{name:'blocked',phone:'01000005678'},request()),'ACCOUNT_DISABLED');}
   finally{await owner`update public.app_users set status='ACTIVE' where id=${practitioner.appUserId}`;}
   await owner`update public.organizations set status='INACTIVE' where id=${org}`;
   try{await denied(patients.create(practitioner,{name:'blocked',phone:'01000005678'},request()),'ACCOUNT_DISABLED');}
   finally{await owner`update public.organizations set status='ACTIVE' where id=${org}`;}
   assert.equal((await owner`select count(*)::int n from public.patients where organization_id=${org}`)[0].n,1);
  });
 }finally{
  if(seeded)await owner.begin(async tx=>{
   const found=await tx`select id from public.organizations where id in (${org},${other}) and name=${'M02B SYNTHETIC '+run}`;
   if(found.length!==2)throw Error('CLEANUP_TARGET_MISMATCH');
   for(const table of ['activations','locations','configurations']){
    await tx.unsafe('alter table file_storage.'+table+' disable trigger user');
    if(table==='configurations')await tx`delete from file_storage.configurations where id=${'test-'+run.replaceAll('-','')}`;
    else await tx.unsafe('delete from file_storage.'+table+' where media_id in(select id from public.media_assets where organization_id=$1)',[org]);
    await tx.unsafe('alter table file_storage.'+table+' enable trigger user');
   }
   for(const table of ['final_report_requests','final_report_drafts','final_report_revisions','consultation_delete_requests','ai_job_responses','ai_job_events','footprint_job_events','ai_jobs','footprint_jobs','ai_synthetic_approvals','footprint_synthetic_approvals','audit_logs','media_assessments','footprint_slot_records','media_assets','visit_records','questionnaire_submissions','questionnaire_links','consultation_concern_types','consultations','patients','auth_password_failures','app_users'])await tx.unsafe('delete from public.'+table+' where organization_id in ($1,$2)',[org,other]);
   await tx`delete from public.organizations where id in (${org},${other})`;
  });
  console.log('CLEANUP M02B synthetic business rows removed');
 }
}
