import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {spawn,type ChildProcess} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {createMediaFixture} from './media-fixture.ts';
import {workerConfigPath} from './worker-local.ts';
import {currentQuestionnaire} from '../../../packages/questionnaire-definitions/src/index.ts';
import {syntheticAnswers} from '../../../scripts/check-questionnaires.mjs';
export type Kind='footprint'|'ai';
export const sleep=(ms:number)=>new Promise<void>(r=>setTimeout(r,ms));
export async function until<T>(read:()=>Promise<T>,ok:(v:T)=>boolean,ms=20000):Promise<T>{
 const end=Date.now()+ms;do{const v=await read();if(ok(v))return v;await sleep(100);}while(Date.now()<end);throw Error('WORKER_WAIT_TIMEOUT');
}
export async function stopChild(child:ChildProcess,signal:NodeJS.Signals='SIGTERM'){
 if(child.exitCode!==null||child.signalCode!==null)return;
 child.kill(signal);await until(async()=>child.exitCode!==null||child.signalCode!==null,Boolean,15000);
}
export async function createWorkerFixture(webRoot?:string){
 const x=await createMediaFixture(webRoot,true),children:ChildProcess[]=[];
 const staff=await x.staff().catch(async error=>{await x.close();throw error;});
 const spawnWorker=(extra:Record<string,string>={})=>{
  const logs:string[]=[];
  const child=spawn(process.execPath,['apps/worker/dist/index.js'],{env:{PATH:process.env.PATH,APP_ENV:'local',OUTFOOT_WORKER_DATABASE_CONFIG:workerConfigPath,FOOTPRINT_MOCK_ENABLED:'true',AI_MOCK_ENABLED:'true',...extra},stdio:['ignore','pipe','pipe']});
  children.push(child);child.stdout!.on('data',b=>logs.push(String(b)));child.stderr!.on('data',()=>undefined);
  return {child,logs};
 };
 const version=async(id:string)=>(await x.call('/consultations/'+id)).json.data.consultation.version as number;
 const approve=async(id:string,kind:Kind,scenario='SUCCESS')=>{
  // Explicit server-owned synthetic approval, never a browser declaration.
  await x.f.owner.unsafe(`insert into public.${kind}_synthetic_approvals(organization_id,consultation_id,version,scenario) values($1,$2,$3,$4) on conflict(consultation_id,version) do update set scenario=excluded.scenario`,[x.f.org,id,await version(id),scenario]);
 };
 const requestJob=async(id:string,kind:Kind,extra={})=>{
  const body={version:await version(id),idempotencyKey:randomUUID(),...extra};
  const r=await x.call(`/consultations/${id}/${kind}-jobs`,'POST',body,staff.cookie);assert.equal(r.status,202);return {job:r.json.data.job,body};
 };
 const row=async(kind:Kind,id:string)=>(await x.f.owner.unsafe(`select * from public.${kind}_jobs where id=$1`,[id]))[0]!;
 const terminal=async(kind:Kind,id:string,ms=20000)=>until(()=>row(kind,id),r=>!['QUEUED','RUNNING'].includes(r.status),ms);
 const prepare=async()=>{
  const c=await x.consultation(staff.user.id),base='/consultations/'+c.id;
  const l=await x.call(base+'/questionnaire-links','POST',{expectedOpenLinkId:null});assert.equal(l.status,201);
  assert.equal((await x.call('/public/questionnaire/submit','POST',{token:l.json.data.token,submissionKey:randomUUID(),definitionVersion:currentQuestionnaire.version,answers:syntheticAnswers('M05',['NAIL','PAIN_INSOLE']),mediaIds:[]},'')).status,201);
  const work=(await x.call(base+'/work')).json.data;
  assert.equal((await x.call(base+'/visit','PUT',{version:work.consultation.version,completionState:'DRAFT',confirmedTypes:['NAIL','PAIN_INSOLE'],fields:{V04:0},additionalAnswers:{},confirmations:{}},staff.cookie)).status,200);
  const r=await x.call(base+'/media/upload-request','POST',{requestKey:randomUUID(),mediaType:'FOOTPRINT',laterality:'LEFT',toeNumber:null,mimeType:'image/png',sizeBytes:x.png.length,checksum:x.checksum,replaceAssetId:null},staff.cookie);assert.equal(r.status,200);const mediaId=r.json.data.asset.id;await x.track();
  assert.equal((await x.call(base+'/media/transfer','POST',{mediaId,base64:x.png.toString('base64')},staff.cookie)).status,200);
  assert.equal((await x.call(base+'/media/complete','POST',{mediaId},staff.cookie)).status,200);
  assert.equal((await x.call('/media/'+mediaId+'/assessment','PATCH',{version:0,quality:'USABLE',reason:null},staff.cookie)).status,200);
  await approve(c.id,'footprint');await approve(c.id,'ai');return {id:c.id,mediaId};
 };
 return {...x,createStaff:x.staff,staff,children,spawnWorker,version,approve,requestJob,row,terminal,prepare,
  readWorkerConfig:async()=>JSON.parse(await readFile(workerConfigPath,'utf8')),
  close:async()=>{for(const c of children)await stopChild(c);await x.close();}};
}
