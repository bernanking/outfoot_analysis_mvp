/* eslint-disable @typescript-eslint/no-explicit-any -- isolated CDP test harness. */
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {createServer} from 'node:net';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createWorkerFixture,stopChild,until,sleep as pause} from './worker-fixture.ts';
import {root} from './mapping.ts';
async function cdpConnect(url:string){
 const socket=new WebSocket(url),pending=new Map<number,{resolve:(v:any)=>void;reject:(e:Error)=>void}>(),listeners=new Set<(v:any)=>void>();let seq=0;
 await new Promise<void>((resolve,reject)=>{socket.onopen=()=>resolve();socket.onerror=()=>reject(Error('CHROME_CONNECT'));});
 socket.onmessage=e=>{const v=JSON.parse(String(e.data)),p=pending.get(v.id);if(p){pending.delete(v.id);if(v.error)p.reject(Error('CHROME_PROTOCOL'));else p.resolve(v.result);}else for(const f of listeners)f(v);};
 return {on(fn:(v:any)=>void){listeners.add(fn);return()=>listeners.delete(fn);},send(method:string,params:Record<string,unknown>={},sessionId?:string):Promise<any>{const id=++seq;return new Promise((resolve,reject)=>{pending.set(id,{resolve,reject});socket.send(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})}));});},close(){socket.close();}};
}
let stage='setup',count=0;
try{
 const x=await createWorkerFixture(),dir=await mkdtemp(join(tmpdir(),'outfoot-m05-browser-'));
 let chrome:ReturnType<typeof spawn>|undefined,production:ReturnType<typeof spawn>|undefined,cdp:Awaited<ReturnType<typeof cdpConnect>>|undefined;
 try{
  const c=await x.prepare(),next=await x.prepare(),failed=await x.prepare();
  await x.approve(failed.id,'footprint','OUTCOME_UNKNOWN');await x.approve(failed.id,'ai','REFUSED');
  const portServer=createServer();await new Promise<void>(r=>portServer.listen(0,'127.0.0.1',r));const port=(portServer.address() as {port:number}).port;await new Promise<void>(r=>portServer.close(()=>r()));const origin='http://127.0.0.1:'+port;
  const auth=JSON.parse(await readFile(x.env.OUTFOOT_AUTH_CONFIG!,'utf8'));auth.origin=origin;const authFile=join(dir,'auth.json');await writeFile(authFile,JSON.stringify(auth),{mode:0o600});
  let output='';production=spawn(process.execPath,[join(root,'apps/api/dist/index.js')],{env:{...x.env,ALLOWED_ORIGINS:origin,OUTFOOT_AUTH_CONFIG:authFile,OUTFOOT_WEB_ROOT:join(root,'apps/web/dist/node'),PORT:String(port)},stdio:['ignore','pipe','pipe']});
  production.stdout!.on('data',d=>output+=d);production.stderr!.on('data',()=>undefined);
  await until(async()=>output,s=>s.includes('"event":"listening"'));
  const worker=x.spawnWorker();
  const profile=join(dir,'chrome');chrome=spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless=new','--no-first-run','--no-default-browser-check','--disable-sync','--disable-background-networking','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore'});
  let info:string[]=[];for(let i=0;i<150;i++){try{info=(await readFile(join(profile,'DevToolsActivePort'),'utf8')).trim().split('\n');break;}catch{await pause(30);}}assert.ok(info[0]);cdp=await cdpConnect('ws://127.0.0.1:'+info[0]+info[1]);console.log((await cdp.send('Browser.getVersion')).product);
  const target=await cdp.send('Target.createTarget',{url:origin+'/login'}),session=(await cdp.send('Target.attachToTarget',{targetId:target.targetId,flatten:true})).sessionId;
  await cdp.send('Page.enable',{},session);await cdp.send('Network.enable',{},session);
  await cdp.send('Emulation.setDeviceMetricsOverride',{width:1280,height:900,deviceScaleFactor:1,mobile:false},session);
  const evaluate=async(expr:string)=>{const r=await cdp!.send('Runtime.evaluate',{expression:expr,awaitPromise:true,returnByValue:true},session);if(r.exceptionDetails)throw Error('BROWSER_EVAL');return r.result.value;};
  const wait=async(expr:string)=>{await until(()=>evaluate(expr),Boolean,25000);};
  const click=async(scope:string,text:string)=>{await wait(`!![...document.querySelectorAll('${scope} button')].find(b=>b.textContent.trim()===${JSON.stringify(text)}&&!b.disabled)`);await evaluate(`[...document.querySelectorAll('${scope} button')].find(b=>b.textContent.trim()===${JSON.stringify(text)}&&!b.disabled).click()`);};
  const navigate=async(id:string)=>{await cdp!.send('Page.navigate',{url:origin+'/consultations/'+id+'/analysis'},session);await wait(`location.pathname===${JSON.stringify('/consultations/'+id+'/analysis')}&&!!document.querySelector('.footprint-jobs')`);};
  const check=async(name:string,fn:()=>Promise<void>)=>{stage=name;await fn();count++;console.log('PASS Chrome '+name);};
  await check('actual Node login and approved synthetic analysis panels',async()=>{
   await wait(`!!document.querySelector('#login-id')`);await evaluate(`for(const [id,value] of ${JSON.stringify([['login-id',x.staff.user.loginId],['password',x.staff.temporaryPassword]])}){const e=document.getElementById(id);e.value=value;e.dispatchEvent(new Event('input',{bubbles:true}));}`);await click('body','로그인');await wait(`!location.pathname.includes('login')`);await navigate(c.id);await wait(`document.querySelector('.footprint-jobs').textContent.includes('합성 검증 승인')`);
  });
  await check('footprint duplicate click creates one job and independent Worker renders mock result',async()=>{
   await click('.footprint-jobs','분석 요청');await evaluate(`document.querySelector('.footprint-jobs .primary-button')?.click()`);
   await wait(`!!document.querySelector('.footprint-analysis-status dl')`);
   const rows=await x.f.owner`select result from public.footprint_jobs where consultation_id=${c.id}`;assert.equal(rows.length,1);assert.equal(rows[0]!.result.status,'SUCCEEDED');assert.equal(rows[0]!.result.provenance.kind,'MOCK');
  });
  await check('AI Worker renders SUMMARY_ONLY review draft and evidence',async()=>{
   await click('.ai-jobs','작업 새로고침');await click('.ai-jobs','분석 요청');await wait(`document.querySelector('.ai-jobs').textContent.includes('CURRENT')`);
   assert.ok((await evaluate(`document.querySelector('.ai-jobs').textContent`)).includes('시술자 검토 전 초안'));
   const state=(await x.call('/consultations/'+c.id+'/final-reports','GET',undefined,x.staff.cookie)).json.data;
   const source=(await x.call('/consultations/'+c.id+'/ai-jobs')).json.data.jobs[0].id;
   assert.equal((await x.call('/consultations/'+c.id+'/final-report-draft','PUT',{version:state.version,draftVersion:0,baseRevisionId:null,idempotencyKey:randomUUID(),content:{decision:'NEEDS_MORE_INFO',internalConclusion:'M05 synthetic internal',customer:{summary:'합성 검토 내용',direction:'',precautions:'합성 안내',followUpDate:null,followUpReason:'합성 미정 사유'},closureReason:'',revisionReason:'',sourceRunId:source}},x.staff.cookie)).status,200);
   const layout=await cdp!.send('Page.getLayoutMetrics',{},session);
   const image=await cdp!.send('Page.captureScreenshot',{format:'png',captureBeyondViewport:true,clip:{x:0,y:0,width:layout.cssContentSize.width,height:layout.cssContentSize.height,scale:1}},session);await writeFile('/private/tmp/outfoot-m05-browser.png',Buffer.from(image.data,'base64'));
  });
  await check('real quality change makes both prior results stale',async()=>{
   assert.equal((await x.call('/media/'+c.mediaId+'/assessment','PATCH',{version:1,quality:'NEEDS_REVIEW',reason:null},x.staff.cookie)).status,200);
   for(const scope of ['.footprint-jobs','.ai-jobs']){await click(scope,'작업 새로고침');await wait(`document.querySelector('${scope}').textContent.includes('오래된 입력')`);}
  });
  await check('stale AI basis disables actual final confirmation screen',async()=>{
   await cdp!.send('Page.navigate',{url:origin+'/consultations/'+c.id+'/result'},session);
   await wait(`document.querySelector('.final-reports')?.textContent.includes('입력 또는 분석 근거가 바뀌었습니다')`);
   assert.equal(await evaluate(`document.querySelector('[data-test=finalize]').disabled`),true);await navigate(c.id);
  });
  await check('query failure is not shown as fresh results',async()=>{
   const off=cdp!.on(e=>{if(e.method==='Fetch.requestPaused')void cdp!.send('Fetch.failRequest',{requestId:e.params.requestId,errorReason:'Failed'},session);});
   await cdp!.send('Fetch.enable',{patterns:[{urlPattern:origin+'/api/v1/consultations/'+c.id+'/ai-jobs',requestStage:'Request'}]},session);
   try{await click('.ai-jobs','작업 새로고침');await wait(`document.querySelector('.ai-jobs').textContent.includes('최신 상태 확인 실패')`);}finally{await cdp!.send('Fetch.disable',{},session);off();}
  });
  await check('unknown footprint and refused AI remain explicit failures with manual retry',async()=>{
   await navigate(failed.id);await click('.footprint-jobs','분석 요청');await click('.ai-jobs','분석 요청');
   await wait(`document.querySelector('.footprint-jobs').textContent.includes('실행 결과 확인 필요')&&document.querySelector('.ai-jobs').textContent.includes('SAFETY_REFUSAL')`);
   for(const [scope,kind] of [['.footprint-jobs','footprint'],['.ai-jobs','ai']] as const){
    await x.approve(failed.id,kind,'SUCCESS');await click(scope,'작업 새로고침');await click(scope,'수동 재시도');
    await evaluate(`document.querySelector('${scope} input[type=checkbox]').click()`);await click(scope,'확인하고 새 작업 요청');
    await wait(kind==='ai'?`document.querySelector('${scope}').textContent.includes('CURRENT')`:`!!document.querySelector('.footprint-analysis-status dl')`);
   }
  });
  await check('lost create response recovers existing request rather than duplicates',async()=>{
   await navigate(next.id);let interrupted=false;const off=cdp!.on(e=>{if(e.method==='Fetch.requestPaused'){if(e.params.request.method==='POST'){interrupted=true;void cdp!.send('Fetch.failRequest',{requestId:e.params.requestId,errorReason:'Failed'},session);}else void cdp!.send('Fetch.continueRequest',{requestId:e.params.requestId},session);}});
   await cdp!.send('Fetch.enable',{patterns:[{urlPattern:origin+'/api/v1/consultations/'+next.id+'/footprint-jobs',requestStage:'Response'}]},session);
   try{await click('.footprint-jobs','분석 요청');await until(async()=>interrupted,Boolean);await wait(`document.querySelector('.footprint-jobs').textContent.includes('최신 상태 확인 실패')`);assert.ok(interrupted);}finally{await cdp!.send('Fetch.disable',{},session);off();}
   await click('.footprint-jobs','작업 새로고침');await wait(`!document.querySelector('.footprint-jobs').textContent.includes('요청 접수 여부 확인 필요')`);
   const [r]=await x.f.owner`select count(*)::int n from public.footprint_jobs where consultation_id=${next.id}`;assert.equal(r!.n,1);
  });
  await check('late query cannot mix consultations and logout clears analysis',async()=>{
   let held:string|undefined;const off=cdp!.on(e=>{if(e.method==='Fetch.requestPaused')held=e.params.requestId;});
   await cdp!.send('Fetch.enable',{patterns:[{urlPattern:origin+'/api/v1/consultations/'+next.id+'/footprint-jobs',requestStage:'Response'}]},session);
   try{await click('.footprint-jobs','작업 새로고침');await until(async()=>held,Boolean);await navigate(c.id);
    try{await cdp!.send('Fetch.continueRequest',{requestId:held},session);}catch{/* navigation cancels old loader */}
    await wait(`document.querySelector('.footprint-jobs').textContent.includes('오래된 입력')`);
   }finally{await cdp!.send('Fetch.disable',{},session);off();}
   await click('body','로그아웃');await wait(`location.pathname.includes('login')`);assert.equal(await evaluate(`document.querySelectorAll('.footprint-jobs,.ai-jobs').length`),0);
  });
  await stopChild(worker.child);console.log('M05 Chrome scenarios: '+count);
 }finally{cdp?.close();if(chrome)await stopChild(chrome);if(production)await stopChild(production);await x.close();await rm(dir,{recursive:true,force:true});console.log('CLEANUP M05 browser fixture');}
}catch(e){const a=e as {actual?:unknown;expected?:unknown};if(typeof a.actual==='number'&&typeof a.expected==='number')console.error('ASSERT_NUMERIC '+a.actual+'/'+a.expected);console.error('M05_BROWSER_FAILED '+stage+' '+(e instanceof Error&&/^[A-Z_]+$/.test(e.message)?e.message:'assertion'));process.exitCode=1;}
