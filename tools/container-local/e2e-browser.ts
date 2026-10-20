import assert from 'node:assert/strict';
import {mkdtemp,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fixture,until} from './fixture.ts';
import {preparedFinal,content,reports,fail} from './e2e-support.ts';
import {chrome} from './chrome.ts';
let stage='setup',count=0;const check=async(name:string,fn:()=>Promise<void>)=>{stage=name;await fn();count++;console.log('PASS Chrome '+name);};
try{
 const x=await fixture(),b=await chrome(),artifacts=await mkdtemp(join(tmpdir(),'outfoot-m06b-print-'));
 try{
  const c=await preparedFinal(x),empty=await x.prepare(false),page=await b.tab(x.origin),base='/consultations/'+c.id;
  await check('practitioner login restore and second tab',async()=>{await page.login(x.staff.user.loginId,x.staff.temporaryPassword);await page.command('Page.reload');await page.wait(`!![...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='로그아웃')`);const second=await b.tab(x.origin);await second.nav(base+'/result');await second.wait(`!!document.querySelector('.final-reports')`);});
  await page.nav(base+'/result');await page.wait(`!!document.querySelector('[data-test=summary]:not(:disabled)')`);
  await check('unsaved editing cannot finalize',async()=>{await page.field('[data-test=summary]',content(c.aiId).customer.summary+'\n브라우저 검토');assert.equal(await page.evaluate(`document.querySelector('[data-test=finalize]').disabled`),true);});
  await check('save response loss and same-key recovery does not duplicate draft',async()=>{
   const off=b.on(e=>{if(e.method==='Fetch.requestPaused'&&e.sessionId===page.session)void page.command('Fetch.failRequest',{requestId:e.params.requestId,errorReason:'Failed'}).catch(()=>{});});
   await page.command('Fetch.enable',{patterns:[{urlPattern:x.origin+'/api/v1'+base+'/final-report-draft',requestStage:'Response'}]});
   try{await page.click('.final-reports','초안 임시저장');await page.wait(`!!document.querySelector('[data-test=recover]:not(:disabled)')`);}finally{await page.command('Fetch.disable');off();}
   const version=(await reports(x,c.id)).draft.version;await page.click('.final-reports','같은 요청으로 결과 확인');await page.wait(`!document.querySelector('.final-reports').textContent.includes('저장 결과 확인 필요')`);assert.equal((await reports(x,c.id)).draft.version,version);
  });
  const confirm=async()=>{await page.click('.final-reports','최종확정 검토');await page.wait(`!!document.querySelector('[role=dialog] input[type=checkbox]')`);await page.evaluate(`document.querySelector('[role=dialog] input[type=checkbox]').click()`);await page.click('[role=dialog]','검토한 작성본 확정');await page.wait(`!document.querySelector('[role=dialog]')&&document.querySelector('.final-reports').textContent.includes('확정된 초안')`);};
  await check('explicit review and first immutable final revision',confirm);const first=(await reports(x,c.id)).currentRevisionId;
  await check('new revision editing saving finalizing retains previous report',async()=>{
   await page.click('.final-reports','새 개정 작성');const v=content(c.aiId,2);const values=[v.internalConclusion,v.customer.summary,v.customer.direction,v.customer.precautions,v.customer.followUpReason,v.closureReason,v.revisionReason];
   await page.evaluate(`{const es=[...document.querySelectorAll('.final-fields textarea')];${JSON.stringify(values)}.forEach((v,i)=>{es[i].value=v;es[i].dispatchEvent(new Event('input',{bubbles:true}));});}`);await page.click('.final-reports','초안 임시저장');await page.wait(`!document.querySelector('[data-test=finalize]').disabled`);await confirm();const r=await reports(x,c.id);assert.equal(r.revisions.length,2);assert.equal(r.revisions[0].previousRevisionId,first);
  });
  const current=(await reports(x,c.id)).currentRevisionId;
  for(const [label,id,revision] of [['previous',first,1],['current',current,2]] as const)await check(label+' actual Chrome PDF and revision-specific customer DTO',async()=>{
   await page.nav(base+'/print?revision='+id);await page.wait(`!!document.querySelector('.final-print-document')`);const text=await page.evaluate(`document.querySelector('.final-print-document').textContent`);assert.ok(text.includes('요약마지막항목'+revision));assert.ok(!text.includes('요약마지막항목'+(revision===1?2:1)));assert.ok(!text.includes('M06B_PRIVATE_INTERNAL_SENTINEL'));const dto=(await x.call(base+'/print-view/'+id)).json.data;
   const pdf=await page.command('Page.printToPDF',{printBackground:true,preferCSSPageSize:true,displayHeaderFooter:false});await writeFile(join(artifacts,label+'.pdf'),Buffer.from(pdf.data,'base64'),{mode:0o600});await writeFile(join(artifacts,label+'.json'),JSON.stringify({revision:dto.revision,identity:dto.identity,customer:dto.customer,finalizedAt:dto.finalizedAt}),{mode:0o600});
  });
  await check('empty report has no printable document',async()=>{await page.nav('/consultations/'+empty.id+'/print');await page.wait(`document.body.textContent.includes('인쇄할 확정본이 없습니다')`);assert.equal(await page.evaluate(`!!document.querySelector('.final-print-document')`),false);});
  await check('print query failure is explicit and does not display cached current',async()=>{
   const off=b.on(e=>{if(e.method==='Fetch.requestPaused'&&e.sessionId===page.session)void page.command('Fetch.failRequest',{requestId:e.params.requestId,errorReason:'Failed'}).catch(()=>{});});await page.command('Fetch.enable',{patterns:[{urlPattern:x.origin+'/api/v1'+base+'/print-view*'}]});
   try{await page.nav(base+'/print?revision='+first);await page.wait(`document.body.textContent.includes('조회 실패')`);assert.equal(await page.evaluate(`!!document.querySelector('.final-print-document')`),false);}finally{await page.command('Fetch.disable');off();}
  });
  await page.click('body','로그아웃');await page.wait(`location.pathname.includes('login')`);await page.login(x.admin.loginId,x.admin.password);
  await check('administrator audit filters details and D31 coverage',async()=>{await page.nav('/admin/records/audit');await page.wait(`!!document.querySelector('[data-test=auth-coverage]')`);await page.evaluate(`document.querySelector('tbody button').click()`);await page.wait(`!!document.querySelector('[role=dialog]')`);assert.ok((await page.evaluate(`document.querySelector('[role=dialog]').textContent`)).includes('요청'));await page.command('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape'});await page.wait(`!document.querySelector('[role=dialog]')`);});
  const row=`[...document.querySelectorAll('tbody tr')].find(r=>r.querySelector('a')?.getAttribute('href')===${JSON.stringify(base+'/intake')})`;
  await page.nav('/admin/records/consultations');await page.wait('!!'+row);
  await check('delete confirmation fixes target and cancel keeps original',async()=>{await page.evaluate(`${row}.querySelector('[data-test=delete-open]').click()`);await page.wait(`!!document.querySelector('[role=dialog]')`);await page.field('[role=dialog] textarea','M06B 브라우저 합성 삭제');await page.click('[role=dialog]','취소');assert.equal((await x.call(base)).status,200);});
  await check('delete response loss remains unknown until same request recovery',async()=>{
   await page.evaluate(`${row}.querySelector('[data-test=delete-open]').click()`);await page.field('[role=dialog] textarea','M06B 브라우저 합성 삭제');
   const off=b.on(e=>{if(e.method==='Fetch.requestPaused'&&e.sessionId===page.session)void page.command('Fetch.failRequest',{requestId:e.params.requestId,errorReason:'Failed'}).catch(()=>{});});await page.command('Fetch.enable',{patterns:[{urlPattern:x.origin+'/api/v1'+base,requestStage:'Response'}]});
   try{await page.click('[role=dialog]','상담 삭제');await page.wait(`!!document.querySelector('[role=dialog] [data-test=delete-recover]:not(:disabled)')`);}finally{await page.command('Fetch.disable');off();}
   await page.click('[role=dialog]','같은 요청으로 결과 확인');await page.wait(`document.body.textContent.includes('논리삭제했습니다')`);assert.equal((await x.call(base)).status,404);
  });
  await check('deleted history preserved and ordinary print denied',async()=>{await page.evaluate(`[...document.querySelectorAll('tbody tr')].find(r=>r.textContent.includes('M06B 브라우저 합성 삭제')).querySelector('button').click()`);await page.wait(`document.body.textContent.includes('삭제된 상담의 보존 이력')`);await page.nav(base+'/print?revision='+first);await page.wait(`document.body.textContent.includes('조회 실패')||document.body.textContent.includes('찾을 수 없')`);assert.equal(await page.evaluate(`!!document.querySelector('.final-print-document')`),false);});
  await check('late audit response after logout cannot restore prior session content',async()=>{
   const paused:string[]=[];const off=b.on(e=>{if(e.method==='Fetch.requestPaused'&&e.sessionId===page.session)paused.push(e.params.requestId);});await page.command('Fetch.enable',{patterns:[{urlPattern:x.origin+'/api/v1/admin/records/audit/search',requestStage:'Response'}]});
   try{await page.nav('/admin/records/audit');await until(async()=>paused.length,Boolean);await page.click('body','로그아웃');await page.wait(`location.pathname.includes('login')`);for(const id of paused)await page.command('Fetch.continueResponse',{requestId:id}).catch(()=>{});await page.command('Fetch.disable');assert.equal(await page.evaluate(`document.querySelectorAll('tbody tr,.final-print-document,.media-viewer').length`),0);}finally{await page.command('Fetch.disable').catch(()=>{});off();}
  });
  console.log('M06B Chrome scenarios: '+count);console.log('PDF_ARTIFACTS '+artifacts+' (render review pending)');
 }finally{await b.close();await x.close();console.log('CLEAN M06B browser fixture; owned print artifacts await review');}
}catch(e){fail(e,stage);}
