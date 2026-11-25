import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import * as execution from './admin-access-run.ts';
import {createRunLifecycle} from './admin-access-lifecycle.ts';
import type {EvidenceStart} from './admin-access-support.ts';
import type {ReviewTarget} from './target.ts';
import type {ResourceSnapshot} from './admin-access-resources.ts';
const start:EvidenceStart={head:'head',dirty:true,statusSha256:'hash',hashes:{source:'hash'},command:['node','tool.ts'],startedAt:'start',nodeVersion:'v24.15.0',executorRole:'DEVELOPMENT_OPERATIONS'};
const manifest=JSON.stringify({token:'5991dbcf-0000-4000-8000-000000000001',project:'outfoot-ui23-5991dbcf',systemId:'123',ports:{api:62550,pg:62551,s3:62552}});
const emptyGroup={containers:[],networks:[],volumes:[],presence:{containers:'absent' as const,networks:'absent' as const,volumes:'absent' as const}};
const baseline:ResourceSnapshot={target:emptyGroup,protected:{containers:[{id:'a'.repeat(64),name:'outfoot-ui23-5991dbcf-postgres-1',state:'running'}],networks:[{id:'c'.repeat(64),name:'outfoot-ui23-5991dbcf_local',state:'present'}],volumes:[],presence:{containers:'present',networks:'present',volumes:'absent'}},launchd:{id:'123',name:'com.outfoot.ui23.local-user-test-20261110',state:'running',exitStatus:0}};
function setup(limits:{drainMs?:number;cleanupMs?:number}={}){
 const calls:string[]=[],signals=new EventEmitter(),life=createRunLifecycle(signals,limits);
 const target={
  load:async()=>({token:'00000000-0000-4000-8000-000000000001',project:'outfoot-ui23-00000000',systemId:'999',ports:{api:63000,pg:63001,s3:63002},containers:{postgres:'d'.repeat(64),s3:'e'.repeat(64)}}),
  docker:async(args:string[])=>{assert.equal(args[0],'inspect');return JSON.stringify({Id:args.at(-1),State:{Status:'running',Running:true,Paused:false,Restarting:false}});},
  certificates:async()=>Object.fromEntries(['ca','postgres','s3'].map(n=>[n,{valid:true,validFrom:'2000-01-01T00:00:00Z',validTo:'2100-01-01T00:00:00Z'}])),
  attest:async()=>{calls.push('attest');},
 } as unknown as ReviewTarget;
 let observations=0;
 return {calls,signals,life,args:{tool:'check' as const,start,target,life,
  readProtected:async()=>manifest,
  observe:async()=>{calls.push(++observations===1?'before':'after');return baseline;},
  verifySource:async()=>true,
  work:async(run:execution.ReviewRun)=>{calls.push('work');run.cleanup.push({name:'restore',run:async()=>{calls.push('cleanup');}});run.check(true,'synthetic');},
 }};
}
test('session orchestration observes before work and after cleanup without real transports',async()=>{
 assert.equal(typeof execution.executeAdminAccessSession,'function');const s=setup();
 try{const r=await execution.executeAdminAccessSession(s.args);assert.deepEqual(s.calls,['before','attest','work','cleanup','after']);assert.equal(r.report.exitCode,0);assert.equal(r.retainLock,false);}finally{s.life.dispose();}
});
test('failed work still cleans and compares resources; unexpected change records STOP',async()=>{
 assert.equal(typeof execution.executeAdminAccessSession,'function');const s=setup();let n=0;
 s.args.observe=async()=>++n===1?baseline:{...baseline,launchd:{...baseline.launchd,id:'999'}};
 s.args.work=async run=>{run.cleanup.push({name:'restore',run:async()=>{s.calls.push('cleanup');}});throw Error('SYNTHETIC_WORK_FAILED');};
 try{const r=await execution.executeAdminAccessSession(s.args);assert.equal(r.report.exitCode,1);assert.equal(n,2);assert.ok(s.calls.includes('cleanup'));assert.equal((r.report.details.resourceComparison as {classification:string}).classification,'CHANGED');assert.equal(r.report.decision,'STOP');assert.equal(r.retainLock,false);}finally{s.life.dispose();}
});
test('missing initial inventory prevents work, attempts after observation and never reports preservation',async()=>{
 assert.equal(typeof execution.executeAdminAccessSession,'function');const s=setup();let n=0;
 s.args.observe=async()=>{if(++n===1)throw Error('SYNTHETIC_OBSERVATION_FAILED');return baseline;};
 try{const r=await execution.executeAdminAccessSession(s.args);assert.equal(n,2);assert.equal(s.calls.includes('work'),false);assert.equal(r.report.exitCode,1);assert.equal((r.report.details.resourceComparison as {classification:string}).classification,'UNAVAILABLE');assert.equal(r.retainLock,false);}finally{s.life.dispose();}
});
test('signal blocks the next synthetic operation and evidence preserves the interruption',async()=>{
 assert.equal(typeof execution.executeAdminAccessSession,'function');const s=setup();let next=false;
 s.args.work=async run=>{run.cleanup.push({name:'restore',run:async()=>{s.calls.push('cleanup');}});await run.step(async()=>{s.signals.emit('SIGINT');});await run.step(async()=>{next=true;});};
 try{const r=await execution.executeAdminAccessSession(s.args);assert.equal(next,false);assert.equal(r.report.exitCode,1);assert.equal((r.report.details.interruption as {signal:string}).signal,'SIGINT');assert.ok(s.calls.includes('after'));assert.ok(s.calls.includes('cleanup'));}finally{s.life.dispose();}
});
test('signal during cleanup records the cleanup stage and still compares resources',async()=>{
 const s=setup();
 s.args.work=async run=>{run.cleanup.push({name:'restore',run:async()=>{s.signals.emit('SIGTERM');}});};
 try{const r=await execution.executeAdminAccessSession(s.args);assert.equal(r.report.exitCode,1);assert.equal(r.report.failureStage,'CLEANUP');assert.equal(r.report.failure?.identifier,'ADMIN_ACCESS_INTERRUPTED');assert.ok(s.calls.includes('after'));}finally{s.life.dispose();}
});
test('ledger continues with protected resources absent and launchd unloaded on both observations',async()=>{
 const s=setup();const absent={...baseline,protected:emptyGroup,launchd:{id:'none',name:baseline.launchd.name,state:'unloaded' as const,exitStatus:null}};
 s.args.observe=async()=>absent;
 const args={...s.args,tool:'ledger' as const,work:async(run:execution.ReviewRun)=>{await s.args.work(run);run.assessment={decision:'READY',missing:{migrations:[],roleMigrations:[]},reasons:[]};}};
 try{const r=await execution.executeAdminAccessSession(args);assert.ok(s.calls.includes('work'));assert.equal(r.report.exitCode,0);assert.equal(r.retainLock,false);}finally{s.life.dispose();}
});
test('source mismatch stops but releases the lock after completed cleanup',async()=>{
 const s=setup();s.args.verifySource=async()=>false;
 try{const r=await execution.executeAdminAccessSession(s.args);assert.equal(r.report.exitCode,1);assert.equal(r.retainLock,false);assert.deepEqual((r.report.details.lock as {reasons:string[]}).reasons,[]);}finally{s.life.dispose();}
});
test('individual cleanup failure retains the lock with an explicit reason',async()=>{
 const s=setup();s.args.work=async run=>{run.cleanup.push({name:'restore',run:async()=>{throw Error('SYNTHETIC_RESTORE_FAILED');}});};
 try{const r=await execution.executeAdminAccessSession(s.args);assert.equal(r.report.exitCode,1);assert.equal(r.retainLock,true);assert.ok((r.report.details.lock as {reasons:string[]}).reasons.includes('CLEANUP_FAILED_restore'));}finally{s.life.dispose();}
});
test('work-drain and cleanup timeouts keep the lock without concurrent cleanup',async()=>{
 for(const phase of ['work','cleanup']){
  const s=setup({drainMs:10,cleanupMs:10});let resolve!:()=>void;const pending=new Promise<void>(r=>{resolve=r;});let cleanup=0;
  s.args.work=async run=>{run.cleanup.push({name:'restore',run:async()=>{cleanup++;if(phase==='cleanup')await pending;}});if(phase==='work'){s.signals.emit('SIGTERM');await pending;}};
  try{const r=await execution.executeAdminAccessSession(s.args);assert.equal(r.report.exitCode,1);assert.equal(r.retainLock,true);assert.equal(r.terminate,true);assert.ok((r.report.details.lock as {reasons:string[]}).reasons.length>0);if(phase==='work')assert.equal(cleanup,0);}finally{resolve();s.life.dispose();}
 }
});
test('forced termination synchronously writes complete summary and failure before exiting',()=>{
 const events:string[]=[];
 execution.flushAdminOutput(true,[{fd:1,text:'{"decision":"STOP"}'},{fd:2,text:'{"event":"ADMIN_ACCESS_TOOL_FAILED"}'}],{
  writeSync:(fd,bytes)=>{events.push(fd+':'+bytes.toString());return bytes.length;},write:()=>{assert.fail('async output before forced exit');},exit:code=>{events.push('exit:'+code);},
 });
 assert.deepEqual(events,['1:{"decision":"STOP"}\n','2:{"event":"ADMIN_ACCESS_TOOL_FAILED"}\n','exit:1']);
});
test('forced output retries partial writes; failed output never exposes its error',()=>{
 let output='',exit=0;
 execution.flushAdminOutput(true,[{fd:1,text:'fixed'}],{writeSync:(_fd,bytes)=>{output+=bytes.subarray(0,1).toString();return 1;},write:()=>assert.fail(),exit:()=>{exit++;}});
 assert.equal(output,'fixed\n');assert.equal(exit,1);
 const lines:string[]=[];
 execution.flushAdminOutput(true,[{fd:1,text:'fixed'}],{writeSync:(fd,bytes)=>{if(fd===1)throw Error('private input SQL token');lines.push(bytes.toString());return bytes.length;},write:()=>assert.fail(),exit:()=>{exit++;}});
 assert.equal(exit,2);assert.deepEqual(lines,['{"event":"ADMIN_ACCESS_OUTPUT_FAILED"}\n']);
});
test('settled completion uses ordinary output without forcing exit',()=>{
 const lines:string[]=[];
 execution.flushAdminOutput(false,[{fd:1,text:'summary'}],{writeSync:()=>assert.fail(),write:(fd,line)=>{lines.push(fd+':'+line);},exit:()=>assert.fail()});
 assert.deepEqual(lines,['1:summary']);
});
test('evidence storage failure and timeout retain the lock, while successful storage does not',async()=>{
 const ok=await execution.persistAdminEvidence(async()=>{},10);assert.equal(ok.ok,true);assert.equal(ok.retainLock,false);
 const failed=await execution.persistAdminEvidence(async()=>{throw Error('secret SQL');},10);assert.equal(failed.ok,false);assert.equal(failed.retainLock,true);assert.equal(failed.reason,'EVIDENCE_WRITE_FAILED');assert.equal(JSON.stringify(failed).includes('secret'),false);
 let resolve!:()=>void;const pending=new Promise<void>(r=>{resolve=r;});
 try{const timeout=await execution.persistAdminEvidence(()=>pending,10);assert.equal(timeout.ok,false);assert.equal(timeout.retainLock,true);assert.equal(timeout.terminate,true);assert.equal(timeout.reason,'EVIDENCE_WRITE_TIMEOUT');}finally{resolve();}
});
