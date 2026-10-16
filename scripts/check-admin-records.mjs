// T16: actual local Auth/Edge/DB. Synthetic workflow uses business APIs; direct SQL only fixture identity, approval, fault/lock probes and cleanup.
import {randomBytes,randomUUID,createHash} from 'node:crypto';
import {writeFileSync,unlinkSync} from 'node:fs';
import postgres from 'postgres';
import {loginIdToAuthEmail} from '../packages/contracts/src/index.ts';
import {currentQuestionnaire} from '../packages/questionnaire-definitions/src/index.ts';
import {syntheticAnswers} from './check-questionnaires.mjs';
import {cleanupMediaTemp,scanMediaLogs,syntheticPng} from './check-media.mjs';
import {authAdmin,callJson,readLocalSupabase} from './local-supabase.mjs';
import {defaultAuthEmailDomain} from './setup-local-staff-auth.mjs';
import {createPostgresAiWorkerStore} from '../supabase/functions/api/aiDatabase.ts';
import {createPostgresFootprintWorkerStore} from '../supabase/functions/api/footprintDatabase.ts';
import {createMockAiProvider,analyzeAi,createMockFootprintProvider,analyzeFootprint} from '../packages/api-core/src/index.ts';
const local=readLocalSupabase();if(!local.ok)throw new Error('local stack required');
const sql=postgres(local.dbUrl,{max:7,onnotice:()=>undefined,connect_timeout:5,connection:{application_name:'outfoot-t16-check',statement_timeout:20000}});
const admin=authAdmin(local),temp={orgIds:[],authUserIds:[]},checks=[],started=new Date(),secrets=[local.secretKey,local.serviceRoleKey,local.dbUrl].filter(Boolean);
const mark=(label,ok)=>{checks.push({label,ok});console.log(`${ok?'PASS':'FAIL'} ${label}`);if(!ok)throw new Error(label);};
const data=r=>r?.body?.data;
const api=(path,token,method='GET',body)=>callJson(`${local.apiUrl}/functions/v1/api/v1${path}`,{method,headers:token?{authorization:`Bearer ${token}`}:{},body});
const seed=async()=>(await sql`select md5(string_agg(row_to_json(c)::text,'|' order by c.id)) hash from public.consultations c where organization_id='00000000-0000-4000-8000-000000000001'`)[0].hash;
const hold=process.argv.includes('--browser-fixture'),credentialFile='/private/tmp/outfoot-t16-browser.json';
let before,setup=false;
try{
 mark('cron 비활성·다른 진행 작업 없음',(await sql`select count(*)::int n from cron.job where jobname in ('outfoot-ai-worker','outfoot-footprint-worker') and active`)[0].n===0&&(await sql`select (select count(*) from public.ai_jobs where status in ('QUEUED','RUNNING'))+(select count(*) from public.footprint_jobs where status in ('QUEUED','RUNNING')) n`)[0].n==='0');
 before=await seed();setup=true;
 const org=randomUUID(),other=randomUUID(),tag=`t16${randomBytes(4).toString('hex')}`;temp.orgIds.push(org,other);
 await sql`insert into public.organizations(id,name) values(${org}::uuid,'T16 합성 검증 기관'),(${other}::uuid,'T16 합성 타기관')`;
 const staff=async(organization,suffix,role)=>{const id=randomUUID(),authId=randomUUID(),loginId=`${tag}.${suffix}`,email=loginIdToAuthEmail(loginId,defaultAuthEmailDomain),password=`A${randomBytes(14).toString('hex')}9`;
  const made=await admin.createUser({id:authId,email,password,email_confirm:true});if(!made.ok)throw new Error('identity fixture');temp.authUserIds.push(authId);
  await sql`insert into public.app_users(id,organization_id,auth_user_id,login_id,display_name,role,status) values(${id}::uuid,${organization}::uuid,${authId}::uuid,${loginId},${`T16 합성 ${suffix}`},${role},'ACTIVE')`;
  const login=await callJson(`${local.apiUrl}/auth/v1/token?grant_type=password`,{method:'POST',headers:{apikey:local.publishableKey},body:{email,password}});if(!login.body?.access_token)throw new Error('login');
  secrets.push(login.body.access_token,password);return{id,authId,loginId,email,password,token:login.body.access_token};};
 const owner=await staff(org,'owner','PRACTITIONER'),manager=await staff(org,'admin','ADMIN'),otherManager=await staff(other,'other','ADMIN');
 const patient=data(await api('/patients',owner.token,'POST',{name:`T16 합성 ${tag}`,phone:`0100000${String(randomBytes(2).readUInt16BE()%10000).padStart(4,'0')}`}))?.patient;mark('업무 API 환자 준비',!!patient);
 const search=(body={})=>api('/admin/records/consultations/search',manager.token,'POST',body);
 const audit=(body={})=>api('/admin/records/audit/search',manager.token,'POST',body);
 const history=id=>api(`/admin/records/consultations/${id}/history`,manager.token,'POST',{});
 const read=async id=>data(await history(id))?.record;
 let sequence=0;
 const make=async(visit=true)=>{const requestKey=randomUUID(),expectedSequence=++sequence;const response=await api(`/patients/${patient.id}/consultations`,owner.token,'POST',{requestKey,expectedSequence});const c=data(response)?.consultation;if(!c)throw new Error(`consult:${response.status}`);const path=`/consultations/${c.id}`;
  const link=data(await api(`${path}/questionnaire-links`,owner.token,'POST',{expectedOpenLinkId:null}));if(!link?.token)throw new Error('link');secrets.push(link.token);
  if(visit){const submit=await api('/public/questionnaire/submit',null,'POST',{token:link.token,submissionKey:randomUUID(),definitionVersion:currentQuestionnaire.version,answers:syntheticAnswers(tag)});if(submit.status!==201)throw new Error('submit');
   for(let n=0;n<2;n++){const work=data(await api(`${path}/work`,owner.token));const response=await api(`${path}/visit`,owner.token,'PUT',{version:work.consultation.version,completionState:'DRAFT',confirmedTypes:['NAIL'],fields:{V04:n},additionalAnswers:{},confirmations:{}});if(response.status!==200)throw new Error('visit');}}
  return{id:c.id,path,link:link.token,requestKey,expectedSequence};};
 const remove=(c,body,token=manager.token)=>api(c.path,token,'DELETE',body);
 const deletion=async c=>({version:(await read(c.id)).version,idempotencyKey:randomUUID(),reason:'T16 합성 중복 접수 검증'});
 const reserve=async target=>{const png=syntheticPng(),r=data(await api(`${target.path}/media/upload-request`,owner.token,'POST',{requestKey:randomUUID(),mediaType:'FOOTPRINT',laterality:'LEFT',mimeType:'image/png',sizeBytes:png.length,checksum:createHash('sha256').update(png).digest('hex')}));if(!r)throw new Error('reserve');secrets.push(r.uploadUrl,new URL(r.uploadUrl).searchParams.get('token'));if(!(await fetch(r.uploadUrl,{method:'PUT',headers:{'content-type':'image/png'},body:png})).ok)throw new Error('upload');return r.asset;};
 const visitBody=version=>({version,completionState:'DRAFT',confirmedTypes:['NAIL'],fields:{V04:2},additionalAnswers:{},confirmations:{}});
 const content={decision:'ON_HOLD',internalConclusion:'T16 합성 내부 결론',customer:{summary:'T16 합성 고객 안내 1',direction:'',precautions:'합성 주의 안내',followUpDate:null,followUpReason:'합성 일정 미정'},closureReason:'합성 보류 사유',revisionReason:'',sourceRunId:null};
 const prepareFinal=async(target,cn=content)=>{const v=data(await api(`${target.path}/final-reports`,owner.token));const saved=await api(`${target.path}/final-report-draft`,owner.token,'PUT',{idempotencyKey:randomUUID(),version:v.version,draftVersion:v.draft?.version??0,baseRevisionId:v.currentRevisionId,content:cn});if(saved.status!==200)throw new Error('draft');return {idempotencyKey:randomUUID(),version:v.version,draftVersion:data(saved).draft.version,baseRevisionId:v.currentRevisionId,reviewed:true};};
 const until=async check=>{for(let n=0;n<150;n++){if(await check())return;await new Promise(r=>setTimeout(r,20));}throw new Error('race did not lock');};
 const race=async(target,first,second,staffId=null)=>{let unlock,locked;const gate=new Promise(r=>unlock=r),ready=new Promise(r=>locked=r);const holder=sql.begin(async tx=>{if(staffId)await tx`select id from public.app_users where id=${staffId}::uuid for update`;else await tx`select id from public.consultations where id=${target.id}::uuid for update`;locked();await gate;});let a,b;try{await ready;a=first();await until(async()=>(await sql`select count(*)::int n from pg_stat_activity where application_name in ('outfoot-api','outfoot-t16-check') and wait_event_type='Lock'`)[0].n>=1);b=second();await until(async()=>(await sql`select count(*)::int n from pg_stat_activity where application_name in ('outfoot-api','outfoot-t16-check') and wait_event_type='Lock'`)[0].n>=2);}finally{unlock();await holder;}return Promise.all([a,b]);};
 const c=await make();
 mark('관리자 검색 실제 연결',(await search()).status===200&&data(await search()).records.some(r=>r.id===c.id));
 mark('익명 관리자 조회 차단',(await api('/admin/records/consultations/search',null,'POST',{})).status===401);
 mark('시술자 관리자 조회 차단',(await api('/admin/records/consultations/search',owner.token,'POST',{})).status===403);
 mark('타기관 상세 차단',(await api(`/admin/records/consultations/${c.id}/history`,otherManager.token,'POST',{})).status===404);
 mark('서버 필드·잘못된 기간 거부',(await search({organizationId:other})).status===400&&(await search({from:'2026-10-20',to:'2026-10-19'})).status===400);
 const initialHistory=data(await history(c.id));mark('원답·방문2개 불변 개정',initialHistory.items.filter(i=>i.kind==='VISIT').length===2&&initialHistory.items.some(i=>i.kind==='SUBMISSION'));
 const af=data(await audit({consultationId:c.id}));mark('질문지·방문 감사와 행위자 분리',af?.records.some(r=>r.action==='QUESTIONNAIRE_SUBMITTED'&&r.actorType==='QUESTIONNAIRE_LINK'&&r.actorId===null)&&af.records.some(r=>r.action==='VISIT_SAVED'));
 mark('감사 원문/비밀값 제외',!JSON.stringify(af).includes('"metadata"')&&!JSON.stringify(af).includes('"answers"')&&!secrets.some(s=>JSON.stringify(af).includes(s)));
 const logins=data(await api('/admin/recent-logins',manager.token));const success=logins?.users.find(u=>u.id===owner.id)?.lastLoginAt;mark('Auth 성공 근거 최근 로그인',typeof success==='string');
 await api('/me',owner.token);mark('/me는 새 로그인 아님',data(await api('/admin/recent-logins',manager.token)).users.find(u=>u.id===owner.id).lastLoginAt===success);
 mark('로그인 감사 출처',data(await audit({action:'LOGIN_SUCCEEDED'})).records.some(r=>r.actorId===owner.id&&r.source==='AUTH_AUDIT'));
 const bad=await callJson(`${local.apiUrl}/auth/v1/token?grant_type=password`,{method:'POST',headers:{apikey:local.publishableKey},body:{email:owner.email,password:'IncorrectSyntheticPassword7'}});mark('실제 Auth 잘못된 비밀번호 거부',bad.status===400);
 mark('실패가 성공 시각을 변경하지 않음',data(await api('/admin/recent-logins',manager.token)).users.find(u=>u.id===owner.id).lastLoginAt===success);
 const b=await deletion(c);mark('시술자 삭제 거부',(await remove(c,b,owner.token)).status===403);mark('타기관 삭제 거부',(await remove(c,b,otherManager.token)).status===404);
 mark('오래된 version 거부',(await remove(c,{...b,version:b.version+1})).body?.error?.code==='VERSION_CONFLICT');
 for(const table of ['consultations','audit_logs']){
  const key=await deletion(c),v=(await read(c.id)).version;
  const condition=table==='consultations'?`organization_id <> '${org}'::uuid or deleted_at is null`:`organization_id <> '${org}'::uuid or action <> 'CONSULTATION_DELETED'`;
  await sql.unsafe(`alter table public.${table} add constraint t16_test_failure check(${condition}) not valid`);
  try{mark(`${table} 저장 실패`,(await remove(c,key)).status===500);}finally{await sql.unsafe(`alter table public.${table} drop constraint t16_test_failure`);}
  mark(`${table} 실패 원자 rollback`,(await read(c.id)).deletedAt===null&&(await read(c.id)).version===v&&(await sql`select count(*)::int n from public.consultation_delete_requests where organization_id=${org}::uuid`)[0].n===0);
 }
 const pair=await Promise.all([remove(c,b),remove(c,b)]);mark('동시 같은 키 삭제 단일 결과',pair.every(r=>r.status===200)&&pair.filter(r=>data(r)?.replayed).length===1);
 mark('응답 유실 재전송',data(await remove(c,b))?.replayed===true);
 mark('키 다른 내용 재사용 거부',(await remove(c,{...b,reason:'다른 사유'})).body?.error?.code==='REQUEST_KEY_REUSED');
 mark('이미 삭제된 다른 키 거부',(await remove(c,{...b,idempotencyKey:randomUUID()})).body?.error?.code==='INVALID_STATE');
 mark('삭제 감사 단일 기록',(await sql`select count(*)::int n from public.audit_logs where organization_id=${org}::uuid and entity_id=${c.id}::uuid and action='CONSULTATION_DELETED'`)[0].n===1);
 mark('관리자 삭제 이력 원본 보존',JSON.stringify(data(await history(c.id)).items)===JSON.stringify(initialHistory.items));
 mark('일반 상세/원답/최종본/인쇄 차단',(await Promise.all([c.path,`${c.path}/work`,`${c.path}/final-reports`,`${c.path}/print-view`,`${c.path}/ai-jobs`,`${c.path}/footprint-jobs`].map(p=>api(p,manager.token)))).every(r=>r.status===404));
 const normalList=await api('/consultations/search',owner.token,'POST',{});mark('일반 상담 목록 제외',normalList.status===200&&Array.isArray(data(normalList)?.consultations)&&!data(normalList).consultations.some(r=>r.id===c.id));
 mark('삭제 공개 질문지 거부',(await api('/public/questionnaire/open',null,'POST',{token:c.link})).status!==200);
 mark('삭제 기존 접수 키 새 회차 없음',(await api(`/patients/${patient.id}/consultations`,owner.token,'POST',{requestKey:c.requestKey,expectedSequence:c.expectedSequence})).body?.error?.code==='REQUEST_KEY_REUSED');
 const next=await make();mark('삭제 회차 번호 재사용 없음',(await read(next.id)).sequence===2);
 // Same timestamp keyset pagination retains all rows once.
 const page=data(await search({limit:1}));mark('관리자 안정 페이지',page.records.length===1&&!!page.nextCursor&&data(await search({limit:1,cursor:page.nextCursor})).records[0].id!==page.records[0].id);
 const single=await deletion(next),both=await Promise.all([remove(next,single),remove(next,{...single,idempotencyKey:randomUUID()})]);mark('다른 키 동시 삭제 하나만 성공',both.map(r=>r.status).sort().join()==='200,409');
 await sql`update public.app_users set role='PRACTITIONER' where id=${manager.id}::uuid`;
 try{mark('강등된 같은 토큰 조회/재전송 거부',(await search()).status===403&&(await remove(c,b)).status===403);mark('강등 후 직원 업무 유지',(await api('/me',manager.token)).status===200);}finally{await sql`update public.app_users set role='ADMIN' where id=${manager.id}::uuid`;}
 await sql`update public.app_users set status='INACTIVE' where id=${manager.id}::uuid`;try{mark('비활성 직원 조회 거부',(await search()).status===403);}finally{await sql`update public.app_users set status='ACTIVE' where id=${manager.id}::uuid`;}
 await sql`update public.organizations set status='INACTIVE' where id=${org}::uuid`;try{mark('비활성 기관 조회 거부',(await search()).status===403);}finally{await sql`update public.organizations set status='ACTIVE' where id=${org}::uuid`;}
 // Immutable file and report history: prepare only through business APIs.
 const rich=await make(),asset=await reserve(rich);
 mark('파일 완료 업무 API',(await api(`${rich.path}/media/complete`,owner.token,'POST',{mediaId:asset.id})).status===200);
 for(const [version,quality] of [[0,'USABLE'],[1,'NEEDS_REVIEW']])mark('품질 개정 업무 API',(await api(`/media/${asset.id}/assessment`,owner.token,'PATCH',{version,quality})).status===200);
 for(const [version,state] of [[0,'NOT_PROVIDED'],[1,'CAPTURE_UNAVAILABLE']])mark('슬롯 개정 업무 API',(await api(`${rich.path}/media/slots/RIGHT`,owner.token,'PUT',{version,state,reason:'T16 합성 슬롯 사유'})).status===200);
 const v=(await read(rich.id)).version;await sql`insert into public.ai_synthetic_approvals(organization_id,consultation_id,version,scenario) values(${org}::uuid,${rich.id}::uuid,${v},'SUCCESS')`;
 const one=data(await api(`${rich.path}/final-reports`,owner.token,'POST',await prepareFinal(rich)))?.revision;
 const two=data(await api(`${rich.path}/final-reports`,owner.token,'POST',await prepareFinal(rich,{...content,revisionReason:'T16 합성 개정',customer:{...content.customer,summary:'T16 합성 고객 안내 2'}})))?.revision;
 mark('업무 API 확정·개정',!!one&&two?.previousRevisionId===one.id);
 const preserved=data(await history(rich.id));mark('파일·품질·슬롯·확정 개정 이력',preserved.items.filter(i=>i.kind==='ASSESSMENT').length===2&&preserved.items.filter(i=>i.kind==='SLOT').length===2&&preserved.items.filter(i=>i.kind==='FINAL_REPORT').length===2);
 const exact=data(await api(`/admin/records/consultations/${rich.id}/history`,manager.token,'POST',{itemId:one.id}));mark('감사 참조 정확한 이전 개정',exact.items.length===1&&exact.items[0].record.content.customer.summary==='T16 합성 고객 안내 1');
 const oldQuality=data(await api(`/admin/records/consultations/${rich.id}/history`,manager.token,'POST',{assessmentMediaId:asset.id,assessmentVersion:1}));mark('감사 참조 이전 품질 개정',oldQuality.items.length===1&&oldQuality.items[0].quality==='USABLE');
 const oldSlot=data(await api(`/admin/records/consultations/${rich.id}/history`,manager.token,'POST',{slotLaterality:'RIGHT',slotVersion:1}));mark('감사 참조 이전 슬롯 개정',oldSlot.items.length===1&&oldSlot.items[0].state==='NOT_PROVIDED'&&oldSlot.items[0].laterality==='RIGHT');
 const finalAudit=data(await audit({consultationId:rich.id,action:'FINAL_REPORT_FINALIZED'}));mark('확정 감사 불변 ID 연결',finalAudit.records[0]?.summary.some(s=>s.label==='reportId'&&s.value===one.id));
 mark('확정 상담 관리자 삭제',(await remove(rich,await deletion(rich))).status===200);mark('삭제 이후 모든 개정 불변',JSON.stringify(data(await history(rich.id)).items)===JSON.stringify(preserved.items));
 mark('삭제 파일 다운로드·과거 인쇄 차단',(await api(`/media/${asset.id}/download`,manager.token)).status===404&&(await api(`${rich.path}/print-view/${one.id}`,owner.token)).status===404);
 // Ordered lock races in both commit orders. SQL only holds fixture locks; business writes still use APIs.
 for(const firstDeletes of [true,false]){
  for(const kind of ['visit','submission','media','final']){
   const q=await make(kind!=='submission');let action;
   if(kind==='visit'){const body=visitBody((await read(q.id)).version);action=()=>api(`${q.path}/visit`,owner.token,'PUT',body);}
   if(kind==='submission')action=()=>api('/public/questionnaire/submit',null,'POST',{token:q.link,submissionKey:randomUUID(),definitionVersion:currentQuestionnaire.version,answers:syntheticAnswers(tag)});
   if(kind==='media'){const m=await reserve(q);action=()=>api(`${q.path}/media/complete`,owner.token,'POST',{mediaId:m.id});}
   if(kind==='final'){const body=await prepareFinal(q);action=()=>api(`${q.path}/final-reports`,owner.token,'POST',body);}
   const db=await deletion(q),del=()=>remove(q,db),pair=await race(q,firstDeletes?del:action,firstDeletes?action:del);
   if(firstDeletes)mark(`삭제 먼저 ${kind} 차단`,pair[0].status===200&&pair[1].status>=400&&pair[1].status<500);
   else if(kind==='media')mark('파일 완료 재검사와 삭제 경합',((pair[0].status===404&&pair[1].status===200)||(pair[0].status===200&&pair[1].status===409)));
   else if(kind==='submission')mark('제출 먼저 원답 보존 후 삭제',pair[0].status===201&&pair[1].status===200&&data(await history(q.id)).items.some(i=>i.kind==='SUBMISSION'));
   else mark(`${kind} 먼저 삭제 버전 충돌`,pair[0].status>=200&&pair[0].status<300&&pair[1].status===409);
  }
 }
 // Administrator demotion serializes with deletion; same token becomes an ordinary staff token.
 const peerAdmin=await staff(org,'peeradmin','ADMIN'),q=await make(),db=await deletion(q),uv=(await sql`select version from public.app_users where id=${manager.id}::uuid`)[0].version;
 const demote=()=>api(`/admin/users/${manager.id}`,peerAdmin.token,'PATCH',{version:uv,role:'PRACTITIONER'});
 const changed=await race(q,demote,()=>remove(q,db),manager.id);mark('권한 변경 먼저 삭제 거부',changed[0].status===200&&changed[1].status===403);
 const uv2=(await sql`select version from public.app_users where id=${manager.id}::uuid`)[0].version;mark('업무 API 관리자 역할 복구',(await api(`/admin/users/${manager.id}`,peerAdmin.token,'PATCH',{version:uv2,role:'ADMIN'})).status===200);
 // Actual worker DB calls: NOT_SENT cannot dispatch after deletion; SENDING expiry retains uncertainty.
 for(const kind of ['ai','footprint']){
  const store=kind==='ai'?createPostgresAiWorkerStore(sql):createPostgresFootprintWorkerStore(sql);
  for(const phase of ['QUEUED','NOT_SENT','SENDING']){
   const target=await make(),v=(await read(target.id)).version;
   await sql`insert into ${sql(`${kind}_synthetic_approvals`)}(organization_id,consultation_id,version,scenario) values(${org}::uuid,${target.id}::uuid,${v},'SUCCESS')`;
   const job=data(await api(`${target.path}/${kind==='ai'?'ai':'footprint'}-jobs`,owner.token,'POST',{version:v,idempotencyKey:randomUUID()}))?.job;mark(`${kind} ${phase} 업무 API 작업`,!!job);
   const claimed=phase==='QUEUED'?null:await store.claim();if(claimed)mark(`${kind} ${phase} 선점`,claimed.id===job.id);
   if(phase==='SENDING')mark(`${kind} SENDING 커밋`,await store.startDispatch(job.id,claimed.lockToken));
   mark(`${kind} ${phase} 삭제`,(await remove(target,await deletion(target))).status===200);
   let row=(await sql`select status,error_code,dispatch_state from ${sql(`${kind}_jobs`)} where id=${job.id}::uuid`)[0];
   if(phase!=='SENDING'){mark(`${kind} 전송 전 권한회수`,row.status==='FAILED'&&row.error_code==='ACCESS_REVOKED'&&row.dispatch_state==='NOT_SENT');if(claimed)mark(`${kind} 늦은 전송 거부`,!await store.startDispatch(job.id,claimed.lockToken));}
   else{mark(`${kind} SENDING 사실 보존`,row.status==='RUNNING'&&row.dispatch_state==='SENDING');await sql`update ${sql(`${kind}_jobs`)} set locked_until=clock_timestamp()-interval '1 second' where id=${job.id}::uuid`;await store.claim();row=(await sql`select status,error_code from ${sql(`${kind}_jobs`)} where id=${job.id}::uuid`)[0];mark(`${kind} 삭제 후 임대회수 불명`,row.status==='OUTCOME_UNKNOWN');mark(`${kind} 늦은 완료 거부`,!await store.finish(job.id,claimed.lockToken,null,'OUTCOME_UNKNOWN'));}
   mark(`${kind} 실행기 감사 행위자`,data(await audit({action:kind==='ai'?'AI_JOB_FINISHED':'FOOTPRINT_JOB_FINISHED',entityId:job.id})).records.some(r=>r.actorType==='INTERNAL'&&r.actorId===null));
  }
 }
 for(const kind of ['ai','footprint'])for(const workerFirst of [true,false]){
  const q=await make(),v=(await read(q.id)).version;await sql`insert into ${sql(`${kind}_synthetic_approvals`)}(organization_id,consultation_id,version,scenario) values(${org}::uuid,${q.id}::uuid,${v},'SUCCESS')`;
  const j=data(await api(`${q.path}/${kind}-jobs`,owner.token,'POST',{version:v,idempotencyKey:randomUUID()})).job;
  const store=kind==='ai'?createPostgresAiWorkerStore(sql):createPostgresFootprintWorkerStore(sql),claimed=await store.claim();mark(`${kind} 완료 경합 선점`,claimed.id===j.id&&await store.startDispatch(j.id,claimed.lockToken));
  const output=kind==='ai'?await analyzeAi(createMockAiProvider('SUCCESS'),claimed.inputSnapshot,new Date().toISOString()):await analyzeFootprint(createMockFootprintProvider({appEnv:'local',syntheticDataOnly:true,scenario:'SUCCESS'}),claimed.inputSnapshot,new Date().toISOString());
  const finish=()=>store.finish(j.id,claimed.lockToken,output,(kind==='ai'?output.result.error?.code:output.error?.code)??null),db=await deletion(q),del=()=>remove(q,db),pair=await race(q,workerFirst?finish:del,workerFirst?del:finish);
  mark(`${kind} ${workerFirst?'완료':'삭제'} 먼저 결과 사실 보존`,pair[workerFirst?0:1]===true&&pair[workerFirst?1:0].status===200&&(await read(q.id)).deletedAt!==null);
  mark(`${kind} 삭제 뒤 결과 일반 접근 차단`,(await api(`${q.path}/${kind}-jobs/${j.id}`,owner.token)).status===404);
 }
 if(hold){const live=await make();writeFileSync(credentialFile,JSON.stringify({loginId:manager.loginId,password:manager.password,consultationId:live.id,orgIds:temp.orgIds}),{mode:0o600});console.log('BROWSER_FIXTURE_READY (credentials in protected file; enter to clean)');await new Promise(resolve=>{process.stdin.once('data',resolve);process.stdin.resume();});process.stdin.pause();}
 for(const r of scanMediaLogs(started,secrets))mark(r.label,r.outcome==='PASS');
}catch(e){checks.push({label:'검사 중단',ok:false});console.error(`검사 중단 ${e?.name??'Error'} ${/^[A-Z0-9]{5}$/.test(e?.code??'')?e.code:'원문 비공개'}`);process.exitCode=1;}
finally{
 if(setup)try{
  for(const table of ['consultations','audit_logs'])await sql.unsafe(`alter table public.${table} drop constraint if exists t16_test_failure`);
  for(const table of ['consultation_delete_requests','final_report_requests','final_report_drafts','final_report_revisions','ai_job_responses','ai_job_events','ai_jobs','ai_synthetic_approvals','footprint_job_events','footprint_jobs','footprint_synthetic_approvals','visit_records'])await sql`delete from ${sql(table)} where organization_id=any(${temp.orgIds}::uuid[])`;
  const cleanup=await cleanupMediaTemp(temp,{sql,local,admin});mark('자기 합성 자료/계정 정리',cleanup.failures.length===0);mark('기존 seed 보존',await seed()===before);
 }catch{console.error('정리 실패: 소유 자료를 보존하고 확인 필요');process.exitCode=1;}
 if(hold)try{unlinkSync(credentialFile);}catch{/* file absent after cleanup */}await sql.end();console.log(`T16 통합 ${checks.filter(r=>r.ok).length}/${checks.length} 통과`);
}
