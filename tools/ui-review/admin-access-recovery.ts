/** Import-safe orchestration. Real adapters are supplied only by the dedicated CLI. */
import {runRecovery,type RecoveryAction,type RecoveryBackend} from './recovery.ts';
import {compareResources,type ResourceScope,type ResourceSnapshot} from './admin-access-resources.ts';
import {assertProtectedTarget} from './admin-access-support.ts';
import {assertGenerationReservations,type GenerationIdentity} from './admin-access-generation.ts';
import {diagnostic} from './errors.ts';
import type {State} from './safety.ts';
type Options={backend:RecoveryBackend;lock:<T>(f:()=>Promise<T>,retain:()=>boolean)=>Promise<T>;readProtected:()=>Promise<GenerationIdentity>;
 observe:(scope:ResourceScope)=>Promise<ResourceSnapshot>;prepare:(reserved:readonly GenerationIdentity[])=>Promise<State>;save:(report:Record<string,unknown>)=>Promise<void>};
export async function manageAdminRecovery(action:RecoveryAction,o:Options){
 if(action==='diagnose')return runRecovery(action,o.backend);
 let retain=false;
 return o.lock(async()=>{
  const old=await o.backend.inspect(true),protectedTarget=await o.readProtected();assertProtectedTarget(old.state,protectedTarget);
  const scope={project:old.state.project,containers:old.state.containers},before=await o.observe(scope);
  let stage='BEFORE',archive:string|undefined,mutated=false;
  const report:Record<string,unknown>={schema:'OUTFOOT_ADMIN_ACCESS_MANAGEMENT_V1',action,project:old.project,fingerprint:old.fingerprint,resourcesBefore:before,stages:[]};
  const save=async()=>{(report.stages as string[]).push(stage);await o.save({...report,stage,archive:archive??null,at:new Date().toISOString()});};
  const guard=async(includeOld:boolean)=>{
   const after=await o.observe(scope);report.resourcesAfter=after;
   const comparison=compareResources(before,includeOld?after:{...after,target:before.target});report.resourceComparison=comparison;
   if(!comparison.ok)throw Error('ADMIN_ACCESS_RECOVERY_RESOURCES');
  };
  try{
   await save();
   const result=await runRecovery(action,{...o.backend,lock:async f=>f(),
    stopRuntime:async()=>{throw Error('UI23_RECOVERY_RUNTIME');},
    stopContainers:async(s,ids)=>{await guard(false);stage='STOPPING';await save();mutated=true;await o.backend.stopContainers(s,ids);await guard(false);stage='STOPPED';await save();},
    archive:async s=>{await guard(true);stage='ARCHIVING';await save();mutated=true;archive=await o.backend.archive(s);await guard(true);stage='ARCHIVED';await save();return archive;},
    prepare:async()=>{
     await guard(true);stage='PREPARING';await save();
     const fresh=await o.prepare([protectedTarget,old.state]);assertGenerationReservations(fresh,[protectedTarget,old.state],true);
     await guard(true);stage='PREPARED';await save();return fresh;
    },
   });
   await guard(action==='recreate');stage='COMPLETE';report.decision='READY';report.result=result;await save();return result;
  }catch(error){
   retain=mutated;report.decision='STOP';report.failure=diagnostic(error);report.failedStage=stage;report.lockRetained=retain;
   try{await guard(action==='recreate');}catch{report.resourceObservation='UNAVAILABLE_OR_CHANGED';}
   stage='STOP';try{await save();}catch{retain=true;}
   throw error;
  }
 },()=>retain);
}
