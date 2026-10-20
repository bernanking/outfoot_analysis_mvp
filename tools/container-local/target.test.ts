import {it} from 'node:test';
import assert from 'node:assert/strict';
import {validateContainer,type State} from './target.ts';
const s={token:'token',project:'test',containers:{api:'id'},images:{api:'image'}} as unknown as State;
const base={Id:'id',Image:'image',Config:{User:'1000:1000',Labels:{'outfoot.token':'token','com.docker.compose.project':'test','com.docker.compose.service':'api'}},HostConfig:{Privileged:false,NetworkMode:'test_local',ReadonlyRootfs:true,PortBindings:{'8080/tcp':[{HostIp:'127.0.0.1'}]}},NetworkSettings:{Networks:{test_local:{}}},Mounts:[{Type:'volume',Name:'test_apisecrets',RW:false}]};
it('accepts exact owned nonroot read-only container',()=>assert.doesNotThrow(()=>validateContainer(s,'api',base)));
for(const [name,change] of [
 ['foreign identity',{Id:'other'}],['image changed',{Image:'other'}],['public port',{HostConfig:{...base.HostConfig,PortBindings:{'8080/tcp':[{HostIp:'0.0.0.0'}]}}}],
 ['privileged',{HostConfig:{...base.HostConfig,Privileged:true}}],['root',{Config:{...base.Config,User:'0'}}],['secret write',{Mounts:[{Type:'volume',Name:'test_apisecrets',RW:true}]}],
 ['host mount',{Mounts:[{Type:'bind',Name:'test_apisecrets',RW:false}]}],['foreign network',{NetworkSettings:{Networks:{other:{}}}}],
] satisfies [string,Partial<Parameters<typeof validateContainer>[2]>][])it('rejects '+name,()=>assert.throws(()=>validateContainer(s,'api',{...base,...change}),/M06A_TARGET/));
