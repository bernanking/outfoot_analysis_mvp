import test from 'node:test';
import assert from 'node:assert/strict';
import * as resources from './admin-access-resources.ts';
const label='com.outfoot.ui23.local-user-test-20261110';
const project='outfoot-ui23-00000000',protectedProject='outfoot-ui23-5991dbcf';
const scope={project,containers:{postgres:'d'.repeat(64),s3:'e'.repeat(64)}};
const rows={
 containers:[{id:'a'.repeat(64),name:protectedProject+'-postgres-1',state:'running',project:protectedProject},{id:'d'.repeat(64),name:project+'-postgres-1',state:'running',project}],
 networks:[{id:'c'.repeat(64),name:protectedProject+'_local',state:'present'},{id:'f'.repeat(64),name:project+'_local',state:'present'}],
 volumes:[{id:protectedProject+'_pgdata',name:protectedProject+'_pgdata',state:'present'},{id:project+'_pgdata',name:project+'_pgdata',state:'present'}],
};
function transport(patch:Partial<Record<keyof typeof rows,string>>={},launchd='PID\tStatus\tLabel\n123\t0\t'+label+'\n'){
 const calls:string[][]=[];
 return {calls,io:{docker:async(args:string[])=>{
  calls.push(args);
  const kind=({'container':'containers','network':'networks','volume':'volumes','image':'images'} as const)[args[0] as 'container'];
  if(kind as string==='images')return JSON.stringify({id:'sha256:'+'b'.repeat(64),name:'OUTSIDE_IMAGE:private',state:'present'});
  return patch[kind]??rows[kind].map(x=>JSON.stringify(x)).join('\n');
 },launchd:async()=>launchd}};
}
const capture=(t:ReturnType<typeof transport>)=>resources.captureResources(t.io,undefined,scope);
test('queries are scoped before transport and retain only target/protected resources',async()=>{
 const t=transport(),snapshot=await capture(t);
 for(const args of t.calls){assert.ok(args.includes('--filter'));assert.ok(!args.some(x=>['image','inspect','exec','stop','start','rm','run'].includes(x)));}
 assert.ok(t.calls.some(args=>args.includes('label=com.docker.compose.project='+project)));
 assert.ok(t.calls.some(args=>args.includes('id='+scope.containers.postgres)));
 assert.equal(snapshot.target.containers[0]?.id,'d'.repeat(64));
 assert.equal(snapshot.protected.containers[0]?.id,'a'.repeat(64));
 assert.deepEqual(snapshot.launchd,{id:'123',name:label,state:'running',exitStatus:0});
 assert.equal(resources.compareResources(snapshot,snapshot).ok,true);
});
test('out-of-scope resources and their changes affect neither evidence nor comparison',async()=>{
 const outside={id:'9'.repeat(64),name:'OUTSIDE_PROJECT_SECRET',state:'running',project:'other-project'};
 const first=await capture(transport({containers:[...rows.containers,outside].map(v=>JSON.stringify(v)).join('\n')}));
 const next=await capture(transport({containers:[...rows.containers,{...outside,id:'8'.repeat(64),state:'exited'}].map(v=>JSON.stringify(v)).join('\n'),networks:rows.networks.map(v=>JSON.stringify(v)).join('\n')+'\n'+JSON.stringify({id:'7'.repeat(64),name:'OUTSIDE_NETWORK',state:'present'}),volumes:rows.volumes.map(v=>JSON.stringify(v)).join('\n')+'\n'+JSON.stringify({id:'OUTSIDE_VOLUME',name:'OUTSIDE_VOLUME',state:'present'})}));
 assert.equal(JSON.stringify(first).includes('OUTSIDE'),false);assert.equal(JSON.stringify(next).includes('OUTSIDE'),false);
 assert.equal(resources.compareResources(first,next).classification,'MATCH');
});
test('protected absence and unloaded launchd are observations; stable absence matches',async()=>{
 const absent=()=>capture(transport({containers:'',networks:'',volumes:''},'PID\tStatus\tLabel\n'));
 const first=await absent(),next=await absent();
 assert.deepEqual(first.protected.presence,{containers:'absent',networks:'absent',volumes:'absent'});
 assert.deepEqual(first.launchd,{id:'none',name:label,state:'unloaded',exitStatus:null});
 assert.equal(resources.compareResources(first,next).classification,'MATCH');
 assert.equal(resources.compareResources(first,await capture(transport())).classification,'CHANGED');
});
test('target IDs remain observed even if their compose label or name changes',async()=>{
 const first=await capture(transport());
 const next=await capture(transport({containers:JSON.stringify({id:scope.containers.postgres,name:'renamed-target',state:'exited',project:''})}));
 assert.equal(next.target.containers[0]?.name,'renamed-target');assert.equal(resources.compareResources(first,next).classification,'CHANGED');
});
test('scope requires a distinct fixed-format project and full container IDs',async()=>{
 for(const bad of [{...scope,project:'other'}, {...scope,project:protectedProject},{...scope,containers:{postgres:'short'}}]){
  const t=transport();await assert.rejects(()=>resources.captureResources(t.io,undefined,bad),/ADMIN_ACCESS_RESOURCE_SCOPE/);assert.equal(t.calls.length,0);
 }
});
test('launchd ignores unrelated line formats but strictly validates the fixed label',async()=>{
 const text='PID\tStatus\tLabel\nunknown columns unrelated.label\n-\t0\t'+label+'\n';
 assert.deepEqual((await capture(transport({},text))).launchd,{id:'-',name:label,state:'stopped',exitStatus:0});
 for(const raw of [text+'-\t0\t'+label+'\n','PID\tStatus\tLabel\nbad '+label+'\n','PID\tStatus\tLabel\n123 wrong '+label+' trailing\n'])await assert.rejects(()=>capture(transport({},raw)),/ADMIN_ACCESS_RESOURCE_INVALID/);
});
test('missing or failed observations never mean unchanged and do not expose raw errors',async()=>{
 assert.equal(resources.compareResources(undefined,undefined).ok,false);
 const t=transport();t.io.docker=async()=>{throw Error('password=secret command');};
 await assert.rejects(()=>capture(t),error=>{assert.equal((error as Error).message,'ADMIN_ACCESS_RESOURCE_QUERY_FAILED');assert.equal(String(error).includes('secret'),false);return true;});
});
test('malformed or duplicate in-scope records are rejected without raw output',async()=>{
 for(const text of ['{"password":"secret',JSON.stringify({...rows.containers[0],Env:['secret']}),JSON.stringify(rows.containers[0])+'\n'+JSON.stringify(rows.containers[0])])await assert.rejects(()=>capture(transport({containers:text})),error=>{assert.equal(String(error).includes('secret'),false);return true;});
});
