import { describe,it,expect,vi } from "vitest";
import { projectAudit,createAdminRecordsService } from "./records.ts";
import type { StaffPrincipal } from "../../ports.ts";
const id="00000000-0000-4000-8000-000000000016";
const row={id,occurredAt:"2026-10-16T00:00:00Z",actorType:"STAFF",actorId:id,actorName:"합성 관리자",action:"FINAL_REPORT_REVISED",entityType:"CONSULTATION",entityId:id,consultationId:id,requestId:null,source:"BUSINESS",metadata:{revision:"2",reportId:id,inputHash:"a".repeat(64),customer:"PRIVATE",password:"secret"}};
describe("T16 감사 투영",()=>{
 it("비밀번호 실패는 허용 사유·수집시각만 노출하고 행위자 추정을 거부",()=>{
  const failed={...row,action:"LOGIN_FAILED",source:"AUTH_HOOK",actorType:"UNVERIFIED",actorId:null,actorName:null,entityType:"APP_USER",consultationId:null,metadata:{reason:"PASSWORD_MISMATCH",collectedAt:"2026-10-16T00:00:01Z",email:"private@example.invalid",ip_address:"127.0.0.1",valid:false}};
  const v=projectAudit(failed);expect(v.result).toBe("FAILED");expect(v.summary).toEqual([{label:"reason",value:"PASSWORD_MISMATCH"},{label:"collectedAt",value:"2026-10-16T00:00:01Z"}]);
  expect(()=>projectAudit({...failed,actorType:"STAFF",actorId:id})).toThrow();
  expect(JSON.stringify(v)).not.toMatch(/private@|127\.0\.0\.1|valid/);
 });
 it("허용된 참조만 노출하고 민감 원문은 제거",()=>{const v=projectAudit(row);expect(v.summary.map(x=>x.label)).toEqual(["reportId","revision","inputHash"]);expect(JSON.stringify(v)).not.toMatch(/PRIVATE|secret|password|customer/);});
 it("알 수 없는 사건은 원시 metadata 없이 표시",()=>{const v=projectAudit({...row,action:"UNRECOGNIZED",metadata:{reason:"PRIVATE"}});expect(v.action).toBe("UNKNOWN");expect(v.summary).toEqual([]);expect(v.result).toBe("UNKNOWN");});
 it("알려진 키에 민감 문자열을 주입해도 제외",()=>{expect(projectAudit({...row,metadata:{reportId:"https://private/token",revision:"메모",inputHash:"secret"}}).summary).toEqual([]);});
 it("요청 접수를 분석 성공으로 바꾸지 않는다",()=>expect(projectAudit({...row,action:"AI_JOB_REQUESTED",entityType:"AI_JOB"}).result).toBe("REQUESTED"));
 it("실행기 결과 불명·질문지 행위자 구분",()=>{expect(projectAudit({...row,action:"AI_JOB_FINISHED",actorType:"INTERNAL",actorId:null,actorName:null,metadata:{status:"OUTCOME_UNKNOWN"}}).result).toBe("OUTCOME_UNKNOWN");expect(projectAudit({...row,action:"QUESTIONNAIRE_SUBMITTED",actorType:"QUESTIONNAIRE_LINK",actorId:null,actorName:null}).actorId).toBeNull();});
});
it("기존 질문지 버전·분석 입력 개정·품질 상태를 보존",()=>{
 expect(projectAudit({...row,action:"QUESTIONNAIRE_SUBMITTED",metadata:{definitionVersion:"v1-draft-2026-10-07"}}).summary).toEqual([{label:"definitionVersion",value:"v1-draft-2026-10-07"}]);
 expect(projectAudit({...row,action:"AI_JOB_REQUESTED",metadata:{inputVersion:"7"}}).summary).toContainEqual({label:"inputVersion",value:"7"});
 expect(projectAudit({...row,action:"QUESTIONNAIRE_LINK_ISSUED",metadata:{ttlHours:"72",statusChange:"INTAKE>QUESTIONNAIRE"}}).summary).toHaveLength(2);
 expect(projectAudit({...row,action:"QUESTIONNAIRE_LINK_REVOKED",metadata:{reason:"개인 메모"}}).summary).toEqual([]);
 expect(projectAudit({...row,action:"MEDIA_ASSESSED",metadata:{quality:"NEEDS_REVIEW"}}).summary).toContainEqual({label:"quality",value:"NEEDS_REVIEW"});
});
describe("T16 서비스",()=>{
 const principal={appUserId:id,organizationId:id,role:"ADMIN"} as StaffPrincipal;
 it("시술자와 잘못된 입력은 저장소 호출 전 거부",async()=>{
  const execute=vi.fn();const service=createAdminRecordsService({execute});
  await expect(service.search({...principal,role:"PRACTITIONER"},{})).rejects.toMatchObject({code:"FORBIDDEN"});
  await expect(service.remove(principal,id,{version:0},"r")).rejects.toMatchObject({code:"VALIDATION_ERROR"});expect(execute).not.toHaveBeenCalled();
 });
 it("현재 DB 권한 거부를 무시하지 않는다",async()=>{const service=createAdminRecordsService({execute:vi.fn().mockRejectedValue({code:"FORBIDDEN"})});await expect(service.search(principal,{})).rejects.toMatchObject({code:"FORBIDDEN"});});
 it("시술자의 삭제만 DB의 상담 권한 확인으로 전달한다",async()=>{
  const execute=vi.fn().mockRejectedValue({code:"FORBIDDEN"});
  const service=createAdminRecordsService({execute});
  const caller={...principal,role:"PRACTITIONER" as const};
  const body={version:1,idempotencyKey:id,reason:"합성 중복 접수"};
  await expect(service.remove(caller,id,body,"request")).rejects.toMatchObject({code:"FORBIDDEN"});
  expect(execute).toHaveBeenCalledExactlyOnceWith(caller,"delete",body,id,"request");
  await expect(service.history(caller,id,{})).rejects.toMatchObject({code:"FORBIDDEN"});
  expect(execute).toHaveBeenCalledTimes(1);
 });
});

it("과거 출처는 명시적인 허용 DTO만 통과하며 생략/원문 추가는 거부",()=>{
 const archive={sourceSystem:'SUPABASE',sourceInstance:id,stream:'PASSWORD_HOOK',originalEventId:id,importedAt:'2026-10-17T00:00:00Z',coverage:'CONFIRMED_PASSWORD_MISMATCH',dataOrigin:'SYNTHETIC',affiliationEvidence:'AT_EVENT'};
 const input={...row,action:'LOGIN_FAILED',source:'AUTH_ARCHIVE',actorType:'UNVERIFIED',actorId:null,actorName:null,entityType:'APP_USER',consultationId:null,archive,metadata:{payload:'PRIVATE'}};
 expect(projectAudit(input).archive).toEqual(archive);expect(projectAudit(input).summary).toEqual([]);
 expect(()=>projectAudit({...input,archive:undefined})).toThrow();expect(()=>projectAudit({...input,archive:{...archive,payload:'PRIVATE'}})).toThrow();
});
