/* eslint-disable @typescript-eslint/no-explicit-any -- synthetic test DTOs are checked through the real API contracts */
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {fixture,until} from './fixture.ts';
export type Fixture=Awaited<ReturnType<typeof fixture>>;
export type Check=(name:string,run:()=>Promise<void>)=>Promise<void>;
export function content(sourceRunId:string|null=null,revision=1){
 const long=(label:string)=>Array.from({length:18},(_,i)=>`${i+1}. M06B 합성 검증 ${label} ${revision}회: 긴 한국어 문장의 페이지 경계와 목록 누락을 확인하는 시험 문구입니다. 고객 승인 자료나 실제 임상 안내가 아닙니다.`).join('\n');
 return {decision:sourceRunId?'CARE_PLANNED':'ON_HOLD',internalConclusion:'M06B_PRIVATE_INTERNAL_SENTINEL',customer:{summary:long('상태 요약')+'\n요약마지막항목'+revision,direction:sourceRunId?long('관리 방향')+'\n방향마지막항목'+revision:'',precautions:long('주의사항')+'\n주의마지막항목'+revision,followUpDate:null,followUpReason:'합성 일정 미정 사유'},closureReason:sourceRunId?'':'합성 보류 사유',revisionReason:revision===1?'':'합성 새 개정 사유',sourceRunId};
}
export async function reports(x:Fixture,id:string){return (await x.call('/consultations/'+id+'/final-reports','GET',undefined,x.staff.cookie)).json.data;}
export async function draftBody(x:Fixture,id:string,c:any=content()){const v=await reports(x,id);return {idempotencyKey:randomUUID(),version:v.version,draftVersion:v.draft?.version??0,baseRevisionId:v.currentRevisionId,content:c};}
export async function finalBody(x:Fixture,id:string){const v=await reports(x,id);return {idempotencyKey:randomUUID(),version:v.version,draftVersion:v.draft.version,baseRevisionId:v.currentRevisionId,reviewed:true};}
export async function save(x:Fixture,id:string,c:any=content()){const r=await x.call('/consultations/'+id+'/final-report-draft','PUT',await draftBody(x,id,c),x.staff.cookie);assert.equal(r.status,200);return r.json.data;}
export async function finalize(x:Fixture,id:string){const r=await x.call('/consultations/'+id+'/final-reports','POST',await finalBody(x,id),x.staff.cookie);assert.equal(r.status,201);return r.json.data.revision;}
export async function job(x:Fixture,id:string,kind:'footprint'|'ai',scenario='SUCCESS'){
 await x.approve(id);await x.owner.unsafe(`update ${kind}_synthetic_approvals set scenario=$1 where consultation_id=$2 and version=$3`,[scenario,id,await x.version(id)]);
 const r=await x.call(`/consultations/${id}/${kind}-jobs`,'POST',{version:await x.version(id),idempotencyKey:randomUUID()},x.staff.cookie);assert.equal(r.status,202);
 const result=await until(async()=>(await x.call(`/consultations/${id}/${kind}-jobs/${r.json.data.job.id}`)).json.data.jobs[0],v=>!['QUEUED','RUNNING'].includes(v.status),45000);return result;
}
export async function preparedFinal(x:Fixture){const c=await x.prepare();assert.equal((await job(x,c.id,'footprint')).status,'SUCCEEDED');const a=await job(x,c.id,'ai');assert.equal(a.status,'SUCCEEDED');await save(x,c.id,content(a.id));return {...c,aiId:a.id};}
export async function createStaff(x:Fixture,role='PRACTITIONER'){
 const r=await x.call('/admin/users','POST',{loginId:'m06b'+randomBytes(7).toString('hex'),displayName:'M06B 합성 직원',role},x.adminCookie,randomUUID());assert.equal(r.status,201);return {...r.json.data,cookie:await x.login(r.json.data.user.loginId,r.json.data.temporaryPassword)};
}
export async function remove(x:Fixture,id:string){return x.call('/consultations/'+id,'DELETE',{version:await x.version(id),reason:'M06B 합성 삭제 검증',idempotencyKey:randomUUID()});}
export async function visit(x:Fixture,id:string,value=2,version?:number){return x.call('/consultations/'+id+'/visit','PUT',{version:version??await x.version(id),completionState:'DRAFT',confirmedTypes:['NAIL','PAIN_INSOLE'],fields:{V04:value},additionalAnswers:{},confirmations:{}},x.staff.cookie);}
export function fail(error:unknown,stage:string){const e=error as {name?:string;code?:string;actual?:unknown;expected?:unknown;stack?:string};console.error('M06B_FAILED '+stage);if(typeof e.actual==='number'&&typeof e.expected==='number')console.error(`STATUS ${e.actual}/${e.expected}`);if(/^[A-Z0-9_]{1,40}$/.test(e.code??''))console.error(e.code);console.error(e.stack?.split('\n').filter(l=>l.includes('/tools/container-local/')).join('\n'));process.exitCode=1;}
