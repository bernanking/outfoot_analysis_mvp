import {type Action,type State,publicState} from './safety.ts';
export interface Backend{
 prepare:()=>Promise<State>;load:()=>Promise<State>;lock:<T>(f:()=>Promise<T>)=>Promise<T>;attest:(s:State)=>Promise<void>;resume:(s:State)=>Promise<void>;serve:(s:State)=>Promise<void>;status:(s:State)=>Promise<unknown>;stopRuntime:(s:State)=>Promise<void>;stopContainers:(s:State)=>Promise<void>;
}
export async function runAction(action:Action,b:Backend):Promise<unknown>{
 if(action==='prepare')return publicState(await b.prepare());
 if(action==='status')return b.status(await b.load());
 if(action==='serve'){const s=await b.load();if(!s.prepared)throw Error('UI23_NOT_PREPARED');await b.serve(s);return {stopped:true};}
 return b.lock(async()=>{const s=await b.load();if(action==='up'&&!s.prepared)throw Error('UI23_NOT_PREPARED');await b.attest(s);
  if(action==='up'){await b.resume(s);return publicState(s);}
  await b.stopRuntime(s);await b.stopContainers(s);return {project:s.project,stopped:true,dataPreserved:true};
 });
}
