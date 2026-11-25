/** Import-safe execution lifecycle. No signals, files or connections are opened on import. */
import {mkdir,rmdir} from 'node:fs/promises';
import {join} from 'node:path';
import {checkDirectory,privateWrite} from './files.ts';
import {classifySqlFailure,type SqlFailure,type CleanupStep} from './admin-access-support.ts';

type Signal='SIGINT'|'SIGTERM';
type SignalSource={on:(event:Signal,listener:()=>void)=>unknown;removeListener:(event:Signal,listener:()=>void)=>unknown};
export type CleanupResult={name:string;ok:boolean;failure?:SqlFailure;skipped?:boolean};
type Settled<T>={status:'settled';value:T}|{status:'failed';failure:SqlFailure}|{status:'timeout'};
/** A timeout never cancels its promise. Callers must not start competing cleanup. */
export async function bounded<T>(work:()=>Promise<T>,ms:number):Promise<Settled<T>>{
 let timer:ReturnType<typeof setTimeout>|undefined;
 try{return await Promise.race([
  Promise.resolve().then(work).then(value=>({status:'settled' as const,value}),error=>({status:'failed' as const,failure:classifySqlFailure(error)})),
  new Promise<{status:'timeout'}>(resolve=>{timer=setTimeout(()=>resolve({status:'timeout'}),ms);}),
 ]);}finally{clearTimeout(timer);}
}
export function createRunLifecycle(signals:SignalSource,limits:{drainMs?:number;cleanupMs?:number}={}){
 const drainMs=limits.drainMs??20000,cleanupMs=limits.cleanupMs??15000;
 if(!Number.isFinite(drainMs)||drainMs<1||!Number.isFinite(cleanupMs)||cleanupMs<1)throw Error('ADMIN_ACCESS_LIFECYCLE_LIMIT');
 let interruption:{signal:Signal;count:number}|undefined,phase:'work'|'cleanup'|'closed'='work',started=false;
 const active=new Set<Promise<unknown>>();
 let notify!:()=>void;const stopped=new Promise<void>(resolve=>{notify=resolve;});
 const interrupt=(signal:Signal)=>{if(interruption)interruption.count++;else{interruption={signal,count:1};notify();}};
 const int=()=>interrupt('SIGINT'),term=()=>interrupt('SIGTERM');signals.on('SIGINT',int);signals.on('SIGTERM',term);
 const checkpoint=()=>{if(phase!=='work')throw Error('ADMIN_ACCESS_RUN_CLOSED');if(interruption)throw Error('ADMIN_ACCESS_INTERRUPTED');};
 const snapshot=()=>interruption?{...interruption}:undefined;
 const dispose=()=>{signals.removeListener('SIGINT',int);signals.removeListener('SIGTERM',term);};
 return {checkpoint,snapshot,dispose,
  step:<T>(work:()=>Promise<T>):Promise<T>=>{
   checkpoint();const promise=Promise.resolve().then(()=>{checkpoint();return work();});active.add(promise);
   void promise.then(()=>active.delete(promise),()=>active.delete(promise));return promise;
  },
  async execute(work:()=>Promise<void>,steps:()=>readonly CleanupStep[]){
   if(started)throw Error('ADMIN_ACCESS_RUN_ALREADY_STARTED');started=true;
   const settled=Promise.resolve().then(()=>{checkpoint();return work();}).then(()=>undefined,error=>classifySqlFailure(error));
   let outcome=await Promise.race([
    settled.then(failure=>({status:'settled' as const,value:failure})),
    stopped.then(()=>bounded(()=>settled,drainMs)),
   ]);
   phase='cleanup';
   // Concurrent row-lock probes may outlive the work callback on an assertion failure.
   if(outcome.status!=='timeout'&&active.size){
    const drained=await bounded(async()=>{while(active.size)await Promise.allSettled([...active]);},drainMs);
    if(drained.status==='timeout')outcome={status:'timeout'};
   }
   let failure:SqlFailure|undefined,retainLock=false;const cleanup:CleanupResult[]=[];
   if(outcome.status==='timeout'){
    retainLock=true;failure=classifySqlFailure(Error('ADMIN_ACCESS_DRAIN_TIMEOUT'));
    for(const step of steps())cleanup.push({name:step.name,ok:false,skipped:true,failure:classifySqlFailure(Error('ADMIN_ACCESS_WORK_UNSETTLED'))});
   }else{
    failure=outcome.status==='failed'?outcome.failure:outcome.value;
    const deadline=Date.now()+cleanupMs;
    for(const step of steps()){
     if(retainLock){cleanup.push({name:step.name,ok:false,skipped:true,failure:classifySqlFailure(Error('ADMIN_ACCESS_CLEANUP_UNSETTLED'))});continue;}
     const remaining=deadline-Date.now();
     const result=remaining>0?await bounded(step.run,remaining):{status:'timeout' as const};
     if(result.status==='timeout'){retainLock=true;cleanup.push({name:step.name,ok:false,failure:classifySqlFailure(Error('ADMIN_ACCESS_CLEANUP_TIMEOUT'))});}
     else cleanup.push({name:step.name,ok:result.status==='settled',...(result.status==='failed'?{failure:result.failure}:{})});
    }
   }
   phase='closed';
   failure??=interruption?classifySqlFailure(Error('ADMIN_ACCESS_INTERRUPTED')):undefined;
   return {failure,cleanup,interruption:snapshot(),retainLock,exitCode:failure||cleanup.some(c=>!c.ok)?1:0};
  },
 };
}

/** Never removes an existing lock; uncertain runs deliberately leave their own lock. */
export async function withAdminRunLock<T>(dir:string,work:()=>Promise<T>,retain:()=>boolean):Promise<T>{
 await checkDirectory(dir);const lock=join(dir,'command.lock');
 try{await mkdir(lock,{mode:0o700});}catch(error){if((error as NodeJS.ErrnoException).code==='EEXIST')throw Error('UI23_BUSY',{cause:error});throw error;}
 try{return await work();}finally{if(!retain())await rmdir(lock);}
}

export type OriginalAccount={userId:string;organizationId:string;authId:string;role:'ADMIN'|'PRACTITIONER';status:'ACTIVE'|'INACTIVE'|'PENDING'};
export async function prepareAccountRecovery(dir:string,runId:string,input:OriginalAccount,writeOriginal:(value:OriginalAccount)=>Promise<unknown>){
 const account:OriginalAccount={userId:input.userId,organizationId:input.organizationId,authId:input.authId,role:input.role,status:input.status};
 const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
 if(![runId,account.userId,account.organizationId,account.authId].every(s=>uuid.test(s))||!['ADMIN','PRACTITIONER'].includes(account.role)||!['ACTIVE','INACTIVE','PENDING'].includes(account.status))throw Error('ADMIN_ACCESS_RECOVERY_INVALID');
 const file='account-recovery-'+runId+'.json';
 await privateWrite(join(dir,file),JSON.stringify({schema:'OUTFOOT_ADMIN_ACCOUNT_RECOVERY_V1',runId,account}));
 let dirty=false,restoring:Promise<void>|undefined;
 return {file,
  async change<T>(work:()=>Promise<T>):Promise<T>{
   if(restoring)throw Error('ADMIN_ACCESS_RECOVERY_UNRESOLVED');dirty=true;return work();
  },
  restore():Promise<void>{
   if(!dirty)return Promise.resolve();
   // A rejected restore stays rejected; cleanup reports it instead of retrying writes.
   return restoring??=Promise.resolve().then(()=>writeOriginal(account)).then(()=>{dirty=false;restoring=undefined;});
  },
 };
}
