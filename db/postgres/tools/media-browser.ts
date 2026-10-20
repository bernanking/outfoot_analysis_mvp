/* eslint-disable @typescript-eslint/no-explicit-any -- CDP verification only, no production import. */
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {request as httpRequest} from 'node:http';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {GetBucketCorsCommand,PutBucketCorsCommand,DeleteBucketCorsCommand,type GetBucketCorsCommandOutput} from '@aws-sdk/client-s3';
import {createMediaFixture} from './media-fixture.ts';
import {root} from './mapping.ts';
const pause=(ms:number)=>new Promise(r=>setTimeout(r,ms));
async function cdpConnect(url:string){
 const socket=new WebSocket(url),pending=new Map<number,{resolve:(v:any)=>void;reject:(e:Error)=>void}>(),listeners=new Set<(v:any)=>void>();let seq=0;
 await new Promise<void>((resolve,reject)=>{socket.onopen=()=>resolve();socket.onerror=()=>reject(Error('CHROME_CONNECT'));});
 socket.onmessage=e=>{const v=JSON.parse(String(e.data)),p=pending.get(v.id);if(p){pending.delete(v.id);if(v.error)p.reject(Error('CHROME_PROTOCOL'));else p.resolve(v.result);}else for(const f of listeners)f(v);};
 return {on(fn:(v:any)=>void){listeners.add(fn);return()=>listeners.delete(fn);},send(method:string,params:Record<string,unknown>={},sessionId?:string):Promise<any>{const id=++seq;return new Promise((resolve,reject)=>{pending.set(id,{resolve,reject});socket.send(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})}));});},close(){socket.close();}};
}
let stage='setup',count=0;
try{
 const x=await createMediaFixture(),dir=await mkdtemp(join(tmpdir(),'outfoot-m04b-browser-'));
 let chrome:ReturnType<typeof spawn>|undefined,production:ReturnType<typeof spawn>|undefined,cdp:Awaited<ReturnType<typeof cdpConnect>>|undefined;
 let chromeExit:Promise<unknown>|undefined,productionExit:Promise<unknown>|undefined,cors:GetBucketCorsCommandOutput|undefined,corsChanged=false;
 try{
  const staff=await x.staff(),c=await x.consultation(staff.user.id),next=await x.consultation(staff.user.id);
  const portServer=createServer();await new Promise<void>(r=>portServer.listen(0,'127.0.0.1',r));const port=(portServer.address() as {port:number}).port;await new Promise<void>(r=>portServer.close(()=>r()));const origin='http://127.0.0.1:'+port;
  const auth=JSON.parse(await readFile(x.env.OUTFOOT_AUTH_CONFIG!,'utf8'));auth.origin=origin;const authFile=join(dir,'auth.json');await writeFile(authFile,JSON.stringify(auth),{mode:0o600});
  let output='';production=spawn(process.execPath,[join(root,'apps/api/dist/index.js')],{env:{...x.env,ALLOWED_ORIGINS:origin,OUTFOOT_AUTH_CONFIG:authFile,OUTFOOT_WEB_ROOT:join(root,'apps/web/dist/node'),PORT:String(port)},stdio:['ignore','pipe','pipe']});
  production.stdout!.on('data',d=>output+=d);production.stderr!.on('data',d=>output+=d);productionExit=new Promise(r=>production!.once('exit',r));
  stage='production startup';for(let i=0;i<150&&!output.includes('"event":"listening"');i++){if(production.exitCode!==null)throw Error('PRODUCTION_START');await pause(30);}assert.ok(output.includes('"event":"listening"'));
  try{cors=await x.s3.bootstrap.send(new GetBucketCorsCommand({Bucket:x.s3.config.finalBucket}));}catch(e){if((e as {name?:string}).name!=='NoSuchCORSConfiguration')throw e;}
  await x.s3.bootstrap.send(new PutBucketCorsCommand({Bucket:x.s3.config.finalBucket,CORSConfiguration:{CORSRules:[{AllowedOrigins:[origin],AllowedMethods:['GET'],AllowedHeaders:['content-type'],MaxAgeSeconds:0}]}}));corsChanged=true;
  const image=join(dir,'synthetic.png'),bad=join(dir,'invalid.png'),large=join(dir,'oversize.png');await writeFile(image,x.png);await writeFile(bad,'not an image');await writeFile(large,Buffer.alloc(10*1024*1024+1));
  const profile=join(dir,'chrome');chrome=spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless=new','--no-first-run','--no-default-browser-check','--disable-sync','--disable-background-networking','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore'});chromeExit=new Promise(r=>chrome!.once('exit',r));
  let info:string[]=[];for(let i=0;i<150;i++){try{info=(await readFile(join(profile,'DevToolsActivePort'),'utf8')).trim().split('\n');break;}catch{await pause(30);}}assert.ok(info[0]);cdp=await cdpConnect('ws://127.0.0.1:'+info[0]+info[1]);console.log((await cdp.send('Browser.getVersion')).product);
  const target=await cdp.send('Target.createTarget',{url:origin+'/login'}),session=(await cdp.send('Target.attachToTarget',{targetId:target.targetId,flatten:true})).sessionId;
  await cdp.send('Page.enable',{},session);await cdp.send('Network.enable',{},session);await cdp.send('Emulation.setDeviceMetricsOverride',{width:1200,height:1000,deviceScaleFactor:1,mobile:false},session);
  cdp.on(e=>{if(e.method==='Page.javascriptDialogOpening')void cdp!.send('Page.handleJavaScriptDialog',{accept:true},session);});
  const evaluate=async(expr:string)=>{const r=await cdp!.send('Runtime.evaluate',{expression:expr,awaitPromise:true,returnByValue:true},session);if(r.exceptionDetails)throw Error('BROWSER_EVAL');return r.result.value;};
  const wait=async(expr:string)=>{for(let i=0;i<180;i++){if(await evaluate(expr))return;await pause(40);}throw Error('BROWSER_WAIT');};
  const click=async(text:string)=>{await wait(`!![...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(text)}&&!b.disabled)`);await evaluate(`[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(text)}&&!b.disabled).click()`);};
  const navigate=async(path:string)=>{await cdp!.send('Page.navigate',{url:origin+path},session);};
  const file=async(path=image)=>{await wait(`!!document.querySelector('input[type=file]:not(:disabled)')`);const doc=await cdp!.send('DOM.getDocument',{},session),node=await cdp!.send('DOM.querySelector',{nodeId:doc.root.nodeId,selector:'input[type=file]'},session);await cdp!.send('DOM.setFileInputFiles',{nodeId:node.nodeId,files:[path]},session);};
  const check=async(name:string,fn:()=>Promise<void>)=>{stage=name;await fn();count++;console.log('PASS Chrome '+name);};
  let storageRequests=0,credentialLeak=false;
  cdp.on(e=>{if(e.method==='Network.requestWillBeSent'&&e.params.request.url.startsWith(x.s3.config.endpoint)){storageRequests++;const h=Object.keys(e.params.request.headers).map(k=>k.toLowerCase());if(h.some(k=>['cookie','authorization','x-outfoot-session'].includes(k)))credentialLeak=true;}});
  await check('production Node login and same-origin real consultation media',async()=>{
   await wait(`!!document.querySelector('#login-id')`);await evaluate(`for(const [id,value] of ${JSON.stringify([['login-id',staff.user.loginId],['password',staff.temporaryPassword]])}){const e=document.getElementById(id);e.value=value;e.dispatchEvent(new Event('input',{bubbles:true}));}`);await click('로그인');await wait(`!location.pathname.includes('login')`);
   await navigate('/consultations/'+c.id+'/media');await wait(`!!document.querySelector('.media-panel input[type=file]:not(:disabled)')`);
  });
  await check('oversize file and selection cancellation never create a reservation',async()=>{
   await file(large);await click('파일 올리기');await wait(`document.body.textContent.includes('10MiB 이하여야 합니다')`);
   await file();await click('파일 선택 취소');assert.equal(await evaluate(`document.querySelector('input[type=file]').files.length`),0);
   const [r]=await x.f.owner`select count(*)::int n from public.media_assets where consultation_id=${c.id}`;assert.equal(r!.n,0);
  });
  await check('actual file selection duplicate click transfer completion and rendered card',async()=>{
   await file();await click('파일 올리기');await evaluate(`document.querySelector('.media-upload button')?.click()`);
   await wait(`document.querySelectorAll('.media-card').length===1 && document.querySelector('.media-card').textContent.includes('파일 등록 완료')`);
   const [r]=await x.f.owner`select count(*)::int n from public.media_assets where consultation_id=${c.id}`;assert.equal(r!.n,1);await x.track();
  });
  await check('actual CORS read renders image without employee credentials at S3',async()=>{
   await click('사진 보기');await wait(`document.querySelector('.media-viewer img')?.naturalWidth===2`);assert.ok(storageRequests>0);assert.equal(credentialLeak,false);
   const screenshot=await cdp!.send('Page.captureScreenshot',{format:'png'},session);await writeFile('/private/tmp/outfoot-m04b-browser.png',Buffer.from(screenshot.data,'base64'));
   await click('닫기');
  });
  await check('quality save replacement and logical removal through existing controls',async()=>{
   await evaluate(`const e=document.querySelector('.media-card select');e.value='USABLE';e.dispatchEvent(new Event('change',{bubbles:true}));`);await click('품질 확인 기록 저장');await wait(`document.querySelector('.media-card').textContent.includes('파일 등록 완료 · 사용 가능')`);
   await click('다른 파일로 교체');await file();await click('파일 올리기');await wait(`document.querySelectorAll('.media-card').length===1&&!document.querySelector('.media-upload').disabled`);await pause(300);await x.track();
   await click('파일 삭제');await wait(`document.querySelectorAll('.media-card').length===0`);
  });
  await check('invalid image is visibly rejected and does not become READY',async()=>{
   await file(bad);await click('파일 올리기');await wait(`document.body.textContent.includes('파일 처리 결과 확인 필요')`);
   const [r]=await x.f.owner`select count(*)::int n from public.media_assets where consultation_id=${c.id} and state='READY'`;assert.equal(r!.n,0);await x.track();
  });
  await check('consultation change clears prior pending file and image state',async()=>{
   await navigate('/consultations/'+next.id+'/media');await wait(`!!document.querySelector('.media-panel input[type=file]')`);assert.equal(await evaluate(`document.querySelectorAll('.media-card,.media-viewer img').length`),0);
  });
  const lost=await x.consultation(staff.user.id);
  await check('Chrome response loss after real completion is recovered without duplicate file or audit',async()=>{
   await navigate('/consultations/'+lost.id+'/media');await wait(`!!document.querySelector('.media-panel input[type=file]:not(:disabled)')`);
   let interrupted=false;
   const off=cdp!.on(e=>{if(e.method==='Fetch.requestPaused'){interrupted=true;void cdp!.send('Fetch.failRequest',{requestId:e.params.requestId,errorReason:'Failed'},session);}});
   await cdp!.send('Fetch.enable',{patterns:[{urlPattern:origin+'/api/v1/consultations/'+lost.id+'/media/complete',requestStage:'Response'}]},session);
   try{await file();await click('파일 올리기');await wait(`document.body.textContent.includes('파일 처리 결과 확인 필요')`);assert.equal(interrupted,true);}
   finally{await cdp!.send('Fetch.disable',{},session);off();}
   await click('같은 파일 요청 다시 확인');await wait(`document.querySelector('.media-card')?.textContent.includes('파일 등록 완료')`);
   const [r]=await x.f.owner`select count(*)::int n from public.audit_logs where entity_id in(select id from public.media_assets where consultation_id=${lost.id}) and action='MEDIA_COMPLETED'`;assert.equal(r!.n,1);await x.track();
  });
  await check('Chrome list failure is shown as an error instead of an empty current list',async()=>{
   const off=cdp!.on(e=>{if(e.method==='Fetch.requestPaused')void cdp!.send('Fetch.failRequest',{requestId:e.params.requestId,errorReason:'Failed'},session);});
   await cdp!.send('Fetch.enable',{patterns:[{urlPattern:origin+'/api/v1/consultations/'+lost.id+'/media',requestStage:'Request'}]},session);
   try{await click('파일 목록 다시 확인');await wait(`document.body.textContent.includes('파일 목록을 확인하지 못했습니다')`);}
   finally{await cdp!.send('Fetch.disable',{},session);off();}
   await click('파일 목록 다시 확인');await wait(`!document.body.textContent.includes('파일 목록을 확인하지 못했습니다')`);
  });
  await check('late image response cannot appear after consultation navigation',async()=>{
   let paused:string|undefined;const off=cdp!.on(e=>{if(e.method==='Fetch.requestPaused')paused=e.params.requestId;});
   await cdp!.send('Fetch.enable',{patterns:[{urlPattern:x.s3.config.endpoint+'/*',requestStage:'Response'}]},session);
   try{await click('사진 보기');for(let i=0;i<150&&!paused;i++)await pause(30);assert.ok(paused);
    await navigate('/consultations/'+next.id+'/media');await wait(`!!document.querySelector('.media-panel')`);
    try{await cdp!.send('Fetch.continueRequest',{requestId:paused},session);}catch{/* browser navigation may already cancel the old loader */}
    await pause(200);assert.equal(await evaluate(`document.querySelectorAll('.media-card,.media-viewer img').length`),0);
   }finally{await cdp!.send('Fetch.disable',{},session);off();}
  });
  await check('navigation cancels a paused transfer without leaking the previous file into the new consultation',async()=>{
   const cancelled=await x.consultation(staff.user.id);await navigate('/consultations/'+cancelled.id+'/media');await wait(`!!document.querySelector('.media-panel input[type=file]:not(:disabled)')`);
   let paused:string|undefined;const off=cdp!.on(e=>{if(e.method==='Fetch.requestPaused')paused=e.params.requestId;});
   await cdp!.send('Fetch.enable',{patterns:[{urlPattern:origin+'/api/v1/consultations/'+cancelled.id+'/media/transfer',requestStage:'Request'}]},session);
   try{await file();await click('파일 올리기');for(let i=0;i<150&&!paused;i++)await pause(30);assert.ok(paused);
    await navigate('/consultations/'+next.id+'/media');await wait(`!!document.querySelector('.media-panel')`);
    try{await cdp!.send('Fetch.failRequest',{requestId:paused,errorReason:'Aborted'},session);}catch{/* old loader may already be gone */}
    await pause(100);assert.equal(await evaluate(`document.querySelectorAll('.media-card,.media-viewer img').length`),0);
    const [r]=await x.f.owner`select count(*)::int n from public.media_assets where consultation_id=${cancelled.id} and state='READY'`;assert.equal(r!.n,0);await x.track();
   }finally{await cdp!.send('Fetch.disable',{},session);off();}
  });
  await check('expired synthetic reservation fails completion visibly and remains unconfirmed',async()=>{
   const expired=await x.consultation(staff.user.id);await navigate('/consultations/'+expired.id+'/media');await wait(`!!document.querySelector('.media-panel input[type=file]:not(:disabled)')`);
   let paused:string|undefined,expiredResponse=false;const off=cdp!.on(e=>{if(e.method==='Fetch.requestPaused')paused=e.params.requestId;if(e.method==='Network.responseReceived'&&e.params.response.url.endsWith('/'+expired.id+'/media/complete')&&e.params.response.status===409)expiredResponse=true;});
   await cdp!.send('Fetch.enable',{patterns:[{urlPattern:origin+'/api/v1/consultations/'+expired.id+'/media/complete',requestStage:'Request'}]},session);
   try{await file();await click('파일 올리기');for(let i=0;i<150&&!paused;i++)await pause(30);assert.ok(paused);
    // Synthetic elapsed-time injection only. Preserve immutable timestamp checks in production.
    await x.f.owner.begin(async tx=>{await tx`alter table public.media_assets disable trigger media_assets_check_write`;await tx`update public.media_assets set created_at=now()-interval '31 minutes',expires_at=now()-interval '1 minute' where organization_id=${x.f.org} and consultation_id=${expired.id} and state='PENDING'`;await tx`alter table public.media_assets enable trigger media_assets_check_write`;});
    await cdp!.send('Fetch.continueRequest',{requestId:paused},session);await wait(`document.body.textContent.includes('파일 처리 결과 확인 필요')`);assert.equal(expiredResponse,true);
    const [r]=await x.f.owner`select count(*)::int n from public.media_assets where consultation_id=${expired.id} and state='READY'`;assert.equal(r!.n,0);await x.track();
   }finally{await cdp!.send('Fetch.disable',{},session);off();}
  });
  const issued=(await x.call('/consultations/'+next.id+'/questionnaire-links','POST',{expectedOpenLinkId:null})).json.data;
  await check('public questionnaire photo flow uses body token and same-origin transfer',async()=>{
   await navigate('/q#'+issued.token);await click('다음');await wait(`!!document.querySelector('input[name=consultation-type][value=NAIL]')`);
   await evaluate(`document.querySelector('input[name=consultation-type][value=NAIL]').click()`);
   for(let i=0;i<20&&!await evaluate(`!!document.querySelector('.media-panel input[type=file]:not(:disabled)')`);i++){await click('다음');await pause(60);}
   await wait(`!!document.querySelector('.media-panel input[type=file]:not(:disabled)')`);assert.equal(await evaluate(`!!document.querySelector('option[value=FOOTPRINT]')`),false);
   await file();await click('파일 올리기');await wait(`document.querySelector('.media-card')?.textContent.includes('파일 등록 완료')`);await x.track();
   await click('사진 보기');await wait(`document.querySelector('.media-viewer img')?.naturalWidth===2`);await click('닫기');
  });
  await check('revoked public link displays error and clears its image access',async()=>{
   assert.equal((await x.call('/consultations/'+next.id+'/questionnaire-links/'+issued.consultation.questionnaireLink.id+'/revoke','POST',{})).status,200);
   await click('파일 목록 다시 확인');await wait(`document.body.textContent.includes('파일 목록을 확인하지 못했습니다')`);assert.equal(await evaluate(`document.querySelectorAll('.media-viewer img').length`),0);
  });
  await check('logout clears authenticated media and returns to login',async()=>{
   await navigate('/consultations/'+c.id+'/media');await wait(`!!document.querySelector('.media-panel')`);await click('로그아웃');await wait(`location.pathname==='/login'`);assert.equal(await evaluate(`document.querySelectorAll('.media-card,.media-viewer img').length`),0);
  });
  await check('current employee deactivation clears media on the next protected request',async()=>{
   const actor=await x.staff();await wait(`!!document.querySelector('#login-id')`);await evaluate(`for(const [id,value] of ${JSON.stringify([['login-id',actor.user.loginId],['password',actor.temporaryPassword]])}){const e=document.getElementById(id);e.value=value;e.dispatchEvent(new Event('input',{bubbles:true}));}`);await click('로그인');await wait(`!location.pathname.includes('login')`);
   await navigate('/consultations/'+lost.id+'/media');await wait(`!!document.querySelector('.media-card')`);await click('사진 보기');await wait(`document.querySelector('.media-viewer img')?.naturalWidth===2`);await click('닫기');
   assert.equal((await x.call('/admin/users/'+actor.user.id,'PATCH',{version:actor.user.version,status:'INACTIVE'},x.adminCookie,crypto.randomUUID())).status,200);
   await click('파일 목록 다시 확인');await wait(`location.pathname==='/login'`);assert.equal(await evaluate(`document.querySelectorAll('.media-card,.media-viewer img').length`),0);
  });
  assert.ok(!output.includes(staff.temporaryPassword));assert.equal(credentialLeak,false);
  console.log('M04B production Chrome scenarios: '+count);
  stage='production pending upload SIGTERM';
  const pending=httpRequest(origin+'/api/v1/consultations/'+lost.id+'/media/transfer',{method:'POST',headers:{origin,cookie:x.adminCookie,'content-type':'application/json'},agent:false},r=>r.resume());pending.on('error',()=>{});pending.write('{');
  await pause(150);const start=Date.now();production.kill('SIGTERM');assert.equal(await productionExit,0);pending.destroy();assert.ok(Date.now()-start<10000);await assert.rejects(fetch(origin+'/api/v1/health'));
  console.log('PASS production pending upload SIGTERM closes HTTP and Storage/Auth/DB resources');
  stage='production storage startup failure';
  const badStorage=JSON.parse(await readFile(x.env.OUTFOOT_STORAGE_CONFIG!,'utf8'));badStorage.verifierPassword='0'.repeat(64);const badFile=join(dir,'bad-storage.json');await writeFile(badFile,JSON.stringify(badStorage),{mode:0o600});
  const failed=spawn(process.execPath,[join(root,'apps/api/dist/index.js')],{env:{...x.env,OUTFOOT_STORAGE_CONFIG:badFile,PORT:'0'},stdio:['ignore','pipe','pipe']});let failedOutput='';failed.stdout.on('data',d=>failedOutput+=d);failed.stderr.on('data',d=>failedOutput+=d);
  const guard=setTimeout(()=>failed.kill('SIGTERM'),10000);try{assert.equal(await new Promise(r=>failed.once('exit',r)),1);}finally{clearTimeout(guard);}
  assert.ok(!failedOutput.includes(badStorage.credentials.secretAccessKey));assert.ok(!failedOutput.includes('"event":"listening"'));
  console.log('PASS production invalid Storage verifier fails closed and terminates');
  console.log('M04B production lifecycle scenarios: 2');
 }finally{
  cdp?.close();if(chrome&&chrome.exitCode===null){chrome.kill('SIGTERM');await chromeExit;}
  if(production&&production.exitCode===null){production.kill('SIGTERM');await productionExit;}
  if(corsChanged){if(cors&&'CORSRules' in cors)await x.s3.bootstrap.send(new PutBucketCorsCommand({Bucket:x.s3.config.finalBucket,CORSConfiguration:{CORSRules:cors.CORSRules as any}}));else await x.s3.bootstrap.send(new DeleteBucketCorsCommand({Bucket:x.s3.config.finalBucket}));}
  await x.close();await rm(dir,{recursive:true,force:true});console.log('CLEANUP own Chrome production fixture and restored CORS');
 }
}catch(e){console.error('M04B_BROWSER_FAILED '+stage+' '+(e instanceof Error&&/^[A-Z_]+$/.test(e.message)?e.message:'CHECK'));process.exitCode=1;}
