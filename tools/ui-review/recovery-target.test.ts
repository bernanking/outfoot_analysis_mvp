import {diagnostic} from './errors.ts';
import {it} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,realpath,mkdir,readFile,readdir,rm,lstat,symlink,chmod} from 'node:fs/promises';
import {join} from 'node:path';
import {createRecoveryTarget} from './recovery-target.ts';
import {privateWrite} from './files.ts';
import {withWorkspaceLock,workspaceBusy} from './workspace.ts';
import {confirmRecovery} from './approval.ts';
import {runRecovery,type RecoveryConfirmation} from './recovery.ts';
import type {State} from './safety.ts';
const state={version:1,token:'11111111-1111-4111-8111-111111111111',project:'outfoot-ui23-11111111',ports:{api:52141,pg:52142,s3:52143},systemId:'',prepared:false,containers:{},images:{postgres:'sha256:'+'a'.repeat(64),s3:'sha256:'+'b'.repeat(64)},composeHash:'',files:{},authSecret:'SECRET_CANARY'} as State;
async function fixture(){const root=await realpath(await mkdtemp('/tmp/ui23-R-')),dir=join(root,'.local/ui23-review');await mkdir(join(root,'.local'),{mode:0o700});await mkdir(dir,{mode:0o700});await privateWrite(join(dir,'state.json'),JSON.stringify(state));const calls:string[][]=[];
 const backend=createRecoveryTarget({root,dir,docker:async args=>{calls.push(args);if(['ps','volume','network','image'].includes(args[0]))return '';throw Error('unexpected write');},runtimeStatus:async()=>null,stopRuntime:async()=>{throw Error('unexpected API stop');},checkFiles:async()=>{},certificates:async()=>{throw Error('missing certs');},prepare:async()=>{throw Error('prepare unavailable');},confirm:async()=>true});return {root,dir,calls,backend,async clean(){await rm(root,{recursive:true,force:true});}};}
it('production inventory adapter uses only list/inspect, never touches DB/API or writes diagnostics',async()=>{
 const f=await fixture();try{const before=await readdir(join(f.root,'.local'));const report=await runRecovery('diagnose',f.backend);assert.deepEqual(await readdir(join(f.root,'.local')),before);assert.ok(f.calls.length>0);assert.ok(f.calls.every(args=>args[0]==='ps'||args[1]==='ls'||args[1]==='inspect'));assert.ok(!JSON.stringify(report).includes('SECRET_CANARY'));assert.equal((report as {recreateAllowed:boolean}).recreateAllowed,true);}finally{await f.clean();}
});
it('archive preserves exact private bytes and read-only partial certificate output without deleting resources',async()=>{
 const f=await fixture();try{await mkdir(join(f.dir,'certs'),{mode:0o700});await privateWrite(join(f.dir,'certs/partial.crt'),'synthetic certificate');await chmod(join(f.dir,'certs/partial.crt'),0o644);const original=await readFile(join(f.dir,'state.json'),'utf8');const snapshot=await f.backend.inspect(false);const archive=await withWorkspaceLock(f.root,()=>f.backend.archive(snapshot));assert.equal(await readFile(join(f.root,'.local',archive,'state.json'),'utf8'),original);assert.equal(await readFile(join(f.root,'.local',archive,'certs/partial.crt'),'utf8'),'synthetic certificate');assert.equal((await lstat(join(f.root,'.local',archive))).mode&0o777,0o700);await assert.rejects(()=>lstat(f.dir),{code:'ENOENT'});assert.ok(f.calls.every(args=>args[0]==='ps'||args[1]==='ls'||args[1]==='inspect'));}finally{await f.clean();}
});
it('symlinked data, stale workspace lock, and a changed snapshot cannot be archived',async()=>{
 const f=await fixture();try{const s=await f.backend.inspect(false);await privateWrite(join(f.dir,'extra'),'new');await assert.rejects(()=>withWorkspaceLock(f.root,()=>f.backend.archive(s)),/UI23_RECOVERY_CHANGED/);await symlink('/tmp',join(f.dir,'foreign'));await assert.rejects(()=>f.backend.inspect(false),/UI23_RECOVERY_FILES/);assert.equal(await readFile(join(f.dir,'extra'),'utf8'),'new');}finally{await f.clean();}
 const g=await fixture();try{await mkdir(join(g.root,'.local/ui23-command.lock'),{mode:0o700});assert.equal(await workspaceBusy(g.root),true);assert.equal((await g.backend.inspect(false)).stopAllowed,false);await assert.rejects(()=>withWorkspaceLock(g.root,async()=>{}),/UI23_BUSY/);assert.equal(await workspaceBusy(g.root),true);}finally{await g.clean();}
});
it('explicit confirmation requires a TTY and the exact action/project/fingerprint phrase',async()=>{
 const p={action:'recreate',project:state.project,fingerprint:'a'.repeat(64),phrase:'RECREATE target fingerprint',summary:{}} as RecoveryConfirmation;let asked=0;
 const io={isTTY:false,write:()=>{},ask:async()=>{asked++;return p.phrase;}};assert.equal(await confirmRecovery(p,io),false);assert.equal(asked,0);assert.equal(await confirmRecovery(p,{...io,isTTY:true,ask:async()=> 'yes'}),false);assert.equal(await confirmRecovery(p,{...io,isTTY:true}),true);
});

