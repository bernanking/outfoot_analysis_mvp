import { describe, expect, it } from "vitest";
import { recordSearchSchema, auditSearchSchema, deleteConsultationSchema, historySearchSchema, auditSearchResponseSchema, auditRecordSchema } from "./adminRecords";
describe("T16 관리자 요청 계약", () => {
  it("검색 기본값과 크기 제한", () => {
    expect(recordSearchSchema.parse({}).limit).toBe(20);
    expect(recordSearchSchema.safeParse({limit:51}).success).toBe(false);
    expect(recordSearchSchema.safeParse({organizationId:"00000000-0000-4000-8000-000000000016"}).success).toBe(false);
  });
  it("기간 역전·잘못된 날짜·cursor 거부", () => {
    for (const body of [{from:"2026-10-17",to:"2026-10-16"},{from:"2026-02-30"},{cursor:{at:"bad",id:"bad"}}])
      expect(recordSearchSchema.safeParse(body).success).toBe(false);
  });
  it("감사 허용 필터만 수용", () => {
    expect(auditSearchSchema.safeParse({result:"FAILED",actorType:"QUESTIONNAIRE_LINK"}).success).toBe(true);
    expect(auditSearchSchema.safeParse({result:"NORMAL"}).success).toBe(false);
    expect(historySearchSchema.safeParse({assessmentVersion:1}).success).toBe(false);
    expect(historySearchSchema.safeParse({slotLaterality:"RIGHT"}).success).toBe(false);
    expect(historySearchSchema.safeParse({slotLaterality:"RIGHT",slotVersion:1}).success).toBe(true);
  });
  it("삭제는 이유·버전·키 필수, 서버 필드 주입 거부", () => {
    const valid={version:1,idempotencyKey:"00000000-0000-4000-8000-000000000016",reason:"합성 중복 접수"};
    expect(deleteConsultationSchema.parse(valid)).toEqual(valid);
    for (const reason of ["", " \t\n\u200b\u00a0", "가".repeat(501)])
      expect(deleteConsultationSchema.safeParse({...valid,reason}).success).toBe(false);
    expect(deleteConsultationSchema.safeParse({...valid,deletedBy:"00000000-0000-4000-8000-000000000016"}).success).toBe(false);
    expect(deleteConsultationSchema.safeParse({...valid,version:0}).success).toBe(false);
  });
});
describe("Auth 실패 감사의 신뢰 경계",()=>{
 const id="00000000-0000-4000-8000-000000000016";
 const row={id,occurredAt:"2026-10-16T00:00:00Z",actorType:"UNVERIFIED",actorId:null,actorName:null,action:"LOGIN_FAILED",entityType:"APP_USER",entityId:id,consultationId:null,result:"FAILED",requestId:null,source:"AUTH_HOOK",summary:[]};
 it("대상 계정이 확인돼도 실패 행위자를 직원으로 확정할 수 없다",()=>{
  expect(auditRecordSchema.safeParse(row).success).toBe(true);
  for(const changes of [{actorType:"STAFF",actorId:id},{actorName:"대상 직원"},{source:"BUSINESS"},{result:"SUCCEEDED"},{entityType:"PATIENT"}])
   expect(auditRecordSchema.safeParse({...row,...changes}).success).toBe(false);
 });
 it("제한된 실패 조회 범위는 현재 연속 수집 확인과 다르다",()=>{
  const data={records:[row],nextCursor:null,authenticationCoverage:"PASSWORD_FAILURES"};
  expect(auditSearchResponseSchema.safeParse(data).success).toBe(false);
  expect(auditSearchResponseSchema.safeParse({...data,passwordFailureCollection:{runtimeStatus:"UNVERIFIED",lastCollectedAt:null}}).success).toBe(true);
  expect(auditSearchResponseSchema.safeParse({...data,passwordFailureCollection:{runtimeStatus:"ACTIVE",lastCollectedAt:null}}).success).toBe(false);
 });
});
