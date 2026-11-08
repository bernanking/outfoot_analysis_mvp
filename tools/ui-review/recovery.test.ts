import {it} from 'node:test';
import assert from 'node:assert/strict';
import {runRecovery,type RecoveryBackend} from './recovery.ts';
import {assessRecovery} from './recovery-policy.ts';
import type {State} from './safety.ts';
const s={version:1,token:'11111111-1111-4111-8111-111111111111',project:'outfoot-ui23-11111111',ports:{api:52141,pg:52142,s3:52143},systemId:'',prepared:false,containers:{},images:{postgres:'sha256:'+'a'.repeat(64),s3:'sha256:'+'b'.repeat(64)},composeHash:'',files:{}} as State;
function fixture(){const calls:string[]=[];let approved=true;let snapshot=assessRecovery(s,{stateHash:'a'.repeat(64),fileHash:'b'.repeat(64),containers:[],volumes:[],networks:[],tags:{},runtime:null,locks:{command:false,serve:false,workspace:false},certificates:'expired',warnings:[]});
 const b:RecoveryBackend={inspect:async own=>{calls.push(own?'inspect-owned':'inspect-read');return snapshot;},lock:async f=>{calls.push('lock');return f();},confirm:async()=>{calls.push('confirm');return approved;},stopRuntime:async()=>{calls.push('stop-api');},stopContainers:async()=>{calls.push('stop-containers');},archive:async()=>{calls.push('archive');return 'history-id';},prepare:async()=>{calls.push('prepare');return {...s,token:'22222222-2222-4222-8222-222222222222',project:'outfoot-ui23-22222222',prepared:true,systemId:'1',containers:{postgres:'a'.repeat(64),s3:'b'.repeat(64)},composeHash:'c'.repeat(64)};}};
 return {b,calls,set approved(v:boolean){approved=v;},get snapshot(){return snapshot;},set snapshot(v){snapshot=v;}};
}
it('diagnose only reads and never asks approval, locks, stops, archives or prepares',async()=>{const f=fixture();const r=await runRecovery('diagnose',f.b);assert.deepEqual(f.calls,['inspect-read']);assert.ok(!JSON.stringify(r).includes('password'));});
it('denied approval and changed state never mutate resources',async()=>{
 const f=fixture();f.approved=false;await assert.rejects(()=>runRecovery('recover-stop',f.b),/UI23_RECOVERY_APPROVAL_REQUIRED/);assert.ok(!f.calls.includes('stop-containers'));
 const g=fixture();g.b.confirm=async()=>{g.snapshot={...g.snapshot,fingerprint:'changed'};return true;};await assert.rejects(()=>runRecovery('recreate',g.b),/UI23_RECOVERY_CHANGED/);assert.ok(!g.calls.includes('archive'));assert.ok(!g.calls.includes('prepare'));
});
it('recover-stop orders verified API shutdown before container stop and never archives or creates',async()=>{
 const f=fixture();f.snapshot={...f.snapshot,runtime:{pid:1,childPid:2},recreateAllowed:false};f.b.stopRuntime=async()=>{f.calls.push('stop-api');f.snapshot={...f.snapshot,runtime:null,recreateAllowed:true};};await runRecovery('recover-stop',f.b);assert.ok(f.calls.indexOf('stop-api')<f.calls.indexOf('stop-containers'));assert.ok(!f.calls.includes('archive'));assert.ok(!f.calls.includes('prepare'));
 const g=fixture();g.snapshot={...g.snapshot,runtime:{pid:1,childPid:2},recreateAllowed:false};g.b.stopRuntime=async()=>{throw Error('UI23_API_STOP_TIMEOUT');};await assert.rejects(()=>runRecovery('recover-stop',g.b),/UI23_API_STOP_TIMEOUT/);assert.ok(!g.calls.includes('stop-containers'));
});
it('recreate requires a stopped target and a separate approval before archive then new prepare',async()=>{
 const f=fixture();f.snapshot={...f.snapshot,recreateAllowed:false};await assert.rejects(()=>runRecovery('recreate',f.b),/UI23_RECOVERY_NOT_STOPPED/);assert.ok(!f.calls.includes('confirm'));assert.ok(!f.calls.includes('archive'));
 const g=fixture();await runRecovery('recreate',g.b);assert.deepEqual(g.calls,['lock','inspect-owned','confirm','inspect-owned','archive','prepare']);
});
it('archive and preparation failures never roll back, delete, retry or report success',async()=>{
 const f=fixture();f.b.archive=async()=>{throw Error('archive failed');};await assert.rejects(()=>runRecovery('recreate',f.b),/archive failed/);assert.ok(!f.calls.includes('prepare'));
 const g=fixture();g.b.prepare=async()=>{g.calls.push('prepare');throw Error('prepare failed');};await assert.rejects(()=>runRecovery('recreate',g.b),/UI23_RECOVERY_PREPARE_FAILED/);assert.equal(g.calls.filter(x=>x==='archive').length,1);assert.equal(g.calls.filter(x=>x==='prepare').length,1);
});
