import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {fixture,until} from './fixture.ts';
import {compose,sleep} from './target.ts';
import {recoveryImage} from './recovery-image.ts';
import {fail} from './e2e-support.ts';
type TestHarness=Awaited<ReturnType<typeof recoveryImage>>;
type Child=Awaited<ReturnType<TestHarness['launch']>>;
let stage='setup',count=0;
try{
 const x=await fixture();let harness:Awaited<ReturnType<typeof recoveryImage>>|undefined;
 try{
  harness=await recoveryImage(x.s);await compose(x.s,['stop','worker','worker2']);
  const cases:{kind:'footprint'|'ai';phase:string;id:string;token:string;started:number;child:Child}[]=[];
  for(const kind of ['footprint','ai'] as const)for(const phase of ['A','B','C']){
   stage=kind+' '+phase;const c=await x.prepare(),r=await x.call(`/consultations/${c.id}/${kind}-jobs`,'POST',{version:await x.version(c.id),idempotencyKey:randomUUID()},x.staff.cookie);assert.equal(r.status,202);
   const child:Child=await harness.launch(kind,phase);
   const point=await until(async():Promise<{id:string;lockToken:string}|null>=>{const value=await child.read('point.json');return value?JSON.parse(value):null;},Boolean);
   assert.ok(point);
   assert.equal(point.id,r.json.data.job.id);const [row]=await x.owner.unsafe(`select * from ${kind}_jobs where id=$1`,[point.id]);assert.equal(row!.attempt,1);assert.equal(row!.dispatch_state,phase==='A'?'NOT_SENT':'SENDING');
   assert.equal(await child.stop('SIGKILL'),137);assert.equal((await child.read('calls')).split('\n').filter(Boolean).length,phase==='C'?1:0);
   cases.push({kind,phase,id:point.id,token:point.lockToken,started:Date.now(),child});count++;console.log('PASS container SIGKILL '+stage);
  }
  stage='real lease and retry recovery';const recovery=await harness.launch('recovery','RUN');assert.equal(await until(()=>recovery.read('ready'),Boolean),'ready');
  const start=Date.now();let last=0;
  await until(async()=>{
   if(Date.now()-last>20000){console.log('WAIT actual SQL lease/retry '+Math.round((Date.now()-start)/1000)+'s');last=Date.now();}
   const rows=[];for(const c of cases){const [r]=await x.owner.unsafe(`select status from ${c.kind}_jobs where id=$1`,[c.id]);rows.push(r!.status);}return rows;
  },rows=>rows.every(v=>!['QUEUED','RUNNING'].includes(v)),240000);
  const calls=(await recovery.read('calls')).split('\n').filter(Boolean).map(l=>JSON.parse(l));
  for(const c of cases){
   const [r]=await x.owner.unsafe(`select status,attempt,dispatch_state from ${c.kind}_jobs where id=$1`,[c.id]);assert.equal(r!.status,c.phase==='A'?'SUCCEEDED':'OUTCOME_UNKNOWN');assert.equal(r!.attempt,c.phase==='A'?2:1);assert.equal(r!.dispatch_state,c.phase==='A'?'RESPONSE_STORED':'SENDING');assert.equal(calls.filter(v=>v.id===c.id).length,c.phase==='A'?1:0);
   const [events]=await x.owner.unsafe(`select count(*)::int n from ${c.kind}_job_events where job_id=$1 and event='DISPATCHED'`,[c.id]);assert.equal(events!.n,1);
   const result=await x.owner.begin(async tx=>{await tx`set local role outfoot_worker`;return tx.unsafe(c.kind==='ai'?`select finish_ai_job($1,$2,null,'PROVIDER_FAILED',null,null) as ok`:`select finish_footprint_job($1,$2,null,'PROVIDER_FAILED') as ok`,[c.id,c.token]);});assert.equal(result[0]!.ok,false);
   count++;console.log('PASS recovered '+c.kind+' '+c.phase+' fenced late result');
  }
  assert.ok(Date.now()-Math.min(...cases.map(c=>c.started))>=120000);assert.equal(await recovery.stop(),0);count++;console.log('PASS real 120s lease / 60s retry; no timestamp edits');console.log('M06B container recovery scenarios: '+count);
 }finally{await harness?.close();await compose(x.s,['start','worker','worker2']);await sleep(300);await x.close();console.log('CLEAN M06B recovery fixtures/image/journals');}
}catch(e){fail(e,stage);}
