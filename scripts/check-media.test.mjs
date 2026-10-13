import test from "node:test";
import { localFunctionExitCode } from "./serve-local-functions.mjs";
import { checkGatewayLogs } from "./check-questionnaires.mjs";
import assert from "node:assert/strict";
import { syntheticPng, ownedObject, storageDenied, scanMediaLogs, cleanupMediaTemp, runMediaCheck } from "./check-media.mjs";
const org="00000000-0000-4000-8000-000000000001";
const local={apiUrl:"http://127.0.0.1:54321",dbUrl:"postgres://synthetic:synthetic@localhost:54322/postgres",secretKey:"synthetic-only"};
test("synthetic PNG has explicit binary image content without names",()=>{assert.equal(syntheticPng().readUInt32BE(16),2);assert.equal(syntheticPng().subarray(1,4).toString(),"PNG");});
test("cleanup ownership requires exact created organization prefix and fixed buckets",()=>{
  assert.equal(ownedObject({organization_id:org,bucket:"outfoot-media",path:`${org}/aaa`},[org]),true);
  for(const row of [{organization_id:org,bucket:"other",path:`${org}/aaa`},{organization_id:org,bucket:"outfoot-media",path:"foreign/aaa"},{organization_id:org,bucket:"outfoot-media",path:`${org}/../other`}])assert.equal(ownedObject(row,[org]),false);
});
test("both log streams and command completeness are required, raw output stays private",()=>{
  for(const failure of [{status:1,stdout:"",stderr:""},{status:0,stdout:"",stderr:"",signal:"SIGTERM"},{status:0,stdout:"",stderr:"",error:new Error("private query")},{status:0,stdout:""}])assert.ok(scanMediaLogs(new Date(),["secret"],()=>failure).every(r=>r.outcome==="INCOMPLETE"));
  assert.ok(scanMediaLogs(new Date(),["synthetic-token"],()=>({status:0,stdout:"",stderr:"synthetic-token"})).every(r=>r.outcome==="FAIL"));
  assert.ok(!JSON.stringify(scanMediaLogs(new Date(),["synthetic-token"],()=>({status:0,stdout:"",stderr:"synthetic-token"}))).includes("synthetic-token"));
});
test("remote input aborts before DB or HTTP and still summarizes",async()=>{
  const out=[];let connected=false;const result=await runMediaCheck({local:{...local,apiUrl:"https://remote.invalid"}},{out:x=>out.push(x),sqlFactory:()=>{connected=true;throw new Error();}});
  assert.equal(connected,false);assert.equal(result.summary.exitCode,2);assert.ok(out.at(-1).startsWith("집계:"));
});
test("DB failure and connection end failure are counted without raw errors",async()=>{
  let ended=false;const out=[];const sql=async()=>{throw new Error("private database query")};sql.end=async()=>{ended=true;throw new Error("private connection")};
  const result=await runMediaCheck({local},{out:x=>out.push(x),checkLogging:()=>({ok:true}),sqlFactory:()=>sql,authAdmin:()=>({})});
  assert.equal(ended,true);assert.equal(result.summary.exitCode,3);assert.ok(!out.join("\n").includes("private"));
});
test("an unowned reference stops destructive cleanup and preserves recovery metadata",async()=>{
  const calls=[];const sql=async strings=>{calls.push(strings.join("?"));return [{organization_id:org,bucket:"outfoot-media",path:"another/aaa"}]};
  let deletes=0;const result=await cleanupMediaTemp({orgIds:[org],authUserIds:[]},{sql,local,request:async()=>{deletes++;return{status:200}},admin:{}});
  assert.equal(deletes,0);assert.ok(result.failures.length);assert.equal(calls.some(s=>s.startsWith("delete")),false);
});
test("Storage deletion failure preserves metadata and does not delete related accounts",async()=>{
  const calls=[];const sql=async strings=>{calls.push(strings.join("?"));return [{organization_id:org,bucket:"outfoot-media",path:`${org}/aaa`}]};let authDeleted=false;
  const result=await cleanupMediaTemp({orgIds:[org],authUserIds:[org]},{sql,local,request:async()=>({status:503}),admin:{deleteUser:async()=>{authDeleted=true}}});
  assert.ok(result.failures.length);assert.equal(authDeleted,false);assert.equal(calls.length,1);
});

test("gateway empty output passes only with independently confirmed non-collection and distinguishes evidence",()=>{
 const run=()=>({status:0,stdout:"",stderr:""});
 assert.equal(checkGatewayLogs(new Date(),[],{run,checkLogging:()=>({ok:false})}).outcome,"FAIL");
 const safe=checkGatewayLogs(new Date(),[],{run,checkLogging:()=>({ok:true})});assert.equal(safe.outcome,"PASS");assert.ok(safe.label.includes("비수집"));
 assert.equal(checkGatewayLogs(new Date(),["secret"],{run:()=>({status:0,stdout:"",stderr:"secret"}),checkLogging:()=>({ok:true})}).outcome,"FAIL");
});

test("Storage authorization checks never accept 5xx/network failures as denial",()=>{
 assert.equal(storageDenied({status:403,body:{code:"AccessDenied"}},["AccessDenied"]),true);
 for(const response of [{status:503,body:{code:"AccessDenied"}},{status:0},{status:400,body:{code:"InternalError"}},{status:403,body:{message:"AccessDenied"}}])assert.equal(storageDenied(response,["AccessDenied"]),false);
});

test("unexpected function process signals never look like successful termination",()=>{
 assert.equal(localFunctionExitCode(null,"SIGKILL"),2);assert.equal(localFunctionExitCode(null,"SIGTERM"),2);assert.equal(localFunctionExitCode(null,"SIGTERM",true),0);assert.equal(localFunctionExitCode(1,null),1);
});

test("successful delete response with remaining Storage rows preserves recovery metadata",async()=>{
 const calls=[];const sql=async strings=>{const query=strings.join("?");calls.push(query);return query.includes("storage.objects")?[{n:1}]:[{organization_id:org,bucket:"outfoot-media",path:`${org}/aaa`}]};
 const result=await cleanupMediaTemp({orgIds:[org],authUserIds:[]},{sql,local,request:async()=>({status:200}),admin:{}});
 assert.ok(result.failures.length);assert.equal(calls.some(s=>s.startsWith("delete")),false);
});
