/* eslint-disable @typescript-eslint/no-explicit-any -- CDP test transport validates returned fields at each assertion; never imported by runtime. */
// Real production Node + isolated headless Chrome. No credential delivery route,
// no changes to the user's browser profile/tabs; secrets remain in this process.
import {checkArchiveBrowser} from './archive-browser-check.ts';
import {checkAccountsBrowser} from './accounts-browser-check.ts';
import {cleanupAccountFixture} from './account-fixture-cleanup.ts';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {createAuthFixture} from './auth-fixture.ts';
import {readLocalAuth} from './auth-local.ts';
import {apiConfigPath} from './api-local.ts';
import {root} from './mapping.ts';
import {safeFailure} from './target.ts';
const pause=(ms:number)=>new Promise(r=>setTimeout(r,ms));
async function freePort(){const s=createServer();await new Promise<void>(r=>s.listen(0,'127.0.0.1',r));const p=(s.address() as {port:number}).port;await new Promise<void>(r=>s.close(()=>r()));return p;}
async function connectCdp(url:string){
 const socket=new WebSocket(url),pending=new Map<number,{resolve:(v:any)=>void;reject:(e:Error)=>void}>();let seq=0;const events=new Set<(v:any)=>void>();
 await new Promise<void>((resolve,reject)=>{socket.onopen=()=>resolve();socket.onerror=()=>reject(Error('CHROME_CONNECT'));});
 socket.onmessage=e=>{const r=JSON.parse(String(e.data));const p=pending.get(r.id);if(!p){for(const fn of events)fn(r);return;}pending.delete(r.id);if(r.error)p.reject(Error('CHROME_PROTOCOL'));else p.resolve(r.result);};
 return {onEvent(fn:(v:any)=>void){events.add(fn);return()=>events.delete(fn);},async send(method:string,params:Record<string,unknown>={},sessionId?:string):Promise<any>{const id=++seq;return new Promise((resolve,reject)=>{pending.set(id,{resolve,reject});socket.send(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})}));});},close:()=>socket.close()};
}
let stage='setup';
try{
 const accountMode=process.argv.includes("--accounts"),archiveMode=process.argv.includes("--archive");
 const fixture=await createAuthFixture(accountMode);const dir=await mkdtemp(join(tmpdir(),'outfoot-m03b-chrome-'));const children:{child:ReturnType<typeof spawn>;exit:Promise<number|null>}[]=[];
 const launch=(cmd:string,args:string[],env?:NodeJS.ProcessEnv)=>{const child=spawn(cmd,args,{stdio:['ignore','pipe','pipe'],env});let logs='';child.stdout!.on('data',d=>logs+=d);child.stderr!.on('data',d=>logs+=d);const exit=new Promise<number|null>(resolve=>child.once('exit',resolve));children.push({child,exit});return {child,exit,logs:()=>logs};};
 let cdp:Awaited<ReturnType<typeof connectCdp>>|undefined;
 try{
  const port=await freePort(),origin='http://127.0.0.1:'+port,config={...await readLocalAuth(),origin};
  const configFile=join(dir,'auth.json');await writeFile(configFile,JSON.stringify(config),{mode:0o600});
  const app=launch(process.execPath,['--no-experimental-strip-types',join(root,'apps/api/dist/index.js')],{APP_ENV:'local',AI_MODE:'disabled',ALLOWED_ORIGINS:origin,PORT:String(port),OUTFOOT_DATABASE_CONFIG:apiConfigPath,OUTFOOT_AUTH_CONFIG:configFile,OUTFOOT_WEB_ROOT:join(root,'apps/web/dist/node')});
  stage='production start';for(let i=0;i<150&&!app.logs().includes('"event":"listening"');i++){if(app.child.exitCode!==null)throw Error('PRODUCTION_START');await pause(30);}
  const health=await (await fetch(origin+'/api/v1/health')).json();assert.equal(health.data.runtimeChecks.auth,'CONFIGURED');assert.equal(health.data.runtimeChecks.businessReady,false);
  assert.equal((await fetch(origin+'/api/v1/ready')).status,503);
  const chrome=launch('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless=new','--no-first-run','--no-default-browser-check','--disable-sync','--disable-background-networking','--remote-debugging-port=0','--user-data-dir='+join(dir,'profile'),'about:blank']);
  stage='chrome start';let info:string[]=[];for(let i=0;i<200;i++){try{info=(await readFile(join(dir,'profile/DevToolsActivePort'),'utf8')).trim().split('\n');break;}catch{await pause(30);}}
  assert.ok(info[0]);cdp=await connectCdp('ws://127.0.0.1:'+info[0]+info[1]);
  const product=await cdp.send('Browser.getVersion');console.log('Chrome '+product.product);
  const create=async()=>{const t=await cdp!.send('Target.createTarget',{url:origin+'/login'});const s=await cdp!.send('Target.attachToTarget',{targetId:t.targetId,flatten:true});await cdp!.send('Page.enable',{},s.sessionId);await cdp!.send('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false},s.sessionId);return s.sessionId as string;};
  const evalPage=async(s:string,expression:string)=>{const v=await cdp!.send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true},s);if(v.exceptionDetails)throw Error('PAGE_SCRIPT');return v.result.value;};
  const waitFor=async(s:string,expression:string)=>{for(let i=0;i<180;i++){try{if(await evalPage(s,expression))return;}catch{/* Navigation replaces the execution context. Retry only in this bounded DOM wait. */}await pause(25);}throw Error('BROWSER_TIMEOUT');};
  const tab=await create();await waitFor(tab,"!!document.querySelector('#login-id')");
  const fill=async(password:string)=>{
   const s=fixture.staff[0]!;
   await evalPage(tab,`(()=>{const set=(id,v)=>{const e=document.getElementById(id);Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,v);e.dispatchEvent(new Event('input',{bubbles:true}));};set('login-id',${JSON.stringify(s.loginId)});set('password',${JSON.stringify(password)});document.querySelector('form').requestSubmit();})()`);
  };
  stage='browser wrong password';await fill('incorrect synthetic password');await waitFor(tab,"document.body.innerText.includes('아이디 또는 비밀번호')");console.log('PASS Chrome wrong password / generic failure');
  stage='browser login';await fill(fixture.staff[0]!.password);await waitFor(tab,"location.pathname!='/login'");
  assert.equal(await evalPage(tab,"fetch('/api/v1/me').then(r=>r.status)"),200);
  const s=await evalPage(tab,"fetch('/api/v1/auth/session').then(r=>r.json()).then(r=>({hasLast:!!r.data?.lastLoginAt,hasToken:!!r.data?.token}))");assert.equal(s.hasLast,true);assert.equal(s.hasToken,false);console.log('PASS Chrome login / current me / last successful login');
  if(accountMode){stage='M03C administrator browser';await checkAccountsBrowser(cdp,tab,origin,evalPage,waitFor);await fill(fixture.staff[0]!.password);await waitFor(tab,"location.pathname!=='/login'");}
  if(archiveMode){stage='M03D archive browser';await checkArchiveBrowser(cdp,tab,origin,evalPage,waitFor,fixture);await fill(fixture.staff[0]!.password);await waitFor(tab,"location.pathname!=='/login'");}
  const firstShot=await cdp.send('Page.captureScreenshot',{format:'png'},tab);await writeFile('/private/tmp/outfoot-m03b-browser.png',Buffer.from(firstShot.data,'base64'));
  stage='browser reload';await cdp.send('Page.reload',{},tab);await waitFor(tab,"document.body.innerText.includes('로그아웃')");console.log('PASS Chrome reload restores DB cookie session');
  stage='browser second tab';const tab2=await create();await waitFor(tab2,"document.body.innerText.includes('로그아웃')");console.log('PASS Chrome second tab session');
  stage='browser screenshot';const shot=await cdp.send('Page.captureScreenshot',{format:'png'},tab);await writeFile('/private/tmp/outfoot-m03b-browser.png',Buffer.from(shot.data,'base64'));
  stage='browser late session response';let paused:string|undefined;
  const off=cdp.onEvent(e=>{if(e.sessionId===tab&&e.method==='Fetch.requestPaused')paused=e.params.requestId;});
  await cdp.send('Fetch.enable',{patterns:[{urlPattern:'*/api/v1/auth/session',requestStage:'Response'}]},tab);
  await cdp.send('Page.reload',{},tab);for(let i=0;i<180&&!paused;i++)await pause(25);assert.ok(paused);
  stage='browser logout';await evalPage(tab2,"(()=>{const e=[...document.querySelectorAll('a,button')].find(e=>e.textContent.includes('로그아웃'));if(!e)throw Error();e.click();})()");await waitFor(tab2,"localStorage.getItem('outfoot-node-logout-pending')==='1'");
  await cdp.send('Fetch.continueRequest',{requestId:paused},tab);await cdp.send('Fetch.disable',{},tab);off();
  await waitFor(tab2,"location.pathname==='/login'");await waitFor(tab,"location.pathname==='/login'");
  console.log('PASS Chrome delayed session response after cross-tab logout cannot restore identity');
  assert.equal(await evalPage(tab,"fetch('/api/v1/auth/session').then(r=>r.json()).then(r=>r.data)"),null);
  await waitFor(tab2,"!document.body.innerText.includes('M03B 합성 직원')");console.log('PASS Chrome logout / cross-tab stale identity cleared');
  await cdp.send('Page.reload',{},tab);await waitFor(tab,"!!document.querySelector('#login-id')");assert.equal(await evalPage(tab,"fetch('/api/v1/me').then(r=>r.status)"),401);console.log('PASS Chrome logged-out reload does not resurrect session');
  await cdp.send('Browser.close');cdp.close();cdp=undefined;await chrome.exit;
  stage='production shutdown';app.child.kill('SIGTERM');assert.equal(await app.exit,0);
  assert.ok(!app.logs().includes(config.password));assert.ok(!app.logs().includes(fixture.staff[0]!.password));
  const rows=await fixture.owner`select count(*)::int as n from pg_stat_activity where application_name like 'outfoot-node-%'`;assert.equal(rows[0]!.n,0);
  console.log('PASS production JS + Vue + real Auth / SIGTERM pool cleanup');
  const runAgain=(file:string)=>launch(process.execPath,['--no-experimental-strip-types',join(root,'apps/api/dist/index.js')],{APP_ENV:'local',AI_MODE:'disabled',ALLOWED_ORIGINS:origin,PORT:String(port),OUTFOOT_DATABASE_CONFIG:apiConfigPath,OUTFOOT_AUTH_CONFIG:file,OUTFOOT_WEB_ROOT:join(root,'apps/web/dist/node')});
  stage='production SIGINT';const second=runAgain(configFile);
  for(let i=0;i<150&&!second.logs().includes('"event":"listening"');i++){if(second.child.exitCode!==null)throw Error('PRODUCTION_START');await pause(30);}
  assert.equal((await (await fetch(origin+'/api/v1/health')).json()).data.runtimeChecks.auth,'CONFIGURED');second.child.kill('SIGINT');assert.equal(await second.exit,0);
  assert.equal((await fixture.owner`select count(*)::int as n from pg_stat_activity where application_name like 'outfoot-node-%'`)[0]!.n,0);
  console.log('PASS authenticated production SIGINT closes both pool types');
  stage='production failed collector startup';const badFile=join(dir,'invalid-collector.json');await writeFile(badFile,JSON.stringify({...config,collectorPassword:'x'.repeat(64)}),{mode:0o600});
  const bad=runAgain(badFile);for(let i=0;i<200&&bad.child.exitCode===null;i++)await pause(30);
  assert.equal(bad.child.exitCode,1);assert.equal(await bad.exit,1);assert.ok(!bad.logs().includes(config.password));
  assert.equal((await fixture.owner`select count(*)::int as n from pg_stat_activity where application_name like 'outfoot-node-%'`)[0]!.n,0);
  console.log('PASS failed collector startup closes prior Auth and business pools');
 }finally{
  cdp?.close();for(const c of children){if(c.child.exitCode===null&&c.child.signalCode===null)c.child.kill('SIGTERM');await c.exit;}
  if(accountMode)await cleanupAccountFixture(fixture);
  await fixture.cleanup();await rm(dir,{recursive:true,force:true});
 }
}catch(e){console.error('M03B_BROWSER_FAILED '+stage+' '+(e instanceof Error&&['BROWSER_TIMEOUT','CHROME_PROTOCOL','PAGE_SCRIPT','PRODUCTION_START'].includes(e.message)?e.message:safeFailure(e)));process.exitCode=1;}
