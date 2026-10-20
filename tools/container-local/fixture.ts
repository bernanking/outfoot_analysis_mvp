import assert from 'node:assert/strict';
import {randomUUID,randomBytes,createHmac} from 'node:crypto';
import {writeFile,unlink} from 'node:fs/promises';
import {join} from 'node:path';
import {hashPassword} from 'better-auth/crypto';
import {DeleteObjectCommand,ListObjectsV2Command} from '@aws-sdk/client-s3';
import {connect,load,attest,dir,sleep,type State,sourceTarget,type ContainerTarget} from './target.ts';
import {cleanupMediaDatabase} from '../../db/postgres/tools/media-fixture.ts';
import {png,sha} from '../storage-local/src/fixture.ts';
import {currentQuestionnaire} from '../../packages/questionnaire-definitions/src/index.ts';
import {syntheticAnswers} from '../../scripts/check-questionnaires.mjs';
export async function until<T>(read:()=>Promise<T>,ok:(v:T)=>boolean,ms=30000){const end=Date.now()+ms;do{const v=await read();if(ok(v))return v;await sleep(100);}while(Date.now()<end);throw Error('M06A_WAIT');}
export async function cleanup(s:State,path:string,target:ContainerTarget=sourceTarget){
 const {attest,connect,s3Client,dir,buckets,privateRead}=target;
 await attest(s);if(!/^fixture-[a-f0-9-]{36}\.json$/.test(path.split('/').at(-1)??'')||!path.startsWith(dir+'/'))throw Error('M06A_FIXTURE');
 const e=JSON.parse(await privateRead(path));if(createHmac('sha256',s.authSecret).update(e.body).digest('hex')!==e.signature)throw Error('M06A_FIXTURE');
 const m=JSON.parse(e.body);if(m.target!==s.token||path!==join(dir,'fixture-'+m.org+'.json'))throw Error('M06A_FIXTURE');
 const owner=await connect(s),client=await s3Client(s);
 try{
  const files=await owner`select quarantine_path,object_path from public.media_assets where organization_id=${m.org}`;
  for(const f of files)for(const [bucket,key] of [[buckets.quarantine,f.quarantine_path],[buckets.final,f.object_path]]){if(!String(key).startsWith(m.org+'/'))throw Error('M06A_FIXTURE');await client.send(new DeleteObjectCommand({Bucket:bucket,Key:key}));}
  // Owned synthetic relocation receipts may point at a different physical key.
  // Resolve only this HMAC manifest's organization and its own media rows.
  const locations=await owner`select l.bucket,l.object_key from file_storage.locations l join public.media_assets m on m.id=l.media_id and m.organization_id=l.organization_id where l.organization_id=${m.org}`;
  for(const l of locations){if(l.bucket!==buckets.final||!String(l.object_key).startsWith(m.org+'/'))throw Error('M06A_FIXTURE');await client.send(new DeleteObjectCommand({Bucket:l.bucket,Key:l.object_key}));}
  for(const bucket of Object.values(buckets)){const r=await client.send(new ListObjectsV2Command({Bucket:bucket,Prefix:m.org+'/'}));if(r.Contents?.length)throw Error('M06A_OBJECT_REMAINS');}
  await cleanupMediaDatabase({owner,org:m.org});
  await owner.begin(async tx=>{
   await tx`alter table staff_auth.account_requests disable trigger account_request_immutable`;
   await tx`delete from staff_auth.account_requests where organization_id=${m.org}`;
   await tx`alter table staff_auth.account_requests enable trigger account_request_immutable`;
   await tx`alter table staff_auth_audit.events disable trigger immutable`;
   await tx`delete from staff_auth_audit.events where organization_id=${m.org}`;
   await tx`alter table staff_auth_audit.events enable trigger immutable`;
   await tx`delete from staff_auth."user" where id in(select auth_user_id from public.app_users where organization_id=${m.org})`;
   await tx`delete from public.app_users where organization_id=${m.org}`;
   await tx`delete from public.organizations where id=${m.org}`;
  });await unlink(path);
 }finally{client.destroy();await owner.end({timeout:2});}
}
export async function fixture(){
 const s=await load();await attest(s);const owner=await connect(s),org=randomUUID(),id=randomUUID(),authId=randomUUID(),loginId='m06a'+randomBytes(6).toString('hex'),password=randomBytes(20).toString('base64url');
 const path=join(dir,'fixture-'+org+'.json'),body=JSON.stringify({target:s.token,org});await writeFile(path,JSON.stringify({body,signature:createHmac('sha256',s.authSecret).update(body).digest('hex')}),{mode:0o600,flag:'wx'});
 try{
 const hash=await hashPassword(password);
 await owner.begin(async tx=>{
  await tx`insert into public.organizations(id,name) values(${org},'M06A 합성 기관')`;
  await tx`insert into public.app_users(id,organization_id,auth_user_id,login_id,display_name,role,status) values(${id},${org},${authId},${loginId},'M06A 합성 관리자','ADMIN','ACTIVE')`;
  await tx`insert into staff_auth."user"(id,name,email,"emailVerified",username) values(${authId},'M06A synthetic',${loginId+'@staff.outfoot.test'},true,${loginId})`;
  await tx`insert into staff_auth.account("accountId","providerId","userId",password,"updatedAt") values(${authId},'credential',${authId},${hash},now())`;
 });
 const origin='http://127.0.0.1:'+s.ports.api;let adminCookie='';
 const request=(p:string,method='GET',body?:unknown,cookie=adminCookie,key?:string)=>fetch(origin+'/api/v1'+p,{method,signal:AbortSignal.timeout(20000),headers:{origin,...(cookie?{cookie}:{}),...(body===undefined?{}:{'content-type':'application/json'}),...(key?{'idempotency-key':key}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})});
 const call=async(p:string,method='GET',body?:unknown,cookie=adminCookie,key?:string)=>{const r=await request(p,method,body,cookie,key);return{status:r.status,json:await r.json()};};
 const login=async(loginId:string,password:string)=>{const r=await request('/auth/login','POST',{loginId,password},'');assert.equal(r.status,200);return r.headers.getSetCookie().map(v=>v.split(';')[0]).join('; ');};
 adminCookie=await login(loginId,password);
 const staffLogin='m06p'+randomBytes(6).toString('hex'),created=await call('/admin/users','POST',{loginId:staffLogin,displayName:'M06A 합성 시술자',role:'PRACTITIONER'},adminCookie,randomUUID());assert.equal(created.status,201);
 const staff={...created.json.data,cookie:await login(staffLogin,created.json.data.temporaryPassword)};
 const consultation=async()=>{const p=await call('/patients','POST',{name:'M06A 합성 고객',phone:'010'+String(Math.floor(Math.random()*1e8)).padStart(8,'0')});assert.equal(p.status,201);const c=await call('/patients/'+p.json.data.patient.id+'/consultations','POST',{practitionerId:staff.user.id,expectedSequence:1,requestKey:randomUUID()});assert.equal(c.status,201);return c.json.data.consultation;};
 const version=async(id:string)=>(await call('/consultations/'+id)).json.data.consultation.version;
 const approve=async(id:string)=>{for(const kind of ['footprint','ai'])await owner.unsafe(`insert into public.${kind}_synthetic_approvals(organization_id,consultation_id,version,scenario) values($1,$2,$3,'SUCCESS') on conflict(consultation_id,version) do nothing`,[org,id,await version(id)]);};
 const prepare=async(upload=true)=>{const c=await consultation(),base='/consultations/'+c.id;
  const link=await call(base+'/questionnaire-links','POST',{expectedOpenLinkId:null});assert.equal(link.status,201);
  assert.equal((await call('/public/questionnaire/submit','POST',{token:link.json.data.token,submissionKey:randomUUID(),definitionVersion:currentQuestionnaire.version,answers:syntheticAnswers('M06A',['NAIL','PAIN_INSOLE']),mediaIds:[]},'')).status,201);
  const work=(await call(base+'/work')).json.data;
  assert.equal((await call(base+'/visit','PUT',{version:work.consultation.version,completionState:'DRAFT',confirmedTypes:['NAIL','PAIN_INSOLE'],fields:{V04:0},additionalAnswers:{},confirmations:{}},staff.cookie)).status,200);
  let mediaId:string|undefined;
  if(upload){const r=await call(base+'/media/upload-request','POST',{requestKey:randomUUID(),mediaType:'FOOTPRINT',laterality:'LEFT',toeNumber:null,mimeType:'image/png',sizeBytes:png.length,checksum:sha(png),replaceAssetId:null},staff.cookie);assert.equal(r.status,200);mediaId=r.json.data.asset.id;
   assert.equal((await call(base+'/media/transfer','POST',{mediaId,base64:png.toString('base64')},staff.cookie)).status,200);
   assert.equal((await call(base+'/media/complete','POST',{mediaId},staff.cookie)).status,200);
   assert.equal((await call('/media/'+mediaId+'/assessment','PATCH',{version:0,quality:'USABLE',reason:null},staff.cookie)).status,200);
  }
  await approve(c.id);return {...c,mediaId};
 };
 return {s,owner,org,origin,staff,admin:{loginId,password},adminCookie,call,request,login,prepare,consultation,version,approve,png,path,
  close:async()=>{await owner.end({timeout:2});await cleanup(s,path);}};
 }catch(e){await owner.end({timeout:2});await cleanup(s,path);throw e;}
}
