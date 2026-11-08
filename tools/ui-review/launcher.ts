/** Production launcher has no caller-selectable target, paths, or preflight. */
import {root,dir,attest,certificates,connect} from './target.ts';
import {withWorkspaceLock} from './workspace.ts';
import {withLock} from './files.ts';
import {createLauncher} from './launcher-core.ts';
export const {runtimeStatus,stopRuntime,serve}=createLauncher({root,dir,startLock:work=>withWorkspaceLock(root,()=>withLock(dir,work)),preflight:async s=>{
 await attest(s);await certificates();const sql=await connect(s);await sql.end({timeout:2});
}});
