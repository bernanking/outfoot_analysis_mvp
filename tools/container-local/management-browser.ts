// Real administrator UI in isolated Chrome; only owned synthetic accounts/records.
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {fixture,until} from './fixture.ts';
import {chrome} from './chrome.ts';
import {fail,remove} from './e2e-support.ts';
let stage='setup',count=0;const check=async(name:string,fn:()=>Promise<void>)=>{stage=name;await fn();count++;console.log('PASS Chrome management '+name);};
try{
 const x=await fixture(),b=await chrome();
 try{
  await x.prepare();const deleted=await x.prepare();assert.equal((await remove(x,deleted.id)).status,200);
  const page=await b.tab(x.origin);await page.login(x.admin.loginId,x.admin.password);await page.nav('/admin/users');
  const id='m06b'+randomBytes(6).toString('hex');let password='',cookie='',userId='';
  await check('create staff through UI and clear one-time password on close and target change',async()=>{
   await page.click('body','사용자 등록');await page.field('[role=dialog] label:nth-child(1) input','M06B 합성 화면 직원');await page.field('[role=dialog] label:nth-child(2) input',id);await page.click('[role=dialog]','등록');await page.wait(`!!document.querySelector('[data-testid=temporary-password]')`);
   password=await page.evaluate(`document.querySelector('[data-testid=temporary-password]').textContent`);assert.ok(password.length>=12);cookie=await x.login(id,password);userId=(await x.call('/admin/users')).json.data.users.find((u:{loginId:string})=>u.loginId===id).id;
   assert.equal(await page.evaluate(`JSON.stringify([localStorage,sessionStorage]).includes(${JSON.stringify(password)})`),false);await page.click('[role=dialog]','전달했습니다 · 닫기');await page.field('input[type=search]',x.staff.user.loginId);await page.click('tbody','계정 관리');assert.equal(await page.evaluate(`document.body.textContent.includes(${JSON.stringify(password)})`),false);await page.click('[role=dialog]','닫기');
  });
  await check('late password reset response cannot display a credential on another route',async()=>{
   await page.field('input[type=search]',id);await page.click('tbody','계정 관리');await page.click('[role=dialog]','비밀번호 초기화');const paused:string[]=[];const off=b.on(e=>{if(e.method==='Fetch.requestPaused'&&e.sessionId===page.session)paused.push(e.params.requestId);});await page.command('Fetch.enable',{patterns:[{urlPattern:x.origin+'/api/v1/admin/users/'+userId+'/password-reset',requestStage:'Response'}]});
   try{await page.click('[role=dialog]','초기화 확정');await until(async()=>paused.length,Boolean);await page.command('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape'});await page.evaluate(`document.querySelector('a[href="/patients"]').click()`);await page.wait(`location.pathname==='/patients'`);for(const requestId of paused)await page.command('Fetch.continueResponse',{requestId});await page.command('Fetch.disable');await page.wait(`!!document.querySelector('input[type=search]')`);assert.equal(await page.evaluate(`!!document.querySelector('[data-testid=temporary-password]')||document.body.textContent.includes(${JSON.stringify(password)})`),false);assert.equal((await x.call('/me','GET',undefined,cookie)).status,401);}finally{await page.command('Fetch.disable').catch(()=>{});off();}
  });
  const fieldByLabel=async(label:string,value:string)=>{await page.evaluate(`{const e=[...document.querySelectorAll('form label')].find(e=>e.childNodes[0]?.textContent.trim()===${JSON.stringify(label)}).querySelector('input,select');e.value=${JSON.stringify(value)};e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));}`);};
  await check('real D31 failure filters preserve unverified actor and limited coverage',async()=>{
   assert.equal((await x.call('/auth/login','POST',{loginId:x.staff.user.loginId,password:'M06B_wrong_synthetic_password'},'')).status,401);await page.nav('/admin/records/audit');await page.wait(`!!document.querySelector('tbody tr')`);await fieldByLabel('행위자 종류','UNVERIFIED');await fieldByLabel('행위','LOGIN_FAILED');await fieldByLabel('결과','FAILED');await page.click('form','다시 조회');await page.wait(`document.querySelectorAll('tbody tr').length===1&&document.querySelector('tbody').textContent.includes('로그인 실패')`);await page.click('tbody','상세');await page.wait(`document.querySelector('[role=dialog]')?.textContent.includes('로그인 시도 행위자는 미확인')`);await page.command('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape'});assert.equal(await page.evaluate(`location.search`),'');assert.ok((await page.evaluate(`document.querySelector('[data-test=auth-coverage]').textContent`)).includes('전체 실패 0건'));
  });
  await check('audit page cursor and query failure remain distinct',async()=>{
   for(const label of ['행위자 종류','행위','결과'])await fieldByLabel(label,'');await page.click('form','다시 조회');await page.wait(`!![...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='다음 페이지'&&!b.disabled)`);const first=await page.evaluate(`document.querySelector('tbody').textContent`);await page.click('body','다음 페이지');await page.wait(`!!document.querySelector('tbody')&&document.querySelector('tbody').textContent!==${JSON.stringify(first)}`);
   const off=b.on(e=>{if(e.method==='Fetch.requestPaused'&&e.sessionId===page.session)void page.command('Fetch.failRequest',{requestId:e.params.requestId,errorReason:'Failed'}).catch(()=>{});});await page.command('Fetch.enable',{patterns:[{urlPattern:x.origin+'/api/v1/admin/records/audit/search',requestStage:'Request'}]});try{await page.click('form','다시 조회');await page.wait(`document.body.textContent.includes('기록을 조회하지 못했습니다')`);assert.equal(await page.evaluate(`!!document.querySelector('tbody button:not(:disabled)')`),false);}finally{await page.command('Fetch.disable');off();}
  });
  await check('consultation search and deleted filter preserve history without URL search values',async()=>{
   await page.nav('/admin/records/consultations');await page.wait(`!!document.querySelector('tbody tr')`);await fieldByLabel('환자 이름','M06A 합성 고객');await fieldByLabel('삭제 여부','DELETED');await page.click('form','다시 조회');await page.wait(`document.querySelectorAll('tbody tr').length===1&&document.querySelector('tbody').textContent.includes('M06B 합성 삭제 검증')`);assert.equal(await page.evaluate(`location.search`),'');await page.click('tbody','개정 이력');await page.wait(`document.body.textContent.includes('삭제된 상담의 보존 이력')`);assert.equal(await page.evaluate(`!!document.querySelector('[data-test=delete-open]')`),false);
   await page.click('body','로그아웃');await page.wait(`location.pathname.includes('login')`);assert.equal(await page.evaluate(`document.querySelectorAll('tbody tr,[data-testid=temporary-password],[data-test=auth-coverage]').length`),0);
  });
  console.log('M06B management Chrome scenarios: '+count);
 }finally{await b.close();await x.close();console.log('CLEAN M06B management browser fixture');}
}catch(e){fail(e,stage);}
