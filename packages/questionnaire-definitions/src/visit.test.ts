import { describe, expect, it } from "vitest";
import { currentQuestionnaire, deriveSafetyFlags, sameVisitValue, validateVisitPayload, visitFields, visitFieldVisible, type VisitInput } from "./index.ts";
const submission = { definitionVersion: currentQuestionnaire.version, answers: { C01: ["NAIL"], C02: "합성 주호소", C04: 0, C05: ["출혈"], C06: ["없음"] } };
const draft = (): VisitInput => ({ completionState: "DRAFT", confirmedTypes: ["NAIL"], fields: {}, additionalAnswers: {}, confirmations: {} });
describe("방문 입력·주의 항목", () => {
  it("방문 완료에 사전질문 재확인이나 추가 유형의 새 설문을 요구하지 않는다", () => {
    const result = validateVisitPayload({ ...draft(), completionState: "COMPLETE", confirmedTypes: ["NAIL", "PAIN_INSOLE"] }, submission);
    expect(result.fieldErrors["fields.V02"]).toBeDefined();
    expect(Object.keys(result.fieldErrors).every(key => key.startsWith("fields."))).toBe(true);
    expect(deriveSafetyFlags(submission, null)[0]?.values).toEqual(["출혈"]);
  });
  it.each(["의료기관 우선", "보류"])("%s 선택으로 방문을 완료하려면 진행 이유와 안전 안내가 모두 필요하다", decision => {
    const visit: VisitInput = { ...draft(), completionState: "COMPLETE", fields: { V10: decision, V10_REASON: "결정 이유" } };
    expect(validateVisitPayload(visit, submission).fieldErrors["fields.V10_SAFETY"]).toBeDefined();
    const fields = { ...visit.fields, V10_SAFETY: "기록한 안내" };
    const result = validateVisitPayload({ ...visit, fields }, submission);
    expect(result.fieldErrors["fields.V10_SAFETY"]).toBeUndefined();
    expect(result.fieldErrors["fields.V10_REASON"]).toBeUndefined();
  });
  it("작성 중에는 부분 저장하고 점수 0을 유효값으로 보존한다", () => expect(validateVisitPayload({ ...draft(), fields: { V04: 0 } },submission).valid).toBe(true));
  it("필수입력은 확인 완료에서 검사한다", () => { const r=validateVisitPayload({ ...draft(), completionState:"COMPLETE",fields:{V04:0}},submission); expect(r.valid).toBe(false); expect(r.fieldErrors["fields.V02"]).toBeDefined(); expect(r.fieldErrors["fields.V04"]).toBeUndefined(); });
  it("미선택 유형·알 수 없는 항목·점수 범위를 거부한다", () => { const r=validateVisitPayload({...draft(),fields:{PV03:"합성",UNKNOWN:"합성",V04:11}},submission); expect(Object.keys(r.fieldErrors)).toEqual(["fields.PV03","fields.UNKNOWN","fields.V04"]); });
  it("환자 선택 유형을 제거할 수 없다", () => expect(validateVisitPayload({...draft(),confirmedTypes:["PAIN_INSOLE"]},submission).fieldErrors.confirmedTypes).toBeDefined());
  it("원답과 다른 확인값은 정정 이유가 필요하고 주의 확인에는 메모가 필요하다", () => { const r=validateVisitPayload({...draft(),confirmations:{C05:{status:"CONFIRMED",value:["없음"],reason:"",note:""}}},submission); expect(r.fieldErrors["confirmations.C05.reason"]).toBeDefined(); expect(r.fieldErrors["confirmations.C05.note"]).toBeDefined(); });
  it("환자 유형의 원답 확인값 변경과 숨은 값 확인을 거부한다", () => { const r=validateVisitPayload({...draft(),confirmations:{C01:{status:"CONFIRMED",value:["NAIL"],reason:"",note:""},P08:{status:"CONFIRMED",value:["없음"],reason:"",note:""}}},submission); expect(r.fieldErrors["confirmations.C01"]).toBeDefined(); expect(r.fieldErrors["confirmations.P08"]).toBeDefined(); });
  it("주의 원답을 정정해도 출처를 보존하고 확인상태만 달라진다", () => { const original=JSON.parse(JSON.stringify(submission)); const flags=deriveSafetyFlags(submission,{confirmations:{C05:{status:"CONFIRMED",value:["없음"],reason:"합성 확인",note:"합성 메모"}}}); expect(flags).toMatchObject([{questionId:"C05",values:["출혈"],reviewStatus:"CONFIRMED"}]); expect(submission).toEqual(original); });
  it("새 정정값과 추가 분기의 주의 항목도 표시한다", () => { const flags=deriveSafetyFlags({ ...submission,answers:{...submission.answers,C05:["없음"]} },{additionalAnswers:{P08:["붓기"]},confirmations:{C05:{status:"CONFIRMED",value:["출혈"],reason:"합성",note:"확인"}}}); expect(flags.map(f=>f.questionId)).toEqual(["C05","P08"]); });
  it("미확인 항목은 확인값을 갖지 않는다", () => expect(validateVisitPayload({...draft(),confirmations:{C05:{status:"UNCONFIRMED",value:["없음"],reason:"",note:""}}},submission).valid).toBe(false));
  it("추가 답변으로 기존 답을 덮거나 숨은 분기를 입력할 수 없다", () => { expect(validateVisitPayload({...draft(),additionalAnswers:{C02:"변경"}},submission).valid).toBe(false); expect(validateVisitPayload({...draft(),confirmedTypes:["NAIL","PAIN_INSOLE"],additionalAnswers:{P15:"운동화"}},submission).valid).toBe(false); });
  it("추가 유형의 부분 답을 별도로 검증한다", () => { expect(validateVisitPayload({...draft(),confirmedTypes:["NAIL","PAIN_INSOLE"],additionalAnswers:{P05:0}},submission).valid).toBe(true); expect(validateVisitPayload({...draft(),confirmedTypes:["NAIL","PAIN_INSOLE"],additionalAnswers:{P05:11}},submission).valid).toBe(false); });
  it("알 수 없는 정의 버전은 임의로 현재 정의로 해석하지 않는다", () => expect(validateVisitPayload(draft(),{...submission,definitionVersion:"unknown"}).valid).toBe(false));
  it("미측정에 수치를 붙이지 않는다", () => expect(validateVisitPayload({...draft(),confirmedTypes:["NAIL","PAIN_INSOLE"],fields:{PV07_STATE:"미측정",PV07_LEFT_LENGTH:250}},submission).valid).toBe(false));
  it("대표 발톱은 실제 선택한 발톱 안에서만 선택한다", () => expect(validateVisitPayload({...draft(),fields:{NV01:["L1"],NV01_REP:"R1"}},submission).valid).toBe(false));
  it("없음과 관찰값을 함께 선택할 수 없다", () => expect(validateVisitPayload({...draft(),fields:{NV03:["없음","만곡"]}},submission).valid).toBe(false));
  it("값 비교는 키와 다중선택 순서에 의존하지 않는다", () => expect(sameVisitValue({a:["NAIL","PAIN_INSOLE"],b:0},{b:0,a:["PAIN_INSOLE","NAIL"]})).toBe(true));
  it("문서06 전체 영역을 제공하며 미연결 파일·분석은 편집필드로 만들지 않는다", () => { expect(visitFields.some(f=>f.id==="NV10")).toBe(true); expect(visitFields.some(f=>f.id==="PV12")).toBe(true); expect(visitFields.some(f=>["PV09","PV10"].includes(f.id))).toBe(false); expect(visitFieldVisible(visitFields.find(f=>f.id==="PV12")!,["NAIL"])).toBe(false); });
  it("연동 정정은 함께 적용하고 대표 부위 모순을 거부한다", () => {
    const base={...submission,answers:{...submission.answers,N01:["L1"],N01_REP:"L1"}};
    const confirmations={N01:{status:"CONFIRMED" as const,value:["R1"],reason:"위치 정정",note:""},N01_REP:{status:"CONFIRMED" as const,value:"R1",reason:"대표 정정",note:""}};
    expect(validateVisitPayload({...draft(),confirmations},base).valid).toBe(true);
    expect(validateVisitPayload({...draft(),confirmations:{...confirmations,N01_REP:{...confirmations.N01_REP,value:"L1"}}},base).valid).toBe(false);
    expect(validateVisitPayload({...draft(),confirmations:{N01:confirmations.N01}},base).valid).toBe(false);
  });
  it("모름 toggle의 false 정정과 새로 보이는 실측 아닌 입력을 기록한다", () => {
    const base={...submission,answers:{...submission.answers,C01:["PAIN_INSOLE"],P12_LENGTH_UNKNOWN:true}};
    expect(validateVisitPayload({...draft(),confirmedTypes:["PAIN_INSOLE"],confirmations:{P12_LENGTH_UNKNOWN:{status:"CONFIRMED",value:false,reason:"환자 정보 확인",note:""},P12_LENGTH:{status:"CONFIRMED",value:250,reason:"환자 전달값",note:""}}},base).valid).toBe(true);
  });
  it("방문 대표 부위는 좌우가 있는 관심 부위 안에서만 고른다", () => {
    expect(validateVisitPayload({...draft(),confirmedTypes:["NAIL","PAIN_INSOLE"],fields:{PV01:["왼쪽 발바닥"],PV01_REP:"왼쪽 발바닥"}},submission).valid).toBe(true);
    expect(validateVisitPayload({...draft(),confirmedTypes:["NAIL","PAIN_INSOLE"],fields:{PV01:["왼쪽 발바닥"],PV01_REP:"오른쪽 발바닥"}},submission).valid).toBe(false);
  });

  it("빈 값 판정으로 다른 종류의 false·배열·문자열이 저장되지 않는다", () => {
    for(const fields of [{V04:false},{V07:[]},{NV01:false},{V04:""}] as VisitInput["fields"][]) expect(validateVisitPayload({...draft(),fields},submission).valid).toBe(false);
    for(const additionalAnswers of [{P05:false},{P05:[]},{P01:false}] as VisitInput["additionalAnswers"][]) expect(validateVisitPayload({...draft(),confirmedTypes:["NAIL","PAIN_INSOLE"],additionalAnswers},submission).valid).toBe(false);
  });

});
