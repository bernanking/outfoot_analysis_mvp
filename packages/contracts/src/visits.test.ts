import {describe,expect,it} from "vitest";
import {visitSaveRequestSchema,visitRecordSchema} from "./index";
const payload={version:1,completionState:"DRAFT",confirmedTypes:["NAIL"],fields:{V04:0},additionalAnswers:{},confirmations:{}};
describe("T08 방문 계약",()=>{
 it("0점과 별개 원답 확인 입력을 받는다",()=>expect(visitSaveRequestSchema.parse(payload).fields.V04).toBe(0));
 it("본문 기관과 요청자 주입을 거부한다",()=>{expect(visitSaveRequestSchema.safeParse({...payload,organizationId:"00000000-0000-4000-8000-000000000801"}).success).toBe(false);expect(visitSaveRequestSchema.safeParse({...payload,recordedBy:"00000000-0000-4000-8000-000000000801"}).success).toBe(false);});
 it("동일 유형 중복·잘못된 version을 거부한다",()=>{expect(visitSaveRequestSchema.safeParse({...payload,confirmedTypes:["NAIL","NAIL"]}).success).toBe(false);expect(visitSaveRequestSchema.safeParse({...payload,version:0}).success).toBe(false);});
 it("확인자·시각은 응답에만 있고 요청에 넣을 수 없다",()=>{
  const confirmed={status:"CONFIRMED",value:0,reason:"",note:"",confirmedBy:{id:"00000000-0000-4000-8000-000000000801",displayName:"합성 확인자"},confirmedAt:"2026-10-08T00:00:00Z"};
  expect(visitSaveRequestSchema.safeParse({...payload,confirmations:{C04:confirmed}}).success).toBe(false);
  expect(visitRecordSchema.safeParse({...payload,confirmations:{C04:confirmed},recordedBy:confirmed.confirmedBy,recordedAt:confirmed.confirmedAt}).success).toBe(true);
 });
 it("메모 상한과 원시 타입 구조를 제한한다",()=>{expect(visitSaveRequestSchema.safeParse({...payload,fields:{V02:{raw:"no"}}}).success).toBe(false);expect(visitSaveRequestSchema.safeParse({...payload,confirmations:{C04:{status:"CONFIRMED",value:0,reason:"x".repeat(1001),note:""}}}).success).toBe(false);});
});
