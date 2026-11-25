/** Review this tool and obtain execution approval before any real invocation. */
import {prepare} from './bootstrap.ts';
import {root,dir,load,attest,resume,compose,docker,checkFiles,certificates,createReviewTarget} from './target.ts';
import {prepareSecondOrganization} from './second-org.ts';
import {assertNodeOptionsAbsent} from './admin-access-support.ts';
import {serve,stopRuntime,runtimeStatus} from './launcher.ts';
import {status} from './status.ts';
import {withLock} from './files.ts';
import {parseAction} from './safety.ts';
import {runAction} from './lifecycle.ts';
import {join} from 'node:path';
import {diagnostic,recordFailure} from './errors.ts';
import {runRecovery} from './recovery.ts';
import {createRecoveryTarget} from './recovery-target.ts';
import {withWorkspaceLock} from './workspace.ts';
const readOnly=process.argv[2]==='diagnose';
let action='invalid';
try{
 assertNodeOptionsAbsent(process.env);
 const parsed=parseAction(process.argv.slice(2));action=parsed;
 const result=parsed==='prepare-second-org'?await prepareSecondOrganization(createReviewTarget('ui23')):parsed==='diagnose'||parsed==='recover-stop'||parsed==='recreate'
  ?await runRecovery(parsed,createRecoveryTarget({root,dir,docker,runtimeStatus,stopRuntime,checkFiles,certificates:()=>certificates(false),prepare}))
  :await runAction(parsed,{prepare:()=>withWorkspaceLock(root,prepare),load,attest,resume,serve,status,stopRuntime,lock:f=>withWorkspaceLock(root,()=>withLock(dir,f)),stopContainers:async s=>{await attest(s);await compose(s,['stop','s3','postgres']);}});
 console.log(JSON.stringify(result));
}catch(error){
 let record:string|undefined;
 try{if(!readOnly)record=await recordFailure(join(root,'.local'),action,error);}catch{console.error('UI23_DIAGNOSTIC_WRITE_FAILED');}
 console.error(JSON.stringify({event:'UI23_FAILURE',action,error:diagnostic(error),record}));process.exitCode=1;
}
