/* eslint-disable @typescript-eslint/no-explicit-any -- CDP local validation transport, never runtime imported. */
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {spawn} from 'node:child_process';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {PutBucketCorsCommand,DeleteBucketCorsCommand,GetBucketCorsCommand,GetObjectCommand,type GetBucketCorsCommandOutput} from '@aws-sdk/client-s3';
import {getSignedUrl} from '@aws-sdk/s3-request-presigner';
import {createFixture,png} from './fixture.ts';
import {buckets,dir,safeFailure} from './target.ts';
const pause=(ms:number)=>new Promise(r=>setTimeout(r,ms));
async function connect(url:string){const ws=new WebSocket(url);let id=0;const pending=new Map<number,{resolve:(v:any)=>void;reject:(e:Error)=>void}>();await new Promise<void>((r,j)=>{ws.onopen=()=>r();ws.onerror=()=>j(Error('LOCAL_S3_CDP'));});ws.onmessage=e=>{const v=JSON.parse(String(e.data)),p=pending.get(v.id);if(p){pending.delete(v.id);if(v.error)p.reject(Error('LOCAL_S3_CDP'));else p.resolve(v.result);}};return {send(method:string,params:Record<string,unknown>={},sessionId?:string):Promise<any>{return new Promise((resolve,reject)=>{const n=++id;pending.set(n,{resolve,reject});ws.send(JSON.stringify({id:n,method,params,sessionId}));});},close(){ws.close();}};}
const html='<!doctype html><html lang="ko"><meta charset="utf-8"><title>M04A 합성 저장소 검증</title><style>body{font:20px sans-serif;margin:50px}li{margin:12px;color:#234}img{image-rendering:pixelated;width:80px}</style><h1>M04A 합성 S3 검증</h1><p>직원 업무 화면이 아닌 격리된 로컬 검증입니다.</p><ul id="results"></ul><script>window.report=s=>{const li=document.createElement("li");li.textContent=s;document.querySelector("ul").append(li)};</script></html>';
async function harness(){const server=createServer((_,res)=>res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}).end(html));await new Promise<void>((r,j)=>{server.once('error',j);server.listen(0,'127.0.0.1',r);});return {origin:'http://127.0.0.1:'+(server.address() as {port:number}).port,async close(){server.closeAllConnections();await new Promise<void>(r=>server.close(()=>r()));}};}
let stage='browser setup';
try{
 const f=await createFixture();let local:Awaited<ReturnType<typeof harness>>|undefined,other:Awaited<ReturnType<typeof harness>>|undefined,profile:string|undefined;
 const old=new Map<string,GetBucketCorsCommandOutput>(),corsManaged=new Set<string>();
 let chrome:ReturnType<typeof spawn>|undefined,exited:Promise<unknown>|undefined,cdp:Awaited<ReturnType<typeof connect>>|undefined;
 try{
  local=await harness();other=await harness();profile=await mkdtemp(join(tmpdir(),'outfoot-m04a-chrome-'));
  for(const bucket of [buckets.quarantine,buckets.final]){
   try{old.set(bucket,await f.bootstrap.send(new GetBucketCorsCommand({Bucket:bucket})));}catch(e){if((e as {name?:string}).name!=='NoSuchCORSConfiguration')throw e;}
   corsManaged.add(bucket);await f.bootstrap.send(new PutBucketCorsCommand({Bucket:bucket,CORSConfiguration:{CORSRules:[{AllowedOrigins:[local.origin],AllowedMethods:['PUT','GET'],AllowedHeaders:['if-none-match','content-type'],ExposeHeaders:['etag'],MaxAgeSeconds:0}]}}));
  }
  chrome=spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless=new','--no-first-run','--no-default-browser-check','--disable-sync','--disable-background-networking','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore'});exited=new Promise(r=>chrome!.once('exit',r));
  let info:string[]=[];for(let i=0;i<200;i++){try{info=(await readFile(join(profile,'DevToolsActivePort'),'utf8')).trim().split('\n');break;}catch{await pause(30);}}
  assert.ok(info[0]);cdp=await connect('ws://127.0.0.1:'+info[0]+info[1]);console.log((await cdp.send('Browser.getVersion')).product);
  const page=async(origin:string)=>{const t=await cdp!.send('Target.createTarget',{url:origin});const s=await cdp!.send('Target.attachToTarget',{targetId:t.targetId,flatten:true});await cdp!.send('Page.enable',{},s.sessionId);return s.sessionId as string;};
  const evaluate=async(s:string,expression:string)=>{const v=await cdp!.send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true},s);if(v.exceptionDetails)throw Error('LOCAL_S3_PAGE');return v.result.value;};
  const tab=await page(local.origin),foreign=await page(other.origin);await cdp.send('Emulation.setDeviceMetricsOverride',{width:1100,height:1000,deviceScaleFactor:1,mobile:false},tab);for(let i=0;i<100;i++){if(await evaluate(tab,'!!window.report'))break;await pause(30);}
  const report=async(s:string)=>{console.log('PASS Chrome '+s);await evaluate(tab,'report('+JSON.stringify(s)+')');};
  const p=await f.pair(),grant=await f.adapter.createUploadUrl(p.quarantine);
  stage='allowed browser PUT/preflight';
  assert.equal(await evaluate(tab,`fetch(${JSON.stringify(grant.url)},{method:'PUT',headers:${JSON.stringify(grant.headers)},body:Uint8Array.from(atob(${JSON.stringify(png.toString('base64'))}),x=>x.charCodeAt(0))}).then(r=>r.status)`),200);await report('허용 출처 업로드 · 조건부 헤더 CORS');
  await f.adapter.inspectAndPromote(p);const read=await f.adapter.createReadUrl(p.object,60);
  stage='signed browser GET and render';
  const dimensions=await evaluate(tab,`fetch(${JSON.stringify(read.url)}).then(r=>r.blob()).then(b=>new Promise((resolve,reject)=>{const i=new Image();i.onload=()=>{document.body.append(i);resolve([i.naturalWidth,i.naturalHeight]);URL.revokeObjectURL(i.src)};i.onerror=reject;i.src=URL.createObjectURL(b)}))`);assert.deepEqual(dimensions,[2,3]);await report('서명 다운로드 · 합성 PNG 렌더링');
  stage='foreign origin';assert.equal(await evaluate(foreign,`fetch(${JSON.stringify(read.url)}).then(()=>false,()=>true)`),true);await report('다른 출처 읽기 차단');
  const n=await f.pair(),g=await f.adapter.createUploadUrl(n.quarantine);
  stage='foreign PUT preflight';assert.equal(await evaluate(foreign,`fetch(${JSON.stringify(g.url)},{method:'PUT',headers:${JSON.stringify(g.headers)},body:'synthetic'}).then(()=>false,()=>true)`),true);await report('다른 출처 업로드 preflight 차단');
  stage='forbidden header';assert.equal(await evaluate(tab,`fetch(${JSON.stringify(g.url)},{method:'PUT',headers:{'if-none-match':'*','x-forbidden':'synthetic'},body:'synthetic'}).then(()=>false,()=>true)`),true);await report('허용하지 않은 헤더 차단');
  stage='expired browser GET';const expired=await getSignedUrl(f.app,new GetObjectCommand({Bucket:p.object.bucket,Key:p.object.objectPath}),{expiresIn:1,signingDate:new Date(Date.now()-120000)});assert.equal(await evaluate(tab,`fetch(${JSON.stringify(expired)}).then(r=>r.status>=400,()=>true)`),true);await report('만료 서명 오류 처리');
  stage='browser cancellation';assert.equal(await evaluate(tab,`(()=>{const c=new AbortController();c.abort();return fetch(${JSON.stringify(g.url)},{method:'PUT',headers:${JSON.stringify(g.headers)},body:'synthetic',signal:c.signal}).then(()=>false,e=>e.name==='AbortError')})()`),true);await report('브라우저 취소 · 완료로 처리하지 않음');
  stage='no credential leakage';const exposed=await evaluate(tab,'document.documentElement.outerHTML+JSON.stringify({...localStorage})+JSON.stringify({...sessionStorage})');assert.ok(!exposed.includes(f.config.credentials.secretAccessKey));assert.ok(!exposed.includes(f.config.credentials.accessKeyId));await report('DOM·영구 저장소에 서버 자격증명 없음');
  const shot=await cdp.send('Page.captureScreenshot',{format:'png'},tab);await writeFile(join(dir,'browser.png'),Buffer.from(shot.data,'base64'),{mode:0o600});
  console.log('M04A actual Chrome 8 scenarios');
 }finally{
  cdp?.close();if(chrome){chrome.kill('SIGTERM');const force=setTimeout(()=>chrome?.kill('SIGKILL'),3000);await exited;clearTimeout(force);}
  await local?.close();await other?.close();if(profile)await rm(profile,{recursive:true,force:true});
  try{for(const bucket of corsManaged){const previous=old.get(bucket);if(previous?.CORSRules)await f.bootstrap.send(new PutBucketCorsCommand({Bucket:bucket,CORSConfiguration:{CORSRules:previous.CORSRules}}));else await f.bootstrap.send(new DeleteBucketCorsCommand({Bucket:bucket}));}}finally{await f.close();}
  console.log('PASS Chrome/CORS/owned fixtures cleaned');
 }
}catch(e){console.error('FAIL '+stage+' '+safeFailure(e));process.exitCode=1;}
