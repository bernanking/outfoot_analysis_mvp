// Actual Chrome UI against the attested production container; no browser API stubs.
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {currentQuestionnaire,effectiveOptions} from '../../packages/questionnaire-definitions/src/index.ts';
import {syntheticAnswers} from '../../scripts/check-questionnaires.mjs';
import {fixture,until} from './fixture.ts';
import {chrome} from './chrome.ts';
import {createStaff,job,visit,fail} from './e2e-support.ts';
let stage='setup',count=0;const check=async(name:string,fn:()=>Promise<void>)=>{stage=name;await fn();count++;console.log('PASS Chrome boundary '+name);};
try{
 const x=await fixture(),b=await chrome(),temp=await mkdtemp(join(tmpdir(),'outfoot-m06b-public-'));
 try{
  const image=join(temp,'synthetic.png');await writeFile(image,x.png,{mode:0o600});
  const page=await b.tab(x.origin),c=await x.consultation(),link=(await x.call(`/consultations/${c.id}/questionnaire-links`,'POST',{expectedOpenLinkId:null})).json.data;
  const choose=async()=>{const doc=await page.command('DOM.getDocument'),node=await page.command('DOM.querySelector',{nodeId:doc.root.nodeId,selector:'input[type=file]'});await page.command('DOM.setFileInputFiles',{nodeId:node.nodeId,files:[image]});};
  const answers=syntheticAnswers('M06B_BROWSER',['NAIL']),options=Object.fromEntries(currentQuestionnaire.fields.map(f=>[f.id,effectiveOptions(currentQuestionnaire,f,answers).map(o=>o.value)]));
  await check('public questionnaire answered through actual form fields',async()=>{
   await page.nav('/q#'+link.token);await page.wait(`!!document.querySelector('.questionnaire-actions')`);
   for(let i=0;i<25;i++){
    if(await page.evaluate(`!!document.querySelector('.media-panel')`))break;
    await page.evaluate(`{const types=document.querySelector('#consultation-type-NAIL');if(types&&!types.checked)types.click();const answers=${JSON.stringify(answers)},options=${JSON.stringify(options)};for(const group of document.querySelectorAll('[data-field-id]')){const id=group.dataset.fieldId,v=answers[id];if(v===undefined)continue;const checks=[...group.querySelectorAll('input[type=checkbox]')],radios=[...group.querySelectorAll('input[type=radio]')];if(Array.isArray(v)){checks.forEach((e,i)=>{if(v.includes(options[id][i])&&!e.checked)e.click();});}else if(radios.length){radios.find(e=>e.value===String(v))?.click();}else{const e=group.querySelector('select,input,textarea');if(e){e.value=String(v);e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));}}}}`);
    await page.click('.questionnaire-actions','다음');
   }
   await page.wait(`!!document.querySelector('input[type=file]:not(:disabled)')`);
  });
  await check('public photo upload CORS view and response-loss submission recovery',async()=>{
   await choose();await page.click('.media-panel','파일 올리기');await page.wait(`document.querySelector('.media-card')?.textContent.includes('파일 등록 완료')`);await page.click('.media-card','사진 보기');await page.wait(`document.querySelector('.media-viewer img')?.naturalWidth===2`);await page.click('.media-panel','닫기');await page.click('.questionnaire-actions','다음');
   const off=b.on(e=>{if(e.method==='Fetch.requestPaused'&&e.sessionId===page.session)void page.command('Fetch.failRequest',{requestId:e.params.requestId,errorReason:'Failed'}).catch(()=>{});});await page.command('Fetch.enable',{patterns:[{urlPattern:x.origin+'/api/v1/public/questionnaire/submit',requestStage:'Response'}]});
   try{await page.click('.questionnaire-actions','제출하기');await page.wait(`!![...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='같은 답변으로 다시 확인'&&!b.disabled)`);}finally{await page.command('Fetch.disable');off();}
   await page.click('.questionnaire-actions','같은 답변으로 다시 확인');await page.wait(`document.body.textContent.includes('답변이 접수되었습니다')`);assert.equal(await page.evaluate(`document.querySelectorAll('.media-card,.media-viewer').length`),0);assert.equal(Number((await x.owner`select count(*) from questionnaire_submissions where consultation_id=${c.id}`)[0]!.count),1);
   await page.command('Page.reload');await page.wait(`document.body.textContent.includes('이미 제출한 질문지')`);
  });
  await check('revoked different link does not reuse previous answers or images',async()=>{const c2=await x.consultation(),l=(await x.call(`/consultations/${c2.id}/questionnaire-links`,'POST',{expectedOpenLinkId:null})).json.data;assert.equal((await x.call(`/consultations/${c2.id}/questionnaire-links/${l.consultation.questionnaireLink.id}/revoke`,'POST',{})).status,200);await page.nav('/q#'+l.token);await page.wait(`document.body.textContent.includes('사용할 수 없는 링크')`);assert.equal(await page.evaluate(`document.querySelectorAll('.media-card,.media-viewer,[data-field-id]').length`),0);});
  await check('opaque browser origin cannot read an otherwise valid signed object by CORS',async()=>{const [asset]=await x.owner`select id from media_assets where consultation_id=${c.id} and state='READY'`;const url=(await x.call('/media/'+asset!.id+'/download')).json.data.url,other=await b.tab(x.origin);await other.command('Page.navigate',{url:'data:text/html,<title>M06B synthetic CORS</title>'});await other.wait(`location.protocol==='data:'`);assert.equal(await other.evaluate(`fetch(${JSON.stringify(url)}).then(()=>true,()=>false)`),false);});
  const work=await x.prepare(false);await page.nav('/login');await page.login(x.staff.user.loginId,x.staff.temporaryPassword);await page.nav('/consultations/'+work.id+'/media');
  await check('staff quality replacement removal and slot revisions through UI',async()=>{
   await page.wait(`!!document.querySelector('input[type=file]:not(:disabled)')`);await choose();await page.click('.media-panel','파일 올리기');await page.wait(`document.querySelector('.media-card')?.textContent.includes('파일 등록 완료')`);const old=await page.evaluate(`document.querySelector('.media-card').dataset.mediaId`);
   await page.field('.media-card select','USABLE');await page.click('.media-card','품질 확인 기록 저장');await page.wait(`document.querySelector('.media-card')?.textContent.includes('사용 가능')`);
   await page.click('.media-card','다른 파일로 교체');await choose();await page.click('.media-panel','파일 올리기');await page.wait(`document.querySelectorAll('.media-card').length===1&&document.querySelector('.media-card').dataset.mediaId!==${JSON.stringify(old)}&&document.querySelector('.media-card').textContent.includes('파일 등록 완료')`);
   const current=await page.evaluate(`[...document.querySelectorAll('.media-card')].find(e=>e.dataset.mediaId!==${JSON.stringify(old)}).dataset.mediaId`);await page.click(`[data-media-id="${current}"]`,'파일 삭제');await page.wait(`!document.querySelector('[data-media-id="${current}"]')`);
   await page.field('.media-slots .reference-box:last-child select','CAPTURE_UNAVAILABLE');await page.field('.media-slots .reference-box:last-child textarea','M06B 합성 촬영 불가');await page.click('.media-panel','오른쪽 상태 저장');await page.wait(`document.querySelector('.media-slots .reference-box:last-child p').textContent.includes('촬영 불가')`);
   const preserved=await x.owner`select count(*)::int n from media_assets where consultation_id=${work.id}`;assert.equal(preserved[0]!.n,2);
  });
  await check('late image grant cannot restore viewer after real SPA tab navigation',async()=>{
   const q=await x.prepare();await page.nav('/consultations/'+q.id+'/media');await page.wait(`!!document.querySelector('.media-card')`);const paused:string[]=[];const off=b.on(e=>{if(e.method==='Fetch.requestPaused'&&e.sessionId===page.session)paused.push(e.params.requestId);});await page.command('Fetch.enable',{patterns:[{urlPattern:x.origin+'/api/v1/media/'+q.mediaId+'/download',requestStage:'Response'}]});
   try{await page.click('.media-card','사진 보기');await until(async()=>paused.length,Boolean);await page.evaluate(`document.querySelector('.work-tabs a[href$="/analysis"]').click()`);await page.wait(`!!document.querySelector('.ai-jobs')`);for(const id of paused)await page.command('Fetch.continueResponse',{requestId:id}).catch(()=>{});await page.command('Fetch.disable');assert.equal(await page.evaluate(`document.querySelectorAll('.media-viewer img').length`),0);}finally{await page.command('Fetch.disable').catch(()=>{});off();}
  });
  for(const kind of ['footprint','ai'] as const)await check(kind+' unknown outcome requires explicit retry and preserves original',async()=>{
   const q=await x.prepare(),old=await job(x,q.id,kind,'OUTCOME_UNKNOWN');assert.equal(old.status,'OUTCOME_UNKNOWN');await x.owner.unsafe(`update ${kind}_synthetic_approvals set scenario='SUCCESS' where consultation_id=$1 and version=$2`,[q.id,await x.version(q.id)]);
   await page.nav('/consultations/'+q.id+'/analysis');const scope=kind==='ai'?'.ai-jobs':'.footprint-jobs';await page.click(scope,'수동 재시도');assert.equal(await page.evaluate(`[...document.querySelectorAll('${scope} button')].find(e=>e.textContent.trim()==='확인하고 새 작업 요청').disabled`),true);await page.evaluate(`document.querySelector('${scope} [role=group] input[type=checkbox]').click()`);await page.click(scope,'확인하고 새 작업 요청');
   await until(async()=>(await x.call(`/consultations/${q.id}/${kind}-jobs`)).json.data.jobs,v=>v.length===2&&v[0].status==='SUCCEEDED',45000);await page.click(scope,'작업 새로고침');await page.wait(kind==='footprint'?`!!document.querySelector('.footprint-analysis-status .detail-grid')&&!document.querySelector('${scope}').textContent.includes('오래된 입력')&&!document.querySelector('${scope}').textContent.includes('최신 입력과 비교하기 전')`:`document.querySelector('${scope}').textContent.includes('CURRENT')`);assert.equal((await x.call(`/consultations/${q.id}/${kind}-jobs/${old.id}`)).json.data.jobs[0].status,'OUTCOME_UNKNOWN');
   assert.equal((await visit(x,q.id)).status,200);await page.click(scope,'작업 새로고침');await page.wait(`document.querySelector('${scope}').textContent.includes('오래된 입력')`);
  });
  await check('administrator demotion clears audit and retains practitioner routes',async()=>{
   await page.click('body','로그아웃');await page.wait(`location.pathname.includes('login')`);const admin=await createStaff(x,'ADMIN');await page.login(admin.user.loginId,admin.temporaryPassword);await page.nav('/admin/records/audit');await page.wait(`!!document.querySelector('tbody tr')`);assert.equal((await x.call('/admin/users/'+admin.user.id,'PATCH',{version:admin.user.version,role:'PRACTITIONER'},x.adminCookie,randomUUID())).status,200);await page.command('Page.reload');await page.wait(`location.pathname==='/403'&&!document.querySelector('tbody tr')&&!document.querySelector('[data-test=auth-coverage]')`);assert.equal((await x.call('/patients/search','POST',{},admin.cookie)).status,200);await page.nav('/patients');await page.wait(`!location.pathname.includes('login')&&!![...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='로그아웃')`);
  });
  await check('logout in one tab removes previous protected data on next request',async()=>{const second=await b.tab(x.origin);await second.nav('/patients');await second.wait(`!![...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='로그아웃')`);await page.click('body','로그아웃');await second.command('Page.reload');await second.wait(`location.pathname.includes('login')`);assert.equal(await second.evaluate(`document.querySelectorAll('.media-card,.media-viewer,.ai-jobs,tbody tr').length`),0);});
  console.log('M06B additional Chrome scenarios: '+count);
 }finally{await b.close();await x.close();await rm(temp,{recursive:true,force:true});console.log('CLEAN M06B public/media browser fixture');}
}catch(e){fail(e,stage);}
