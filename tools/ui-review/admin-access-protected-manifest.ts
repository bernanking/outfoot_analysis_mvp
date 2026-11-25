/** Execution requires a new user instruction after Claude review. Never import in tests. */
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {checkDirectory,withLock,privateRead} from './files.ts';
import {createProtectedManifest,manifestFailure,protectedManifest} from './admin-access-protected.ts';
import {assertGenerationReservations} from './admin-access-generation.ts';
import {createReviewTarget} from './target.ts';
import {assertNodeOptionsAbsent} from './admin-access-support.ts';
import {withWorkspaceLock} from './workspace.ts';

process.umask(0o077);
try{
 assertNodeOptionsAbsent(process.env);
 if(process.argv.length!==2)throw Error('ADMIN_ACCESS_MANIFEST_USAGE');
 const root=fileURLToPath(new URL('../../',import.meta.url)),local=join(root,'.local');
 await checkDirectory(local);
 const destination=join(local,'admin-access-integration');
 const result=await withWorkspaceLock(root,()=>withLock(destination,async()=>{
  const reserved=JSON.parse(await privateRead(join(destination,'generation-reservations.json')));
  assertGenerationReservations(await createReviewTarget('admin-access').load(),reserved,true);
  return createProtectedManifest(join(local,'ui23-review/state.json'),join(destination,'protected-target.json'),protectedManifest(reserved[0]));
 }));
 console.log(JSON.stringify(result));
}catch(error){console.error(JSON.stringify(manifestFailure(error)));process.exitCode=1;}
