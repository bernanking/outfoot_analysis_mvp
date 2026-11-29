import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {fixture} from './fixture.ts';
import {content,reports,draftBody,finalBody,save,finalize,job,preparedFinal,createStaff,visit,remove,fail} from './e2e-support.ts';
import {currentQuestionnaire} from '../../packages/questionnaire-definitions/src/index.ts';
import {syntheticAnswers} from '../../scripts/check-questionnaires.mjs';
import {sha} from '../storage-local/src/fixture.ts';
let stage='setup',count=0;const check=async(name:string,fn:()=>Promise<void>)=>{stage=name;await fn();count++;console.log('PASS E2E '+name);};
try{
 const x=await fixture(),other=await fixture();
 try{
 const peer=await createStaff(x),admin2=await createStaff(x,'ADMIN');
 await check('actual accounts sessions isolation and current privilege',async()=>{assert.equal((await x.call('/me','GET',undefined,x.staff.cookie)).status,200);assert.equal((await x.call('/admin/users','GET',undefined,peer.cookie)).status,403);assert.equal((await x.call('/admin/users','GET',undefined,'')).status,401);});
 await check('disable reactivate reset and demotion through business APIs',async()=>{
  let u=peer.user;for(const status of ['INACTIVE','ACTIVE']){const r=await x.call('/admin/users/'+u.id,'PATCH',{version:u.version,status},x.adminCookie,randomUUID());assert.equal(r.status,200);u=r.json.data.user;assert.equal((await x.call('/me','GET',undefined,peer.cookie)).status,401);}
  const c=await x.login(u.loginId,peer.temporaryPassword),r=await x.call('/admin/users/'+u.id+'/password-reset','POST',{version:u.version},x.adminCookie,randomUUID());assert.equal(r.status,200);assert.equal((await x.call('/me','GET',undefined,c)).status,401);assert.equal((await x.call('/auth/login','POST',{loginId:u.loginId,password:peer.temporaryPassword},'')).status,401);peer.cookie=await x.login(u.loginId,r.json.data.temporaryPassword);
  assert.equal((await x.call('/admin/users/'+admin2.user.id,'PATCH',{version:admin2.user.version,role:'PRACTITIONER'},x.adminCookie,randomUUID())).status,200);assert.equal((await x.call('/admin/users','GET',undefined,admin2.cookie)).status,403);assert.equal((await x.call('/patients/search','POST',{},admin2.cookie)).status,200);
 });
 await check('D31 actual success mismatch audit and trusted recent login',async()=>{
  const before=(await x.call('/admin/recent-logins')).json.data;await x.call('/me');assert.equal((await x.call('/auth/login','POST',{loginId:x.admin.loginId,password:'M06B-wrong-synthetic-password'},'')).status,401);assert.deepEqual((await x.call('/admin/recent-logins')).json.data,before);
  const a=await x.call('/admin/records/audit/search','POST',{});assert.equal(a.status,200);assert.ok(a.json.data.records.some((r:{action:string})=>r.action==='LOGIN_SUCCEEDED'));assert.ok(a.json.data.records.some((r:{action:string;actorId:null})=>r.action==='LOGIN_FAILED'&&r.actorId===null));assert.ok(!JSON.stringify(a.json.data).includes('"metadata"'));
 });
 const pub=await x.consultation();let token='',publicMedia='';
 await check('public photo reservation transfer ready scope and submission',async()=>{
  token=(await x.call(`/consultations/${pub.id}/questionnaire-links`,'POST',{expectedOpenLinkId:null})).json.data.token;
  const b={token,requestKey:randomUUID(),mediaType:'FOOT_PHOTO',laterality:'LEFT',toeNumber:null,mimeType:'image/png',sizeBytes:x.png.length,checksum:sha(x.png),replaceAssetId:null};
  const r=await x.call('/public/questionnaire/media/upload-request','POST',b,'');assert.equal(r.status,200);publicMedia=r.json.data.asset.id;
  assert.equal((await x.call('/public/questionnaire/media/transfer','POST',{token,mediaId:publicMedia,base64:x.png.toString('base64')},'')).status,200);
  assert.equal((await x.call('/public/questionnaire/media/complete','POST',{token,mediaId:publicMedia},'')).status,200);
  assert.equal((await x.call('/public/questionnaire/media/download','POST',{token,mediaId:publicMedia},'')).status,200);
  assert.equal((await x.call('/public/questionnaire/media/upload-request','POST',{...b,requestKey:randomUUID(),mediaType:'FOOTPRINT'},'')).status,403);
  assert.equal((await x.call('/media/'+publicMedia+'/download')).status,404);
  const submission={token,submissionKey:randomUUID(),definitionVersion:currentQuestionnaire.version,answers:syntheticAnswers('M06B',['NAIL','PAIN_INSOLE']),mediaIds:[publicMedia]};assert.equal((await x.call('/public/questionnaire/submit','POST',submission,'')).status,201);assert.equal((await x.call('/public/questionnaire/submit','POST',submission,'')).status,200);
  assert.deepEqual((await x.call('/public/questionnaire/media/list','POST',{token},'')).json.data.assets.map((a:{id:string})=>a.id),[publicMedia]);assert.equal((await x.call('/media/'+publicMedia+'/download')).status,200);
 });
 const c=await preparedFinal(x),base='/consultations/'+c.id,internal=content().internalConclusion;
 await check('complete actual pipeline retains source versions and currentness',async()=>{const v=await reports(x,c.id);assert.equal(v.draft.basis.analysisOrigin,'MOCK');assert.equal(v.draft.basis.dataOrigin,'SYNTHETIC');assert.ok(v.draft.basis.footprint.jobId);assert.equal(v.draft.basis.ai.jobId,c.aiId);assert.deepEqual(v.blockingReasons,[]);});
 await check('D30 peer reads source but cannot mutate or finalize; cross institution hidden',async()=>{
  assert.equal((await x.call('/media/'+c.mediaId+'/download','GET',undefined,peer.cookie)).status,200);assert.equal((await x.call('/media/'+c.mediaId+'/assessment','PATCH',{version:1,quality:'USABLE',reason:null},peer.cookie)).status,403);
  for(const cookie of [x.adminCookie,peer.cookie]){assert.equal((await x.call(base+'/final-report-draft','PUT',await draftBody(x,c.id),cookie)).status,403);assert.equal((await x.call(base+'/final-reports','POST',await finalBody(x,c.id),cookie)).status,403);}
  assert.equal((await x.call(base+'/final-reports','GET',undefined,other.adminCookie)).status,404);
 });
 await check('draft idempotency conflict and unsaved edit separation',async()=>{const b=await draftBody(x,c.id,content(c.aiId)),r=await Promise.all([x.call(base+'/final-report-draft','PUT',b,x.staff.cookie),x.call(base+'/final-report-draft','PUT',b,x.staff.cookie)]);assert.ok(r.every(v=>v.status===200));assert.equal(r[0].json.data.draft.version,r[1].json.data.draft.version);assert.equal((await x.call(base+'/final-report-draft','PUT',{...b,content:{...b.content,internalConclusion:'different'}},x.staff.cookie)).status,409);assert.equal((await reports(x,c.id)).draft.content.internalConclusion,internal);});
 for(const table of ['final_report_revisions','audit_logs'])await check(table+' injected failure rolls back revision status audit request together',async()=>{
  const b=await finalBody(x,c.id),before=await reports(x,c.id);await x.owner.unsafe(`alter table public.${table} add constraint m06b_final_fault check(organization_id<>'${x.org}'::uuid) not valid`);
  try{assert.equal((await x.call(base+'/final-reports','POST',b,x.staff.cookie)).status,500);}finally{await x.owner.unsafe(`alter table public.${table} drop constraint m06b_final_fault`);}
  assert.deepEqual(await reports(x,c.id),before);assert.equal(Number((await x.owner`select count(*) from final_report_requests where consultation_id=${c.id} and idempotency_key=${b.idempotencyKey}`)[0]!.count),0);
 });
 let first:string,second:string;
 await check('concurrent finalize and lost-response replay yield one immutable report and audit',async()=>{
  const b=await finalBody(x,c.id),r=await Promise.all([x.call(base+'/final-reports','POST',b,x.staff.cookie),x.call(base+'/final-reports','POST',b,x.staff.cookie)]);assert.deepEqual(r.map(v=>v.status).sort(),[200,201]);first=r[0].json.data.revision.id;assert.equal(first,r[1].json.data.revision.id);assert.equal((await x.call(base+'/final-reports','POST',b,x.staff.cookie)).json.data.revision.id,first);
  assert.equal(Number((await x.owner`select count(*) from audit_logs where entity_id=${c.id} and action='FINAL_REPORT_FINALIZED'`)[0]!.count),1);
 });
 await check('new draft preserves old current revision; concurrent new keys conflict',async()=>{
  await save(x,c.id,content(c.aiId,2));assert.equal((await reports(x,c.id)).currentRevisionId,first);const b=await finalBody(x,c.id),rs=await Promise.all([x.call(base+'/final-reports','POST',b,x.staff.cookie),x.call(base+'/final-reports','POST',{...b,idempotencyKey:randomUUID()},x.staff.cookie)]);assert.deepEqual(rs.map(r=>r.status).sort(),[201,409]);const rev=rs.find(r=>r.status===201)!.json.data.revision;second=rev.id;assert.equal(rev.previousRevisionId,first);assert.equal(rev.revision,2);
 });
 await check('customer-only historical print and immutable stored report',async()=>{
  for(const [id,current,revision] of [[first!,false,1],[second!,true,2]] as const){const p=(await x.call(base+'/print-view/'+id)).json.data;assert.equal(p.isCurrentRevision,current);assert.equal(p.revision,revision);assert.ok(p.customer.summary.endsWith('요약마지막항목'+revision));assert.ok(!JSON.stringify(p).includes(internal));assert.equal(p.analysisOrigin,'MOCK');}
  await assert.rejects(x.owner`update final_report_revisions set report='{}' where id=${first!}`,e=>(e as {code:string}).code==='23514');
 });
 await check('fresh footprint terminal result makes draft AI stale; finalized consultation rejects new request',async()=>{
  const q=await preparedFinal(x),version=await x.version(q.id);const result=await job(x,q.id,'footprint');assert.equal(result.status,'SUCCEEDED');assert.equal(await x.version(q.id),version);assert.equal((await x.call(`/consultations/${q.id}/ai-jobs/${q.aiId}`)).json.data.jobs[0].currentness,'STALE');assert.equal((await x.call(`/consultations/${q.id}/final-reports`,'POST',await finalBody(x,q.id),x.staff.cookie)).status,409);
  const before=(await reports(x,c.id)).revisions;assert.equal((await x.call(base+'/footprint-jobs','POST',{version:await x.version(c.id),idempotencyKey:randomUUID()},x.staff.cookie)).status,409);assert.deepEqual((await reports(x,c.id)).revisions,before);
 });
 await check('stale draft cannot finalize after visit or quality changes',async()=>{
  const q=await preparedFinal(x);assert.equal((await visit(x,q.id)).status,200);assert.equal((await x.call(`/consultations/${q.id}/final-reports`,'POST',await finalBody(x,q.id),x.staff.cookie)).status,409);assert.ok((await reports(x,q.id)).blockingReasons.includes('SOURCE_STALE'));
  assert.equal((await x.call('/media/'+q.mediaId+'/assessment','PATCH',{version:1,quality:'NEEDS_REVIEW',reason:null},x.staff.cookie)).status,200);assert.equal((await x.call(`/consultations/${q.id}/ai-jobs/${q.aiId}`)).json.data.jobs[0].currentness,'STALE');
 });
 for(const decision of ['ON_HOLD','REFER_MEDICAL'])await check(decision+' closes without AI and rejects care-direction bypass',async()=>{
  const q=await x.prepare(false);await save(x,q.id,{...content(),decision,customer:{...content().customer,direction:'일반 관리 우회 시험'}});assert.equal((await x.call(`/consultations/${q.id}/final-reports`,'POST',await finalBody(x,q.id),x.staff.cookie)).status,409);await save(x,q.id,{...content(),decision});const rev=await finalize(x,q.id);assert.equal(rev.basis.ai,null);assert.equal(rev.content.customer.followUpDate,null);
 });
 const history=await x.call(`/admin/records/consultations/${c.id}/history`,'POST',{});assert.equal(history.status,200);
 for(const table of ['consultations','audit_logs'])await check(table+' deletion failure is atomic',async()=>{
  const before=(await x.call(base)).json.data.consultation;const condition=table==='consultations'?'deleted_at is null':"action<>'CONSULTATION_DELETED'";await x.owner.unsafe(`alter table public.${table} add constraint m06b_delete_fault check(organization_id<>'${x.org}'::uuid or ${condition}) not valid`);
  try{assert.equal((await remove(x,c.id)).status,500);}finally{await x.owner.unsafe(`alter table public.${table} drop constraint m06b_delete_fault`);}
  assert.deepEqual((await x.call(base)).json.data.consultation,before);
 });
 await check('admin deletion idempotency and all old ordinary paths blocked',async()=>{
  const b={version:await x.version(c.id),reason:'M06B 합성 삭제',idempotencyKey:randomUUID()};assert.equal((await x.call(base,'DELETE',b,x.staff.cookie)).status,403);const rs=await Promise.all([x.call(base,'DELETE',b),x.call(base,'DELETE',b)]);assert.ok(rs.every(r=>r.status===200));assert.equal((await x.call(base,'DELETE',b)).json.data.replayed,true);assert.equal((await x.call(base,'DELETE',{...b,reason:'different'})).status,409);assert.equal((await x.call(base,'DELETE',{...b,idempotencyKey:randomUUID()})).status,409);
  for(const p of [base,base+'/work',base+'/media',base+'/ai-jobs',base+'/footprint-jobs',base+'/final-reports',base+'/print-view/'+first!,'/media/'+c.mediaId+'/download'])assert.equal((await x.call(p)).status,404);
  assert.deepEqual((await x.call(`/admin/records/consultations/${c.id}/history`,'POST',{})).json.data.items,history.json.data.items);
 });
 await check('deleted sequence not reused; old intake key never creates new consultation',async()=>{
  const patient=(await x.owner`select patient_id,create_request_key,sequence from consultations where id=${c.id}`)[0]!;
  assert.equal((await x.call('/patients/'+patient.patient_id+'/consultations','POST',{expectedSequence:patient.sequence,requestKey:patient.create_request_key},x.staff.cookie)).status,409);
  const r=await x.call('/patients/'+patient.patient_id+'/consultations','POST',{expectedSequence:patient.sequence+1,requestKey:randomUUID()},x.staff.cookie);assert.equal(r.status,201);assert.equal(r.json.data.consultation.sequence,patient.sequence+1);
 });
 await check('audit source actor and stable pagination exclude raw sensitive fields',async()=>{const r=await x.call('/admin/records/audit/search','POST',{limit:1});assert.equal(r.status,200);assert.ok(r.json.data.nextCursor);const next=await x.call('/admin/records/audit/search','POST',{limit:1,cursor:r.json.data.nextCursor});assert.notDeepEqual(next.json.data.records[0],r.json.data.records[0]);assert.ok(!JSON.stringify(r.json.data).includes(internal));});
 console.log('M06B E2E scenarios: '+count);
 }finally{await other.close();await x.close();console.log('CLEAN M06B E2E fixtures');}
}catch(e){fail(e,stage);}
