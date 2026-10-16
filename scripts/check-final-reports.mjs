// 실제 로컬 Auth/Edge/DB/Storage + mock 실행 경계 검사. 임시 합성 기관만 생성/정리합니다.
import { randomBytes, randomUUID, createHash, createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import postgres from "postgres";
import { loginIdToAuthEmail } from "../packages/contracts/src/index.ts";
import { currentQuestionnaire } from "../packages/questionnaire-definitions/src/index.ts";
import { createPostgresFootprintWorkerStore } from "../supabase/functions/api/footprintDatabase.ts";
import { runFootprintJob, createMockFootprintProvider, analyzeFootprint } from "../packages/api-core/src/index.ts";
import { syntheticAnswers } from "./check-questionnaires.mjs";
import { syntheticPng, cleanupMediaTemp, scanMediaLogs } from "./check-media.mjs";
import { authAdmin, callJson, readLocalSupabase } from "./local-supabase.mjs";
import { defaultAuthEmailDomain } from "./setup-local-staff-auth.mjs";

const local = readLocalSupabase();
if (!local.ok) { console.error("로컬 Supabase 확인 필요"); process.exit(2); }
const sql = postgres(local.dbUrl, { max: 5, onnotice: () => undefined, connect_timeout: 5, connection: { statement_timeout: 20000, application_name: 'outfoot-t15-check' } });
const admin = authAdmin(local), temp = { orgIds: [], authUserIds: [] }, records = [], started = new Date();
const secrets = [local.secretKey, local.serviceRoleKey, local.dbUrl].filter(Boolean);
const key = readFileSync("supabase/functions/.env", "utf8").match(/^AI_RUNNER_KEY=([a-f0-9]{64})\s*$/m)?.[1];
if (key) secrets.push(key);
const mark = (label, ok) => { records.push({ label, ok }); console.log(`${ok ? "PASS" : "FAIL"} ${label}`); if (!ok) throw new Error(label); };
const data = result => result?.body?.data;
const api = (path, token, method = "GET", body) => callJson(`${local.apiUrl}/functions/v1/api/v1${path}`, { method, headers: token ? { authorization: `Bearer ${token}` } : {}, body });
const internal = (headers = {}) => callJson(`${local.apiUrl}/functions/v1/api/v1/internal/ai-jobs/run`, { method: "POST", headers, body: {} });
const signed = (offset = 0) => {
  const issued = String(Math.floor(Date.now()/1000) + offset), nonce = randomUUID();
  return { "x-outfoot-job-time": issued, "x-outfoot-job-nonce": nonce, "x-outfoot-job-signature": createHmac("sha256", Buffer.from(key,"hex")).update(`ai-run-v1\n${issued}\n${nonce}`).digest("hex") };
};
const seed = async () => (await sql`select md5(coalesce(string_agg(row_to_json(c)::text,'|' order by c.id),'')) as hash from public.consultations c
  where organization_id = '00000000-0000-4000-8000-000000000001'`)[0].hash;
let before, cronWasActive, setup = false;
try {
  mark("실행기 키 준비", Boolean(key));
  const [cron] = await sql`select active from cron.job where jobname = 'outfoot-ai-worker'`;
  cronWasActive = cron?.active;
  mark("격리된 검사 전제(다른 진행 작업 없음)", (await sql`select count(*)::int as n from public.ai_jobs where status in ('QUEUED','RUNNING')`)[0].n === 0 && cronWasActive === false);
  before = await seed(); setup = true;
  const org = randomUUID(), other = randomUUID(), tag = `j${randomBytes(4).toString("hex")}`;
  await sql`insert into public.organizations(id,name) values(${org}::uuid,'T15 합성 검사'),(${other}::uuid,'T15 합성 타기관')`;
  temp.orgIds.push(org, other);
  const staff = async (orgId, suffix, role) => {
    const id = randomUUID(), authId = randomUUID(), loginId = `${tag}.${suffix}`, email = loginIdToAuthEmail(loginId, defaultAuthEmailDomain), password = `A${randomBytes(14).toString("hex")}9`;
    const made = await admin.createUser({ id: authId, email, password, email_confirm: true });
    if (!made.ok) throw new Error("staff fixture"); temp.authUserIds.push(authId);
    await sql`insert into public.app_users(id,organization_id,auth_user_id,login_id,display_name,role,status)
      values(${id}::uuid,${orgId}::uuid,${authId}::uuid,${loginId},'T15 합성 직원',${role},'ACTIVE')`;
    const login = await callJson(`${local.apiUrl}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: local.publishableKey }, body: { email, password } });
    const token = login.body?.access_token; if (!token) throw new Error("login fixture"); secrets.push(token,password); return { id, token };
  };
  const owner = await staff(org,"owner","PRACTITIONER"), peer = await staff(org,"peer","PRACTITIONER"), manager = await staff(org,"admin","ADMIN"), outsider = await staff(other,"other","PRACTITIONER");
  const patient = data(await api("/patients",owner.token,"POST",{ name: `T15 합성 ${tag}`, phone: `0100000${String(randomBytes(2).readUInt16BE()%10000).padStart(4,"0")}` }))?.patient;
  mark("실제 API 환자 준비", Boolean(patient));
  const consult = data(await api(`/patients/${patient.id}/consultations`,owner.token,"POST",{ requestKey: randomUUID(), expectedSequence: 1 }))?.consultation;
  mark("실제 API 상담 준비", Boolean(consult));
  const path = `/consultations/${consult.id}`;
  const issued = data(await api(`${path}/questionnaire-links`,owner.token,"POST",{ expectedOpenLinkId: null })); secrets.push(issued?.token);
  mark("실제 API 원답 제출", (await api("/public/questionnaire/submit",null,"POST",{ token: issued.token, submissionKey: randomUUID(), definitionVersion: currentQuestionnaire.version, answers: syntheticAnswers(tag) })).status === 201);
  const payload = { completionState: "DRAFT", confirmedTypes: ["NAIL"], fields: { V04: 0 }, additionalAnswers: {}, confirmations: {} };
  const work = data(await api(`${path}/work`,owner.token));
  mark("실제 API 방문 개정 저장", (await api(`${path}/visit`,owner.token,"PUT",{ version: work.consultation.version, ...payload })).status === 200);
  const reports=`${path}/final-reports`, drafts=`${path}/final-report-draft`;
  const view=async()=>data(await api(reports,owner.token));
  const content={decision:"ON_HOLD",internalConclusion:"T15_PRIVATE_INTERNAL_SENTINEL",customer:{summary:"합성 고객 안내입니다.",direction:"",precautions:"합성 주의 안내입니다.",followUpDate:null,followUpReason:"합성 미정 사유"},closureReason:"합성 보류 사유",revisionReason:"",sourceRunId:null};
  const saveBody=async(c=content)=>{const v=await view();return{idempotencyKey:randomUUID(),version:v.version,draftVersion:v.draft?.version??0,baseRevisionId:v.currentRevisionId,content:c};};
  const finalBody=async()=>{const v=await view();return{idempotencyKey:randomUUID(),version:v.version,draftVersion:v.draft.version,baseRevisionId:v.currentRevisionId,reviewed:true};};
  const save=async(c=content)=>api(drafts,owner.token,"PUT",await saveBody(c));
  mark("최종본 익명 차단",(await api(reports)).status===401);
  mark("최종본 타기관 차단",(await api(reports,outsider.token)).status===404);
  mark("기관 직원 조회 허용",(await api(reports,peer.token)).status===200);
  mark("관리자 확정 권한 없음",data(await api(reports,manager.token)).canEdit===false);
  for(const actor of [peer,manager])mark("담당 외/관리자 저장 차단",(await api(drafts,actor.token,"PUT",await saveBody())).status===403);
  const b=await saveBody();
  const saved=await Promise.all([api(drafts,owner.token,"PUT",b),api(drafts,owner.token,"PUT",b)]);
  mark("동시 임시저장 키 하나",saved.every(r=>r.status===200)&&data(saved[0]).draft.version===1&&data(saved[1]).draft.version===1);
  mark("임시저장 키 내용 재사용 충돌",(await api(drafts,owner.token,"PUT",{...b,content:{...content,closureReason:"다름"}})).status===409);
  mark("직접 입력 해시 주입 거부",(await api(drafts,owner.token,"PUT",{...b,inputHash:"a".repeat(64)})).status===400);
  const beforeHash=(await view()).currentInputHash;
  const body=await finalBody();
  for(const actor of [peer,manager])mark("담당 외/관리자 확정 차단",(await api(reports,actor.token,"POST",body)).status===403);
  const first=await Promise.all([api(reports,owner.token,"POST",body),api(reports,owner.token,"POST",body)]),report=data(first[0])?.revision;
  mark("AI 없이 보류 종결·동시 요청 단일 개정",first.map(r=>r.status).sort().join()==="200,201"&&report?.id===data(first[1])?.revision.id);
  mark("응답 유실 재전송 최초 결과",data(await api(reports,owner.token,"POST",body)).revision.id===report.id);
  mark("확정 키 다른 내용 재사용 충돌",(await api(reports,owner.token,"POST",{...body,draftVersion:body.draftVersion+1})).status===409);
  mark("확정 감사 단일 기록",(await sql`select count(*)::int n from public.audit_logs where organization_id=${org}::uuid and action='FINAL_REPORT_FINALIZED'`)[0].n===1);
  mark("확정 상태 변화는 분석 기준 불변",(await view()).currentInputHash===beforeHash&&(await view()).version===body.version+1);
  const originalPrint=data(await api(`${path}/print-view/${report.id}`,owner.token));
  mark("인쇄 전용 DTO 내부 메모 제외",originalPrint?.customer.summary===content.customer.summary&&!JSON.stringify(originalPrint).includes("PRIVATE_INTERNAL")&&!("basis" in originalPrint));
  mark("인쇄 목록 내부 메모 제외",!JSON.stringify(data(await api(`${path}/print-view`,owner.token))).includes("PRIVATE_INTERNAL"));
  mark("확정 원본 불변",await sql.begin(async tx=>{await tx`update public.final_report_revisions set report='{}'::jsonb where id=${report.id}::uuid`;return false;}).catch(e=>e.code==="23514"));
  const revised={...content,revisionReason:"합성 개정 검사",customer:{...content.customer,summary:"새 합성 안내"}};
  mark("새 개정 초안 저장",(await save(revised)).status===200);
  mark("개정 초안 작성 중 기존 확정 유지",(await view()).currentRevisionId===report.id&&data(await api(`${path}/print-view/${report.id}`,owner.token)).customer.summary===content.customer.summary);
  const revisionRequest=await finalBody();
  const competing=await Promise.all([api(reports,owner.token,"POST",revisionRequest),api(reports,owner.token,"POST",{...revisionRequest,idempotencyKey:randomUUID()})]);
  mark("같은 기준 동시 개정은 하나만 확정",competing.map(r=>r.status).sort().join()==="201,409");
  const second=data(competing.find(r=>r.status===201))?.revision;
  mark("새 개정과 이전 연결",second?.revision===2&&second.previousRevisionId===report.id&&(await view()).currentRevisionId===second.id);
  const oldPrint=data(await api(`${path}/print-view/${report.id}`,owner.token));
  mark("과거 인쇄 재현·이전 표시",oldPrint.customer.summary===originalPrint.customer.summary&&!oldPrint.isCurrentRevision&&oldPrint.identity.patientName===originalPrint.identity.patientName);
  const patientNow=data(await api(`/patients/${patient.id}`,owner.token)).patient;
  mark("확정 후 고객 이름 변경 API",(await api(`/patients/${patient.id}`,owner.token,"PATCH",{version:patientNow.version,name:"T15 합성 변경 이름",phone:patientNow.phone.number,sex:patientNow.sex,birthYear:patientNow.birthYear,ageAtRegistration:patientNow.ageAtRegistration})).status===200);
  mark("고객 변경도 과거 인쇄 식별정보 보존",data(await api(`${path}/print-view/${report.id}`,owner.token)).identity.patientName===originalPrint.identity.patientName);
  mark("종결 뒤 방문 입력 재개 불가",(await api(`${path}/visit`,owner.token,"PUT",{version:(await view()).version,...payload})).status===409);

  // Create another actual workflow for AI, stale references, races and fault injection.
  const newConsult=async()=>{
    const sequence=(await sql`select max(sequence)::int n from public.consultations where patient_id=${patient.id}::uuid`)[0].n+1;
    const c=data(await api(`/patients/${patient.id}/consultations`,owner.token,"POST",{requestKey:randomUUID(),expectedSequence:sequence})).consultation;
    const p=`/consultations/${c.id}`;
    const issued=data(await api(`${p}/questionnaire-links`,owner.token,"POST",{expectedOpenLinkId:null}));secrets.push(issued.token);
    if((await api("/public/questionnaire/submit",null,"POST",{token:issued.token,submissionKey:randomUUID(),definitionVersion:currentQuestionnaire.version,answers:syntheticAnswers(tag)})).status!==201)throw new Error("submission");
    const w=data(await api(`${p}/work`,owner.token));if((await api(`${p}/visit`,owner.token,"PUT",{version:w.consultation.version,...payload})).status!==200)throw new Error("visit");
    return {id:c.id,path:p};
  };
  const c=await newConsult(),rpath=`${c.path}/final-reports`,dpath=`${c.path}/final-report-draft`;
  const cv=async()=>data(await api(rpath,owner.token));
  const cb=async(cn)=>{const v=await cv();return{idempotencyKey:randomUUID(),version:v.version,draftVersion:v.draft?.version??0,baseRevisionId:v.currentRevisionId,content:cn};};
  const cf=async()=>{const v=await cv();return{idempotencyKey:randomUUID(),version:v.version,draftVersion:v.draft.version,baseRevisionId:v.currentRevisionId,reviewed:true};};
  const approve=async()=>{const v=(await cv()).version;await sql`insert into public.ai_synthetic_approvals(organization_id,consultation_id,version,scenario) values(${org}::uuid,${c.id}::uuid,${v},'SUCCESS') on conflict do nothing`;return v;};
  const ai=async()=>{const v=await approve();const job=data(await api(`${c.path}/ai-jobs`,owner.token,"POST",{idempotencyKey:randomUUID(),version:v})).job;await internal(signed());return data(await api(`${c.path}/ai-jobs/${job.id}`,owner.token)).jobs[0];};
  let job=await ai();mark("실제 업무 API mock AI 준비",job.status==="SUCCEEDED");
  let general={...content,decision:"CARE_PLANNED",closureReason:"",sourceRunId:job.id};
  mark("AI 근거 초안 저장",(await api(dpath,owner.token,"PUT",await cb(general))).status===200);
  const fv=(await cv()).version;
  await sql`insert into public.footprint_synthetic_approvals(organization_id,consultation_id,version,scenario) values(${org}::uuid,${c.id}::uuid,${fv},'SUCCESS')`;
  const foot=data(await api(`${c.path}/footprint-jobs`,owner.token,"POST",{version:fv,idempotencyKey:randomUUID()})).job;
  const footStore=createPostgresFootprintWorkerStore(sql);
  await runFootprintJob({store:footStore,provider:()=>createMockFootprintProvider({appEnv:"local",syntheticDataOnly:true,scenario:"SUCCESS"})});
  mark("같은 상담 version 새 발도장 종결 STALE 확정 차단",(await cv()).version===fv&&(await cv()).blockingReasons.includes("SOURCE_STALE")&&(await api(rpath,owner.token,"POST",await cf())).status===409);
  mark("mock 발도장 원본 참조",(await sql`select input_snapshot from public.ai_jobs where id=${job.id}::uuid`)[0].input_snapshot.footprint.selected===null&&Boolean(foot.id));
  job=await ai();general={...general,sourceRunId:job.id};await api(dpath,owner.token,"PUT",await cb(general));
  // Storage faults use temporary constraints scoped exclusively to this synthetic organization.
  for(const table of ["final_report_revisions","audit_logs"]){
    const key=await cf(),before=JSON.stringify((await sql`select status,version,final_decision from public.consultations where id=${c.id}::uuid`)[0]);
    await sql.unsafe(`alter table public.${table} add constraint t15_test_failure check(organization_id <> '${org}'::uuid) not valid`);
    try{mark(`${table} 저장 실패 API`,(await api(rpath,owner.token,"POST",key)).status===500);}finally{await sql.unsafe(`alter table public.${table} drop constraint t15_test_failure`);}
    mark(`${table} 실패 전체 rollback`,JSON.stringify((await sql`select status,version,final_decision from public.consultations where id=${c.id}::uuid`)[0])===before&&(await cv()).revisions.length===0&&(await cv()).draft.consumedBy===null&&(await sql`select count(*)::int n from public.final_report_requests where consultation_id=${c.id}::uuid and idempotency_key=${key.idempotencyKey}::uuid`)[0].n===0);
  }
  const finalized=data(await api(rpath,owner.token,"POST",await cf()))?.revision;
  mark("합성 일반 결론 확정·출처 보존",finalized?.basis.analysisOrigin==="MOCK"&&finalized?.basis.ai.jobId===job.id&&finalized?.basis.footprint.jobId===foot.id);
  mark("확정 이후 AI 원본 CURRENT 유지",data(await api(`${c.path}/ai-jobs/${job.id}`,owner.token)).jobs[0].currentness==="CURRENT");
  const printed=data(await api(`${c.path}/print-view/${finalized.id}`,owner.token));
  mark("인쇄 합성 mock 보존",printed.dataOrigin==="SYNTHETIC"&&printed.analysisOrigin==="MOCK"&&printed.inputCurrentness==="CURRENT");
  const until = async (check,label) => { for(let n=0;n<100;n++){if(await check())return;await new Promise(r=>setTimeout(r,30));}throw new Error(label); };
  const waiting = async () => (await sql`select count(*)::int n from pg_stat_activity where datname=current_database() and application_name in ('outfoot-api','outfoot-t15-check') and wait_event_type='Lock'`)[0].n;
  const race = async (target, first, second, lockStaff=false) => {
    let unlock,locked;
    const gate=new Promise(r=>{unlock=r;}),ready=new Promise(r=>{locked=r;});
    const holder=sql.begin(async tx=>{if(lockStaff)await tx`select id from public.app_users where id=${owner.id}::uuid for update`;else await tx`select id from public.consultations where id=${target.id}::uuid for update`;locked();await gate;});
    let a,b;
    try{await ready;a=first();await until(async()=>await waiting()>=1,"first request did not wait");b=second();await until(async()=>await waiting()>=2,"second request did not wait");}
    finally{unlock();await holder;}
    return Promise.all([a,b]);
  };
  const prepareClosure=async()=>{const q=await newConsult(),rp=`${q.path}/final-reports`;const v=data(await api(rp,owner.token));
    const request={idempotencyKey:randomUUID(),version:v.version,draftVersion:0,baseRevisionId:null,content};
    mark("경합 합성 초안 저장",(await api(`${q.path}/final-report-draft`,owner.token,"PUT",request)).status===200);
    return {...q,version:v.version,request:{idempotencyKey:randomUUID(),version:v.version,draftVersion:1,baseRevisionId:null,reviewed:true}};
  };
  let q=await prepareClosure();
  let pair=await race(q,()=>api(`${q.path}/visit`,owner.token,"PUT",{version:q.version,...payload,fields:{V04:1}}),()=>api(`${q.path}/final-reports`,owner.token,"POST",q.request));
  mark("입력 수정 먼저: 확정은409, 원본 미생성",pair[0].status===200&&pair[1].status===409&&data(await api(`${q.path}/final-reports`,owner.token)).revisions.length===0);
  q=await prepareClosure();
  pair=await race(q,()=>api(`${q.path}/final-reports`,owner.token,"POST",q.request),()=>api(`${q.path}/visit`,owner.token,"PUT",{version:q.version,...payload,fields:{V04:1}}));
  mark("확정 먼저: 뒤 입력 수정409, 확정 근거 일치",pair[0].status===201&&pair[1].status===409&&data(pair[0]).revision.basis.consultationVersion===q.version);
  q=await prepareClosure();
  pair=await race(q,()=>api(q.path,manager.token,"PATCH",{version:q.version,practitionerId:peer.id}),()=>api(`${q.path}/final-reports`,owner.token,"POST",q.request));
  mark("담당 변경 먼저: 이전 담당 확정403",pair[0].status===200&&pair[1].status===403);
  q=await prepareClosure();
  let userVersion=(await sql`select version from public.app_users where id=${owner.id}::uuid`)[0].version;
  pair=await race(q,()=>api(`/admin/users/${owner.id}`,manager.token,"PATCH",{version:userVersion,role:"ADMIN"}),()=>api(`${q.path}/final-reports`,owner.token,"POST",q.request),true);
  mark("현재 역할 변경 먼저: 관리자 최종확정403",pair[0].status===200&&pair[1].status===403);
  userVersion=(await sql`select version from public.app_users where id=${owner.id}::uuid`)[0].version;
  mark("합성 역할 복구",(await api(`/admin/users/${owner.id}`,manager.token,"PATCH",{version:userVersion,role:"PRACTITIONER"})).status===200);
  q=await prepareClosure();
  userVersion=(await sql`select version from public.app_users where id=${owner.id}::uuid`)[0].version;
  pair=await race(q,()=>api(`/admin/users/${owner.id}`,manager.token,"PATCH",{version:userVersion,status:"INACTIVE"}),()=>api(`${q.path}/final-reports`,owner.token,"POST",q.request),true);
  mark("사용 중지 먼저: 확정403",pair[0].status===200&&pair[1].status===403);
  userVersion=(await sql`select version from public.app_users where id=${owner.id}::uuid`)[0].version;
  mark("합성 직원 복구",(await api(`/admin/users/${owner.id}`,manager.token,"PATCH",{version:userVersion,status:"ACTIVE"})).status===200);
  for(const workerFirst of [true,false]){
    q=await prepareClosure();
    await sql`insert into public.ai_synthetic_approvals(organization_id,consultation_id,version,scenario) values(${org}::uuid,${q.id}::uuid,${q.version},'SUCCESS')`;
    await sql`insert into public.footprint_synthetic_approvals(organization_id,consultation_id,version,scenario) values(${org}::uuid,${q.id}::uuid,${q.version},'SUCCESS')`;
    const refresh={idempotencyKey:randomUUID(),version:q.version,draftVersion:1,baseRevisionId:null,content};
    await api(`${q.path}/final-report-draft`,owner.token,"PUT",refresh);q.request.draftVersion=2;
    await api(`${q.path}/footprint-jobs`,owner.token,"POST",{idempotencyKey:randomUUID(),version:q.version});
    const claimed=await footStore.claim();mark("경합 작업 전송 경계 커밋",Boolean(claimed)&&await footStore.startDispatch(claimed.id,claimed.lockToken));
    const result=await analyzeFootprint(createMockFootprintProvider({appEnv:"local",syntheticDataOnly:true,scenario:"SUCCESS"}),claimed.inputSnapshot,new Date().toISOString());
    const finishWorker=()=>footStore.finish(claimed.id,claimed.lockToken,result,result.error?.code??null);
    const finishReport=()=>api(`${q.path}/final-reports`,owner.token,"POST",q.request);
    pair=await race(q,workerFirst?finishWorker:finishReport,workerFirst?finishReport:finishWorker);
    if(workerFirst)mark("발도장 완료 먼저: 이전 기준 확정409",pair[0]===true&&pair[1].status===409);
    else {mark("확정 먼저: 당시 근거 고정 뒤 늦은 작업 별도 저장",pair[0].status===201&&pair[1]===true);
      const frozen=data(pair[0]).revision;mark("확정 후 늦은 작업은 원본 보존·STALE 표시",frozen.basis.footprint===null&&data(await api(`${q.path}/print-view/${frozen.id}`,owner.token)).inputCurrentness==="STALE");}
  }
  q=await prepareClosure();
  const png=syntheticPng(),reserved=data(await api(`${q.path}/media/upload-request`,owner.token,"POST",{requestKey:randomUUID(),mediaType:"FOOTPRINT",laterality:"LEFT",mimeType:"image/png",sizeBytes:png.length,checksum:createHash("sha256").update(png).digest("hex")}));
  secrets.push(reserved.uploadUrl,new URL(reserved.uploadUrl).searchParams.get("token"));
  mark("발도장 합성 파일 업로드",(await fetch(reserved.uploadUrl,{method:"PUT",headers:{"content-type":"image/png"},body:png})).ok&&(await api(`${q.path}/media/complete`,owner.token,"POST",{mediaId:reserved.asset.id})).status===200);
  const refreshDraft=async()=>{const v=data(await api(`${q.path}/final-reports`,owner.token));return api(`${q.path}/final-report-draft`,owner.token,"PUT",{idempotencyKey:randomUUID(),version:v.version,draftVersion:v.draft.version,baseRevisionId:null,content});};
  const staleFinal=async()=>{const v=data(await api(`${q.path}/final-reports`,owner.token));return api(`${q.path}/final-reports`,owner.token,"POST",{idempotencyKey:randomUUID(),version:v.version,draftVersion:v.draft.version,baseRevisionId:null,reviewed:true});};
  mark("READY 파일 변경 기준 확정 차단",(await staleFinal()).status===409);
  await refreshDraft();
  mark("품질 개정 API",(await api(`/media/${reserved.asset.id}/assessment`,owner.token,"PATCH",{version:0,quality:"USABLE"})).status===200);
  mark("품질 변경 기준 확정 차단",(await staleFinal()).status===409);
  await refreshDraft();
  mark("좌우 슬롯 개정 API",(await api(`${q.path}/media/slots/RIGHT`,owner.token,"PUT",{version:0,state:"CAPTURE_UNAVAILABLE",reason:"합성 검증"})).status===200);
  mark("슬롯 변경 기준 확정 차단",(await staleFinal()).status===409);
  const closureView=data(await api(`${q.path}/final-reports`,owner.token));
  const special={...content,decision:"REFER_MEDICAL",closureReason:"합성 별도 종결 확인",customer:{...content.customer,direction:"합성 관리 우회 문구"}};
  const specialBody={idempotencyKey:randomUUID(),version:closureView.version,draftVersion:closureView.draft.version,baseRevisionId:null,content:special};
  await api(`${q.path}/final-report-draft`,owner.token,"PUT",specialBody);
  mark("별도 종결 관리 방향 우회 차단",(await staleFinal()).status===409);
  await api(`${q.path}/final-report-draft`,owner.token,"PUT",{...specialBody,idempotencyKey:randomUUID(),draftVersion:specialBody.draftVersion+1,content:{...special,customer:{...special.customer,direction:""}}});
  const referred=await staleFinal();
  mark("AI 없는 의료기관 우선 종결",referred.status===201&&data(referred).revision.content.sourceRunId===null&&data(referred).revision.finalizedBy===owner.id);
  const ownBefore=(await sql`select status from public.organizations where id=${org}::uuid`)[0].status;
  await sql`update public.organizations set status='INACTIVE' where id=${org}::uuid`;
  try{mark("현재 기관 비활성 인쇄 차단",(await api(`${path}/print-view/${report.id}`,owner.token)).status===403);}finally{await sql`update public.organizations set status=${ownBefore} where id=${org}::uuid`;}
  // New ordinary requests fail after the same actor loses permission, including replay.
  mark("재전송도 현재 담당 권한 검사",(await api(reports,peer.token,"POST",body)).status===403);
  for(const r of scanMediaLogs(started,secrets))mark(r.label,r.outcome==="PASS");
} catch(error) { records.push({label:"검사 중단",ok:false}); console.error(`검사 중단 · ${error?.name ?? "Error"} · ${/^[0-9A-Z]{5}$/.test(error?.code??"")?error.code:"원문 비공개"}`); process.exitCode=1; }
finally {
 if(setup){try{
   for(const table of ["final_report_revisions","audit_logs"])await sql.unsafe(`alter table public.${table} drop constraint if exists t15_test_failure`);
   for(const table of ["final_report_requests","final_report_drafts","final_report_revisions","ai_job_responses","ai_job_events","ai_jobs","ai_synthetic_approvals","footprint_job_events","footprint_jobs","footprint_synthetic_approvals","visit_records"])await sql`delete from ${sql(table)} where organization_id=any(${temp.orgIds}::uuid[])`;
   const cleanup=await cleanupMediaTemp(temp,{sql,local,admin});mark("임시 기관·인증·파일 정리",cleanup.failures.length===0);mark("기존 seed 상담 보존",await seed()===before);
 }catch{console.error("임시 자료 정리 미완료");process.exitCode=1;}}
 await sql.end();console.log(`T15 검사 ${records.filter(r=>r.ok).length}/${records.length} 통과`);
}
