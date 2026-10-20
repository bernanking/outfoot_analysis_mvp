import assert from 'node:assert/strict';
import {join} from 'node:path';
import {sourceTarget as source} from './target.ts';
import {loadControl,controlDir,restored,stopped,privateWrite} from './restore-store.ts';
import {recoveryImage} from './recovery-image.ts';
import {until} from './fixture.ts';
import {fail} from './e2e-support.ts';
let stage='worker setup',count=0;
try{
 const c=await loadControl(),s=await restored.load(),q=JSON.parse(await source.privateRead(join(controlDir,'scenario.json')));assert.equal(q.batch,c.batch);await stopped(source,await source.load());await stopped(restored,s,['worker','worker2']);
 const gate=JSON.parse(await restored.privateRead(join(restored.dir,'execution.json')));assert.equal(gate.state,'VERIFIED');assert.equal(gate.target,s.token);assert.equal(gate.batch,c.batch);
 await assert.rejects(source.compose(await source.load(),['start','worker']));
 const db=await restored.connect(s),harness=await recoveryImage(s,restored);
 try{
  for(const item of q.cases){const [r]=await db.unsafe(`select status,attempt,dispatch_state from ${item.kind}_jobs where id=$1`,[item.id]);assert.equal(r!.status,item.point==='QUEUED'?'QUEUED':'RUNNING');assert.equal(r!.attempt,item.point==='QUEUED'?0:1);assert.equal(r!.dispatch_state,['A','QUEUED'].includes(item.point)?'NOT_SENT':'SENDING');}count++;console.log('PASS restore no invocation or job mutation before explicit Worker enable');
  await privateWrite(join(restored.dir,'execution.json'),{...gate,workerAllowed:true});const worker=await harness.launch('recovery','RUN');await until(()=>worker.read('ready'),Boolean);let last=0;const start=Date.now();
  await until(async()=>{if(Date.now()-last>20000){console.log('WAIT restored lease/retry real time '+Math.round((Date.now()-start)/1000)+'s');last=Date.now();}const states=[];for(const item of q.cases){const [r]=await db.unsafe(`select status from ${item.kind}_jobs where id=$1`,[item.id]);states.push(r!.status);}return states;},v=>v.every(s=>!['QUEUED','RUNNING'].includes(s)),240000);
  const calls=(await worker.read('calls')).split('\n').filter(Boolean).map(l=>JSON.parse(l));
  for(const item of q.cases){stage=item.kind+' '+item.point;const [r]=await db.unsafe(`select status,attempt,dispatch_state from ${item.kind}_jobs where id=$1`,[item.id]);const sent=['B','C'].includes(item.point);assert.equal(r!.status,sent?'OUTCOME_UNKNOWN':'SUCCEEDED');assert.equal(r!.attempt,item.point==='A'?2:1);assert.equal(calls.filter(call=>call.id===item.id).length,sent?0:1);if(item.lockToken){const result=await db.begin(async tx=>{await tx`set local role outfoot_worker`;return tx.unsafe(item.kind==='ai'?'select finish_ai_job($1,$2,null,\'PROVIDER_FAILED\',null,null) as ok':'select finish_footprint_job($1,$2,null,\'PROVIDER_FAILED\') as ok',[item.id,item.lockToken]);});assert.equal(result[0]!.ok,false);}count++;console.log('PASS restored Worker '+stage+' attempt dispatch calls fencing');}
  assert.equal(await worker.stop(),0);await privateWrite(join(controlDir,'worker-results.json'),{checks:count,seconds:(Date.now()-start)/1000,calls,observedAt:new Date().toISOString(),sourceCalls:q.cases.map((x:{id:string;calls:number})=>({id:x.id,calls:x.calls}))});
 }finally{await db.end({timeout:2});await harness.close();await privateWrite(join(restored.dir,'execution.json'),{...gate,workerAllowed:false});}
 console.log('M06C restored Worker checks: '+count);
}catch(e){fail(e,stage);}
