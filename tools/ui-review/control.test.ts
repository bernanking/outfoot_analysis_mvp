import {diagnostic} from './errors.ts';
import {it} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,realpath,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {openControl,requestControl} from './control.ts';
it('private local control authenticates the instance before status/stop and never accepts arbitrary actions',async()=>{
 const dir=await realpath(await mkdtemp('/tmp/ui23-test-'));const path=join(dir,'control.sock');let stopped=0;
 const close=await openControl(path,'run-secret',()=>({pid:123,childPid:456}),async()=>{stopped++;});
 try{
  assert.deepEqual(await requestControl(path,'run-secret','status'),{pid:123,childPid:456});
  await assert.rejects(()=>requestControl(path,'wrong','stop'),/UI23_CONTROL/);assert.equal(stopped,0);
  await assert.rejects(()=>requestControl(path,'run-secret','kill' as 'status'),/UI23_CONTROL/);assert.equal(stopped,0);
  assert.deepEqual(await requestControl(path,'run-secret','stop'),{stopped:true});assert.equal(stopped,1);
 }finally{await close();await rm(dir,{recursive:true,force:true});}
});
it('an existing control socket cannot be replaced by another launcher',async()=>{
 const dir=await realpath(await mkdtemp('/tmp/ui23-test-')),path=join(dir,'control.sock');const close=await openControl(path,'one',()=>({pid:1,childPid:2}),async()=>{});
 try{await assert.rejects(()=>openControl(path,'two',()=>({pid:3,childPid:4}),async()=>{}));assert.deepEqual(await requestControl(path,'one','status'),{pid:1,childPid:2});}
 finally{await close();await rm(dir,{recursive:true,force:true});}
});

it('an authenticated stop preserves its safe failure code but an unauthorized caller learns no cause',async()=>{
 const dir=await realpath(await mkdtemp('/tmp/ui23-test-')),path=join(dir,'control.sock');const close=await openControl(path,'secret',()=>({pid:1,childPid:2}),async()=>{throw Error('UI23_API_STOP_TIMEOUT');});
 try{await assert.rejects(()=>requestControl(path,'secret','stop'),error=>{assert.equal(diagnostic(error).cause?.code,'UI23_API_STOP_TIMEOUT');return true;});await assert.rejects(()=>requestControl(path,'wrong','stop'),error=>{assert.equal(diagnostic(error).cause?.code,'UI23_TOOL_FAILED');return true;});}finally{await close();await rm(dir,{recursive:true,force:true});}
});
