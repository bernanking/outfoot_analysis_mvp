import assert from "node:assert/strict";
import { test } from "node:test";
import { runVisitCheck } from "./check-visits.mjs";
const local={apiUrl:"http://127.0.0.1:54321",dbUrl:"postgresql://synthetic:synthetic@127.0.0.1:54322/postgres"};
const leak="SYNTHETIC_T08_ERROR_CANARY";
const error=()=>new Error(leak);
function harness({queryError=false,endError=false}={}){
  const calls={queries:0,end:0};
  const sql=async()=>{calls.queries++;if(queryError)throw error();return[{consultations:"seed",visits:0,audits:0}];};
  sql.end=async()=>{calls.end++;if(endError)throw error();};
  const output=[];return{calls,output,deps:{sqlFactory:()=>sql,authAdmin:()=>({}),out:line=>output.push(line)}};
}
test("원격 주소를 로컬 주입 값으로 우회할 수 없다",async()=>{
  let touched=false;const output=[];
  const r=await runVisitCheck({local:{...local,apiUrl:"https://example.invalid"}},{sqlFactory:()=>{touched=true;},out:x=>output.push(x)});
  assert.equal(touched,false);assert.equal(r.summary.exitCode,2);assert.match(output.at(-1),/종료 코드 2/);
});
test("DB 클라이언트 준비 실패도 원문 없이 집계한다",async()=>{
  const output=[];const r=await runVisitCheck({local},{sqlFactory:()=>{throw error();},out:x=>output.push(x)});
  assert.equal(r.summary.exitCode,2);assert.equal(r.summary.incomplete,1);assert.doesNotMatch(output.join("\n"),new RegExp(leak));
});
test("함수 불가 때도 연결 종료와 미완료 집계에 도달한다",async()=>{
  const h=harness();const r=await runVisitCheck({local},{...h.deps,callJson:async()=>({status:503})});
  assert.equal(h.calls.end,1);assert.equal(h.calls.queries,0);assert.equal(r.summary.exitCode,2);
});
test("seed 읽기 장애 뒤 연결 종료·원문 비노출",async()=>{
  const h=harness({queryError:true});const r=await runVisitCheck({local},{...h.deps,callJson:async()=>({status:200})});
  assert.equal(h.calls.end,1);assert.equal(r.summary.exitCode,2);assert.doesNotMatch(h.output.join("\n"),new RegExp(leak));
});
test("연결 종료 실패는 정리 실패 종료코드로 남긴다",async()=>{
  const h=harness({queryError:true,endError:true});const r=await runVisitCheck({local},{...h.deps,callJson:async()=>({status:200})});
  assert.equal(h.calls.end,1);assert.equal(r.summary.exitCode,3);assert.match(h.output.at(-1),/정리 실패/);assert.doesNotMatch(h.output.join("\n"),new RegExp(leak));
});

