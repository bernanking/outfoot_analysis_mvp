import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validateTarget, validateIdentity, safeError} from './target.ts';

const state={token:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',name:'outfoot-m03a-aaaaaaaa',containerId:'a'.repeat(64),imageId:'sha256:'+ 'b'.repeat(64),volume:'outfoot-m03a-aaaaaaaa',port:34567,systemId:'123456'};
const inspected={Id:state.containerId,Image:state.imageId,Config:{Labels:{'outfoot.task':'M03A','outfoot.token':state.token}},HostConfig:{NetworkMode:'bridge'},NetworkSettings:{Ports:{'5432/tcp':[{HostIp:'127.0.0.1',HostPort:'34567'}]}},Mounts:[{Type:'volume',Name:state.volume,Destination:'/var/lib/postgresql/data'}]};
test('accepts only matching owned M03A container, port and volume',()=>assert.doesNotThrow(()=>validateTarget(state,inspected)));
test('rejects wrong task, cluster, container, volume and public port before writes',()=>{
 for(const mutate of [
  (x:typeof inspected)=>{x.Config.Labels['outfoot.task']='M02A';},
  (x:typeof inspected)=>{x.Id='c'.repeat(64);},
  (x:typeof inspected)=>{x.Mounts[0]!.Name='existing';},
  (x:typeof inspected)=>{x.NetworkSettings.Ports['5432/tcp'][0]!.HostIp='0.0.0.0';},
  (x:typeof inspected)=>{x.NetworkSettings.Ports['5432/tcp'][0]!.HostPort='54322';},
 ]){const x=structuredClone(inspected);mutate(x);assert.throws(()=>validateTarget(state,x));}
});
test('identity includes DB, nonce, system identifier and major version',()=>{
 const identity={token:state.token,system_id:state.systemId,database:'outfoot_m03a',version:170011};
 assert.doesNotThrow(()=>validateIdentity(state,identity));
 for(const changed of [{database:'outfoot_m02a'},{token:'wrong'},{system_id:'other'},{version:160000}])assert.throws(()=>validateIdentity(state,{...identity,...changed}));
});
test('errors never include SQL, credentials, paths or arbitrary messages',()=>{
 assert.equal(safeError(new Error('postgres://secret example')), 'POC_FAILED');
 assert.equal(safeError({code:'42501',message:'password'}),'POC_FAILED:42501');
 assert.equal(safeError({code:'password'}),'POC_FAILED');
});
