/* eslint-disable @typescript-eslint/no-explicit-any -- isolated CDP harness, never imported into production */
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {X509Certificate,createHash} from 'node:crypto';
import {fixture,until} from './fixture.ts';
import {dir,sleep} from './target.ts';
async function cdpConnect(url:string){const socket=new WebSocket(url),pending=new Map<number,{resolve:(v:any)=>void;reject:(e:Error)=>void}>(),listeners=new Set<(v:any)=>void>();let seq=0;
 await new Promise<void>((resolve,reject)=>{socket.onopen=()=>resolve();socket.onerror=()=>reject(Error('CHROME_CONNECT'));});
 socket.onmessage=e=>{const v=JSON.parse(String(e.data)),p=pending.get(v.id);if(p){pending.delete(v.id);if(v.error)p.reject(Error('CHROME_PROTOCOL'));else p.resolve(v.result);}else for(const f of listeners)f(v);};
 return{on(fn:(v:any)=>void){listeners.add(fn);return()=>listeners.delete(fn);},send(method:string,params:Record<string,unknown>={},sessionId?:string):Promise<any>{const id=++seq;return new Promise((resolve,reject)=>{pending.set(id,{resolve,reject});socket.send(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})}));});},close(){socket.close();}};
}
let stage='setup',count=0;
try{
 const x=await fixture(),temp=await mkdtemp(join(tmpdir(),'outfoot-m06a-browser-'));
 let chrome:ReturnType<typeof spawn>|undefined,cdp:Awaited<ReturnType<typeof cdpConnect>>|undefined;
 try{
  const c=await x.prepare(),empty=await x.prepare(false),origin=x.origin;
  const image=join(temp,'synthetic.png');await writeFile(image,x.png);
  const cert=new X509Certificate(await readFile(join(dir,'certs/s3.crt'))),spki=createHash('sha256').update(cert.publicKey.export({type:'spki',format:'der'})).digest('base64');
  // Exact owned test-leaf SPKI only; no global TLS bypass/system trust-store changes.
  const profile=join(temp,'profile');chrome=spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless=new','--no-first-run','--no-default-browser-check','--disable-sync','--disable-background-networking','--remote-debugging-port=0','--user-data-dir='+profile,'--ignore-certificate-errors-spki-list='+spki,'about:blank'],{stdio:'ignore'});
  let info:string[]=[];for(let i=0;i<150;i++){try{info=(await readFile(join(profile,'DevToolsActivePort'),'utf8')).trim().split('\n');break;}catch{await sleep(50);}}assert.ok(info[0]);cdp=await cdpConnect('ws://127.0.0.1:'+info[0]+info[1]);console.log((await cdp.send('Browser.getVersion')).product);
  const target=await cdp.send('Target.createTarget',{url:origin+'/login'}),session=(await cdp.send('Target.attachToTarget',{targetId:target.targetId,flatten:true})).sessionId;
  await cdp.send('Page.enable',{},session);await cdp.send('Network.enable',{},session);await cdp.send('Emulation.setDeviceMetricsOverride',{width:1280,height:900,deviceScaleFactor:1,mobile:false},session);
  const evaluate=async(expr:string)=>{const r=await cdp!.send('Runtime.evaluate',{expression:expr,awaitPromise:true,returnByValue:true},session);if(r.exceptionDetails)throw Error('BROWSER_EVAL');return r.result.value;};
  const wait=async(expr:string)=>until(()=>evaluate(expr),Boolean,30000);
  const click=async(scope:string,text:string)=>{await wait(`!![...document.querySelectorAll('${scope} button')].find(b=>b.textContent.trim()===${JSON.stringify(text)}&&!b.disabled)`);await evaluate(`[...document.querySelectorAll('${scope} button')].find(b=>b.textContent.trim()===${JSON.stringify(text)}&&!b.disabled).click()`);};
  const nav=async(path:string)=>{await cdp!.send('Page.navigate',{url:origin+path},session);};
  const check=async(name:string,fn:()=>Promise<void>)=>{stage=name;await fn();count++;console.log('PASS Chrome '+name);};
  let storageRequests=0,leak=false;cdp.on(e=>{if(e.method==='Network.requestWillBeSent'&&e.params.request.url.startsWith('https://127.0.0.1:'+x.s.ports.s3)){storageRequests++;if(Object.keys(e.params.request.headers).some(k=>['cookie','authorization','x-outfoot-session'].includes(k.toLowerCase())))leak=true;}});
  await check('container login and refresh session',async()=>{await wait(`!!document.querySelector('#login-id')`);await evaluate(`for(const [id,value] of ${JSON.stringify([['login-id',x.staff.user.loginId],['password',x.staff.temporaryPassword]])}){const e=document.getElementById(id);e.value=value;e.dispatchEvent(new Event('input',{bubbles:true}));}`);await click('body','로그인');await wait(`!location.pathname.includes('login')`);await cdp!.send('Page.reload',{},session);await wait(`!![...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='로그아웃')`);});
  await check('real UI upload and TLS signed image with CORS',async()=>{await nav('/consultations/'+empty.id+'/media');await wait(`!!document.querySelector('input[type=file]:not(:disabled)')`);const doc=await cdp!.send('DOM.getDocument',{},session),node=await cdp!.send('DOM.querySelector',{nodeId:doc.root.nodeId,selector:'input[type=file]'},session);await cdp!.send('DOM.setFileInputFiles',{nodeId:node.nodeId,files:[image]},session);await click('body','파일 올리기');await wait(`document.querySelector('.media-card')?.textContent.includes('파일 등록 완료')`);await click('body','사진 보기');await wait(`document.querySelector('.media-viewer img')?.naturalWidth===2`);assert.ok(storageRequests);assert.equal(leak,false);await click('body','닫기');});
  await check('container footprint polling renders MOCK result',async()=>{await nav('/consultations/'+c.id+'/analysis');await wait(`!!document.querySelector('.footprint-jobs')`);await click('.footprint-jobs','분석 요청');await wait(`!!document.querySelector('.footprint-analysis-status dl')`);});
  await check('AI polling renders SUMMARY_ONLY review draft',async()=>{await click('.ai-jobs','작업 새로고침');await click('.ai-jobs','분석 요청');await wait(`document.querySelector('.ai-jobs').textContent.includes('CURRENT')`);assert.ok((await evaluate(`document.querySelector('.ai-jobs').textContent`)).includes('시술자 검토 전 초안'));const layout=await cdp!.send('Page.getLayoutMetrics',{},session),shot=await cdp!.send('Page.captureScreenshot',{format:'png',captureBeyondViewport:true,clip:{x:0,y:0,width:layout.cssContentSize.width,height:layout.cssContentSize.height,scale:1}},session);await writeFile('/private/tmp/outfoot-m06a-browser.png',Buffer.from(shot.data,'base64'));});
  await check('query failure stays explicit',async()=>{const off=cdp!.on(e=>{if(e.method==='Fetch.requestPaused')void cdp!.send('Fetch.failRequest',{requestId:e.params.requestId,errorReason:'Failed'},session);});await cdp!.send('Fetch.enable',{patterns:[{urlPattern:origin+'/api/v1/consultations/'+c.id+'/ai-jobs',requestStage:'Request'}]},session);try{await click('.ai-jobs','작업 새로고침');await wait(`document.querySelector('.ai-jobs').textContent.includes('최신 상태 확인 실패')`);}finally{await cdp!.send('Fetch.disable',{},session);off();}});
  await check('target change and logout clear prior result/image',async()=>{await nav('/consultations/'+empty.id+'/analysis');await wait(`!!document.querySelector('.ai-jobs')`);assert.equal(await evaluate(`!!document.querySelector('.footprint-analysis-status dl')`),false);await click('body','로그아웃');await wait(`location.pathname.includes('login')`);assert.equal(await evaluate(`document.querySelectorAll('.ai-jobs,.media-viewer img').length`),0);});
  console.log('M06A Chrome scenarios: '+count);
 }finally{if(cdp){await cdp.send('Browser.close').catch(()=>{});cdp.close();}if(chrome&&chrome.exitCode===null){chrome.kill('SIGTERM');await until(async()=>chrome!.exitCode!==null||chrome!.signalCode!==null,Boolean);}await x.close();await rm(temp,{recursive:true,force:true});console.log('CLEANUP M06A Chrome fixture');}
}catch{console.error('M06A_BROWSER_FAILED '+stage);process.exitCode=1;}
