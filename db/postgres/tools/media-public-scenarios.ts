import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import type {createMediaFixture} from './media-fixture.ts';
import {currentQuestionnaire} from '../../../packages/questionnaire-definitions/src/index.ts';
import {syntheticAnswers} from '../../../scripts/check-questionnaires.mjs';
type Check=(name:string,work:()=>Promise<void>)=>Promise<void>;
export async function publicMediaScenarios(x:Awaited<ReturnType<typeof createMediaFixture>>,practitioner:string,check:Check){
 const c=await x.consultation(practitioner),c2=await x.consultation(practitioner);
 const issue=async(id:string)=>{const r=await x.call('/consultations/'+id+'/questionnaire-links','POST',{expectedOpenLinkId:null});assert.equal(r.status,201);return r.json.data;};
 const link=await issue(c.id),other=await issue(c2.id),b={token:link.token,requestKey:randomUUID(),mediaType:'FOOT_PHOTO',laterality:'LEFT',toeNumber:null,mimeType:'image/png',sizeBytes:x.png.length,checksum:x.checksum,replaceAssetId:null};
 const call=(action:string,body:unknown)=>x.call('/public/questionnaire/media/'+action,'POST',body,'');let mediaId='';
 await check('public link owns only its allowed photo through reservation transfer READY read',async()=>{
  const r=await call('upload-request',b);assert.equal(r.status,200);mediaId=r.json.data.asset.id;await x.track();
  assert.equal((await call('transfer',{token:link.token,mediaId,base64:x.png.toString('base64')})).status,200);
  assert.equal((await call('complete',{token:link.token,mediaId})).status,200);
  const d=await call('download',{token:link.token,mediaId});assert.equal(d.status,200);assert.deepEqual(Buffer.from(await (await fetch(d.json.data.url)).arrayBuffer()),x.png);
 });
 await check('other link staff footprint and unsubmitted staff view cannot expand public scope',async()=>{
  assert.equal((await call('download',{token:other.token,mediaId})).status,404);
  assert.equal((await call('upload-request',{...b,requestKey:randomUUID(),mediaType:'FOOTPRINT'})).status,403);
  assert.equal((await x.call('/media/'+mediaId+'/download')).status,404);
  assert.equal((await call('list',{token:'invalid'})).status,404);
 });
 await check('actual public submission binds ready photo atomically and closes link mutations',async()=>{
  const r=await x.call('/public/questionnaire/submit','POST',{token:link.token,submissionKey:randomUUID(),definitionVersion:currentQuestionnaire.version,answers:syntheticAnswers('M04B',['NAIL','PAIN_INSOLE']),mediaIds:[mediaId]},'');assert.equal(r.status,201);
  for(const action of ['list','download','complete'])assert.equal((await call(action,{token:link.token,...(action==='list'?{}:{mediaId})})).status,409);
  assert.equal((await x.call('/media/'+mediaId+'/download')).status,200);
  assert.equal((await x.call('/media/'+mediaId,'DELETE',{version:2})).status,403);
 });
 await check('revoked link cannot transfer pending bytes or mint read authority',async()=>{
  const r=await call('upload-request',{...b,token:other.token,requestKey:randomUUID()});assert.equal(r.status,200);await x.track();
  const revoked=await x.call('/consultations/'+c2.id+'/questionnaire-links/'+other.consultation.questionnaireLink.id+'/revoke','POST',{});assert.equal(revoked.status,200);
  assert.equal((await call('transfer',{token:other.token,mediaId:r.json.data.asset.id,base64:x.png.toString('base64')})).status,409);
 });
 return {consultation:c,mediaId};
}
