/* eslint-disable @typescript-eslint/no-explicit-any -- isolated CDP verification transport, never a runtime import. */
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {createArchiveFixture} from './archive-fixture.ts';
import type {createAuthFixture} from './auth-fixture.ts';
type Cdp={send:(method:string,params?:Record<string,unknown>,session?:string)=>Promise<any>;onEvent:(fn:(e:any)=>void)=>()=>void};
export async function checkArchiveBrowser(cdp:Cdp,tab:string,origin:string,evaluate:(s:string,e:string)=>Promise<any>,wait:(s:string,e:string)=>Promise<void>,f:Awaited<ReturnType<typeof createAuthFixture>>){
 const a=await createArchiveFixture(f);let step='import';
 const click=async(label:string)=>{await wait(tab,`[...document.querySelectorAll('button,a')].some(e=>e.textContent.trim()===${JSON.stringify(label)}&&!e.disabled)`);await evaluate(tab,`[...document.querySelectorAll('button,a')].find(e=>e.textContent.trim()===${JSON.stringify(label)}).click()`);};
 const navigate=async(path:string)=>{await cdp.send('Page.navigate',{url:origin+path},tab);};
 const readLatest=()=>evaluate(tab,"fetch('/api/v1/admin/recent-logins').then(r=>r.json()).then(r=>JSON.stringify(r.data))");
 try{
  const before=await readLatest();for(const b of [a.first,a.otherInstance,a.success,a.many,a.unrecognized]){await a.approve(b);await a.execute(b,true);}assert.equal(await readLatest(),before);
  await navigate('/admin/users');await wait(tab,"document.body.innerText.includes('최근 로그인')");console.log('PASS Chrome recent login remains native after archive import');
  step='archive list';await navigate('/admin/records/audit');await wait(tab,"!!document.querySelector('[data-test=archive-origin]')");assert.ok(await evaluate(tab,"document.body.innerText.includes('SUPABASE')&&document.body.innerText.includes('NODE_BETTER_AUTH')&&document.body.innerText.includes('행위자 미확인')"));console.log('PASS Chrome historical synthetic/source distinguished from native events');
  step='detail';await evaluate(tab,"document.querySelector('[data-test=archive-origin]').closest('tr').querySelector('button').click()");await wait(tab,"!!document.querySelector('[data-test=archive-detail]')");assert.ok(await evaluate(tab,"document.body.innerText.includes('수입시각')&&document.body.innerText.includes('발생시각')&&document.body.innerText.includes('최근 로그인에 반영하지 않습니다')"));const image=await cdp.send('Page.captureScreenshot',{format:'png'},tab);await writeFile('/private/tmp/outfoot-m03d-archive.png',Buffer.from(image.data,'base64'));await evaluate(tab,"document.querySelector('[role=dialog]').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))");console.log('PASS Chrome archive original identity, event/import time and actor/target detail');
  step='filter and page';await evaluate(tab,"(()=>{const e=[...document.querySelectorAll('select')].find(e=>[...e.options].some(o=>o.value==='LOGIN_FAILED'));e.value='LOGIN_FAILED';e.dispatchEvent(new Event('change',{bubbles:true}));document.querySelector('form').requestSubmit();})()");await wait(tab,"document.querySelectorAll('tbody tr').length===20&&!document.querySelector('tbody button').disabled");const first=await evaluate(tab,"document.querySelector('tbody').innerText");await click('다음 페이지');await wait(tab,"!!document.querySelector('tbody button')&&!document.querySelector('tbody button').disabled");assert.notEqual(await evaluate(tab,"document.querySelector('tbody').innerText"),first);console.log('PASS Chrome filter and source-qualified historical pagination');
  step='query failure';let paused:string|undefined;
  const off=cdp.onEvent(e=>{if(e.sessionId===tab&&e.method==='Fetch.requestPaused')paused=e.params.requestId;});
  await cdp.send('Fetch.enable',{patterns:[{urlPattern:'*/admin/records/audit/search',requestStage:'Response'}]},tab);await click('다시 조회');
  for(let i=0;i<150&&!paused;i++)await new Promise(r=>setTimeout(r,25));assert.ok(paused);await cdp.send('Fetch.failRequest',{requestId:paused,errorReason:'ConnectionClosed'},tab);await cdp.send('Fetch.disable',{},tab);off();await wait(tab,"document.body.innerText.includes('최신 여부를 확인하지 못했습니다')");assert.ok(await evaluate(tab,"!document.body.innerText.includes('조건에 맞는 기록이 없습니다')"));console.log('PASS Chrome historical query failure is not zero events or fresh data');
  step='permission lost';await f.owner`update public.app_users set role='PRACTITIONER' where id=${f.staff[0]!.id}`;
  try{await click('다시 조회');await wait(tab,"location.pathname==='/403'");assert.equal(await evaluate(tab,"!!document.querySelector('[data-test=archive-origin]')"),false);}finally{await f.owner`update public.app_users set role='ADMIN' where id=${f.staff[0]!.id}`;}
  console.log('PASS Chrome current demotion clears historical view');
  step='late response logout';await navigate('/admin/records/audit');await wait(tab,"!!document.querySelector('[data-test=archive-origin]')");paused=undefined;
  const offLate=cdp.onEvent(e=>{if(e.sessionId===tab&&e.method==='Fetch.requestPaused')paused=e.params.requestId;});await cdp.send('Fetch.enable',{patterns:[{urlPattern:'*/admin/records/audit/search',requestStage:'Response'}]},tab);await click('다시 조회');
  for(let i=0;i<150&&!paused;i++)await new Promise(r=>setTimeout(r,25));assert.ok(paused);await click('로그아웃');await wait(tab,"location.pathname==='/login'");
  await cdp.send('Fetch.continueRequest',{requestId:paused},tab);await cdp.send('Fetch.disable',{},tab);offLate();assert.equal(await evaluate(tab,"!!document.querySelector('[data-test=archive-origin]')||!!document.querySelector('[data-test=archive-detail]')"),false);console.log('PASS Chrome late archive response after logout cannot restore history');
 }catch(e){console.error('CHROME_ARCHIVE_STEP '+step);throw e;}finally{await a.cleanup();}
}
