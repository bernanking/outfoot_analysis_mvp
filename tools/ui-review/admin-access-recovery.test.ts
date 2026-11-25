import {it} from 'node:test';
import assert from 'node:assert/strict';
import {manageAdminRecovery} from './admin-access-recovery.ts';
import {assessRecovery} from './recovery-policy.ts';
import type {State} from './safety.ts';
import type {ResourceSnapshot} from './admin-access-resources.ts';
const old={version:1,token:'11111111-1111-4111-8111-111111111111',project:'outfoot-ui23-11111111',ports:{api:52141,pg:52142,s3:52143},systemId:'456',prepared:false,containers:{},images:{postgres:'sha256:'+'a'.repeat(64),s3:'sha256:'+'b'.repeat(64)},composeHash:'',files:{}} as State;
const protectedTarget={token:'5991dbcf-1111-4111-8111-111111111111',project:'outfoot-ui23-5991dbcf',systemId:'123',ports:{api:62550,pg:62551,s3:62552}};
function setup(){
 const stages:string[]=[],reports:unknown[]=[];let retained=false,observations=0;
 const snapshot=assessRecovery(old,{stateHash:'a',fileHash:'b',containers:[],volumes:[],networks:[],tags:{},runtime:null,locks:{command:false,serve:false,workspace:false},certificates:'expired',warnings:[]});
 const group={containers:[],volumes:[],networks:[],presence:{containers:'absent',volumes:'absent',networks:'absent'}} as const;
 const resources={target:group,protected:group,launchd:{id:'none',name:'label',state:'unloaded',exitStatus:null}} as unknown as ResourceSnapshot;
 const options={backend:{inspect:async()=>snapshot,lock:async<T>(f:()=>Promise<T>)=>f(),confirm:async()=>true,stopRuntime:async()=>{throw Error('must not stop runtime');},stopContainers:async()=>{stages.push('stop');},archive:async()=>{stages.push('archive');return 'admin-access-integration-history/11111111-1111-4111-8111-111111111111/target';},prepare:async()=>{throw Error('must use guarded prepare');}},
  lock:async<T>(f:()=>Promise<T>,retain:()=>boolean)=>{try{return await f();}finally{retained=retain();}},
  readProtected:async()=>protectedTarget,observe:async()=>{observations++;return structuredClone(resources);},
  prepare:async(reserved:readonly unknown[])=>{assert.deepEqual(reserved,[protectedTarget,old]);stages.push('prepare');return {...old,prepared:true,composeHash:'c'.repeat(64),containers:{postgres:'c'.repeat(64),s3:'d'.repeat(64)},token:'22222222-2222-4222-8222-222222222222',project:'outfoot-ui23-22222222',systemId:'789',ports:{api:52151,pg:52152,s3:52153}};},
  save:async(report:unknown)=>{reports.push(report);},
 };
 return {options,stages,reports,retained:()=>retained,observations:()=>observations};
}
it('archives before guarded creation and saves stage evidence without secret state',async()=>{
 const f=setup();await manageAdminRecovery('recreate',f.options);
 assert.deepEqual(f.stages,['archive','prepare']);assert.ok(f.observations()>=4);assert.equal(f.retained(),false);
 assert.ok(JSON.stringify(f.reports).includes('ARCHIVED'));assert.ok(!JSON.stringify(f.reports).includes('passwords'));
});
it('protected changes and evidence failures stop before creation; partial mutation remains locked',async()=>{
 const f=setup();const observe=f.options.observe;
 f.options.observe=async()=>{const r=await observe();if(f.observations()>1)r.launchd.state='running';return r;};
 await assert.rejects(()=>manageAdminRecovery('recreate',f.options),/ADMIN_ACCESS_RECOVERY_RESOURCES/);assert.deepEqual(f.stages,[]);
 const g=setup();g.options.save=async r=>{if(JSON.stringify(r).includes('ARCHIVED'))throw Error('SECRET_CANARY');};
 await assert.rejects(()=>manageAdminRecovery('recreate',g.options));assert.deepEqual(g.stages,['archive']);assert.equal(g.retained(),true);
});
it('prepare failures preserve archive and partial target and never retry',async()=>{
 const f=setup();f.options.prepare=async()=>{f.stages.push('prepare');throw Error('SECRET_CANARY');};
 await assert.rejects(()=>manageAdminRecovery('recreate',f.options));assert.deepEqual(f.stages,['archive','prepare']);assert.equal(f.retained(),true);
 assert.ok(!JSON.stringify(f.reports).includes('SECRET_CANARY'));assert.ok(JSON.stringify(f.reports).includes('STOP'));
});
it('old A resource drift after archive blocks prepare and saves a STOP',async()=>{
 const f=setup(),observe=f.options.observe;
 f.options.observe=async()=>{const r=await observe();if(f.stages.includes('archive'))r.target.volumes.push({id:'old-volume',name:'old-volume',state:'present'});return r;};
 await assert.rejects(()=>manageAdminRecovery('recreate',f.options),/ADMIN_ACCESS_RECOVERY_RESOURCES/);
 assert.deepEqual(f.stages,['archive']);assert.equal(f.retained(),true);
});