// 생성·정리 실패 주입. 실제 DB/Auth에 연결하지 않고 성공으로 확인한 ID와 삭제 요청 범위만 기록합니다.
function fixtureHarness(options={}){
  const foreignId="00000000-0000-4000-8000-000000000bad";
  const state={requestedAuth:[],deletedAuth:[],orgIds:[],deletes:[],staff:[],seedQueries:0,leftovers:0,ended:0,output:[]};
  const sql=async(strings,...values)=>{
    const query=strings.join("?");
    if(query.includes("md5(coalesce")){
      state.seedQueries++;
      if(options.seedCheckFails && state.seedQueries>1)throw error();
      return[{consultations:options.seedChanged && state.seedQueries>1?"changed":"seed",visits:0,audits:0}];
    }
    if(query.startsWith("insert into public.organizations")){
      state.orgIds.push(...values);
      if(options.orgInsertFails)throw error();
      return[];
    }
    if(query.startsWith("insert into public.app_users")){
      if(options.failAfterFirstStaff && state.staff.length===0){state.staff.push({id:values[2]});return[];}
      throw error();
    }
    if(query.startsWith("select auth_user_id")){
      if(options.persistentDbFailure)throw error();
      return state.staff;
    }
    if(query.startsWith("delete")){
      state.deletes.push({query,values});
      if(options.cleanupFails || options.persistentDbFailure)throw error();
      return[];
    }
    if(query.includes("select count(*)::int as n from public.organizations")){
      state.leftovers++;
      if(options.leftoversFail || options.persistentDbFailure)throw error();
      return[{n:options.leftoversRemain?1:0}];
    }
    throw error();
  };
  sql.end=async()=>{state.ended++;if(options.endFails)throw error();};
  const deps={
    sqlFactory:()=>sql,
    authAdmin:()=>({
      createUser:async(body)=>{
        state.requestedAuth.push(body);
        const mode=options.failAfterFirstStaff && state.requestedAuth.length===1?"confirmed":options.createMode??"confirmed";
        if(mode==="throw")throw error();
        if(mode==="rejected")return{ok:false,status:422,user:{id:foreignId}};
        if(mode==="lost")return{ok:false,status:0,user:null};
        if(mode==="server-error")return{ok:false,status:503,user:null};
        if(mode==="malformed")return{ok:false,status:201,user:null};
        return{ok:true,status:201,user:{id:mode==="unexpected"?foreignId:body.id}};
      },
      deleteUser:async(authId)=>{
        state.deletedAuth.push(authId);
        if(options.authDeleteThrows)throw error();
        return options.authDeleteFails?{ok:false,status:503}:{ok:true,status:200};
      },
    }),
    callJson:async(url)=>({status:200,body:url.includes("/auth/v1/token")?{access_token:leak}:{} }),
    out:line=>state.output.push(line),
  };
  return{state,deps,foreignId};
}
async function runFixture(options){
  const h=fixtureHarness(options);
  const result=await runVisitCheck({local},h.deps);
  assert.equal(h.state.ended,1);
  assert.doesNotMatch(h.state.output.join("\n"),new RegExp(leak));
  for(const requested of h.state.requestedAuth){
    for(const secret of [requested.id,requested.email,requested.password])assert.equal(h.state.output.join("\n").includes(secret),false);
  }
  assert.equal(h.state.deletedAuth.includes(h.foreignId),false);
  return{...h,result};
}
test("Auth 생성이 명확히 거부되면 요청 ID·응답의 다른 ID를 정리하지 않는다",async()=>{
  const {state,result}=await runFixture({createMode:"rejected"});
  assert.equal(result.summary.exitCode,2);
  assert.deepEqual(state.deletedAuth,[]);
  assert.equal(state.leftovers,1);
});
for(const createMode of ["throw","lost","server-error","malformed","unexpected"]){
  test(`Auth 생성 결과 ${createMode}은 미확인 사용자를 삭제하지 않고 정리 미완료로 남긴다`,async()=>{
    const {state,result}=await runFixture({createMode});
    assert.deepEqual(state.deletedAuth,[]);
    assert.equal(result.summary.exitCode,3);
    assert.ok(result.records.some(r=>r.label==="임시 인증 사용자 생성 결과 확인 불가" && r.outcome==="INCOMPLETE"));
  });
}
test("성공으로 확인한 Auth 사용자만 직원 INSERT 실패 뒤 정리한다",async()=>{
  const {state,result}=await runFixture({});
  assert.equal(result.summary.exitCode,2);
  assert.deepEqual(state.deletedAuth,[state.requestedAuth[0].id]);
  assert.equal(state.deletes.length,9);
  assert.ok(state.deletes.every(({query,values})=>query.includes("any(") && values.length===1 && JSON.stringify(values[0])===JSON.stringify(state.orgIds)));
  assert.equal(state.seedQueries,2);
  assert.equal(state.leftovers,1);
});
test("후속 직원 생성이 응답 유실돼도 앞서 확인한 사용자만 정리한다",async()=>{
  const {state,result}=await runFixture({failAfterFirstStaff:true,createMode:"lost"});
  assert.equal(state.requestedAuth.length,2);
  assert.deepEqual(state.deletedAuth,[state.requestedAuth[0].id]);
  assert.equal(result.summary.exitCode,3);
});
test("기관 INSERT 실패나 응답 유실 때 소유 미확인 기관을 삭제하지 않는다",async()=>{
  const {state,result}=await runFixture({orgInsertFails:true});
  assert.equal(result.summary.exitCode,3);
  assert.deepEqual(state.deletes,[]);
  assert.deepEqual(state.requestedAuth,[]);
  assert.equal(state.seedQueries,2);
});
for(const options of [{cleanupFails:true},{persistentDbFailure:true},{authDeleteFails:true},{authDeleteThrows:true},{leftoversFail:true},{endFails:true}]){
  test(`정리 실패 ${Object.keys(options)[0]}를 잔여 0·연결 종료가 덮어쓰지 않는다`,async()=>{
    const {state,result}=await runFixture(options);
    assert.equal(result.summary.exitCode,3);
    assert.equal(state.leftovers,1);
    assert.equal(state.deletedAuth.length,1);
  });
}
test("seed 확인 장애와 실제 변경·임시 기관 잔여를 통과로 보고하지 않는다",async()=>{
  const unreadable=await runFixture({seedCheckFails:true});
  assert.equal(unreadable.result.summary.exitCode,2);assert.equal(unreadable.state.leftovers,1);
  const changed=await runFixture({seedChanged:true});
  assert.equal(changed.result.summary.exitCode,1);
  assert.ok(changed.result.records.some(r=>r.label==="기존 seed 보존" && r.outcome==="FAIL"));
  const leftovers=await runFixture({leftoversRemain:true});
  assert.equal(leftovers.result.summary.exitCode,1);
  assert.ok(leftovers.result.records.some(r=>r.label==="이번 임시 기관 잔여 없음" && r.outcome==="FAIL"));
  assert.match(leftovers.state.output.at(-1),/정리 실패/);
});