it('A recovery uses only its fixed history and blocks runtime markers, scope drift and non-expiry warnings',async()=>{
 const root=await realpath(await mkdtemp('/tmp/ui23-A-recovery-')),dir=join(root,'.local/admin-access-integration');
 await mkdir(dir,{recursive:true,mode:0o700});
 const a={...state,systemId:'456'};
 await privateWrite(join(dir,'state.json'),JSON.stringify(a));
 await privateWrite(join(dir,'scope.json'),JSON.stringify({schema:'OUTFOOT_ADMIN_ACCESS_FIXTURE_V1',directory:dir,token:a.token,project:a.project}));
 await privateWrite(join(dir,'protected-target.json'),JSON.stringify({token:'5991dbcf-1111-4111-8111-111111111111',project:'outfoot-ui23-5991dbcf',systemId:'123',ports:{api:62550,pg:62551,s3:62552}}));
 let warning=false,future=false;
 const b=createRecoveryTarget({root,dir,docker:async()=>'',runtimeStatus:async()=>{throw Error('must not inspect runtime');},stopRuntime:async()=>{throw Error('must not stop runtime');},checkFiles:async()=>{if(warning)throw Error('UI23_FILE_DRIFT');},certificates:async()=>Object.fromEntries(['ca','postgres','s3'].map(name=>[name,{valid:false,validFrom:future?'2099-01-01T00:00:00Z':'2020-01-01T00:00:00Z',validTo:future?'2099-01-08T00:00:00Z':'2020-01-08T00:00:00Z'}])),prepare:async()=>{throw Error('unused');}});
 try{
  assert.equal((await b.inspect(false)).recreateAllowed,true);
  future=true;assert.equal((await b.inspect(false)).stopAllowed,false);future=false;
  for(const marker of ['runtime.json','control.sock','serve.lock']){
   await privateWrite(join(dir,marker),'SECRET_CANARY');
   await assert.rejects(()=>b.inspect(false),/UI23_RECOVERY_RUNTIME/);await rm(join(dir,marker));
  }
  warning=true;assert.equal((await b.inspect(false)).stopAllowed,false);warning=false;
  const snapshot=await b.inspect(false),archive=await withWorkspaceLock(root,()=>b.archive(snapshot));
  assert.match(archive,/^admin-access-integration-history\//);
  assert.equal(await readFile(join(root,'.local',archive,'state.json'),'utf8'),JSON.stringify(a));
 }finally{await rm(root,{recursive:true,force:true});}
});
it('recreation failure leaves both archived original and new partial files intact',async()=>{
 const f=await fixture();try{const original=await readFile(join(f.dir,'state.json'),'utf8');f.backend.prepare=async()=>{await mkdir(f.dir,{mode:0o700});await privateWrite(join(f.dir,'partial'),'new partial');throw Error('synthetic prepare failure');};await assert.rejects(()=>runRecovery('recreate',f.backend),/UI23_RECOVERY_PREPARE_FAILED/);assert.equal(await readFile(join(f.dir,'partial'),'utf8'),'new partial');const history=join(f.root,'.local/ui23-review-history'),folders=await readdir(history);assert.equal(folders.length,1);assert.equal(await readFile(join(history,folders[0],'target/state.json'),'utf8'),original);assert.equal(JSON.parse(await readFile(join(history,folders[0],'archive.json'),'utf8')).phase,'archived');assert.equal(await workspaceBusy(f.root),false);}finally{await f.clean();}
});
it('the Docker adapter stops only the exact verified ID, without forced kill or compose operations',async()=>{
 const f=await fixture();let running=true;const id='c'.repeat(64),networkId='e'.repeat(64),p=state.project,labels={'outfoot.task':'UI23','outfoot.token':state.token};
 const c=()=>({Id:id,Image:state.images.postgres,Config:{Labels:{...labels,'com.docker.compose.project':p,'com.docker.compose.service':'postgres'}},HostConfig:{Privileged:false,NetworkMode:p+'_local',PortBindings:{'5432/tcp':[{HostIp:'127.0.0.1',HostPort:'52142'}]}},NetworkSettings:{Networks:{[p+'_local']:{}}},Mounts:[{Type:'volume',Name:p+'_pgdata',Destination:'/var/lib/postgresql/data',RW:true},{Type:'volume',Name:p+'_pgsecrets',Destination:'/run/outfoot',RW:false}],State:{Running:running}});
 const commands:string[][]=[];
 const docker=async(args:string[])=>{commands.push(args);if(args[0]==='ps')return id;if(args[0]==='inspect')return JSON.stringify([c()]);if(args[0]==='volume'&&args[1]==='ls')return p+'_pgdata\n'+p+'_pgsecrets';if(args[0]==='volume'&&args[1]==='inspect')return JSON.stringify([{Name:args[2],Driver:'local',CreatedAt:'2026-11-08T00:00:00Z',Labels:labels}]);if(args[0]==='network'&&args[1]==='ls')return p+'_local';if(args[0]==='network'&&args[1]==='inspect')return JSON.stringify([{Id:networkId,Name:p+'_local',Driver:'bridge',Internal:false,Labels:labels,Containers:running?{[id]:{}}:{}}]);if(args[0]==='image')return '';if(args[0]==='container'){assert.deepEqual(args,['container','stop','--time','-1',id]);running=false;return id;}throw Error('unexpected command');};
 const b=createRecoveryTarget({root:f.root,dir:f.dir,docker,runtimeStatus:async()=>null,stopRuntime:async()=>{throw Error('unexpected API stop');},checkFiles:async()=>{},certificates:async()=>({ca:{valid:false},postgres:{valid:false},s3:{valid:false}}),prepare:async()=>{throw Error('unexpected prepare');},confirm:async()=>true});
 try{await runRecovery('recover-stop',b);assert.equal(running,false);assert.equal(commands.filter(a=>a[0]==='container').length,1);assert.equal(await readFile(join(f.dir,'state.json'),'utf8'),JSON.stringify(state));assert.equal((await readdir(join(f.root,'.local'))).includes('ui23-review-history'),false);}finally{await f.clean();}
});
async function slowStopFixture(rejectStop:boolean){
 const f=await fixture(),p=state.project,labels={'outfoot.task':'UI23','outfoot.token':state.token},ids=['c'.repeat(64),'d'.repeat(64)],running=new Map(ids.map(id=>[id,true])),commands:string[][]=[];
 let entered:()=>void=()=>{},finish:()=>void=()=>{};const enteredStop=new Promise<void>(r=>{entered=r;}),completeStop=new Promise<void>(r=>{finish=r;});
 const docker=async(args:string[])=>{
  commands.push(args);
  if(args[0]==='ps')return ids.join('\n');
  if(args[0]==='inspect'){
   const id=args[3],service=id===ids[0]?'postgres':'s3',prefix=service==='postgres'?'pg':'s3',port=service==='postgres'?'5432/tcp':'8334/tcp';
   return JSON.stringify([{Id:id,Image:state.images[service],Config:{Labels:{...labels,'com.docker.compose.project':p,'com.docker.compose.service':service}},HostConfig:{Privileged:false,NetworkMode:p+'_local',PortBindings:{[port]:[{HostIp:'127.0.0.1',HostPort:service==='postgres'?'52142':'52143'}]}},NetworkSettings:{Networks:{[p+'_local']:{}}},Mounts:[{Type:'volume',Name:p+'_'+prefix+'data',Destination:service==='postgres'?'/var/lib/postgresql/data':'/data',RW:true},{Type:'volume',Name:p+'_'+prefix+'secrets',Destination:'/run/outfoot',RW:false}],State:{Running:running.get(id)}}]);
  }
  if(args[0]==='volume'&&args[1]==='ls')return ['pgdata','pgsecrets','s3data','s3secrets'].map(n=>p+'_'+n).join('\n');
  if(args[0]==='volume')return JSON.stringify([{Name:args[2],Driver:'local',CreatedAt:'2026-11-08T00:00:00Z',Labels:labels}]);
  if(args[0]==='network'&&args[1]==='ls')return p+'_local';
  if(args[0]==='network')return JSON.stringify([{Id:'e'.repeat(64),Name:p+'_local',Driver:'bridge',Internal:false,Labels:labels,Containers:Object.fromEntries(ids.filter(id=>running.get(id)).map(id=>[id,{}]))}]);
  if(args[0]==='image')return '';
  if(args[0]==='container'){
   const id=args[4];assert.deepEqual(args,['container','stop','--time','-1',id]);
   if(id===ids[0]){entered();if(rejectStop)throw Object.assign(Error('SECRET_CANARY'),{code:'ECONNRESET'});await completeStop;}
   running.set(id,false);return id;
  }
  throw Error('unexpected command');
 };
 const b=createRecoveryTarget({root:f.root,dir:f.dir,docker,runtimeStatus:async()=>null,stopRuntime:async()=>{throw Error('unexpected API stop');},checkFiles:async()=>{},certificates:async()=>({ca:{valid:false},postgres:{valid:false},s3:{valid:false}}),prepare:async()=>{throw Error('unexpected prepare');},confirm:async()=>true});
 return {...f,b,commands,ids,enteredStop,finish};
}
it('a pending graceful stop retains the workspace lock and cannot advance to the next container or recreation',async()=>{
 const f=await slowStopFixture(false);const result=runRecovery('recover-stop',f.b).then(value=>({value,error:undefined}),error=>({value:undefined,error}));
 try{await f.enteredStop;assert.equal(await workspaceBusy(f.root),true);await assert.rejects(()=>withWorkspaceLock(f.root,async()=>{}),/UI23_BUSY/);assert.deepEqual(f.commands.filter(a=>a[0]==='container').map(a=>a[4]),[f.ids[0]]);assert.equal((await readdir(join(f.root,'.local'))).includes('ui23-review-history'),false);
  f.finish();assert.equal((await result).error,undefined);assert.equal(await workspaceBusy(f.root),false);assert.deepEqual(f.commands.filter(a=>a[0]==='container').map(a=>a[4]),f.ids);assert.equal(await readFile(join(f.dir,'state.json'),'utf8'),JSON.stringify(state));
 }finally{f.finish();await result;await f.clean();}
});
it('an interrupted stop reports unknown outcome and never retries, stops the next container, archives or recreates',async()=>{
 const f=await slowStopFixture(true);try{await assert.rejects(()=>runRecovery('recover-stop',f.b),error=>{assert.match(String(error),/UI23_RECOVERY_STOP_UNCERTAIN/);const report=diagnostic(error);assert.equal(report.cause?.reason,'ECONNRESET');assert.ok(!JSON.stringify(report).includes('SECRET_CANARY'));return true;});assert.deepEqual(f.commands.filter(a=>a[0]==='container').map(a=>a[4]),[f.ids[0]]);assert.equal(f.commands.at(-1)?.[0],'container');assert.equal(await workspaceBusy(f.root),false);assert.equal(await readFile(join(f.dir,'state.json'),'utf8'),JSON.stringify(state));assert.equal((await readdir(join(f.root,'.local'))).includes('ui23-review-history'),false);}finally{await f.clean();}
});
