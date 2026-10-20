import assert from 'node:assert/strict';
import {request} from 'node:http';
import {randomUUID} from 'node:crypto';
import {HeadObjectCommand} from '@aws-sdk/client-s3';
import type {createMediaFixture} from './media-fixture.ts';
type Check=(name:string,work:()=>Promise<void>)=>Promise<void>;
export async function ingressScenarios(x:Awaited<ReturnType<typeof createMediaFixture>>,practitioner:string,check:Check){
 const c=await x.consultation(practitioner),base='/consultations/'+c.id+'/media';
 const r=await x.call(base+'/upload-request','POST',{requestKey:randomUUID(),mediaType:'FOOT_PHOTO',laterality:'LEFT',mimeType:'image/png',sizeBytes:x.png.length,checksum:x.checksum});assert.equal(r.status,200);const id=r.json.data.asset.id;await x.track();
 const headers={origin:x.server.url,cookie:x.adminCookie,'content-type':'application/json'};
 await check('actual chunked wire size rejects over 14MiB without trusting Content-Length',async()=>{
  const status=await new Promise<number>((resolve,reject)=>{
   const req=request(x.server.url+'/api/v1'+base+'/transfer',{method:'POST',headers},res=>{res.resume();resolve(res.statusCode!);});req.on('error',reject);
   let n=0;const chunk=Buffer.alloc(1024*1024,32);const write=()=>{while(n<15){n++;if(!req.write(chunk)){req.once('drain',write);return;}}req.end();};write();
  });assert.equal(status,400);
  const [m]=await x.f.owner`select state,quarantine_path from public.media_assets where id=${id}`;assert.equal(m!.state,'PENDING');
  await assert.rejects(x.s3.bootstrap.send(new HeadObjectCommand({Bucket:x.s3.config.quarantineBucket,Key:m!.quarantine_path})),(e:unknown)=>(e as {$metadata?:{httpStatusCode:number}}).$metadata?.httpStatusCode===404);
 });
 await check('two pending bodies bound ingress; disconnect releases slots and safe same reservation succeeds',async()=>{
  const heldStatus:number[]=[];
  const held=[0,1].map(()=>{const req=request(x.server.url+'/api/v1'+base+'/transfer',{method:'POST',headers,agent:false},r=>{heldStatus.push(r.statusCode!);r.resume();});req.on('error',()=>{});req.write('{');req.flushHeaders();return req;});
  try{
   await new Promise(r=>setTimeout(r,300));assert.equal(heldStatus.length,0);const third=await x.call(base+'/transfer','POST',{mediaId:id,base64:x.png.toString('base64')});assert.equal(third.status,503);
  }finally{held.forEach(r=>r.destroy());}
  await new Promise(r=>setTimeout(r,200));assert.equal((await x.call(base+'/transfer','POST',{mediaId:id,base64:x.png.toString('base64')})).status,200);
  assert.equal((await x.call(base+'/complete','POST',{mediaId:id})).status,200);
 });
 await check('forged length and stalled body time out without retaining ingress capacity',async()=>{
  const started=Date.now();const status=await new Promise<number>((resolve,reject)=>{
   const req=request(x.server.url+'/api/v1'+base+'/transfer',{method:'POST',headers:{...headers,'content-length':'100'}},res=>{res.resume();res.on('end',()=>{resolve(res.statusCode!);req.destroy();});});req.on('error',reject);req.write('{');
  });assert.equal(status,400);assert.ok(Date.now()-started<25000);
  assert.equal((await x.call(base)).status,200);
 });
}
