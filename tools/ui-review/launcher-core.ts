import {failure} from './errors.ts';
import {spawn,type ChildProcess} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {readFile,realpath,mkdir,rmdir,lstat,unlink} from 'node:fs/promises';
import {join} from 'node:path';
import {apiEnvironment,type State} from './safety.ts';
import {privateRead,privateWrite,withLock} from './files.ts';
import {openControl,requestControl,type RuntimeStatus} from './control.ts';
type LaunchProgram = { cwd: string; args: string[]; env: NodeJS.ProcessEnv };
export type LauncherOptions={root:string;dir:string;preflight:(s:State)=>Promise<void>;spawnChild?:typeof spawn;program?:(state:State)=>LaunchProgram;stopTimeoutMs?:number;startupWaitMs?:number;report?:(value:Record<string,unknown>)=>void;startLock?:(work:()=>Promise<void>)=>Promise<void>};
export function createLauncher(options:LauncherOptions){
const {root,dir,preflight}=options;
const spawnChild=options.spawnChild??spawn;
const runtimePath=join(dir,'runtime.json'),socketPath=join(dir,'control.sock');
async function absent(path:string){try{await lstat(path);throw Error('UI23_RUNTIME_EXISTS');}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;}}
async function runtimeStatus(s:State):Promise<RuntimeStatus|null>{
 let raw:string;try{raw=await privateRead(runtimePath);}catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT'){await absent(socketPath);await absent(join(dir,'serve.lock'));return null;}throw e;}
 const r=JSON.parse(raw);if(r.target!==s.token||! /^[a-f0-9]{64}$/.test(r.control)||!Number.isInteger(r.pid)||r.pid<1||!Number.isInteger(r.childPid)||r.childPid<1)throw Error('UI23_RUNTIME');
 const status=await requestControl(socketPath,r.control,'status');if(!('pid' in status)||status.pid!==r.pid||status.childPid!==r.childPid)throw Error('UI23_RUNTIME');return status;
}
async function stopRuntime(s:State):Promise<void>{
 const status=await runtimeStatus(s);if(!status)return;const r=JSON.parse(await privateRead(runtimePath));if(r.target!==s.token||r.pid!==status.pid||r.childPid!==status.childPid)throw Error('UI23_RUNTIME');await requestControl(socketPath,r.control,'stop');
 // The supervisor removes its marker only after the owned child has exited.
 for(let i=0;i<100;i++){try{await lstat(runtimePath);}catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return;throw e;}await new Promise(r=>setTimeout(r,50));}throw Error('UI23_RUNTIME_STOP_PENDING');
}
async function removeRuntime(s:State,control:string,childPid:number){const r=JSON.parse(await privateRead(runtimePath));if(r.control!==control||r.target!==s.token||r.pid!==process.pid||r.childPid!==childPid)throw Error('UI23_RUNTIME');await unlink(runtimePath);}
async function serve(s:State):Promise<void>{
 let child:ChildProcess|undefined,closeControl:(()=>Promise<void>)|undefined,owned=false,recorded=false;
 let exited=false,listening=false,stopRequested=false;let childError:unknown;
 const expectedStop=()=>stopRequested&&(child?.exitCode===0||child?.signalCode==='SIGTERM');
 const exitCause=()=>childError??{code:child?.exitCode,signal:child?.signalCode};const control=randomBytes(32).toString('hex');
 let resolveExit:()=>void=()=>{};const exit=new Promise<void>(r=>{resolveExit=r;});
 const stop=async()=>{
  if(exited||!child)return;stopRequested=true;child.kill('SIGTERM');
  let timer:ReturnType<typeof setTimeout>|undefined;
  try{await Promise.race([exit,new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(Error('UI23_API_STOP_TIMEOUT')),options.stopTimeoutMs??30000);})]);}finally{clearTimeout(timer);}
 };
 const signal=()=>{void stop().catch(()=>{console.error('UI23_API_STOP_TIMEOUT');});};
 try{
  await (options.startLock??(work=>withLock(dir,work)))(async()=>{
   if(!s.prepared)throw Error('UI23_NOT_PREPARED');await preflight(s);
   await absent(runtimePath);await absent(socketPath);await mkdir(join(dir,'serve.lock'),{mode:0o700});owned=true;
   let program:LaunchProgram;
   if(options.program)program=options.program(s);
   else {
    const entry=join(root,'apps/api/dist/index.js'),web=join(root,'apps/web/dist/node');
    if(await realpath(entry)!==entry||await realpath(web)!==web)throw Error('UI23_BUILD_PATH');
    const marker=JSON.parse(await readFile(join(web,'outfoot-build.json'),'utf8'));if(marker.platform!=='node'||marker.version!==1)throw Error('UI23_WEB_BUILD');
    program={cwd:root,args:[entry],env:apiEnvironment(s,dir,web)};
   }
   child=spawnChild(process.execPath,program.args,{cwd:program.cwd,env:program.env,stdio:['ignore','pipe','ignore']});
   child.once('error',error=>{childError=error;exited=true;resolveExit();});child.once('exit',()=>{exited=true;listening=false;resolveExit();});
   let output='';child.stdout?.on('data',chunk=>{output+=chunk.toString('utf8');if(output.length>65536){output='';return;}let newline:number;while((newline=output.indexOf('\n'))>=0){const line=output.slice(0,newline);output=output.slice(newline+1);try{const v=JSON.parse(line);if(v.event==='listening'&&v.host==='127.0.0.1'&&v.port===s.ports.api)listening=true;}catch{ /* Never preserve raw child output. */ }}});
   if(!child.pid)throw Error('UI23_API_START');
   closeControl=await openControl(socketPath,control,()=>({pid:process.pid,childPid:child!.pid!,listening:!exited&&listening}),stop);
   await privateWrite(runtimePath,JSON.stringify({target:s.token,control,pid:process.pid,childPid:child.pid}));recorded=true;
   process.on('SIGINT',signal);process.on('SIGTERM',signal);
  });
  let timer:ReturnType<typeof setTimeout>|undefined;
  try{await Promise.race([exit,new Promise<void>(resolve=>{timer=setTimeout(resolve,options.startupWaitMs??1000);})]);}finally{clearTimeout(timer);}
  if(exited){if(expectedStop())return;throw failure('UI23_API_START',exitCause());}
  (options.report??(value=>console.log(JSON.stringify(value))))({event:'UI23_SUPERVISOR',pid:process.pid,apiPid:child!.pid,origin:'http://127.0.0.1:'+s.ports.api,worker:false});
  await exit;if(child!.exitCode!==0&&!expectedStop())throw failure('UI23_API_EXIT',exitCause());
 }finally{
  process.off('SIGINT',signal);process.off('SIGTERM',signal);
  // Never use a PID read from disk. On timeout preserve markers for investigation.
  if(child&&!exited)await stop();
  if(closeControl)await closeControl();
  if(recorded)await removeRuntime(s,control,child!.pid!);
  if(owned)await rmdir(join(dir,'serve.lock'));
 }
}

return {runtimeStatus,stopRuntime,serve};
}
