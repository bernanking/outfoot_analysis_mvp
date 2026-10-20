// Actual container/test-container execution; clock/exception injection explicitly separated.
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {readdir,readFile} from 'node:fs/promises';
import {fixture,until} from './fixture.ts';
import {compose,docker,sleep} from './target.ts';
import {recoveryImage} from './recovery-image.ts';
import {createStaff,job,fail} from './e2e-support.ts';
import {migrationFiles} from '../../db/postgres/tools/migrate.ts';
let stage='setup',count=0;const check=async(name:string,fn:()=>Promise<void>)=>{stage=name;await fn();count++;console.log('PASS Worker boundary '+name);};
try{
 const x=await fixture(),h=await recoveryImage(x.s),peer=await createStaff(x);
 const row=async(kind:string,id:string)=>(await x.owner.unsafe(`select * from ${kind}_jobs where id=$1`,[id]))[0]!;
 const request=async(id:string,kind:string)=>{await x.approve(id);const r=await x.call(`/consultations/${id}/${kind}-jobs`,'POST',{version:await x.version(id),idempotencyKey:randomUUID()},x.staff.cookie);assert.equal(r.status,202);return r.json.data.job;};
 try{
  await check('immutable migration and role checksums match this attested cluster',async()=>{
   const expected=(await migrationFiles()).map(f=>({name:f.name,sha256:f.sha256}));assert.deepEqual(Array.from(await x.owner`select name,sha256 from outfoot_migrations.applied order by name`),expected);
   const roles=await Promise.all((await readdir('db/postgres/role-migrations')).filter(f=>f.endsWith('.sql')).sort().map(async name=>({name,sha256:createHash('sha256').update(await readFile('db/postgres/role-migrations/'+name)).digest('hex')})));assert.deepEqual(Array.from(await x.owner`select name,sha256 from outfoot_control.role_migrations order by name`),roles);
  });
  await check('actual restricted Worker connection cannot read secrets forge approvals or escalate',async()=>{const p=await h.launch('footprint','PERMS');assert.equal(await docker(['wait',p.id]),'0');assert.ok((await docker(['logs',p.id])).includes('PERMISSIONS_DENIED'));});
  for(const kind of ['footprint','ai'] as const){
   await compose(x.s,['stop','worker','worker2']);
   await check(kind+' runAfter enforced by actual production polling with three-second synthetic schedule',async()=>{const c=await x.prepare(),j=await request(c.id,kind);await x.owner.unsafe(`update ${kind}_jobs set run_after=clock_timestamp()+interval '3 seconds' where id=$1`,[j.id]);await compose(x.s,['start','worker','worker2']);await sleep(500);assert.equal((await row(kind,j.id)).attempt,0);await until(()=>row(kind,j.id),r=>r.status==='SUCCEEDED');await compose(x.s,['stop','worker','worker2']);});
   await check(kind+' safe pre-send exception schedules 60/300 seconds and caps attempts at three',async()=>{
    const c=await x.prepare(),j=await request(c.id,kind);
    for(let n=1;n<=3;n++){const p=await h.launch(kind,'SAFE');assert.equal(await docker(['wait',p.id]),'0');const r=await row(kind,j.id);assert.equal(r.attempt,n);assert.equal(r.dispatch_state,'NOT_SENT');if(n<3){assert.equal(r.status,'QUEUED');const delta=new Date(r.run_after).getTime()-Date.now();assert.ok(delta>(n===1?50000:290000));await x.owner.unsafe(`update ${kind}_jobs set run_after=clock_timestamp()-interval '1 second' where id=$1`,[j.id]);}else{assert.equal(r.status,'FAILED');assert.equal(r.error_code,'MAX_ATTEMPTS');}}
   });
   for(const change of ['ASSIGNEE','STAFF','ORGANIZATION'] as const)await check(kind+' '+change+' change between claim and dispatch revokes send',async()=>{
    const c=await x.prepare(),j=await request(c.id,kind),p=await h.launch(kind,'A');await until(async()=>(await p.read('point.json')).length,Boolean);
    try{if(change==='ASSIGNEE')assert.equal((await x.call('/consultations/'+c.id,'PATCH',{version:await x.version(c.id),practitionerId:peer.user.id})).status,200);
     if(change==='STAFF'){const [v]=await x.owner`select version from app_users where id=${x.staff.user.id}`;assert.equal((await x.call('/admin/users/'+x.staff.user.id,'PATCH',{version:v!.version,status:'INACTIVE'},x.adminCookie,randomUUID())).status,200);}
     if(change==='ORGANIZATION')await x.owner`update organizations set status='INACTIVE' where id=${x.org}`;
     await p.release();assert.equal(await docker(['wait',p.id]),'0');const r=await row(kind,j.id);assert.equal(r.dispatch_state,'NOT_SENT');assert.equal(r.error_code,'ACCESS_REVOKED');assert.equal((await p.read('calls')).length,0);
    }finally{if(change==='ORGANIZATION')await x.owner`update organizations set status='ACTIVE' where id=${x.org}`;if(change==='STAFF'){const [v]=await x.owner`select version from app_users where id=${x.staff.user.id}`;assert.equal((await x.call('/admin/users/'+x.staff.user.id,'PATCH',{version:v!.version,status:'ACTIVE'},x.adminCookie,randomUUID())).status,200);assert.equal((await x.call('/me','GET',undefined,x.staff.cookie)).status,401);x.staff.cookie=await x.login(x.staff.user.loginId,x.staff.temporaryPassword);}}
   });
   for(const target of ['result','audit'])await check(kind+' '+target+' failure rolls back output and recovers as unknown without re-call',async()=>{
    const c=await x.prepare(),j=await request(c.id,kind),table=target==='result'?kind+'_jobs':'audit_logs',condition=target==='result'?`id<>'${j.id}'::uuid or status<>'SUCCEEDED'`:`entity_id<>'${j.id}'::uuid`;await x.owner.unsafe(`alter table ${table} add constraint m06b_worker_fault check(${condition}) not valid`);
    let p:Awaited<ReturnType<typeof h.launch>>|undefined;
    try{p=await h.launch(kind,'RUN');assert.equal(await docker(['wait',p.id]),'1');const r=await row(kind,j.id);assert.equal(r.status,'RUNNING');assert.equal(r.dispatch_state,'SENDING');assert.equal(r.result,null);assert.equal((await p.read('calls')).trim().split('\n').filter(Boolean).length,1);assert.equal(Number((await x.owner`select count(*) from audit_logs where entity_id=${j.id}`)[0]!.count),0);}finally{await x.owner.unsafe(`alter table ${table} drop constraint m06b_worker_fault`);}
    // Explicit clock injection here; real 120s lease was measured in recovery.ts.
    await x.owner.unsafe(`update ${kind}_jobs set locked_until=clock_timestamp()-interval '1 second' where id=$1`,[j.id]);await compose(x.s,['start','worker','worker2']);await until(()=>row(kind,j.id),r=>r.status==='OUTCOME_UNKNOWN');assert.equal((await p!.read('calls')).trim().split('\n').filter(Boolean).length,1);await compose(x.s,['stop','worker','worker2']);
   });
   await compose(x.s,['start','worker','worker2']);
   await check(kind+' actual terminal failures invalid output refusal and explicit retries preserve source',async()=>{
    for(const scenario of kind==='ai'?['INPUT_INCOMPLETE','NOT_CONFIGURED','FAILED','REFUSED','INVALID_STRUCTURE','INVALID_EVIDENCE','INJECTION']:['INPUT_INCOMPLETE','NOT_CONFIGURED','FAILED']){
     const c=await x.prepare(),j=await job(x,c.id,kind,scenario),before=await row(kind,j.id);assert.equal(before.attempt,1);assert.equal(before.dispatch_state,'RESPONSE_STORED');assert.equal(j.status,scenario==='INJECTION'?'SUCCEEDED':scenario==='NOT_CONFIGURED'?'NOT_CONFIGURED':'FAILED');
     if(j.status==='FAILED'){await x.owner.unsafe(`update ${kind}_synthetic_approvals set scenario='SUCCESS' where consultation_id=$1 and version=$2`,[c.id,await x.version(c.id)]);const body={version:await x.version(c.id),idempotencyKey:randomUUID(),retryOf:j.id,acknowledgeDuplicate:true},r=await x.call(`/consultations/${c.id}/${kind}-jobs`,'POST',body,x.staff.cookie);assert.equal(r.status,202);assert.equal((await x.call(`/consultations/${c.id}/${kind}-jobs`,'POST',body,x.staff.cookie)).json.data.job.id,r.json.data.job.id);await until(()=>row(kind,r.json.data.job.id),v=>v.status==='SUCCEEDED');assert.deepEqual(await row(kind,j.id),before);}
    }
   });
  }
  console.log('M06B Worker boundary scenarios: '+count);
 }finally{await h.close();await compose(x.s,['start','worker','worker2']);await x.close();console.log('CLEAN M06B Worker boundary fixtures');}
}catch(e){fail(e,stage);}
