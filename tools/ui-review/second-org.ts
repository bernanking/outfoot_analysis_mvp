/** Fixed new-UI-only preparation. Importing does not touch an environment. */
import {lstat} from 'node:fs/promises';
import {join} from 'node:path';
import {randomBytes,randomUUID,createHash} from 'node:crypto';
import type {ReviewTarget} from './target.ts';
import {validateState,validateSecrets,type State} from './safety.ts';
import {privateRead,privateWrite,withLock} from './files.ts';
import {withWorkspaceLock} from './workspace.ts';
import {createSyntheticAdministrator} from './synthetic-administrator.ts';
import {diagnostic,failure} from './errors.ts';
type Target=Pick<ReviewTarget,'kind'|'root'|'dir'|'load'|'attest'|'connect'>;
const generationFile='mvp04-ui-generation.json',credentialFile='second-org-admin.json',resultFile='second-org-result.json';
const digest=(value:string)=>createHash('sha256').update(value).digest('hex');
async function exists(path:string){try{await lstat(path);return true;}catch(error){if((error as NodeJS.ErrnoException).code==='ENOENT')return false;throw error;}}
function identity(s:State){return {schema:'OUTFOOT_MVP04_UI_GENERATION_V1',token:s.token,project:s.project,systemId:s.systemId,primaryOrganizationId:s.admin.organizationId};}
function assertTarget(target:Pick<Target,'kind'|'root'|'dir'>){if(target.kind!=='ui23'||target.dir!==join(target.root,'.local/ui23-review'))throw Error('UI23_SECOND_ORG_TARGET');}
function assertState(s:State){validateState(s);validateSecrets(s);if(!s.prepared||!s.systemId||s.project==='outfoot-ui23-5991dbcf')throw Error('UI23_SECOND_ORG_TARGET');}
/** Only called by a successful new UI bootstrap; never backfilled onto an existing target. */
export async function recordUiBusinessGeneration(target:Pick<Target,'kind'|'root'|'dir'>,s:State):Promise<void>{
 assertTarget(target);assertState(s);const body=JSON.stringify(identity(s));await privateWrite(join(target.dir,generationFile),body);s.files[generationFile]=digest(body);
}
async function assertGeneration(target:Target,s:State){
 assertState(s);const raw=await privateRead(join(target.dir,generationFile));
 if(s.files[generationFile]!==digest(raw)||JSON.stringify(JSON.parse(raw))!==JSON.stringify(identity(s)))throw Error('UI23_SECOND_ORG_TARGET');
}
export async function prepareSecondOrganization(target:Target):Promise<{prepared:true;organization:'B';evidence:string}>{
 assertTarget(target);let reserved=false,completed=false;
 return withWorkspaceLock(target.root,async()=>{
  const result=await withLock(target.dir,async()=>{
  for(const marker of ['serve.lock','runtime.json','control.sock'])if(await exists(join(target.dir,marker)))throw Error('UI23_SECOND_ORG_RUNTIME');
  const s=await target.load();await assertGeneration(target,s);await target.attest(s);
  if(await exists(join(target.dir,credentialFile))||await exists(join(target.dir,resultFile)))throw Error('UI23_SECOND_ORG_EXISTS');
  let sql:Awaited<ReturnType<Target['connect']>>|undefined,closeFailed=false;
  const close=async()=>{const current=sql;sql=undefined;try{await current?.end({timeout:2});}catch(error){closeFailed=true;throw error;}};
  try{
   const admin={organizationId:randomUUID(),userId:randomUUID(),authId:randomUUID(),loginId:'ui23b'+s.token.slice(0,8),password:randomBytes(32).toString('hex')};
   reserved=true;await privateWrite(join(target.dir,credentialFile),JSON.stringify({schema:'OUTFOOT_SECOND_ORG_ADMIN_V1',token:s.token,systemId:s.systemId,admin}));
   sql=await target.connect(s);await assertGeneration(target,s);
   await createSyntheticAdministrator(sql,admin,s.admin);
   await close();
   const result={prepared:true as const,organization:'B' as const,evidence:resultFile};
   await privateWrite(join(target.dir,resultFile),JSON.stringify({...result,token:s.token,systemId:s.systemId,at:new Date().toISOString()}));
   return result;
  }catch(error){
   if(sql){try{await close();}catch{/* Record uncertainty; do not retry closing or data mutation. */}}
   try{await privateWrite(join(target.dir,resultFile),JSON.stringify({prepared:false,at:new Date().toISOString(),error:diagnostic(error),closeFailed,dataPreserved:true}));}catch{/* Preserve every partial file; never replace an uncertain result. */}
   throw failure('UI23_SECOND_ORG_FAILED',error);
  }
  });
  completed=true;return result;
 },()=>reserved&&!completed);
}
