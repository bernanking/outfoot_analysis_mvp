import {it} from 'node:test';
import assert from 'node:assert/strict';
import {assessRecovery,publicRecovery,type RecoveryInventory} from './recovery-policy.ts';
import type {State} from './safety.ts';
const token='11111111-1111-4111-8111-111111111111',project='outfoot-ui23-11111111';
const s={version:1,token,project,ports:{api:52141,pg:52142,s3:52143},prepared:false,systemId:'',containers:{},images:{postgres:'sha256:'+'a'.repeat(64),s3:'sha256:'+'b'.repeat(64)},composeHash:'',files:{},authSecret:'SECRET_CANARY'} as State;
function inventory():RecoveryInventory{return {stateHash:'a'.repeat(64),fileHash:'b'.repeat(64),containers:[],volumes:['pgdata','pgsecrets','s3data','s3secrets'].map(n=>({Name:project+'_'+n,Driver:'local',CreatedAt:'2026-11-08T00:00:00Z',Labels:{'outfoot.task':'UI23','outfoot.token':token}})),networks:[{Name:project+'_local',Id:'e'.repeat(64),Driver:'bridge',Internal:false,Labels:{'outfoot.task':'UI23','outfoot.token':token},Containers:{}}],tags:{},runtime:null,locks:{command:false,serve:false,workspace:false},certificates:'incomplete',warnings:[]};}
function container(){return {Id:'c'.repeat(64),Image:s.images.postgres,Config:{Labels:{'outfoot.task':'UI23','outfoot.token':token,'com.docker.compose.project':project,'com.docker.compose.service':'postgres'}},HostConfig:{Privileged:false,NetworkMode:project+'_local',PortBindings:{'5432/tcp':[{HostIp:'127.0.0.1',HostPort:'52142'}]}},NetworkSettings:{Networks:{[project+'_local']:{}}},Mounts:[{Type:'volume',Name:project+'_pgdata',Destination:'/var/lib/postgresql/data',RW:true},{Type:'volume',Name:project+'_pgsecrets',Destination:'/run/outfoot',RW:false}],State:{Running:true}};}
it('partial preparation and expired certificates are diagnosable without claiming DB readiness',()=>{
 const a=assessRecovery(s,inventory());assert.equal(a.stopAllowed,true);assert.equal(a.recreateAllowed,true);assert.equal(a.prepared,false);assert.ok(!JSON.stringify(publicRecovery(a)).includes('SECRET_CANARY'));
 const b=assessRecovery(s,{...inventory(),certificates:'expired',warnings:['UI23_FILE_DRIFT']});assert.equal(b.stopAllowed,true);assert.equal(b.recreateAllowed,true);assert.equal(b.certificates,'expired');
});
it('a fully attested discovered container can be stopped without adopting its ID into state',()=>{
 const i=inventory();i.containers=[container()];const result=assessRecovery(s,i);assert.equal(result.stopAllowed,true);assert.equal(result.recreateAllowed,false);assert.equal(result.containers[0].id,'c'.repeat(64));assert.deepEqual(s.containers,{});
});
it('foreign identity, recorded ID drift, ambiguous services, foreign mounts and network members block all mutations',()=>{
 const c=container();for(const bad of [{...c,Image:'other'},{...c,Config:{Labels:{...c.Config.Labels,'outfoot.token':'foreign'}}},{...c,Mounts:[...c.Mounts,{Type:'bind',Name:'/foreign'}]}])assert.equal(assessRecovery(s,{...inventory(),containers:[bad]}).stopAllowed,false);
 assert.equal(assessRecovery({...s,containers:{postgres:'d'.repeat(64)}},{...inventory(),containers:[c]}).stopAllowed,false);
 assert.equal(assessRecovery(s,{...inventory(),containers:[c,{...c,Id:'d'.repeat(64)}]}).stopAllowed,false);
 assert.equal(assessRecovery(s,{...inventory(),networks:[{Name:project+'_local',Driver:'bridge',Internal:false,Labels:{'outfoot.task':'UI23','outfoot.token':token},Containers:{foreign:{}}}]}).stopAllowed,false);
 assert.equal(assessRecovery(s,{...inventory(),volumes:[{Name:project+'_pgdata',Driver:'local',Labels:{'outfoot.task':'UI23','outfoot.token':'foreign'}}]}).stopAllowed,false);
});
it('stale locks, unavailable runtime and unexpected images block recovery, not just recreation',()=>{
 for(const locks of [{command:true,serve:false,workspace:false},{command:false,serve:true,workspace:false},{command:false,serve:false,workspace:true}])assert.equal(assessRecovery(s,{...inventory(),locks}).stopAllowed,false);
 assert.equal(assessRecovery(s,{...inventory(),runtimeError:true}).stopAllowed,false);
 assert.equal(assessRecovery(s,{...inventory(),tags:{postgres:'foreign'}}).stopAllowed,false);
});
it('fingerprints bind approval to data, ownership and running state while identity survives graceful stop',()=>{
 const i={...inventory(),containers:[container()]},a=assessRecovery(s,i),b=assessRecovery(s,{...i,containers:[{...container(),State:{Running:false}}]});assert.notEqual(a.fingerprint,b.fingerprint);assert.equal(a.identity,b.identity);
 assert.notEqual(a.fingerprint,assessRecovery(s,{...i,fileHash:'d'.repeat(64)}).fingerprint);
 assert.equal(a.fingerprint,assessRecovery(s,i).fingerprint);
});

it('incomplete supporting resource inventory is not a safe ownership proof',()=>{
 const i={...inventory(),containers:[container()]};assert.equal(assessRecovery(s,{...i,volumes:[]}).stopAllowed,false);assert.equal(assessRecovery(s,{...i,networks:[]}).stopAllowed,false);
});
it('recreated network and volume identity change the approval fingerprint even with identical names',()=>{
 const i=inventory(),before=assessRecovery(s,i);assert.notEqual(before.fingerprint,assessRecovery(s,{...i,networks:i.networks.map(n=>({...n,Id:'f'.repeat(64)}))}).fingerprint);assert.notEqual(before.fingerprint,assessRecovery(s,{...i,volumes:i.volumes.map(v=>({...v,CreatedAt:'2026-11-09T00:00:00Z'}))}).fingerprint);
});
