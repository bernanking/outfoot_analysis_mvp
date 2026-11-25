import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {mkdtemp,readFile,stat,rm,realpath,access} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import * as lifecycle from './admin-access-lifecycle.ts';
const deferred=()=>{let resolve!:()=>void;const promise=new Promise<void>(r=>{resolve=r;});return {promise,resolve};};
const original={userId:'00000000-0000-4000-8000-000000000001',organizationId:'00000000-0000-4000-8000-000000000002',authId:'00000000-0000-4000-8000-000000000003',role:'PRACTITIONER' as const,status:'INACTIVE' as const};
const runId='00000000-0000-4000-8000-000000000004';
test('SIGINT waits for active work, prevents next operation and cleans only once',async()=>{
 assert.equal(typeof lifecycle.createRunLifecycle,'function');
 const signals=new EventEmitter(),life=lifecycle.createRunLifecycle(signals),active=deferred(),started=deferred(),calls:string[]=[];
 const result=life.execute(async()=>{await life.step(async()=>{calls.push('active');started.resolve();await active.promise;calls.push('settled');});await life.step(async()=>{calls.push('forbidden');});},()=>[{name:'rollback',run:async()=>{calls.push('rollback');}},{name:'restore',run:async()=>{calls.push('restore');}}]);
 await started.promise;signals.emit('SIGINT');signals.emit('SIGTERM');
 assert.deepEqual(calls,['active']);active.resolve();const report=await result;
 assert.deepEqual(calls,['active','settled','rollback','restore']);assert.equal(report.failure?.identifier,'ADMIN_ACCESS_INTERRUPTED');
 assert.deepEqual(report.interruption,{signal:'SIGINT',count:2});assert.equal(report.retainLock,false);life.dispose();
 assert.equal(signals.listenerCount('SIGINT'),0);
});
test('SIGTERM on a failing operation retains failure and still uses single cleanup',async()=>{
 assert.equal(typeof lifecycle.createRunLifecycle,'function');
 const signals=new EventEmitter(),life=lifecycle.createRunLifecycle(signals);let cleaned=0;
 const result=await life.execute(async()=>{signals.emit('SIGTERM');throw Error('SYNTHETIC_WORK_FAILED');},()=>[{name:'restore',run:async()=>{cleaned++;}}]);
 assert.equal(cleaned,1);assert.equal(result.failure?.identifier,'SYNTHETIC_WORK_FAILED');assert.equal(result.interruption?.signal,'SIGTERM');life.dispose();
});
test('signal during normal-completion cleanup cannot produce success or duplicate cleanup',async()=>{
 assert.equal(typeof lifecycle.createRunLifecycle,'function');
 const signals=new EventEmitter(),life=lifecycle.createRunLifecycle(signals);let cleaned=0;
 const r=await life.execute(async()=>{},()=>[{name:'close',run:async()=>{cleaned++;signals.emit('SIGINT');signals.emit('SIGINT');}}]);
 assert.equal(cleaned,1);assert.equal(r.failure?.identifier,'ADMIN_ACCESS_INTERRUPTED');assert.equal(r.interruption?.count,2);life.dispose();
});
test('rollback and individual cleanup failures are bounded identifiers and do not skip settled steps',async()=>{
 assert.equal(typeof lifecycle.createRunLifecycle,'function');
 const life=lifecycle.createRunLifecycle(new EventEmitter());let closed=0;
 const r=await life.execute(async()=>{},()=>[{name:'rollback',run:async()=>{throw Error('SYNTHETIC_ROLLBACK_FAILED');}},{name:'restore',run:async()=>{throw Error('password=do-not-log');}},{name:'close',run:async()=>{closed++;}}]);
 assert.equal(closed,1);assert.deepEqual(r.cleanup.map(x=>x.ok),[false,false,true]);assert.equal(r.cleanup[0]?.failure?.identifier,'SYNTHETIC_ROLLBACK_FAILED');
 assert.equal(JSON.stringify(r).includes('do-not-log'),false);assert.equal(r.exitCode,1);life.dispose();
});
test('drain timeout skips cleanup while work is active, retains lock and denies late new work',async()=>{
 assert.equal(typeof lifecycle.createRunLifecycle,'function');
 const signals=new EventEmitter(),life=lifecycle.createRunLifecycle(signals,{drainMs:15,cleanupMs:15}),active=deferred(),started=deferred();let cleaned=0,next=0;
 const p=life.execute(async()=>{await life.step(async()=>{started.resolve();await active.promise;});await life.step(async()=>{next++;});},()=>[{name:'restore',run:async()=>{cleaned++;}}]);
 await started.promise;signals.emit('SIGTERM');const r=await p;
 assert.equal(r.retainLock,true);assert.equal(r.exitCode,1);assert.equal(r.failure?.identifier,'ADMIN_ACCESS_DRAIN_TIMEOUT');assert.equal(cleaned,0);
 active.resolve();await new Promise(r=>setImmediate(r));assert.equal(next,0);life.dispose();
});
test('cleanup timeout never overlaps another step and explicitly marks uncertainty',async()=>{
 assert.equal(typeof lifecycle.createRunLifecycle,'function');
 const life=lifecycle.createRunLifecycle(new EventEmitter(),{cleanupMs:15}),hang=deferred();let next=0;
 const r=await life.execute(async()=>{},()=>[{name:'restore',run:()=>hang.promise},{name:'close',run:async()=>{next++;}}]);
 assert.equal(next,0);assert.equal(r.retainLock,true);assert.equal(r.exitCode,1);assert.equal(r.cleanup[0]?.failure?.identifier,'ADMIN_ACCESS_CLEANUP_TIMEOUT');assert.equal(r.cleanup[1]?.skipped,true);hang.resolve();life.dispose();
});
test('successful execution cleans once and closes work checkpoints',async()=>{
 assert.equal(typeof lifecycle.createRunLifecycle,'function');
 const life=lifecycle.createRunLifecycle(new EventEmitter());let n=0;
 const r=await life.execute(async()=>{await life.step(async()=>{n++;});},()=>[{name:'close',run:async()=>{n++;}}]);
 assert.equal(n,2);assert.equal(r.exitCode,0);assert.throws(()=>life.checkpoint(),/ADMIN_ACCESS_RUN_CLOSED/);life.dispose();
});
test('a failed check drains tracked concurrent queries before rollback cleanup',async()=>{
 const life=lifecycle.createRunLifecycle(new EventEmitter()),query=deferred(),started=deferred();let cleaned=false;
 const p=life.execute(async()=>{void life.step(()=>query.promise);started.resolve();throw Error('CHECK_ABORTED');},()=>[{name:'rollback',run:async()=>{cleaned=true;}}]);
 await started.promise;await new Promise(r=>setImmediate(r));assert.equal(cleaned,false);
 query.resolve();const r=await p;assert.equal(cleaned,true);assert.equal(r.exitCode,1);life.dispose();
});
test('account recovery is persisted privately before mutation and restores exact original role/status once',async()=>{
 assert.equal(typeof lifecycle.prepareAccountRecovery,'function');
 const dir=await realpath(await mkdtemp(join(tmpdir(),'outfoot-recovery-test-')));try{
  let restored:unknown,restores=0;
  const input={...original,password:'not-recorded',token:'not-recorded'};
  const recovery=await lifecycle.prepareAccountRecovery(dir,runId,input,async value=>{restored=value;restores++;});
  assert.equal((await stat(join(dir,recovery.file))).mode&0o777,0o600);
  const body=await readFile(join(dir,recovery.file),'utf8');assert.equal(body.includes('not-recorded'),false);assert.deepEqual(JSON.parse(body).account,original);
  await recovery.change(async()=>{await access(join(dir,recovery.file));});await recovery.restore();await recovery.restore();
  assert.deepEqual(restored,original);assert.equal(restores,1);
  await assert.rejects(()=>lifecycle.prepareAccountRecovery(dir,runId,original,async()=>{}));assert.equal(await readFile(join(dir,recovery.file),'utf8'),body);
 }finally{await rm(dir,{recursive:true,force:true});}
});
test('failed role mutation still requires restoration, and failed restoration is not silently retried',async()=>{
 assert.equal(typeof lifecycle.prepareAccountRecovery,'function');
 const dir=await realpath(await mkdtemp(join(tmpdir(),'outfoot-recovery-test-')));try{
  let calls=0;const r=await lifecycle.prepareAccountRecovery(dir,runId,original,async()=>{calls++;throw Error('SYNTHETIC_RESTORE_FAILED');});
  await assert.rejects(()=>r.change(async()=>{throw Error('SYNTHETIC_RESPONSE_LOST');}));
  await assert.rejects(()=>r.restore());await assert.rejects(()=>r.restore());assert.equal(calls,1);
 }finally{await rm(dir,{recursive:true,force:true});}
});
test('admin lock preserves existing and uncertain locks; only its settled owned lock is released',async()=>{
 assert.equal(typeof lifecycle.withAdminRunLock,'function');
 const dir=await realpath(await mkdtemp(join(tmpdir(),'outfoot-lock-test-')));try{
  await lifecycle.withAdminRunLock(dir,async()=>{},()=>false);await assert.rejects(()=>access(join(dir,'command.lock')));
  await lifecycle.withAdminRunLock(dir,async()=>{},()=>true);await access(join(dir,'command.lock'));
  let ran=false;await assert.rejects(()=>lifecycle.withAdminRunLock(dir,async()=>{ran=true;},()=>false),/UI23_BUSY/);assert.equal(ran,false);await access(join(dir,'command.lock'));
 }finally{await rm(dir,{recursive:true,force:true});}
});
