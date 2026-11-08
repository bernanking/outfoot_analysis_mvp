import {it} from 'node:test';
import assert from 'node:assert/strict';
import {spawn,type ChildProcess,type SpawnOptions} from 'node:child_process';
import {mkdtemp,realpath,mkdir,writeFile,lstat,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {createLauncher} from './launcher-core.ts';
import {privateRead,privateWrite} from './files.ts';
import type {State} from './safety.ts';
const s={prepared:true,token:'11111111-1111-4111-8111-111111111111',ports:{api:52141}} as State;
async function eventually(work:()=>Promise<boolean>){for(let i=0;i<100;i++){if(await work())return;await new Promise(r=>setTimeout(r,10));}throw Error('test readiness timeout');}
async function exists(path:string){try{await lstat(path);return true;}catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return false;throw e;}}
async function fixture(ignoreTerm=false,startupWaitMs=5){
 const root=await realpath(await mkdtemp('/tmp/ui23-L-')),dir=join(root,'target');await mkdir(dir,{mode:0o700});
 const api=join(root,'apps/api/dist'),web=join(root,'apps/web/dist/node');await mkdir(api,{recursive:true});await mkdir(web,{recursive:true});
 await writeFile(join(web,'outfoot-build.json'),JSON.stringify({platform:'node',version:1}));
 await writeFile(join(api,'index.js'),`${ignoreTerm?"process.on('SIGTERM',()=>{});":''}console.log(JSON.stringify({event:'listening',host:'127.0.0.1',port:52141}));setInterval(()=>{},1000);`);
 const children:ChildProcess[]=[];const kills:(NodeJS.Signals|number|undefined)[]=[];
 const launcher=createLauncher({root,dir,preflight:async()=>{},startupWaitMs,stopTimeoutMs:ignoreTerm?60:1000,report:()=>{},spawnChild:((command:string,args:readonly string[],options:SpawnOptions)=>{const c=spawn(command,args,options);children.push(c);const kill=c.kill.bind(c);c.kill=signal=>{kills.push(signal);return kill(signal);};return c;}) as typeof spawn});
 let result:Promise<unknown>|undefined;
 return {root,dir,launcher,children,kills,start(){result=launcher.serve(s).then(()=>undefined,e=>e);return result;},async ready(){await eventually(async()=>{try{return (await launcher.runtimeStatus(s))?.listening===true;}catch{return false;}});},async clean(){for(const c of children)if(c.exitCode===null&&c.signalCode===null)c.kill('SIGKILL');await result;await rm(root,{recursive:true,force:true});}};
}
it('launcher reports exact owner/child PIDs and normal stop kills only its child and removes markers',async()=>{
 const f=await fixture();const unrelated=spawn(process.execPath,['-e','setInterval(()=>{},1000)'],{stdio:'ignore'});const result=f.start();
 try{await f.ready();const status=await f.launcher.runtimeStatus(s);assert.equal(status?.pid,process.pid);assert.equal(status?.childPid,f.children[0].pid);
  await f.launcher.stopRuntime(s);assert.equal(await result,undefined);assert.deepEqual(f.kills,['SIGTERM']);
  assert.equal(unrelated.exitCode,null);assert.equal(unrelated.signalCode,null);
  for(const name of ['runtime.json','control.sock','serve.lock','command.lock'])assert.equal(await exists(join(f.dir,name)),false,name);
  assert.equal(await f.launcher.runtimeStatus(s),null);
 }finally{unrelated.kill('SIGTERM');await f.clean();}
});
it('foreign target, wrong supervisor PID and wrong control token cannot trigger a kill',async()=>{
 const f=await fixture();f.start();try{await f.ready();const path=join(f.dir,'runtime.json'),original=await privateRead(path),r=JSON.parse(original);
  for(const changes of [{target:'foreign'},{pid:r.pid+1},{childPid:r.childPid+1},{control:'a'.repeat(64)}]){await privateWrite(path,JSON.stringify({...r,...changes}),true);await assert.rejects(()=>f.launcher.stopRuntime(s));assert.equal(f.kills.length,0);assert.equal(f.children[0].signalCode,null);}
  await privateWrite(path,original,true);await f.launcher.stopRuntime(s);
 }finally{await f.clean();}
});
it('residual serve lock is preserved and blocks both a second launcher and stop',async()=>{
 const f=await fixture();try{await mkdir(join(f.dir,'serve.lock'),{mode:0o700});assert.match(String(await f.start()),/EEXIST/);await assert.rejects(()=>f.launcher.stopRuntime(s),/UI23_RUNTIME_EXISTS/);assert.equal(f.children.length,0);assert.equal(await exists(join(f.dir,'serve.lock')),true);assert.equal(await exists(join(f.dir,'command.lock')),false);}finally{await f.clean();}
});
it('stop timeout preserves live-child ownership markers until actual exit',async()=>{
 const f=await fixture(true);const result=f.start();try{await f.ready();await assert.rejects(()=>f.launcher.stopRuntime(s),/UI23_CONTROL/);for(const name of ['runtime.json','control.sock','serve.lock'])assert.equal(await exists(join(f.dir,name)),true,name);assert.equal(f.children[0].signalCode,null);assert.deepEqual(f.kills,['SIGTERM']);
  f.children[0].kill('SIGKILL');await result;
 }finally{await f.clean();}
});
it('tampered runtime marker is never removed during child-exit cleanup and retains the serve lock',async()=>{
 const f=await fixture();const result=f.start();try{await f.ready();const path=join(f.dir,'runtime.json'),r=JSON.parse(await privateRead(path));await privateWrite(path,JSON.stringify({...r,control:'a'.repeat(64)}),true);f.children[0].kill('SIGTERM');assert.match(String(await result),/UI23_RUNTIME/);assert.equal(JSON.parse(await privateRead(path)).control,'a'.repeat(64));assert.equal(await exists(join(f.dir,'serve.lock')),true);}finally{await f.clean();}
});
it('failure after lock creation but before spawn cleans only its own markers',async()=>{
 const f=await fixture();try{await writeFile(join(f.root,'apps/web/dist/node/outfoot-build.json'),'{"platform":"other","version":1}');assert.match(String(await f.start()),/UI23_WEB_BUILD/);assert.equal(f.children.length,0);for(const name of ['runtime.json','control.sock','serve.lock','command.lock'])assert.equal(await exists(join(f.dir,name)),false,name);}finally{await f.clean();}
});

it('unexpected child failure removes owned markers after observed exit',async()=>{
 const f=await fixture();try{await writeFile(join(f.root,'apps/api/dist/index.js'),'process.exit(9);');assert.match(String(await f.start()),/UI23_API_(?:START|EXIT)/);for(const name of ['runtime.json','control.sock','serve.lock','command.lock'])assert.equal(await exists(join(f.dir,name)),false,name);}finally{await f.clean();}
});
it('a second serve cannot replace an active owner or remove its markers',async()=>{
 const f=await fixture();f.start();try{await f.ready();const before=await privateRead(join(f.dir,'runtime.json'));await assert.rejects(()=>f.launcher.serve(s),/UI23_RUNTIME_EXISTS/);assert.equal(await privateRead(join(f.dir,'runtime.json')),before);assert.equal(f.children.length,1);assert.equal(f.kills.length,0);await f.launcher.stopRuntime(s);}finally{await f.clean();}
});

it('an authorized stop during the startup observation window is not a startup failure',async()=>{
 const f=await fixture(false,1000),result=f.start();try{await f.ready();await f.launcher.stopRuntime(s);assert.equal(await result,undefined);}finally{await f.clean();}
});
