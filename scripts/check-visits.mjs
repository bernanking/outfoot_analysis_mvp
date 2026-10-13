// T08 실제 로컬 Auth → Kong → Edge → DB 검사. 합성 임시 기관만 생성·정리합니다.
// 출력은 고정 검사명·PASS/FAIL/INCOMPLETE·집계뿐이며 오류/응답/토큰/DB URL 원문은 출력하지 않습니다.
import { randomBytes, randomUUID } from "node:crypto";
import postgres from "postgres";
import { loginIdToAuthEmail } from "../packages/contracts/src/index.ts";
import { currentQuestionnaire, visitFields, visitFieldVisible } from "../packages/questionnaire-definitions/src/index.ts";
import { syntheticAnswers, checkGatewayLogs } from "./check-questionnaires.mjs";
import { cleanupConsultationTemp } from "./check-consultations.mjs";
import { summarizeChecks } from "./check-staff-auth.mjs";
import { authAdmin, callJson, isLocalDbUrl, isLocalHttpUrl, isMain, readLocalSupabase } from "./local-supabase.mjs";
import { defaultAuthEmailDomain } from "./setup-local-staff-auth.mjs";

export async function runVisitCheck({ local }, deps = {}) {
  const out = deps.out ?? console.log;
  const records = [];
  const mark = (label, pass) => records.push({ label, outcome: pass ? "PASS" : "FAIL" });
  const incomplete = (label) => records.push({ label, outcome: "INCOMPLETE" });
  const temp = { orgIds: [], authUserIds: [] };
  const request = deps.callJson ?? callJson;
  const started = new Date();
  let sql, admin, before, cleanupOk = true;
  const secrets = [];
  const base = `${local?.apiUrl}/functions/v1/api/v1`;
  const api = (path, token, method = "GET", body) => request(`${base}${path}`, { method, headers: token ? { authorization: `Bearer ${token}` } : {}, body });
  const data = (r) => r?.body?.data;
  const errorCode = (r) => r?.body?.error?.code;
  const seed = async () => (await sql`select
    (select md5(coalesce(string_agg(row_to_json(c)::text, '|' order by c.id),'')) from public.consultations c where organization_id='00000000-0000-4000-8000-000000000001') as consultations,
    (select count(*)::int from public.visit_records where organization_id='00000000-0000-4000-8000-000000000001') as visits,
    (select count(*)::int from public.audit_logs where organization_id='00000000-0000-4000-8000-000000000001') as audits`)[0];
  try {
    if (!isLocalHttpUrl(local?.apiUrl) || !isLocalDbUrl(local?.dbUrl)) { incomplete("로컬 주소 검사"); }
    else {
      sql = (deps.sqlFactory ?? ((url) => postgres(url,{max:2,onnotice:()=>undefined,connect_timeout:5,connection:{statement_timeout:15000}})))(local.dbUrl);
      admin = (deps.authAdmin ?? authAdmin)(local);
      if ((await api("/health")).status !== 200) throw new Error("unavailable");
      before = await seed();
      const org = randomUUID(), otherOrg = randomUUID();
      // T07과 같이 생성 성공을 확인한 ID만 정리 대상으로 등록합니다. 실패·응답 유실만으로 소유권을 추정하지 않습니다.
      try {
        await sql`insert into public.organizations(id,name) values(${org}::uuid,'T08 합성 검사 기관'),(${otherOrg}::uuid,'T08 합성 타기관')`;
      } catch {
        cleanupOk=false; incomplete("임시 기관 생성 결과 확인 불가");
        throw new Error("organization fixture unconfirmed");
      }
      temp.orgIds.push(org,otherOrg);
      const tag = `v${randomBytes(4).toString("hex")}`;
      const staff = async (orgId, suffix, role) => {
        const id=randomUUID(), authId=randomUUID(), loginId=`${tag}.${suffix}`, password=`V${randomBytes(14).toString("hex")}7`;
        const email=loginIdToAuthEmail(loginId,defaultAuthEmailDomain);
        let made;
        try { made=await admin.createUser({id:authId,email,password,email_confirm:true}); }
        catch {
          cleanupOk=false; incomplete("임시 인증 사용자 생성 결과 확인 불가");
          throw new Error("staff fixture unconfirmed");
        }
        if (!made?.ok || !(made.status>=200 && made.status<300) || made.user?.id !== authId) {
          // 명확한 4xx 거부 외에는 생성됐을 수 있습니다. 요청 ID나 예상 밖 응답 ID 어느 쪽도 삭제하지 않고 정리 미확인으로 남깁니다.
          if (!(made?.status>=400 && made.status<500 && !made.ok)) {
            cleanupOk=false; incomplete("임시 인증 사용자 생성 결과 확인 불가");
          }
          throw new Error("staff fixture unavailable");
        }
        temp.authUserIds.push(authId);
        await sql`insert into public.app_users(id,organization_id,auth_user_id,login_id,display_name,role,status) values(${id}::uuid,${orgId}::uuid,${authId}::uuid,${loginId},'T08 합성 직원',${role},'ACTIVE')`;
        const token=(await request(`${local.apiUrl}/auth/v1/token?grant_type=password`,{method:"POST",headers:{apikey:local.publishableKey},body:{email,password}})).body?.access_token;
        if (!token) throw new Error("login unavailable"); secrets.push(token); return {id,token,loginId,password};
      };
      const owner=await staff(org,"owner","PRACTITIONER"), manager=await staff(org,"admin","ADMIN"), colleague=await staff(org,"peer","PRACTITIONER"), outsider=await staff(otherOrg,"other","PRACTITIONER");
      const patient=data(await api("/patients",owner.token,"POST",{name:`T08 합성 ${tag}`,phone:`010-0000-${String(randomBytes(2).readUInt16BE()%10000).padStart(4,"0")}`}))?.patient;
      if (!patient) throw new Error("patient fixture unavailable");
      const created=data(await api(`/patients/${patient.id}/consultations`,owner.token,"POST",{expectedSequence:1,requestKey:randomUUID()}))?.consultation;
      if (!created) throw new Error("consultation fixture unavailable");
      const path=`/consultations/${created.id}`;
      const payload={completionState:"DRAFT",confirmedTypes:["NAIL"],fields:{V04:0},additionalAnswers:{},confirmations:{}};
      const save=(token,version,patch={})=>api(`${path}/visit`,token,"PUT",{version,...payload,...patch});
      mark("미인증 원답 조회 거부",(await api(`${path}/work`)).status===401);
      mark("미제출 저장 거부",errorCode(await save(owner.token,created.version))==="INVALID_STATE");
      const issued=data(await api(`${path}/questionnaire-links`,owner.token,"POST",{expectedOpenLinkId:null}));
      if (!issued?.token) throw new Error("link fixture unavailable"); secrets.push(issued.token);
      const answers={...syntheticAnswers(tag),C05:["출혈"]};
      const sent=await api("/public/questionnaire/submit",undefined,"POST",{token:issued.token,submissionKey:randomUUID(),definitionVersion:currentQuestionnaire.version,answers});
      mark("직원 API 준비용 실제 공개 제출",sent.status===201);
      const original=(await sql`select row_to_json(s)::text as snapshot from public.questionnaire_submissions s where consultation_id=${created.id}::uuid`)[0]?.snapshot;
      let work=data(await api(`${path}/work`,owner.token));
      mark("버전별 원답·주의 출처 조회",work?.submission?.answers?.C05?.[0]==="출혈" && work?.safetyFlags?.some(f=>f.questionId==="C05") && work?.permissions.canSave===true);
      mark("다른 기관 원답·저장 404",(await api(`${path}/work`,outsider.token)).status===404 && (await save(outsider.token,work.consultation.version)).status===404);
      const viewOnly=data(await api(`${path}/work`,colleague.token));
      mark("같은 기관 담당 외 조회 허용·수정 거부",viewOnly?.permissions.canSave===false && (await save(colleague.token,work.consultation.version)).status===403);
      mark("본문 기관 주입 거부",(await save(owner.token,work.consultation.version,{organizationId:otherOrg})).status===400);
      const firstVersion=work.consultation.version;
      const saved=data(await save(owner.token,firstVersion)); work=saved?.work;
      mark("첫 명시적 저장·방문 전이·0점",saved?.changed===true && work?.visit?.version===1 && work?.visit?.fields.V04===0 && work?.consultation.status==="IN_VISIT");
      const retry=data(await save(owner.token,firstVersion));
      mark("응답 유실 재전송 대체: 같은 내용·이전 버전 무변경",retry?.changed===false && retry?.work.visit.version===1);
      mark("다른 내용·이전 버전 충돌",errorCode(await save(owner.token,firstVersion,{fields:{V04:1}}))==="VERSION_CONFLICT");
      const concurrent=await Promise.all([save(owner.token,work.consultation.version,{fields:{V04:2}}),save(owner.token,work.consultation.version,{fields:{V04:3}})]);
      mark("동시 서로 다른 저장 중 1건만 반영",concurrent.filter(r=>r.status===200).length===1 && concurrent.filter(r=>errorCode(r)==="VERSION_CONFLICT").length===1);
      work=data(await api(`${path}/work`,owner.token));
      mark("원답과 다른 확인값 이유 필수",(await save(owner.token,work.consultation.version,{confirmations:{C05:{status:"CONFIRMED",value:["없음"],reason:"",note:"합성 확인"}}})).status===400);
      const confirm={C05:{status:"CONFIRMED",value:["없음"],reason:"합성 정정",note:"합성 확인"}};
      work=data(await save(owner.token,work.consultation.version,{confirmations:confirm}))?.work;
      mark("정정 원답 분리·주의 출처 보존",work?.submission.answers.C05[0]==="출혈" && work?.visit.confirmations.C05.value[0]==="없음" && work?.safetyFlags[0].reviewStatus==="CONFIRMED");
      const fields={};
      for(const field of visitFields.filter(f=>f.required && visitFieldVisible(f,["NAIL"]))) fields[field.id]=field.kind==="score"?0:field.kind==="multiple"?[field.options[0]]:field.kind==="single"?(field.optionsFrom?fields[field.optionsFrom][0]:field.options[0]):"합성 확인";
      const complete=data(await save(owner.token,work.consultation.version,{completionState:"COMPLETE",fields,confirmations:confirm}));
      mark("필수항목 확인 완료 저장·분석 단계는 그대로",complete?.work.visit.completionState==="COMPLETE" && complete?.work.consultation.status==="IN_VISIT"); work=complete?.work;
      mark("방문 이후 링크 재발급 불가",(await api(`${path}/questionnaire-links`,owner.token,"POST",{expectedOpenLinkId:null})).status===409);
      const originalAfter=(await sql`select row_to_json(s)::text as snapshot from public.questionnaire_submissions s where consultation_id=${created.id}::uuid`)[0]?.snapshot;
      const revisions=await sql`select version,fields from public.visit_records where consultation_id=${created.id}::uuid order by version`;
      mark("원답·이전 방문 개정 보존",originalAfter===original && revisions.length===4 && revisions[0].fields.V04===0);
      const originalStamp=work.visit.confirmations.C05;
      const byManager=data(await save(manager.token,work.consultation.version,{completionState:"COMPLETE",fields:{...fields,V04:1},confirmations:confirm}))?.work;
      mark("다른 직원의 일반 수정은 원래 문항 확인자·시각 보존",!!originalStamp.confirmedBy && byManager?.visit.confirmations.C05.confirmedBy.id===originalStamp.confirmedBy.id && byManager?.visit.confirmations.C05.confirmedAt===originalStamp.confirmedAt);
      work=data(await save(manager.token,byManager.consultation.version,{completionState:"COMPLETE",fields:{...fields,V04:1},confirmations:{C05:{...confirm.C05,note:"합성 재확인"}}}))?.work;
      mark("문항 확인 변경만 새 확인자 기록",work?.visit.confirmations.C05.confirmedBy.id===manager.id);
      mark("클라이언트 확인자·시각 주입 거부",(await save(owner.token,work.consultation.version,{confirmations:{C05:{...confirm.C05,confirmedBy:{id:manager.id,displayName:"임의"},confirmedAt:new Date().toISOString()}}})).status===400);
      if(deps.browserCheck){records.push(...await deps.browserCheck({loginId:owner.loginId,password:owner.password,consultationId:created.id,patientId:patient.id,local}));work=data(await api(`${path}/work`,owner.token));}
      const list=data(await api("/consultations/search",owner.token,"POST",{}))?.consultations?.find(c=>c.id===created.id);
      const history=data(await api(`/patients/${patient.id}/consultations`,owner.token))?.consultations?.find(c=>c.id===created.id);
      mark("상담 목록·환자 회차 주의 건수",list?.safetyFlagCount===1 && list?.unreviewedSafetyFlagCount===0 && history?.safetyFlagCount===1);
      const search=async(body)=>data(await api("/consultations/search",owner.token,"POST",body))?.consultations;
      mark("유형 필터·확인완료 필터 SQL 반영",(await search({concernType:"NAIL",safety:"REVIEWED"}))?.length===1 && (await search({concernType:"PAIN_INSOLE"}))?.length===0 && (await search({safety:"UNREVIEWED"}))?.length===0);
      const second=data(await api(`/patients/${patient.id}/consultations`,owner.token,"POST",{expectedSequence:2,requestKey:randomUUID()}))?.consultation;
      if(!second)throw new Error("second fixture unavailable");
      mark("미제출 판정불가 필터",(await search({safety:"UNAVAILABLE"}))?.some(c=>c.id===second.id));
      const secondIssued=data(await api(`/consultations/${second.id}/questionnaire-links`,owner.token,"POST",{expectedOpenLinkId:null}));
      if(!secondIssued?.token)throw new Error("second link unavailable");secrets.push(secondIssued.token);
      await api("/public/questionnaire/submit",undefined,"POST",{token:secondIssued.token,submissionKey:randomUUID(),definitionVersion:currentQuestionnaire.version,answers:syntheticAnswers(tag)});
      mark("주의항목 없음 필터는 미제출과 구분",(await search({safety:"NONE"}))?.map(c=>c.id).join()===second.id && (await search({safety:"UNAVAILABLE"}))?.length===0);
      const secondaryWork=data(await api(`/consultations/${second.id}/work`,owner.token));
      const added=data(await api(`/consultations/${second.id}/visit`,owner.token,"PUT",{...payload,version:secondaryWork.consultation.version,confirmedTypes:["NAIL","PAIN_INSOLE"],additionalAnswers:{P08:["붓기"]},confirmations:{C05:{status:"CONFIRMED",value:["출혈"],reason:"합성 정정",note:"합성 확인"}}}))?.work;
      mark("추가유형·정정값 주의항목과 미확인 필터",added?.safetyFlags.length===2 && (await search({concernType:"PAIN_INSOLE",safety:"UNREVIEWED"}))?.map(c=>c.id).join()===second.id);
      const firstPage=data(await api("/consultations/search",owner.token,"POST",{concernType:"NAIL",limit:1}));
      const secondPage=data(await api("/consultations/search",owner.token,"POST",{concernType:"NAIL",limit:1,cursor:firstPage?.nextCursor}));
      mark("유형 필터 커서 페이지 중복·누락 없음",firstPage?.consultations.length===1 && secondPage?.consultations.length===1 && firstPage.consultations[0].id!==secondPage.consultations[0].id);
      // 역할/상태는 이 실행의 합성 직원만 변경하여 같은 토큰의 다음 요청을 검사합니다.
      await sql`update public.app_users set role='PRACTITIONER' where id=${manager.id}::uuid`;
      mark("관리자 강등 직후 같은 토큰 담당 외 저장 거부",(await save(manager.token,work.consultation.version)).status===403);
      await sql`update public.app_users set role='ADMIN' where id=${manager.id}::uuid`;
      const reassigned=await api(path,manager.token,"PATCH",{version:work.consultation.version,practitionerId:colleague.id});
      mark("관리자 담당자 변경",reassigned.status===200);
      mark("담당자 변경 직후 이전 담당자 저장 거부",(await save(owner.token,work.consultation.version)).status===403);
      work=data(await api(`${path}/work`,colleague.token));
      mark("새 담당자 저장 허용",(await save(colleague.token,work.consultation.version,{fields:{V04:4}})).status===200);
      await sql`update public.app_users set status='INACTIVE' where id=${colleague.id}::uuid`;
      mark("사용 중지 직후 같은 토큰 조회·저장 거부",(await api(`${path}/work`,colleague.token)).status===403 && (await save(colleague.token,work.consultation.version)).status===403);
      const audits=await sql`select metadata from public.audit_logs where organization_id=${org}::uuid and action='VISIT_SAVED'`;
      const allVisits=(await sql`select count(*)::int as n from public.visit_records where organization_id=${org}::uuid`)[0].n;
      mark("방문 감사 원문·비밀값 없음",audits.length===allVisits && audits.length>=8 && audits.every(a=>Object.keys(a.metadata).every(k=>["revision","completionState","fieldIds"].includes(k))) && !JSON.stringify(audits).includes(tag));
      const log=(deps.checkGatewayLogs??checkGatewayLogs)(started,secrets); records.push({label:"게이트웨이 양쪽 출력 토큰 비노출",outcome:log.outcome});
    }
  } catch { incomplete("실제 스택 검사 중단(원문 비출력)"); }
  finally {
    if(sql){
      if(temp.orgIds.length){
        try { await sql`delete from public.visit_records where organization_id=any(${temp.orgIds}::uuid[])`; } catch { cleanupOk=false; incomplete("방문 임시 데이터 정리 실패"); }
        try { const result=await cleanupConsultationTemp(temp,{sql,admin}); if(result.failures.length){cleanupOk=false;incomplete("연결된 임시 데이터 정리 실패");} } catch { cleanupOk=false;incomplete("임시 데이터 정리 중단"); }
      }
      if(before)try {mark("기존 seed 보존",JSON.stringify(await seed())===JSON.stringify(before));}catch{incomplete("기존 seed 확인 불가");}
      if(temp.orgIds.length)try {const rows=await sql`select count(*)::int as n from public.organizations where id=any(${temp.orgIds}::uuid[])`;mark("이번 임시 기관 잔여 없음",rows[0].n===0);if(rows[0].n!==0)cleanupOk=false;}catch{cleanupOk=false;incomplete("잔여 확인 불가");}
      try {await sql.end({timeout:5});}catch{cleanupOk=false;incomplete("검사 연결 종료 실패");}
    }
  }
  const summary=summarizeChecks(records,{cleanupOk});
  for(const r of records)out(`${r.outcome} ${r.label}`);
  out(`집계: 통과 ${summary.passed} · 실패 ${summary.failed} · 미완료 ${summary.incomplete} · 정리 ${cleanupOk?"완료":"실패"} · 종료 코드 ${summary.exitCode}`);
  return {records,summary};
}
if(isMain(import.meta.url)){
  try{const local=readLocalSupabase();if(!local.ok){console.log("INCOMPLETE 로컬 실행 설정 확인 불가 · 종료 코드 2");process.exitCode=2;}else process.exitCode=(await runVisitCheck({local})).summary.exitCode;}
  catch{console.log("INCOMPLETE 실행 실패(원문 비출력) · 종료 코드 2");process.exitCode=2;}
}
