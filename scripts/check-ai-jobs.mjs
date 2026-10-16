// 실제 로컬 Auth/Edge/DB/Storage + mock 실행 경계 검사. 임시 합성 기관만 생성/정리합니다.
import { randomBytes, randomUUID, createHash, createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import postgres from "postgres";
import { loginIdToAuthEmail } from "../packages/contracts/src/index.ts";
import { currentQuestionnaire } from "../packages/questionnaire-definitions/src/index.ts";
import { createMockAiProvider, runAiJob, AiPreDispatchTransient } from "../packages/api-core/src/index.ts";
import { createPostgresFootprintWorkerStore } from "../supabase/functions/api/footprintDatabase.ts";
import { runFootprintJob, createMockFootprintProvider } from "../packages/api-core/src/index.ts";
import { createPostgresAiWorkerStore } from "../supabase/functions/api/aiDatabase.ts";
import { syntheticAnswers } from "./check-questionnaires.mjs";
import { syntheticPng, cleanupMediaTemp, scanMediaLogs } from "./check-media.mjs";
import { authAdmin, callJson, readLocalSupabase } from "./local-supabase.mjs";
import { defaultAuthEmailDomain } from "./setup-local-staff-auth.mjs";

const local = readLocalSupabase();
if (!local.ok) { console.error("로컬 Supabase 확인 필요"); process.exit(2); }
const sql = postgres(local.dbUrl, { max: 5, onnotice: () => undefined, connect_timeout: 5, connection: { statement_timeout: 20000 } });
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
  await sql`insert into public.organizations(id,name) values(${org}::uuid,'T13 합성 검사'),(${other}::uuid,'T13 합성 타기관')`;
  temp.orgIds.push(org, other);
  const staff = async (orgId, suffix, role) => {
    const id = randomUUID(), authId = randomUUID(), loginId = `${tag}.${suffix}`, email = loginIdToAuthEmail(loginId, defaultAuthEmailDomain), password = `A${randomBytes(14).toString("hex")}9`;
    const made = await admin.createUser({ id: authId, email, password, email_confirm: true });
    if (!made.ok) throw new Error("staff fixture"); temp.authUserIds.push(authId);
    await sql`insert into public.app_users(id,organization_id,auth_user_id,login_id,display_name,role,status)
      values(${id}::uuid,${orgId}::uuid,${authId}::uuid,${loginId},'T13 합성 직원',${role},'ACTIVE')`;
    const login = await callJson(`${local.apiUrl}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: local.publishableKey }, body: { email, password } });
    const token = login.body?.access_token; if (!token) throw new Error("login fixture"); secrets.push(token,password); return { id, token };
  };
  const owner = await staff(org,"owner","PRACTITIONER"), peer = await staff(org,"peer","PRACTITIONER"), manager = await staff(org,"admin","ADMIN"), outsider = await staff(other,"other","PRACTITIONER");
  const patient = data(await api("/patients",owner.token,"POST",{ name: `T13 합성 ${tag}`, phone: `0100000${String(randomBytes(2).readUInt16BE()%10000).padStart(4,"0")}` }))?.patient;
  mark("실제 API 환자 준비", Boolean(patient));
  const consult = data(await api(`/patients/${patient.id}/consultations`,owner.token,"POST",{ requestKey: randomUUID(), expectedSequence: 1 }))?.consultation;
  mark("실제 API 상담 준비", Boolean(consult));
  const path = `/consultations/${consult.id}`, jobs = `${path}/ai-jobs`;
  const issued = data(await api(`${path}/questionnaire-links`,owner.token,"POST",{ expectedOpenLinkId: null })); secrets.push(issued?.token);
  mark("실제 API 원답 제출", (await api("/public/questionnaire/submit",null,"POST",{ token: issued.token, submissionKey: randomUUID(), definitionVersion: currentQuestionnaire.version, answers: syntheticAnswers(tag) })).status === 201);
  const payload = { completionState: "DRAFT", confirmedTypes: ["NAIL"], fields: { V04: 0 }, additionalAnswers: {}, confirmations: {} };
  const work = data(await api(`${path}/work`,owner.token));
  mark("실제 API 방문 개정 저장", (await api(`${path}/visit`,owner.token,"PUT",{ version: work.consultation.version, ...payload })).status === 200);
  const png = syntheticPng();
  const reserved = data(await api(`${path}/media/upload-request`,owner.token,"POST",{ requestKey: randomUUID(), mediaType: "FOOTPRINT", laterality: "LEFT", mimeType: "image/png", sizeBytes: png.length, checksum: createHash("sha256").update(png).digest("hex") }));
  mark("실제 API 파일 예약", Boolean(reserved?.asset?.id));
  const url = reserved.uploadUrl; secrets.push(url, new URL(url).searchParams.get("token"));
  mark("합성 PNG 비공개 업로드", (await fetch(url,{ method:"PUT", headers:{"content-type":"image/png"}, body:png })).ok);
  mark("READY 완료", (await api(`${path}/media/complete`,owner.token,"POST",{mediaId:reserved.asset.id})).status === 200);
  mark("품질 개정", (await api(`/media/${reserved.asset.id}/assessment`,owner.token,"PATCH",{version:0,quality:"USABLE"})).status === 200);
  const list = async (token = owner.token) => data(await api(jobs,token));
  const version = async () => (await list()).version;
  const approve = async scenario => {
    const v = await version();
    await sql`insert into public.ai_synthetic_approvals(organization_id,consultation_id,version,scenario) values(${org}::uuid,${consult.id}::uuid,${v},${scenario})
      on conflict(consultation_id,version) do update set scenario = excluded.scenario`;
    return v;
  };
  // 합성 검사에서 후속 실패 시나리오를 명시적으로 승인합니다(운영 승인·자동 재시도 아님).
  const retryFields = async () => { const latest=(await list()).jobs[0]; return latest && ["FAILED","OUTCOME_UNKNOWN"].includes(latest.status) ? {retryOf:latest.id,acknowledgeDuplicate:true} : {}; };
  const submit = async (patch = {}, token = owner.token) => api(jobs,token,"POST",{ idempotencyKey: randomUUID(), version: await version(), ...await retryFields(), ...patch });
  const get = async id => data(await api(`${jobs}/${id}`,owner.token))?.jobs[0];
  const stored = async id => (await sql`select * from public.ai_jobs where id=${id}::uuid and organization_id=${org}::uuid`)[0];
  mark("작업 조회 미인증 차단", (await api(jobs)).status === 401);
  mark("작업 타기관 차단", (await api(jobs,outsider.token)).status === 404);
  mark("같은 기관 담당 외 조회 허용", (await api(jobs,peer.token)).status === 200);
  mark("담당 외 생성 차단", (await submit({},peer.token)).status === 403);
  mark("클라이언트 합성 출처 선언 차단", (await submit({dataOrigin:"SYNTHETIC"})).status === 400);
  const none = data(await submit())?.job;
  mark("미승인 상담은 NONE 공급자", none?.provenance.kind === "NONE");
  mark("내부 경로 익명 거부", (await internal()).status === 403);
  mark("내부 경로 직원 토큰 거부", (await internal({ authorization:`Bearer ${owner.token}` })).status === 403);
  mark("내부 경로 잘못된 서명 거부", (await internal({...signed(),"x-outfoot-job-signature":"b".repeat(64)})).status === 403);
  mark("만료 서명 거부", (await internal(signed(-120))).status === 403);
  const headers = signed();
  mark("수동 내부 경로 실행", (await internal(headers)).status === 200);
  mark("서명 재사용 차단", (await internal(headers)).status === 403);
  mark("미구성 영구 저장", (await get(none.id)).status === "NOT_CONFIGURED");
  for (const [scenario, expected] of [["SUCCESS","SUCCEEDED"],["INPUT_INCOMPLETE","FAILED"],["NOT_CONFIGURED","NOT_CONFIGURED"],["FAILED","FAILED"],["OUTCOME_UNKNOWN","OUTCOME_UNKNOWN"],["REFUSED","FAILED"],["INVALID_STRUCTURE","FAILED"],["INVALID_EVIDENCE","FAILED"],["INJECTION","SUCCEEDED"]]) {
    const v = await approve(scenario), request = { idempotencyKey: randomUUID(), version: v, ...await retryFields() };
    const pair = await Promise.all([api(jobs,owner.token,"POST",request),api(jobs,owner.token,"POST",request)]);
    const job = data(pair[0])?.job;
    mark(`${scenario} 중복 요청 단일 작업`, Boolean(job) && job.id === data(pair[1])?.job.id && pair.map(x=>x.status).sort().join() === "200,202");
    mark(`${scenario} 키 다른 내용 거부`, (await api(jobs,owner.token,"POST",{...request,version:v+1})).status === 409);
    mark(`${scenario} 다른 키 진행 중 중복 차단`, (await submit()).status === 409);
    await internal(signed());
    const result = await get(job.id);
    mark(`${scenario} 실제 DB·API 상태/출처`, result?.status === expected && result?.provenance.kind === "MOCK" && result?.result?.provenance.fixtureId === scenario);
    mark(`${scenario} 실행 이력`, result?.attempt === 1 && result.events.map(e=>e.event).join() === "CREATED,CLAIMED,DISPATCHED,FINISHED");
    const db = await stored(job.id);
    mark(`${scenario} 입력 참조/개정 불변 저장`, db.input_snapshot.visit.version === 1 && db.input_snapshot.submission.id && db.input_snapshot.footprint.feet.LEFT.media.checksum === createHash("sha256").update(png).digest("hex"));
  }
  await approve("SUCCESS");
  const store = createPostgresAiWorkerStore(sql), provider = createMockAiProvider("SUCCESS");
  let calls = 0;
  const counted = { ...provider, generate: async (...args) => { calls++; return provider.generate(...args); } };
  const newJob = async () => { const r = await submit(); mark("중단 검사 작업 생성", r.status === 202); return data(r).job; };
  const expire = id => sql`update public.ai_jobs set locked_until=clock_timestamp()-interval '1 second' where id=${id}::uuid and organization_id=${org}::uuid and status='RUNNING'`;
  const due = id => sql`update public.ai_jobs set run_after=clock_timestamp()-interval '1 second' where id=${id}::uuid and organization_id=${org}::uuid and status='QUEUED'`;
  let job = await newJob();
  const claims = await Promise.all([store.claim(),store.claim()]);
  mark("실제 DB 동시 선점 한 명", claims.filter(Boolean).length === 1 && claims.find(Boolean).id === job.id);
  const old = claims.find(Boolean); await expire(job.id); await store.claim();
  mark("NOT_SENT 회수와 대기", (await get(job.id)).status === "QUEUED" && (await stored(job.id)).run_after > new Date());
  await due(job.id); const second = await store.claim();
  mark("재선점 횟수 증가·토큰 교체", (await get(job.id)).attempt === 2 && second.lockToken !== old.lockToken);
  mark("이전 소유자 전송/저장 차단", !await store.startDispatch(old.id,old.lockToken) && !await store.finish(old.id,old.lockToken,null,"PROVIDER_FAILED"));
  const heldStore = {...store,claim:async()=>second};
  await runAiJob({store:heldStore,provider:()=>counted});
  mark("전송 전 중단 복구 호출 한 번", calls === 1 && (await get(job.id)).status === "SUCCEEDED");
  for (const phase of ["AFTER_DISPATCH","BEFORE_STORE"]) {
    job = await newJob(); const startingCalls = calls; let claimed;
    const interrupted = {...store,claim:async()=> (claimed=await store.claim()),
      startDispatch:async (...args)=>{const ok=await store.startDispatch(...args);if(phase==="AFTER_DISPATCH")throw new Error("synthetic interruption");return ok;},
      finish:async()=>{throw new Error("synthetic interruption");}};
    try { await runAiJob({store:interrupted,provider:()=>counted}); } catch { /* 중단 주입 */ }
    mark(`${phase} 전송 단계 영구 기록`, (await stored(job.id)).dispatch_state === "SENDING");
    await expire(job.id); await store.claim(); await store.claim();
    mark(`${phase} 결과 불명·자동 재호출 없음`, (await get(job.id)).status === "OUTCOME_UNKNOWN" && calls-startingCalls === (phase==="BEFORE_STORE"?1:0));
    mark(`${phase} 늦은 저장 거부`, !await store.finish(claimed.id,claimed.lockToken,null,"PROVIDER_FAILED"));
  }
  const unknown = job;
  const retry = data(await submit({ retryOf:unknown.id, acknowledgeDuplicate:true },manager.token))?.job;
  mark("관리자 명시적 수동 재시도 별도 작업", retry?.id !== unknown.id && retry?.retryOf === unknown.id && retry?.requestedBy === manager.id && Boolean(retry.retryAcknowledgedAt));
  await internal(signed());
  mark("수동 재시도 원본 보존·감사", (await get(unknown.id)).status === "OUTCOME_UNKNOWN" && (await sql`select count(*)::int n from public.audit_logs where organization_id=${org}::uuid and action='AI_JOB_RETRIED' and metadata->>'jobId'=${retry.id}`)[0].n === 1);
  job = await newJob();
  for(let n=1;n<=3;n++){
    await runAiJob({store,provider:()=>{throw new AiPreDispatchTransient();}});
    const state=await get(job.id);mark(`안전한 실패 시도${n} 상한/대기`,state.attempt===n&&state.status===(n===3?"FAILED":"QUEUED"));
    if(n<3)await due(job.id);
  }
  mark("시도 상한 후 선점 없음", await store.claim() === null && (await get(job.id)).errorCode === "MAX_ATTEMPTS");
  job = await newJob();
  for(let n=1;n<=3;n++){ const c=await store.claim();mark(`중단 회수 선점${n}`,Boolean(c));await expire(job.id);await store.claim();if(n<3)await due(job.id); }
  mark("중단 회수도 같은 최대 횟수 적용", (await get(job.id)).errorCode === "MAX_ATTEMPTS" && (await get(job.id)).attempt === 3);
  job = await newJob(); const claim = await store.claim();
  await sql`update public.app_users set status='INACTIVE',version=version+1 where id=${owner.id}::uuid`;
  mark("사용 중지 직후 조회 거부", (await api(jobs,owner.token)).status === 403);
  mark("전송 직전 요청자 상태 재검사", !await store.startDispatch(claim.id,claim.lockToken));
  await sql`update public.app_users set status='ACTIVE',version=version+1 where id=${owner.id}::uuid`;
  mark("권한 회수 실패 기록", (await get(job.id)).errorCode === "ACCESS_REVOKED");
  job = await newJob(); const orgClaim = await store.claim();
  await sql`update public.organizations set status='INACTIVE' where id=${org}::uuid`;
  mark("기관 비활성 API·전송 차단", (await api(jobs,owner.token)).status===403 && !await store.startDispatch(orgClaim.id,orgClaim.lockToken));
  await sql`update public.organizations set status='ACTIVE' where id=${org}::uuid`;
  job = await newJob(); const reassigned = await store.claim();
  mark("담당 변경 API", (await api(path,manager.token,"PATCH",{version:await version(),practitionerId:peer.id})).status===200);
  mark("담당 변경 후 기존 요청자 전송 차단", !await store.startDispatch(reassigned.id,reassigned.lockToken) && (await get(job.id)).errorCode==="ACCESS_REVOKED");
  mark("담당 복원 API", (await api(path,manager.token,"PATCH",{version:await version(),practitionerId:owner.id})).status===200);
  await approve("SUCCESS"); job=await newJob(); let invalidCalls=0;
  await runAiJob({store,provider:()=>({...provider,generate:async()=>{invalidCalls++;return {kind:"RESPONSE",raw:'{"unsafe":"synthetic-invalid"}'};}})});
  mark("잘못된 공급자 출력 실패·원문 분리 보존", invalidCalls===1 && (await get(job.id)).errorCode==="PROVIDER_OUTPUT_INVALID" && (await stored(job.id)).result.draft===null && (await sql`select raw_response from public.ai_job_responses where job_id=${job.id}::uuid`)[0].raw_response.includes("synthetic-invalid"));
  mark("실패 후 확인 없는 일반 요청 차단", (await api(jobs,owner.token,"POST",{idempotencyKey:randomUUID(),version:await version()})).status===409);
  const success = (await list()).jobs.find(j=>j.status==="SUCCEEDED");
  const oldDb = await stored(success.id);
  const w = data(await api(`${path}/work`,owner.token)); await api(`${path}/visit`,owner.token,"PUT",{version:w.consultation.version,...payload,fields:{V04:1}});
  mark("입력 변경 STALE·성공 원본 유지", (await get(success.id)).currentness === "STALE" && (await get(success.id)).status === "SUCCEEDED" && JSON.stringify((await stored(success.id)).result) === JSON.stringify(oldDb.result));
  mark("변경 개정은 합성 재승인 전 mock 금지", (await list()).mockEligible === false);

  // AI evidence selection is server-owned; queue progress alone is not a new input.
  await approve("SUCCESS");
  const fv = await version();
  await sql`insert into public.footprint_synthetic_approvals(organization_id,consultation_id,version,scenario)
    values(${org}::uuid,${consult.id}::uuid,${fv},'SUCCESS')`;
  job = await newJob(); await internal(signed());
  const stableAi = job, stableInput = (await stored(job.id)).input_hash;
  mark("조회만으로 AI hash 불변", (await get(job.id)).currentness === "CURRENT" && (await stored(job.id)).input_hash === stableInput);
  const footprintRequest = await api(`${path}/footprint-jobs`,owner.token,"POST",{version:fv,idempotencyKey:randomUUID()});
  const footprintJob = data(footprintRequest)?.job;
  mark("발도장 대기 작업은 기존 AI 입력 불변", footprintRequest.status === 202 && (await get(stableAi.id)).currentness === "CURRENT");
  const footprintStore = createPostgresFootprintWorkerStore(sql);
  await runFootprintJob({store:footprintStore,provider:()=>createMockFootprintProvider({appEnv:"local",syntheticDataOnly:true,scenario:"SUCCESS"})});
  mark("새 발도장 종결 원본은 AI STALE", (await get(stableAi.id)).currentness === "STALE");
  job=await newJob(); await internal(signed()); const withFootprint=await stored(job.id);
  mark("발도장 ID·해시·출처·좌우 상태 보존", withFootprint.input_snapshot.footprint.selected.jobId===footprintJob.id
    && withFootprint.input_snapshot.footprint.selected.inputSnapshotHash===footprintJob.inputSnapshotHash
    && withFootprint.input_snapshot.footprint.selected.provenance.kind==="MOCK"
    && withFootprint.input_snapshot.footprint.selected.result.feet.RIGHT.status==="NOT_PROVIDED");
  mark("원시 응답은 별도 불변 저장·API 비노출", (await sql`select count(*)::int n from public.ai_job_responses where job_id=${job.id}::uuid`)[0].n===1
    && !("raw" in await get(job.id)) && !("inputSnapshot" in await get(job.id)));
  mark("파일 품질 개정 API", (await api(`/media/${reserved.asset.id}/assessment`,owner.token,"PATCH",{version:1,quality:"NEEDS_REVIEW"})).status===200);
  mark("품질 변경 AI STALE·원본 보존", (await get(job.id)).currentness==="STALE" && JSON.stringify((await stored(job.id)).result)===JSON.stringify(withFootprint.result));
  await approve("SUCCESS"); job=await newJob(); await internal(signed());
  mark("오래된 발도장 결과를 정상 현재값으로 바꾸지 않음", (await stored(job.id)).input_snapshot.footprint.selected.currentness==="STALE");
  mark("오른쪽 촬영 불가 슬롯 개정", (await api(`${path}/media/slots/RIGHT`,owner.token,"PUT",{version:0,state:"CAPTURE_UNAVAILABLE",reason:"합성 촬영 불가 검사"})).status===200);
  mark("슬롯 변경 AI STALE", (await get(job.id)).currentness==="STALE");
  mark("CARE_SUPPORT·클라이언트 prompt/참조 주입 차단", (await submit({mode:"CARE_SUPPORT"})).status===400
    && (await submit({prompt:"injected"})).status===400 && (await submit({footprintJobId:randomUUID()})).status===400);

  await approve("SUCCESS"); job = await newJob();
  const cronStart = new Date();
  await sql`select cron.alter_job(job_id:=jobid,active:=true) from cron.job where jobname='outfoot-ai-worker'`;
  let terminal;
  for(let n=0;n<40;n++){terminal=await get(job.id);if(terminal.status==="SUCCEEDED")break;await new Promise(resolve=>setTimeout(resolve,2000));}
  await sql`select cron.alter_job(job_id:=jobid,active:=false) from cron.job where jobname='outfoot-ai-worker'`;
  const runs=await sql`select status from cron.job_run_details where jobid=(select jobid from cron.job where jobname='outfoot-ai-worker') and start_time>=${cronStart}`;
  mark("실제 1분 pg_cron→pg_net→Edge 주기 실행",terminal?.status==="SUCCEEDED"&&runs.some(r=>r.status==="succeeded"));
  for(const r of scanMediaLogs(started,secrets))mark(r.label,r.outcome==="PASS");
} catch(error) { console.error(`검사 중단 · ${error?.name ?? "Error"} · ${/^[0-9A-Z]{5}$/.test(error?.code??"")?error.code:"원문 비공개"}`); process.exitCode=1; }
finally {
  if(setup){
    try { await sql`select cron.alter_job(job_id:=jobid,active:=${cronWasActive}) from cron.job where jobname='outfoot-ai-worker'`; } catch { process.exitCode=1; }
    try {
      for(const table of ["ai_job_responses","ai_job_events","ai_jobs","ai_synthetic_approvals","footprint_job_events","footprint_jobs","footprint_synthetic_approvals","visit_records"])await sql`delete from ${sql(table)} where organization_id=any(${temp.orgIds}::uuid[])`;
      const cleanup=await cleanupMediaTemp(temp,{sql,local,admin});mark("임시 기관·인증·파일 정리",cleanup.failures.length===0);
      mark("기존 seed 상담 보존",await seed()===before);
    } catch { console.error("임시 자료 정리 미완료");process.exitCode=1; }
  }
  await sql.end(); console.log(`T13 검사 ${records.filter(r=>r.ok).length}/${records.length} 통과`);
}
