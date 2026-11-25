import {it} from 'node:test';
import assert from 'node:assert/strict';
import {validateState, validateNetwork, composeDefinition, validateContainer, apiEnvironment, parseAction, localDockerEndpoint, publicState, type State} from './safety.ts';
const token='11111111-1111-4111-8111-111111111111';
const s={version:1,token,project:'outfoot-ui23-11111111',ports:{api:52141,pg:52142,s3:52143},systemId:'123456',prepared:true,containers:{postgres:'d'.repeat(64),s3:'e'.repeat(64)},images:{postgres:'sha256:'+'a'.repeat(64),s3:'sha256:'+'b'.repeat(64)},composeHash:'c'.repeat(64),files:{},passwords:{},s3:{},admin:{},authSecret:'secret'} as unknown as State;
it('rejects legacy target identity and overlapping or non-loopback port choices',()=>{
 assert.doesNotThrow(()=>validateState(s));
 for(const bad of [{...s,project:'outfoot-m06a-11111111'},{...s,token:'../source'},{...s,ports:{api:52141,pg:52141,s3:52143}},{...s,ports:{...s.ports,api:80}},{...s,ports:{...s.ports,pg:NaN}}])assert.throws(()=>validateState(bad),/UI23_STATE/);
});
it('defines only loopback PG/S3 with owned volumes and no application or worker',()=>{
 const d=composeDefinition(s);
 assert.deepEqual(Object.keys(d.services),['postgres','s3']);
 assert.deepEqual(d.services.postgres.ports,['127.0.0.1:52142:5432']);
 assert.deepEqual(d.services.s3.ports,['127.0.0.1:52143:8334']);
 assert.equal(d.services.postgres.image,'outfoot-ui23-postgres:11111111');
 assert.deepEqual(Object.keys(d.volumes),['pgdata','s3data','pgsecrets','s3secrets']);
 assert.ok(!JSON.stringify(d).includes('secretAccessKey'));
});
const base={Id:s.containers.postgres!,Image:s.images.postgres,Config:{Labels:{'outfoot.token':token,'outfoot.task':'UI23','com.docker.compose.project':s.project,'com.docker.compose.service':'postgres'}},HostConfig:{Privileged:false,NetworkMode:s.project+'_local',PortBindings:{'5432/tcp':[{HostIp:'127.0.0.1',HostPort:'52142'}]}},NetworkSettings:{Networks:{[s.project+'_local']:{}}},Mounts:[{Type:'volume',Name:s.project+'_pgdata',Destination:'/var/lib/postgresql/data',RW:true},{Type:'volume',Name:s.project+'_pgsecrets',Destination:'/run/outfoot',RW:false}]};
it('attests exact container/image/network/ports/mount mode, not just labels',()=>{
 assert.doesNotThrow(()=>validateContainer(s,'postgres',base));
 for(const bad of [{...base,Id:'other'},{...base,Image:'other'},{...base,HostConfig:{...base.HostConfig,Privileged:true}},{...base,HostConfig:{...base.HostConfig,PortBindings:{'5432/tcp':[{HostIp:'0.0.0.0',HostPort:'52142'}]}}},{...base,NetworkSettings:{Networks:{[s.project+'_local']:{},foreign:{}}}},{...base,Mounts:[...base.Mounts,{Type:'bind',Name:'/tmp',RW:true}]},{...base,Mounts:[base.Mounts[0],{...base.Mounts[1],RW:true}]}])assert.throws(()=>validateContainer(s,'postgres',bad),/UI23_CONTAINER/);
});
it('API gets only explicit local configuration, with no inherited secrets or worker flags',()=>{
 const env=apiEnvironment(s,'/repo/.local/ui23-review','/repo/apps/web/dist/node');
 assert.equal(env.OUTFOOT_BIND_HOST,'127.0.0.1');assert.equal(env.PORT,'52141');
 assert.equal(env.OUTFOOT_DATABASE_CONFIG,'/repo/.local/ui23-review/api.json');
 assert.equal(env.OUTFOOT_WEB_ROOT,'/repo/apps/web/dist/node');
 assert.equal(env.AI_MODE,'disabled');assert.equal(env.FOOTPRINT_MOCK_ENABLED,'false');
 assert.equal(env.NODE_OPTIONS,undefined);assert.equal(env.DATABASE_URL,undefined);assert.equal(env.OUTFOOT_WORKER_DATABASE_CONFIG,undefined);
});
it('only exact supported commands are accepted, never default or extra paths',()=>{
 for(const action of ['prepare','up','serve','status','stop','diagnose','recover-stop','recreate','prepare-second-org'])assert.equal(parseAction([action]),action);
 for(const args of [[],['start'],['prepare','/tmp/elsewhere'],['stop','--all'],['--help'],['recreate','--yes'],['recover-stop','--approve'],['diagnose','extra'],['prepare-second-org','/tmp/foreign'],['prepare-second-org','--retry']])assert.throws(()=>parseAction(args),/UI23_COMMAND/);
});
it('public summaries never return secrets or bootstrap identities',()=>{
 assert.deepEqual(publicState(s),{project:'outfoot-ui23-11111111',ports:{api:52141,pg:52142,s3:52143},prepared:true,systemId:'123456'});
});

it('remote Docker contexts are rejected before resource commands',()=>{
 assert.equal(localDockerEndpoint('unix:///Users/test/.docker/run/docker.sock'),'unix:///Users/test/.docker/run/docker.sock');
 for(const value of ['ssh://host','tcp://127.0.0.1:2375','tcp://remote:2376','unix://relative','unix:///tmp/../foreign.sock','unix:///tmp/docker.sock\n'])assert.throws(()=>localDockerEndpoint(value),/UI23_DOCKER_ENDPOINT/);
});
it('container mount destination drift is rejected',()=>{
 assert.throws(()=>validateContainer(s,'postgres',{...base,Mounts:[{...base.Mounts[0],Destination:'/other'},base.Mounts[1]]}),/UI23_CONTAINER/);
});

it('unlisted tmpfs mounts cannot bypass the exact two-mount contract',()=>{
 assert.throws(()=>validateContainer(s,'postgres',{...base,Mounts:[...base.Mounts,{Type:'tmpfs',Destination:'/run/outfoot',RW:true}]}),/UI23_CONTAINER/);
});

it('uses the Mac-verified published-port bridge mode without widening loopback bindings',()=>{
 const d=composeDefinition(s);
 assert.equal(d.networks.local.internal,false);
 assert.deepEqual(d.services.postgres.ports,['127.0.0.1:52142:5432']);
 assert.deepEqual(d.services.s3.ports,['127.0.0.1:52143:8334']);
});

it('attests the published-port bridge and rejects internal mode or foreign identity',()=>{
 const n={Name:s.project+'_local',Driver:'bridge',Internal:false,Labels:{'outfoot.task':'UI23','outfoot.token':s.token}};
 assert.doesNotThrow(()=>validateNetwork(s,n));
 for(const bad of [{...n,Internal:true},{...n,Name:'foreign'},{...n,Driver:'host'},{...n,Labels:{...n.Labels,'outfoot.token':'foreign'}}])assert.throws(()=>validateNetwork(s,bad),/UI23_NETWORK/);
});
