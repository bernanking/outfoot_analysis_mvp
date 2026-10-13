// T09 실제 로컬 Auth/DB/Storage/API 검사. 합성 파일·임시 기관만 사용하며 원문/서명URL/토큰은 출력하지 않습니다.
import { randomBytes, randomUUID, createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { spawnSync } from "node:child_process";
import postgres from "postgres";
import { loginIdToAuthEmail } from "../packages/contracts/src/index.ts";
import { currentQuestionnaire } from "../packages/questionnaire-definitions/src/index.ts";
import { syntheticAnswers } from "./check-questionnaires.mjs";
import { cleanupConsultationTemp } from "./check-consultations.mjs";
import { summarizeChecks } from "./check-staff-auth.mjs";
import { checkLocalStorageLogging } from "./local-storage-logging.mjs";
import { authAdmin, callJson, isLocalDbUrl, isLocalHttpUrl, isMain, readLocalSupabase } from "./local-supabase.mjs";
import { defaultAuthEmailDomain } from "./setup-local-staff-auth.mjs";

export function syntheticPng() {
  const crc = bytes => { let c=0xffffffff; for(const b of bytes){c^=b;for(let n=0;n<8;n++)c=(c>>>1)^((c&1)?0xedb88320:0);} return (c^0xffffffff)>>>0; };
  const chunk=(type,data)=>{const tag=Buffer.from(type),size=Buffer.alloc(4),sum=Buffer.alloc(4);size.writeUInt32BE(data.length);sum.writeUInt32BE(crc(Buffer.concat([tag,data])));return Buffer.concat([size,tag,data,sum]);};
  const header=Buffer.alloc(13);header.writeUInt32BE(2,0);header.writeUInt32BE(2,4);header[8]=8;header[9]=2;
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk("IHDR",header),chunk("IDAT",deflateSync(Buffer.from([0,30,130,200,30,130,200,0,30,130,200,30,130,200]))),chunk("IEND",Buffer.alloc(0))]);
}
export function ownedObject(row, orgIds) {
  return ["outfoot-quarantine","outfoot-media"].includes(row.bucket) && orgIds.includes(row.organization_id) && typeof row.path==="string" && row.path.startsWith(`${row.organization_id}/`) && /^[a-f0-9/-]+$/.test(row.path);
}
export function storageDenied(response, expectedCodes) {
  return [400,401,403,404].includes(response?.status) && expectedCodes.includes(response?.body?.code);
}
export function scanMediaLogs(started, secrets, run=spawnSync) {
  const records=[];
  for(const name of ["supabase_kong_outfoot_analysis_mvp","supabase_storage_outfoot_analysis_mvp","supabase_edge_runtime_outfoot_analysis_mvp"]){
    let r;try{r=run("docker",["logs","--since",started.toISOString(),name],{encoding:"utf8",stdio:["ignore","pipe","pipe"],timeout:30000,maxBuffer:64*1024*1024});}catch{r=null;}
    const full=r&&!r.error&&!r.signal&&r.status===0&&typeof r.stdout==="string"&&typeof r.stderr==="string";
    records.push({label:`${name.split("_")[1]} 로그 비밀값 검사`,outcome:!full?"INCOMPLETE":secrets.some(s=>s&&`${r.stdout}\n${r.stderr}`.includes(s))?"FAIL":"PASS"});
  }
  return records;
}
export async function cleanupMediaTemp(temp,{sql,local,request=callJson,admin}) {
  const failures=[];
  if(temp.orgIds.length){
    let refs;
    try{refs=await sql`select organization_id::text,object_bucket as bucket,object_path as path from public.media_assets where organization_id=any(${temp.orgIds}::uuid[]) union all select organization_id::text,quarantine_bucket as bucket,quarantine_path as path from public.media_assets where organization_id=any(${temp.orgIds}::uuid[])`;}catch{failures.push("파일 소유 확인 실패");}
    if(refs){
      for(const row of refs){
        if(!ownedObject(row,temp.orgIds)){failures.push("파일 소유 범위 불일치");continue;}
        try{const r=await request(`${local.apiUrl}/storage/v1/object/${row.bucket}`,{method:"DELETE",headers:{apikey:local.secretKey,authorization:`Bearer ${local.secretKey}`},body:{prefixes:[row.path]}});if(r.status!==200&&r.status!==404)failures.push("임시 객체 정리 실패");}catch{failures.push("임시 객체 정리 실패");}
      }
      if(!failures.length)try{
        const [remaining]=await sql`select count(*)::int as n from storage.objects where bucket_id in ('outfoot-quarantine','outfoot-media') and split_part(name,'/',1)=any(${temp.orgIds}::text[])`;
        if(remaining?.n!==0)failures.push("임시 객체 잔여 확인 실패");
      }catch{failures.push("임시 객체 잔여 확인 실패");}
      // 객체 삭제가 불확실하면 안정적인 참조 행을 남깁니다. 후속 수동 확인에 필요한 소유 근거를 지우지 않습니다.
      if(!failures.length)for(const table of ["media_assessments","footprint_slot_records","media_assets"]){try{await sql`delete from ${sql(table)} where organization_id=any(${temp.orgIds}::uuid[])`;}catch{failures.push("파일 메타데이터 정리 실패");}}
    }
    if(!failures.length)try{const result=await cleanupConsultationTemp(temp,{sql,admin});if(result.failures.length)failures.push("연결 데이터 정리 실패");}catch{failures.push("연결 데이터 정리 실패");}
  }else if(temp.authUserIds.length){try{const result=await cleanupConsultationTemp(temp,{sql,admin});if(result.failures.length)failures.push("인증 데이터 정리 실패");}catch{failures.push("인증 데이터 정리 실패");}}
  return {failures};
}
export async function runMediaCheck({local},deps={}){
  const records=[],out=deps.out??console.log, mark=(label,pass)=>records.push({label,outcome:pass?"PASS":"FAIL"}),incomplete=label=>records.push({label,outcome:"INCOMPLETE"});
  const request=deps.callJson??callJson,temp={orgIds:[],authUserIds:[]},secrets=[local?.secretKey,local?.serviceRoleKey,local?.jwtSecret,local?.dbUrl].filter(Boolean),started=new Date();
  try { for(const line of readFileSync("supabase/functions/.env","utf8").split(/\r?\n/)) { const match=line.match(/^\s*PATIENT_PHONE_(?:ENCRYPTION|LOOKUP)_KEY\s*=\s*(.*?)\s*$/);if(match?.[1])secrets.push(match[1].replace(/^["']|["']$/g,"")); } } catch { /* 설정 파일이 없는 합성 실행에서도 DB/정리 검사는 유지 */ }let sql,admin,before,cleanupOk=true;
  const data=r=>r?.body?.data,code=r=>r?.body?.error?.code;
  const api=(path,token,method="GET",body)=>request(`${local.apiUrl}/functions/v1/api/v1${path}`,{method,headers:token?{authorization:`Bearer ${token}`}:{},body});
  const seed=async()=>(await sql`select (select md5(coalesce(string_agg(row_to_json(c)::text,'|' order by c.id),'')) from public.consultations c where organization_id='00000000-0000-4000-8000-000000000001') as consultations,(select count(*)::int from public.media_assets where organization_id='00000000-0000-4000-8000-000000000001') as media,(select count(*)::int from public.audit_logs where organization_id='00000000-0000-4000-8000-000000000001') as audits`)[0];
  try{
    if(!isLocalHttpUrl(local?.apiUrl)||!isLocalDbUrl(local?.dbUrl))throw new Error("local only");
    if(!(deps.checkLogging??checkLocalStorageLogging)().ok)throw new Error("logging unsafe");
    mark("서명 URL 요청 로그 비수집 설정",true);
    sql=(deps.sqlFactory??(url=>postgres(url,{max:2,onnotice:()=>undefined,connect_timeout:5,connection:{statement_timeout:20000}})))(local.dbUrl);admin=(deps.authAdmin??authAdmin)(local);before=await seed();
    if(data(await api("/health"))?.integrations?.storage!=="CONFIGURED")throw new Error("storage unavailable");
    const org=randomUUID(),other=randomUUID(),tag=`m${randomBytes(4).toString("hex")}`;
    try { await sql`insert into public.organizations(id,name) values(${org}::uuid,'T09 합성 검사'),(${other}::uuid,'T09 합성 타기관')`; } catch { cleanupOk=false; throw new Error('fixture unconfirmed'); } temp.orgIds.push(org,other);
    const staff=async(orgId,suffix,role)=>{
      const id=randomUUID(),authId=randomUUID(),loginId=`${tag}.${suffix}`,password=`M${randomBytes(14).toString("hex")}8`,email=loginIdToAuthEmail(loginId,defaultAuthEmailDomain);
      let made; try { made=await admin.createUser({id:authId,email,password,email_confirm:true}); } catch { cleanupOk=false; throw new Error("fixture unconfirmed"); }
      if(!made?.ok||made.user?.id!==authId){if(!(made?.status>=400&&made.status<500&&!made.ok))cleanupOk=false;throw new Error("fixture unavailable");}
      temp.authUserIds.push(authId);
      await sql`insert into public.app_users(id,organization_id,auth_user_id,login_id,display_name,role,status) values(${id}::uuid,${orgId}::uuid,${authId}::uuid,${loginId},'T09 합성 직원',${role},'ACTIVE')`;
      const login=await request(`${local.apiUrl}/auth/v1/token?grant_type=password`,{method:"POST",headers:{apikey:local.publishableKey},body:{email,password}});const token=login.body?.access_token;if(!token)throw new Error("login unavailable");secrets.push(token,password);return{id,token,loginId,password};
    };
    const owner=await staff(org,"owner","PRACTITIONER"),manager=await staff(org,"admin","ADMIN"),peer=await staff(org,"peer","PRACTITIONER"),outsider=await staff(other,"other","PRACTITIONER");
    const patient=data(await api("/patients",owner.token,"POST",{name:`T09 합성 ${tag}`,phone:`0100000${String(randomBytes(2).readUInt16BE()%10000).padStart(4,"0")}`}))?.patient;
    if(!patient)throw new Error("patient unavailable");
    const consultation=data(await api(`/patients/${patient.id}/consultations`,owner.token,"POST",{requestKey:randomUUID(),expectedSequence:1}))?.consultation;if(!consultation)throw new Error("consultation unavailable");
    const path=`/consultations/${consultation.id}`,png=syntheticPng();const upload=(patch={})=>({requestKey:randomUUID(),mediaType:"FOOT_PHOTO",laterality:"LEFT",mimeType:"image/png",sizeBytes:png.length,checksum:createHash("sha256").update(png).digest("hex"),...patch});
    const remember=url=>{if(url){secrets.push(url);secrets.push(new URL(url).searchParams.get("token"));}return url;};
    const put=async(url,body=png)=>{remember(url);try{return await(deps.fetch??fetch)(url,{method:"PUT",headers:{"content-type":"image/png"},body,redirect:"error",referrerPolicy:"no-referrer"});}catch{return {status:0};}};
    const reserve=body=>api(`${path}/media/upload-request`,owner.token,"POST",body);
    const complete=(id,token=owner.token)=>api(`${path}/media/complete`,token,"POST",{mediaId:id});
    mark("직원 파일 미인증 거부",(await api(`${path}/media`)).status===401);
    mark("기관 경계·담당 외 쓰기 거부",(await api(`${path}/media`,outsider.token)).status===404&&(await api(`${path}/media/upload-request`,peer.token,"POST",upload())).status===403);
    mark("기관·객체 경로 주입 거부",(await reserve({...upload(),organizationId:other,objectPath:"outside"})).status===400);
    const body=upload(),reserved=data(await reserve(body));if(!reserved?.uploadUrl)throw new Error("reservation unavailable");
    mark("같은 업로드 요청 키 재전송",data(await reserve(body))?.asset?.id===reserved.asset.id);
    mark("같은 키 다른 내용 거부",code(await reserve({...body,laterality:"RIGHT"}))==="REQUEST_KEY_REUSED");
    mark("업로드 전 완료 거부",code(await complete(reserved.asset.id))==="MEDIA_INVALID_FILE");
    mark("서명 업로드 실제 Storage 저장",(await put(reserved.uploadUrl)).status===200);
    const overwrite=await put(reserved.uploadUrl);
    let overwriteCode;try{const body=await overwrite.json();overwriteCode=body.code??body.error;}catch{ /* 원문 비출력 */ }
    mark("같은 서명 업로드 원본 덮어쓰기 거부",[400,409].includes(overwrite.status)&&["KeyAlreadyExists","ResourceAlreadyExists","Duplicate"].includes(overwriteCode));
    const completed=data(await complete(reserved.asset.id));mark("실제 내용 검증 후 완료",completed?.status==="READY"&&completed.width===2&&completed.height===2);
    mark("중복 완료·응답 유실 재전송",data(await complete(reserved.asset.id))?.version===completed?.version);
    const concurrentRequest=upload();const concurrentReservations=await Promise.all([reserve(concurrentRequest),reserve(concurrentRequest)]);
    const concurrent=data(concurrentReservations[0]);mark("동시 같은 예약은 한 행",!!concurrent?.asset&&data(concurrentReservations[1])?.asset?.id===concurrent.asset.id);
    await put(concurrent.uploadUrl);const completions=await Promise.all([complete(concurrent.asset.id),complete(concurrent.asset.id)]);
    const completedAudits=await sql`select count(*)::int as n from public.audit_logs where entity_id=${concurrent.asset.id}::uuid and action='MEDIA_COMPLETED'`;
    mark("동시 완료는 같은 개정·감사 한 건",completions.every(r=>r.status===200&&data(r)?.version===2)&&completedAudits[0]?.n===1);
    const signed=data(await api(`/media/${reserved.asset.id}/download`,peer.token));remember(signed?.url);
    let downloaded;try{const r=await fetch(signed.url,{referrerPolicy:"no-referrer"});downloaded=r.ok?Buffer.from(await r.arrayBuffer()):null;}catch{ /* 검사 결과는 아래 고정 단정으로 집계 */ }
    mark("같은 기관 읽기·다운로드 내용 일치",downloaded?.equals(png)===true);
    const invalidUrl=new URL(signed.url);invalidUrl.searchParams.set("token","invalid-synthetic-token");remember(invalidUrl.href);const invalidDownload=await request(invalidUrl.href);mark("변조 서명 다운로드 거부",storageDenied(invalidDownload,["InvalidJWT","InvalidSignature","SignatureDoesNotMatch"]));
    const refs=await sql`select object_bucket as bucket,object_path,quarantine_bucket,quarantine_path from public.media_assets where id=${reserved.asset.id}::uuid`;
    const direct=await request(`${local.apiUrl}/storage/v1/object/authenticated/${refs[0].bucket}/${refs[0].object_path}`,{headers:{apikey:local.publishableKey,authorization:`Bearer ${owner.token}`}});
    const publicGet=await request(`${local.apiUrl}/storage/v1/object/public/${refs[0].bucket}/${refs[0].object_path}`);mark("Storage 공개·직원 직접 읽기 거부",storageDenied(direct,["NoSuchKey","AccessDenied"])&&storageDenied(publicGet,["NoSuchBucket","NoSuchKey","AccessDenied"]));
    const assessed=data(await api(`/media/${reserved.asset.id}/assessment`,owner.token,"PATCH",{version:0,quality:"USABLE",reason:"합성 품질 확인"}));mark("품질 기록과 버전 충돌",assessed?.assessment?.quality==="USABLE"&&(await api(`/media/${reserved.asset.id}/assessment`,owner.token,"PATCH",{version:0,quality:"NEEDS_REVIEW"})).status===409);
    // 선택 사유 정규화는 실제 API와 DB의 행/감사/상담 버전으로 확인합니다.
    const assessmentSnapshot=async()=>(await sql`select (select count(*)::int from public.media_assessments where media_id=${reserved.asset.id}::uuid) as revisions,
      (select count(*)::int from public.audit_logs where entity_id=${reserved.asset.id}::uuid and action='MEDIA_ASSESSED') as audits,
      (select version from public.consultations where id=${consultation.id}::uuid) as consultation_version`)[0];
    const normalizedAssessment=await api(`/media/${reserved.asset.id}/assessment`,owner.token,"PATCH",{version:1,quality:"USABLE",reason:""});
    const assessmentRow=(await sql`select reason,version from public.media_assessments where media_id=${reserved.asset.id}::uuid order by version desc limit 1`)[0];
    mark("빈 품질 사유 API·DB null 정규화",normalizedAssessment.status===200&&data(normalizedAssessment)?.assessment?.reason===null&&assessmentRow?.reason===null&&assessmentRow?.version===2);
    const assessmentBefore=await assessmentSnapshot();let sameAssessment=true;
    for(const reason of [""," \t ",null,undefined]){const r=await api(`/media/${reserved.asset.id}/assessment`,owner.token,"PATCH",{version:1,quality:"USABLE",reason});sameAssessment&&=r.status===200&&data(r)?.assessment?.version===2;}
    mark("동일 품질 사유 재전송 개정·감사·버전 보존",sameAssessment&&JSON.stringify(await assessmentSnapshot())===JSON.stringify(assessmentBefore));
    const missingAssessment=await api(`/media/${reserved.asset.id}/assessment`,owner.token,"PATCH",{version:2,quality:"UNUSABLE",reason:" \t "});
    mark("필수 품질 사유 누락400·쓰기 없음",missingAssessment.status===400&&code(missingAssessment)==="VALIDATION_ERROR"&&JSON.stringify(await assessmentSnapshot())===JSON.stringify(assessmentBefore));
    const staleAssessment=await api(`/media/${reserved.asset.id}/assessment`,owner.token,"PATCH",{version:1,quality:"USABLE",reason:"합성 변경"});
    mark("정규화 뒤 품질 버전 충돌409·쓰기 없음",staleAssessment.status===409&&code(staleAssessment)==="VERSION_CONFLICT"&&JSON.stringify(await assessmentSnapshot())===JSON.stringify(assessmentBefore));
    const bad=Buffer.from("synthetic not an image"),badBody=upload({sizeBytes:bad.length,checksum:createHash("sha256").update(bad).digest("hex")});const badReservation=data(await reserve(badBody));await put(badReservation.uploadUrl,bad);mark("확장자·MIME 주장만 맞는 비이미지 거부",code(await complete(badReservation.asset.id))==="MEDIA_INVALID_FILE");
    const footprint=data(await reserve(upload({mediaType:"FOOTPRINT"})));await put(footprint.uploadUrl);await complete(footprint.asset.id);
    mark("좌측 발도장 슬롯 연결",data(await api(`${path}/media`,owner.token))?.slots.some(s=>s.laterality==="LEFT"&&s.state==="FILE"&&s.mediaId===footprint.asset.id));
    const replacement=data(await reserve(upload({mediaType:"FOOTPRINT",replaceAssetId:footprint.asset.id})));await put(replacement.uploadUrl);await complete(replacement.asset.id);
    mark("교체는 이전 파일 보존·슬롯 하나",(await sql`select state from public.media_assets where id=${footprint.asset.id}::uuid`)[0]?.state==="REPLACED"&&data(await api(`${path}/media`,owner.token)).assets.filter(a=>a.mediaType==="FOOTPRINT"&&a.status==="READY").length===1);
    const slot=data(await api(`${path}/media/slots/RIGHT`,owner.token,"PUT",{version:0,state:"CAPTURE_UNAVAILABLE",reason:"합성 촬영 불가"}));mark("파일 없음·촬영 불가 기록",slot?.state==="CAPTURE_UNAVAILABLE");
    const slotSnapshot=async()=>(await sql`select (select count(*)::int from public.footprint_slot_records where consultation_id=${consultation.id}::uuid and laterality='RIGHT') as revisions,
      (select count(*)::int from public.audit_logs where entity_id=${consultation.id}::uuid and action='FOOTPRINT_SLOT_UPDATED') as audits,
      (select version from public.consultations where id=${consultation.id}::uuid) as consultation_version`)[0];
    const normalizedSlot=await api(`${path}/media/slots/RIGHT`,owner.token,"PUT",{version:1,state:"NOT_PROVIDED",reason:" \t "});
    const slotRow=(await sql`select reason,version from public.footprint_slot_records where consultation_id=${consultation.id}::uuid and laterality='RIGHT' order by version desc limit 1`)[0];
    mark("공백 슬롯 사유 API·DB null 정규화",normalizedSlot.status===200&&data(normalizedSlot)?.reason===null&&slotRow?.reason===null&&slotRow?.version===2);
    const slotBefore=await slotSnapshot();let sameSlot=true;
    for(const reason of [""," \n ",null,undefined]){const r=await api(`${path}/media/slots/RIGHT`,owner.token,"PUT",{version:1,state:"NOT_PROVIDED",reason});sameSlot&&=r.status===200&&data(r)?.version===2;}
    mark("동일 슬롯 사유 재전송 개정·감사·버전 보존",sameSlot&&JSON.stringify(await slotSnapshot())===JSON.stringify(slotBefore));
    const missingSlot=await api(`${path}/media/slots/RIGHT`,owner.token,"PUT",{version:2,state:"CAPTURE_UNAVAILABLE",reason:""});
    mark("필수 슬롯 사유 누락400·쓰기 없음",missingSlot.status===400&&code(missingSlot)==="VALIDATION_ERROR"&&JSON.stringify(await slotSnapshot())===JSON.stringify(slotBefore));
    const staleSlot=await api(`${path}/media/slots/RIGHT`,owner.token,"PUT",{version:1,state:"NOT_PROVIDED",reason:"합성 변경"});
    mark("정규화 뒤 슬롯 버전 충돌409·쓰기 없음",staleSlot.status===409&&code(staleSlot)==="VERSION_CONFLICT"&&JSON.stringify(await slotSnapshot())===JSON.stringify(slotBefore));
    const issued=data(await api(`${path}/questionnaire-links`,owner.token,"POST",{expectedOpenLinkId:null}));if(!issued?.token)throw new Error("link unavailable");secrets.push(issued.token);
    const pub=(action,body)=>api(`/public/questionnaire/media/${action}`,undefined,"POST",{token:issued.token,...body});
    mark("공개 파일 형식 오류·없는 링크 동일404",(await api("/public/questionnaire/media/list",undefined,"POST",{token:"bad"})).status===404&&(await api("/public/questionnaire/media/list",undefined,"POST",{token:"x".repeat(43)})).status===404);
    const refusedFootprint=await pub("upload-request",upload({mediaType:"FOOTPRINT"}));mark("공개 링크 발도장 업로드 거부",refusedFootprint.status===403&&code(refusedFootprint)==="FORBIDDEN");
    const publicAsset=data(await pub("upload-request",upload({mediaType:"NAIL_PHOTO",toeNumber:1})));await put(publicAsset.uploadUrl);const publicReady=data(await pub("complete",{mediaId:publicAsset.asset.id}));
    mark("공개 사진 완료·직원 임시 사진 비노출",publicReady?.status==="READY"&&!data(await api(`${path}/media`,owner.token)).assets.some(a=>a.id===publicAsset.asset.id));
    mark("공개 링크가 직원 파일 읽기 거부",(await pub("download",{mediaId:reserved.asset.id})).status===404);
    const submission={token:issued.token,submissionKey:randomUUID(),definitionVersion:currentQuestionnaire.version,answers:syntheticAnswers(tag),mediaIds:[publicAsset.asset.id]};
    const sent=await api("/public/questionnaire/submit",undefined,"POST",submission);mark("사진과 원답 원자적 제출",sent.status===201&&data(await api(`${path}/work`,owner.token))?.submission?.mediaIds?.includes(publicAsset.asset.id));
    mark("첨부 제출 키 재전송",data(await api("/public/questionnaire/submit",undefined,"POST",submission))?.created===false);
    mark("제출 뒤 공개 업로드·조회 거부",(await pub("list",{})).status===409&&(await pub("upload-request",upload())).status===409);
    mark("원답 사진 직원 제거 거부",(await api(`/media/${publicAsset.asset.id}`,owner.token,"DELETE",{version:publicReady.version})).status===403);
    const managerToken=manager.token;await sql`update public.app_users set role='PRACTITIONER' where id=${manager.id}::uuid`;
    mark("강등 직후 담당 외 파일 쓰기 거부",(await api(`${path}/media/upload-request`,managerToken,"POST",upload())).status===403);
    const retained=data(await api(`/media/${reserved.asset.id}/download`,owner.token));remember(retained?.url);
    const pending=data(await reserve(upload()));await put(pending.uploadUrl);await sql`update public.app_users set status='INACTIVE' where id=${owner.id}::uuid`;
    mark("사용 중지 즉시 URL 발급·완료 거부",(await api(`/media/${reserved.asset.id}/download`,owner.token)).status===403&&(await complete(pending.asset.id)).status===403);
    let stillReadable=false;try{const response=await fetch(retained.url,{referrerPolicy:"no-referrer"});stillReadable=response.ok;await response.body?.cancel();}catch{ /* 고정 결과로 집계 */ }
    mark("기발급 URL은 비활성화 뒤 TTL 안에서 유효(제한)",stillReadable);
    await sql`update public.app_users set status='ACTIVE' where id=${owner.id}::uuid`;
    const audit=await sql`select metadata from public.audit_logs where organization_id=${org}::uuid and action like 'MEDIA_%'`;
    mark("파일 감사에 원문·URL·토큰 없음",audit.length>0&&!secrets.some(s=>s&&JSON.stringify(audit).includes(s))&&!JSON.stringify(audit).includes("합성 품질"));
    if(deps.browserCheck)await deps.browserCheck({api,path,local,owner,manager,peer,png,consultationId:consultation.id,patientId:patient.id,mark,rememberSecret:value=>{if(typeof value==="string"&&value)secrets.push(value);}});
    records.push(...(deps.scanLogs??scanMediaLogs)(started,secrets));
  }catch{incomplete("실제 파일 검사 중단(원문 비출력)");}
  finally{
    if(sql){
      try{const cleaned=await cleanupMediaTemp(temp,{sql,local,request,admin});if(cleaned.failures.length){cleanupOk=false;incomplete("임시 파일·연결 데이터 정리 미완료");}}catch{cleanupOk=false;incomplete("임시 데이터 정리 중단");}
      if(before)try{mark("기존 seed 보존",JSON.stringify(await seed())===JSON.stringify(before));}catch{incomplete("기존 seed 확인 불가");}
      if(temp.orgIds.length)try{const [r]=await sql`select count(*)::int as n from public.organizations where id=any(${temp.orgIds}::uuid[])`;mark("임시 기관 잔여 없음",r.n===0);}catch{incomplete("잔여 확인 불가");}
      try{await sql.end({timeout:5});}catch{cleanupOk=false;incomplete("검사 연결 종료 실패");}
    }
  }
  const summary=summarizeChecks(records,{cleanupOk});for(const r of records)out(`${r.outcome} ${r.label}`);out(`집계: 통과 ${summary.passed} · 실패 ${summary.failed} · 미완료 ${summary.incomplete} · 정리 실패 ${cleanupOk?0:1}`);return{records,summary};
}
if(isMain(import.meta.url)){const local=readLocalSupabase();const result=await runMediaCheck({local});process.exitCode=result.summary.exitCode;}
