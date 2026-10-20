/* eslint-disable @typescript-eslint/no-explicit-any -- owned synthetic scenario persisted privately, never emitted */
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {join} from 'node:path';
import {sourceTarget as t} from './target.ts';
import {fixture,until} from './fixture.ts';
import {createStaff,preparedFinal,save,content,finalize,remove,job,visit,fail} from './e2e-support.ts';
import {recoveryImage} from './recovery-image.ts';
import {initialize,privateWrite,controlDir} from './restore-store.ts';
import {archiveBatchSchema} from '../../packages/contracts/src/authArchive.ts';
import {syntheticAnswers} from '../../scripts/check-questionnaires.mjs';
import {currentQuestionnaire} from '../../packages/questionnaire-definitions/src/index.ts';
import {sha} from '../storage-local/src/fixture.ts';
let stage='preflight';
try{
 const s=await t.load();await t.attest(s);const db=await t.connect(s);try{assert.equal((await db`select count(*)::int n from organizations`)[0]!.n,0);assert.equal((await db`select count(*)::int n from pg_trigger where tgenabled='D'`)[0]!.n,0);}finally{await db.end();}
 stage='initialize private control';const control=await initialize(s);stage='source services';await t.waitServices(s);await t.compose(s,['start','api','worker','worker2']);await until(()=>fetch('http://127.0.0.1:'+s.ports.api+'/api/v1/live').then(r=>r.status).catch(()=>0),n=>n===200);
 stage='initial fixture';const x=await fixture(),other=await fixture();let harness:Awaited<ReturnType<typeof recoveryImage>>|undefined;
 try{
 const peer=await createStaff(x),inactive=await createStaff(x);assert.equal((await x.call('/admin/users/'+inactive.user.id,'PATCH',{version:inactive.user.version,status:'INACTIVE'},x.adminCookie,randomUUID())).status,200);
 const scenario:any={batch:control.batch,orgs:[x.org,other.org],fixtures:[x.path,other.path],admin:x.admin,staff:{loginId:x.staff.user.loginId,password:x.staff.temporaryPassword,id:x.staff.user.id},peer:{loginId:peer.user.loginId,password:peer.temporaryPassword},inactive:{loginId:inactive.user.loginId,password:inactive.temporaryPassword},other:other.admin,oldCookies:[x.adminCookie,x.staff.cookie],cases:[]};
 await privateWrite(join(controlDir,'scenario.json'),scenario);
 stage='full business history';
 const c=await preparedFinal(x),first=await finalize(x,c.id);await save(x,c.id,content(c.aiId,2));const second=await finalize(x,c.id);
 scenario.final={...c,first:first.id,second:second.id};
 const del=await preparedFinal(x);await finalize(x,del.id);assert.equal((await remove(x,del.id)).status,200);scenario.deleted=del;
 const stale=await preparedFinal(x);assert.equal((await visit(x,stale.id)).status,200);scenario.stale=stale;
 const p=await x.call('/patients','POST',{name:'M06C 합성 보호 키 확인',phone:'01070706123'});assert.equal(p.status,201);scenario.patient=p.json.data.patient;
 stage='public file and immutable original';
 const pub=await x.consultation(),link=await x.call(`/consultations/${pub.id}/questionnaire-links`,'POST',{expectedOpenLinkId:null}),token=link.json.data.token;
 const reservation={token,requestKey:randomUUID(),mediaType:'FOOT_PHOTO',laterality:'LEFT',toeNumber:null,mimeType:'image/png',sizeBytes:x.png.length,checksum:sha(x.png),replaceAssetId:null};
 const r=await x.call('/public/questionnaire/media/upload-request','POST',reservation,'');assert.equal(r.status,200);const mediaId=r.json.data.asset.id;
 assert.equal((await x.call('/public/questionnaire/media/transfer','POST',{token,mediaId,base64:x.png.toString('base64')},'')).status,200);assert.equal((await x.call('/public/questionnaire/media/complete','POST',{token,mediaId},'')).status,200);
 assert.equal((await x.call('/public/questionnaire/submit','POST',{token,submissionKey:randomUUID(),definitionVersion:currentQuestionnaire.version,answers:syntheticAnswers('M06C',['NAIL','PAIN_INSOLE']),mediaIds:[mediaId]},'')).status,201);scenario.public={id:pub.id,mediaId};
 stage='native and normalized synthetic archive';
 assert.equal((await x.call('/auth/login','POST',{loginId:x.admin.loginId,password:'M06C-synthetic-wrong'},'')).status,401);
 const [admin]=await x.owner`select id,auth_user_id from app_users where organization_id=${x.org} and role='ADMIN'`;
 const archive=archiveBatchSchema.parse({schemaVersion:1,transformVersion:'synthetic-v1',batchId:randomUUID(),fixtureId:randomUUID(),sourceSystem:'SUPABASE',sourceInstance:randomUUID(),stream:'PASSWORD_HOOK',dataOrigin:'SYNTHETIC',events:[{eventId:randomUUID(),occurredAt:'2025-01-01T00:00:00Z',kind:'PASSWORD_MISMATCH',coverage:'CONFIRMED_PASSWORD_MISMATCH',actorUserId:null,targetAuthId:admin!.auth_user_id,targetUserId:admin!.id,organizationId:x.org,affiliationEvidence:'AT_EVENT'}]});
 await x.owner`insert into staff_auth_audit.archive_approvals(batch_id,fixture_id,payload_hash) values(${archive.batchId},${archive.fixtureId},sha256(convert_to(${x.owner.json(archive)}::jsonb::text,'UTF8')))`;
 await x.owner.begin(async tx=>{await tx`set local role outfoot_archive_importer`;assert.equal((await tx`select staff_auth_audit.import_archive(${tx.json(archive)},true) as r`)[0]!.r.inserted,1);});scenario.archive=archive.fixtureId;
 stage='retry original';const retry=await x.prepare();const failed=await job(x,retry.id,'footprint','FAILED');assert.equal(failed.status,'FAILED');await x.owner`update footprint_synthetic_approvals set scenario='SUCCESS' where consultation_id=${retry.id}`;const retried=await x.call(`/consultations/${retry.id}/footprint-jobs`,'POST',{version:await x.version(retry.id),idempotencyKey:randomUUID(),retryOf:failed.id,acknowledgeDuplicate:true},x.staff.cookie);assert.equal(retried.status,202);await until(async()=>(await x.call(`/consultations/${retry.id}/footprint-jobs/${retried.json.data.job.id}`)).json.data.jobs[0],v=>v.status==='SUCCEEDED');scenario.retry={id:retry.id,job:failed.id,newJob:retried.json.data.job.id};
 // Snapshot jobs are obtained by real API + an isolated instrumented Worker, never status SQL.
 await t.compose(s,['stop','worker','worker2']);harness=await recoveryImage(s);
 for(const kind of ['footprint','ai'] as const)for(const point of ['A','B','C']){
  stage=kind+' checkpoint '+point;const q=await x.prepare(),response=await x.call(`/consultations/${q.id}/${kind}-jobs`,'POST',{version:await x.version(q.id),idempotencyKey:randomUUID()},x.staff.cookie);assert.equal(response.status,202);
  const child:Awaited<ReturnType<Awaited<ReturnType<typeof recoveryImage>>['launch']>>=await harness.launch(kind,point);const p=await until(async():Promise<{id:string;lockToken:string}|null>=>{const text=await child.read('point.json');return text?JSON.parse(text):null;},Boolean);assert.ok(p);assert.equal(p.id,response.json.data.job.id);assert.equal(await child.stop('SIGKILL'),137);
  const calls=(await child.read('calls')).split('\n').filter(Boolean).length;assert.equal(calls,point==='C'?1:0);scenario.cases.push({kind,point,id:p.id,consultationId:q.id,lockToken:p.lockToken,calls,at:new Date().toISOString()});await privateWrite(join(controlDir,'scenario.json'),scenario);console.log('PASS source real stopped Worker '+kind+' '+point);
 }
 for(const kind of ['footprint','ai']){const q=await x.prepare();const response=await x.call(`/consultations/${q.id}/${kind}-jobs`,'POST',{version:await x.version(q.id),idempotencyKey:randomUUID()},x.staff.cookie);assert.equal(response.status,202);scenario.cases.push({kind,point:'QUEUED',id:response.json.data.job.id,consultationId:q.id,calls:0});}
 scenario.before={reports:(await x.call(`/consultations/${c.id}/final-reports`)).json.data,prints:await Promise.all([first.id,second.id].map(async id=>(await x.call(`/consultations/${c.id}/print-view/${id}`)).json.data)),recent:(await x.call('/admin/recent-logins')).json.data,history:(await x.call(`/admin/records/consultations/${del.id}/history`,'POST',{})).json.data};
 await privateWrite(join(controlDir,'scenario.json'),scenario);await t.compose(s,['stop','api','worker','worker2']);console.log('PASS source full API history + checkpoint jobs prepared; writers stopped');
 }finally{await harness?.close();await x.owner.end({timeout:2});await other.owner.end({timeout:2});}
}catch(e){console.error('ERROR_KIND '+(e instanceof Error?e.name:'non-error'));if(e instanceof Error&&/^M06[A-C]_[A-Z_]+$/.test(e.message))console.error(e.message);fail(e,stage);}
