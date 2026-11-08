import {recoveryFailure} from './errors.ts';
import type {State} from './safety.ts';
import {publicState,validateState} from './safety.ts';
import {publicRecovery,type RecoverySnapshot} from './recovery-policy.ts';
export type RecoveryAction='diagnose'|'recover-stop'|'recreate';
export type RecoveryConfirmation={action:'recover-stop'|'recreate';project:string;fingerprint:string;phrase:string;summary:ReturnType<typeof publicRecovery>};
export interface RecoveryBackend{
 inspect:(ownedLock:boolean)=>Promise<RecoverySnapshot>;lock:<T>(work:()=>Promise<T>)=>Promise<T>;confirm:(plan:RecoveryConfirmation)=>Promise<boolean>;
 stopRuntime:(s:State)=>Promise<void>;stopContainers:(s:RecoverySnapshot,ids:string[])=>Promise<void>;archive:(s:RecoverySnapshot)=>Promise<string>;prepare:()=>Promise<State>;
}
function allowed(s:RecoverySnapshot,action:RecoveryAction){if(!s.stopAllowed)throw Error('UI23_RECOVERY_BLOCKED');if(action==='recreate'&&!s.recreateAllowed)throw Error('UI23_RECOVERY_NOT_STOPPED');}
function sameOwnership(before:RecoverySnapshot,after:RecoverySnapshot){allowed(after,'recover-stop');if(after.identity!==before.identity||after.dataFingerprint!==before.dataFingerprint)throw Error('UI23_RECOVERY_CHANGED');}
export async function runRecovery(action:RecoveryAction,b:RecoveryBackend):Promise<unknown>{
 if(action==='diagnose')return publicRecovery(await b.inspect(false));
 return b.lock(async()=>{
  const initial=await b.inspect(true);allowed(initial,action);
  const plan:RecoveryConfirmation={action,project:initial.project,fingerprint:initial.fingerprint,phrase:`${action==='recreate'?'RECREATE':'STOP'} ${initial.project} ${initial.fingerprint.slice(0,12)}`,summary:publicRecovery(initial)};
  if(!await b.confirm(plan))throw Error('UI23_RECOVERY_APPROVAL_REQUIRED');
  const current=await b.inspect(true);allowed(current,action);if(current.fingerprint!==initial.fingerprint)throw Error('UI23_RECOVERY_CHANGED');
  if(action==='recreate'){
   const archive=await b.archive(current);try{const fresh=await b.prepare();validateState(fresh);if(!fresh.prepared||fresh.token===current.state.token||fresh.project===current.project)throw Error('UI23_RECOVERY_FRESH_TARGET');return {archive,previousProject:current.project,target:publicState(fresh),dataPreserved:true};}catch(error){throw recoveryFailure('UI23_RECOVERY_PREPARE_FAILED',archive,error);}
  }
  if(current.runtime)await b.stopRuntime(current.state);
  const afterApi=await b.inspect(true);sameOwnership(current,afterApi);if(afterApi.runtime)throw Error('UI23_RECOVERY_RUNTIME');
  await b.stopContainers(afterApi,afterApi.containers.filter(c=>c.running).map(c=>c.id));
  const stopped=await b.inspect(true);sameOwnership(afterApi,stopped);if(!stopped.recreateAllowed)throw Error('UI23_RECOVERY_NOT_STOPPED');
  return {...publicRecovery(stopped),stopped:true};
 });
}
