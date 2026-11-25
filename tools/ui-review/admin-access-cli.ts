/** Dedicated synthetic-only A management. Real invocation requires execution approval. */
import {join} from 'node:path';
import {mkdir} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {createReviewTarget} from './target.ts';
import {createReviewBootstrap} from './bootstrap.ts';
import {publicState} from './safety.ts';
import {diagnostic,recordFailure} from './errors.ts';
import {withWorkspaceLock} from './workspace.ts';
import {checkDirectory,privateRead,privateWrite} from './files.ts';
import {assertNodeOptionsAbsent} from './admin-access-support.ts';
import {parseProtectedManifest} from './admin-access-protected.ts';
import {createRecoveryTarget} from './recovery-target.ts';
import {manageAdminRecovery} from './admin-access-recovery.ts';
import {captureResources} from './admin-access-resources.ts';
import {confirmRecovery} from './approval.ts';
process.umask(0o077);
let failureRoot:string|undefined,requestedAction='invalid';
try{
 assertNodeOptionsAbsent(process.env);
 const args=process.argv.slice(2);
 if(args.length!==1||!['prepare','status','diagnose','recover-stop','recreate'].includes(args[0]))throw Error('UI23_COMMAND');
 const target=createReviewTarget('admin-access'),action=args[0];
 failureRoot=target.root;requestedAction=action;
 const readProtected=async()=>parseProtectedManifest(await privateRead(join(target.dir,'protected-target.json')));
 if(action==='prepare'){
  // Existing partial targets are never resumed. A missing reservation cannot authorize generation.
  const result=await withWorkspaceLock(target.root,async()=>createReviewBootstrap(target).prepare([await readProtected()]));
  console.log(JSON.stringify({purpose:'ADMIN_ACCESS_SYNTHETIC',...publicState(result)}));
 }else if(action==='status'){
  const state=await target.load();await target.attest(state);
  console.log(JSON.stringify({purpose:'ADMIN_ACCESS_SYNTHETIC',...publicState(state),certificates:await target.certificates()}));
 }else{
  const backend=createRecoveryTarget({...target,runtimeStatus:async()=>null,stopRuntime:async()=>{throw Error('UI23_RECOVERY_RUNTIME');},certificates:()=>target.certificates(false),prepare:async()=>{throw Error('ADMIN_ACCESS_GENERATION_RESERVATIONS');},confirm:p=>confirmRecovery(p,undefined,'admin-access')});
  const evidenceDir=join(target.root,'.local/admin-access-management-evidence'),id=randomUUID();let recorded=false;
  const result=await manageAdminRecovery(action as 'diagnose'|'recover-stop'|'recreate',{
   backend,readProtected,lock:(f,retain)=>withWorkspaceLock(target.root,f,retain),
   observe:scope=>captureResources({docker:target.docker,launchd:()=>target.command('launchctl',['list'])},undefined,scope),
   prepare:async reserved=>{const fresh=await createReviewBootstrap(target).prepare(reserved);await target.attest(fresh);return fresh;},
   save:async report=>{
    try{await mkdir(evidenceDir,{mode:0o700});}catch(error){if((error as NodeJS.ErrnoException).code!=='EEXIST')throw error;}
    await checkDirectory(evidenceDir);await privateWrite(join(evidenceDir,id+'.json'),JSON.stringify(report),recorded);recorded=true;
   },
  });
  console.log(JSON.stringify({purpose:'ADMIN_ACCESS_SYNTHETIC',result,...(recorded?{evidenceFile:'admin-access-management-evidence/'+id+'.json'}:{})}));
 }
}catch(error){
 let record:string|undefined;
 if(failureRoot&&requestedAction!=='diagnose'&&requestedAction!=='status')try{record=await recordFailure(join(failureRoot,'.local'),requestedAction,error);}catch{console.error('UI23_DIAGNOSTIC_WRITE_FAILED');}
 console.error(JSON.stringify({event:'ADMIN_ACCESS_FIXTURE_FAILED',error:diagnostic(error),record}));process.exitCode=1;
}
