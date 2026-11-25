import {it} from 'node:test';
import assert from 'node:assert/strict';
import {waitForPostgres} from './postgres-readiness.ts';
const id='a'.repeat(64);
it('ignores the initialization socket server until the final TCP listener is ready',async()=>{
 let phase='temporary',waits=0;const calls:string[][]=[];
 await waitForPostgres(id,async args=>{
  calls.push(args);
  if(phase==='temporary'&&args.includes('-h'))throw Error('TCP not ready');
  return 'accepting connections';
 },async ms=>{assert.equal(ms,500);waits++;phase='final';});
 assert.equal(phase,'final');assert.equal(waits,1);assert.equal(calls.length,2);
 for(const args of calls)assert.deepEqual(args,['exec',id,'pg_isready','-h','127.0.0.1','-U','outfoot_bootstrap','-d','outfoot_m02a']);
});
it('stops after bounded read-only probes when final TCP readiness never arrives',async()=>{
 let probes=0,waits=0;
 await assert.rejects(()=>waitForPostgres(id,async args=>{assert.equal(args[2],'pg_isready');probes++;throw Error('unavailable');},async()=>{waits++;}),/UI23_DATABASE_START/);
 assert.equal(probes,60);assert.equal(waits,60);
});
it('does not retry or sleep after the final listener is immediately ready',async()=>{
 let probes=0,waits=0;await waitForPostgres(id,async()=>{probes++;return 'ready';},async()=>{waits++;});
 assert.equal(probes,1);assert.equal(waits,0);
});
