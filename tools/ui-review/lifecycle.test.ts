import {it} from 'node:test';
import assert from 'node:assert/strict';
import {runAction,type Backend} from './lifecycle.ts';
import type {State} from './safety.ts';
function fixture(prepared=true){
 const calls:string[]=[];const state={prepared,project:'owned',ports:{api:52141,pg:52142,s3:52143},systemId:'1'} as State;
 const backend:Backend={prepare:async()=>{calls.push('prepare');return state;},load:async()=>{calls.push('load');return state;},lock:async f=>{calls.push('lock');return f();},attest:async()=>{calls.push('attest');},resume:async()=>{calls.push('resume');},serve:async()=>{calls.push('serve');},status:async()=>{calls.push('status');return {prepared};},stopRuntime:async()=>{calls.push('stop-api');},stopContainers:async()=>{calls.push('stop-pg-s3');}};
 return {calls,state,backend};
}
it('up cannot create an absent or incomplete target and resumes only after attestation',async()=>{
 const f=fixture();await runAction('up',f.backend);assert.deepEqual(f.calls,['lock','load','attest','resume']);
 const incomplete=fixture(false);await assert.rejects(()=>runAction('up',incomplete.backend),/UI23_NOT_PREPARED/);assert.deepEqual(incomplete.calls,['lock','load']);
 const absent=fixture();absent.backend.load=async()=>{throw Error('missing');};await assert.rejects(()=>runAction('up',absent.backend),/missing/);assert.deepEqual(absent.calls,['lock']);
});
it('stop verifies ownership before API stop and cannot stop storage while API shutdown is uncertain',async()=>{
 const f=fixture();await runAction('stop',f.backend);assert.deepEqual(f.calls,['lock','load','attest','stop-api','stop-pg-s3']);
 const mismatch=fixture();mismatch.backend.attest=async()=>{throw Error('foreign');};await assert.rejects(()=>runAction('stop',mismatch.backend),/foreign/);assert.ok(!mismatch.calls.includes('stop-api'));
 const uncertain=fixture();uncertain.backend.stopRuntime=async()=>{throw Error('uncertain');};await assert.rejects(()=>runAction('stop',uncertain.backend),/uncertain/);assert.ok(!uncertain.calls.includes('stop-pg-s3'));
});
it('status never prepares/resumes, and serve never implicitly starts storage',async()=>{
 const f=fixture();await runAction('status',f.backend);assert.deepEqual(f.calls,['load','status']);
 const server=fixture();await runAction('serve',server.backend);assert.deepEqual(server.calls,['load','serve']);
 const prepare=fixture();await runAction('prepare',prepare.backend);assert.deepEqual(prepare.calls,['prepare']);
});
