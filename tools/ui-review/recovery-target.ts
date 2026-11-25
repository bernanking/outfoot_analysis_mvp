/** Production recovery adapter. Tests inject only temporary paths and a fake Docker transport. */
import {constants} from 'node:fs';
import {lstat,readdir,open,mkdir,rename,realpath} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {checkDirectory,privateRead,privateWrite} from './files.ts';
import {validateState,validateContainer,services,volumes,tag,type State,type Service} from './safety.ts';
import {diagnostic,recoveryFailure,failure} from './errors.ts';
import {assessRecovery,hash,type RecoveryContainer,type RecoveryNetwork,type RecoveryVolume,type RecoverySnapshot} from './recovery-policy.ts';
import {withWorkspaceLock,workspaceBusy} from './workspace.ts';
import {confirmRecovery} from './approval.ts';
import type {RecoveryBackend} from './recovery.ts';
import type {RuntimeStatus} from './control.ts';
import {validateAdminAccessMarker} from './target-scope.ts';
import {parseProtectedManifest} from './admin-access-protected.ts';
import {assertProtectedTarget} from './admin-access-support.ts';
type Options={root:string;dir:string;docker:(args:string[])=>Promise<string>;runtimeStatus:(s:State)=>Promise<RuntimeStatus|null>;stopRuntime:(s:State)=>Promise<void>;checkFiles:(s:State)=>Promise<void>;certificates:()=>Promise<Record<string,{valid:boolean;validFrom?:string;validTo?:string}>>;prepare:()=>Promise<State>;confirm?:RecoveryBackend['confirm']};
const sha=(text:string)=>createHash('sha256').update(text).digest('hex');
async function exists(path:string){try{await lstat(path);return true;}catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return false;throw e;}}
async function treeFingerprint(dir:string):Promise<string>{
 await checkDirectory(dir);const entries:unknown[]=[];let count=0;
 const walk=async(relative:string,depth:number)=>{
  if(depth>5||++count>500)throw Error('UI23_RECOVERY_FILES');const path=join(dir,relative),st=await lstat(path);
  if(st.isSymbolicLink()||st.uid!==process.getuid?.())throw Error('UI23_RECOVERY_FILES');
  if(st.isDirectory()){
   await checkDirectory(path);entries.push([relative,'directory',st.dev,st.ino,st.mode]);
   for(const name of (await readdir(path)).sort()){
    // These live markers have a separate authenticated runtime contract.
    if(relative===''&&['runtime.json','control.sock','serve.lock'].includes(name))continue;
    await walk(join(relative,name),depth+1);
   }
  }else{
   if(!st.isFile()||st.nlink!==1||(st.mode&0o133)||st.size>8*1024*1024)throw Error('UI23_RECOVERY_FILES');
   const file=await open(path,constants.O_RDONLY|constants.O_NOFOLLOW);try{const actual=await file.stat();if(actual.dev!==st.dev||actual.ino!==st.ino||actual.size!==st.size||actual.mtimeMs!==st.mtimeMs||actual.nlink!==1)throw Error('UI23_RECOVERY_FILES');entries.push([relative,'file',st.dev,st.ino,st.mode,st.size,st.mtimeMs,createHash('sha256').update(await file.readFile()).digest('hex')]);}finally{await file.close();}
  }
 };
 await walk('',0);return hash(entries);
}
function lines(value:string,pattern:RegExp){const values=value.trim()?value.trim().split('\n'):[];if(values.some(v=>!pattern.test(v)))throw Error('UI23_RECOVERY_INVENTORY');return [...new Set(values)].sort();}
const idPattern=/^[a-f0-9]{64}$/,namePattern=/^[A-Za-z0-9][A-Za-z0-9_.-]{0,200}$/;
function one<T>(raw:string):T{const v=JSON.parse(raw);if(!Array.isArray(v)||v.length!==1)throw Error('UI23_RECOVERY_INVENTORY');return v[0] as T;}
export function createRecoveryTarget(o:Options):RecoveryBackend{
 const base=join(o.root,'.local');
 const isAdmin=o.dir===join(base,'admin-access-integration');
 const historyName=isAdmin?'admin-access-integration-history':'ui23-review-history';
 const inspect=async(ownLock:boolean):Promise<RecoverySnapshot>=>{
  if(await realpath(o.root)!==resolve(o.root)||!isAdmin&&o.dir!==join(base,'ui23-review'))throw Error('UI23_DIRECTORY');
  await checkDirectory(base);if(!await exists(o.dir))throw Error('UI23_RECOVERY_NO_TARGET');await checkDirectory(o.dir);
  const raw=await privateRead(join(o.dir,'state.json')),s=JSON.parse(raw) as State;validateState(s);
  if(isAdmin){
   validateAdminAccessMarker(JSON.parse(await privateRead(join(o.dir,'scope.json'))),{directory:o.dir,token:s.token,project:s.project});
   assertProtectedTarget(s,parseProtectedManifest(await privateRead(join(o.dir,'protected-target.json'))));
   for(const marker of ['runtime.json','control.sock','serve.lock'])if(await exists(join(o.dir,marker)))throw Error('UI23_RECOVERY_RUNTIME');
  }
  const fileHash=await treeFingerprint(o.dir),warnings:string[]=[];
  try{await o.checkFiles(s);}catch(e){warnings.push(diagnostic(e).code);}
  let certificates:'valid'|'expired'|'incomplete'='incomplete';try{
   const values=await o.certificates(),certs=Object.values(values);
   if(isAdmin){
    const now=Date.now();
    if(Object.keys(values).sort().join(',')!=='ca,postgres,s3'||certs.some(c=>!c.valid&&(c.validFrom===undefined||c.validTo===undefined||!Number.isFinite(Date.parse(c.validFrom))||!Number.isFinite(Date.parse(c.validTo))||Date.parse(c.validFrom)>Date.parse(c.validTo)||Date.parse(c.validFrom)>now||Date.parse(c.validTo)>now)))throw Error('UI23_RECOVERY_CERTIFICATES');
   }
   if(certs.length===3)certificates=certs.every(c=>c.valid)?'valid':'expired';
  }catch{warnings.push('UI23_RECOVERY_CERTIFICATES');}
  const allIds=new Set(lines(await o.docker(['ps','-aq','--no-trunc']),idPattern)),candidates=new Set<string>();
  for(const filter of ['label=outfoot.token='+s.token,'label=com.docker.compose.project='+s.project,...volumes.map(n=>'volume='+s.project+'_'+n)])for(const id of lines(await o.docker(['ps','-aq','--no-trunc','--filter',filter]),idPattern)){if(!allIds.has(id))throw Error('UI23_RECOVERY_CHANGED');candidates.add(id);}
  for(const id of Object.values(s.containers)){if(allIds.has(id))candidates.add(id);else warnings.push('UI23_RECOVERY_RESOURCE_MISSING');}
  const containers:RecoveryContainer[]=[];for(const id of [...candidates].sort()){const c=one<RecoveryContainer>(await o.docker(['inspect','--type','container',id]));if(c.Id!==id)throw Error('UI23_RECOVERY_INVENTORY');containers.push(c);}
  const allVolumes=new Set(lines(await o.docker(['volume','ls','-q']),namePattern));
  const volumeNames=new Set(lines(await o.docker(['volume','ls','-q','--filter','label=outfoot.token='+s.token]),namePattern));for(const n of volumes){const name=s.project+'_'+n;if(allVolumes.has(name))volumeNames.add(name);}
  const foundVolumes:RecoveryVolume[]=[];for(const name of [...volumeNames].sort()){if(!allVolumes.has(name))throw Error('UI23_RECOVERY_CHANGED');const v=one<RecoveryVolume>(await o.docker(['volume','inspect',name]));if(v.Name!==name)throw Error('UI23_RECOVERY_INVENTORY');foundVolumes.push(v);}
  const allNetworks=new Set(lines(await o.docker(['network','ls','--format','{{.Name}}']),namePattern));
  const networkNames=new Set(lines(await o.docker(['network','ls','--format','{{.Name}}','--filter','label=outfoot.token='+s.token]),namePattern));if(allNetworks.has(s.project+'_local'))networkNames.add(s.project+'_local');
  const networks:RecoveryNetwork[]=[];for(const name of [...networkNames].sort()){if(!allNetworks.has(name))throw Error('UI23_RECOVERY_CHANGED');const n=one<RecoveryNetwork>(await o.docker(['network','inspect',name]));if(n.Name!==name)throw Error('UI23_RECOVERY_INVENTORY');networks.push(n);}
  const localTags=(await o.docker(['image','ls','--format','{{.Repository}}:{{.Tag}}'])).split('\n');const tags:Partial<Record<Service,string>>={};for(const service of services)if(localTags.includes(tag(s,service)))tags[service]=await o.docker(['image','inspect','--format','{{.Id}}',tag(s,service)]);
  let runtime:RuntimeStatus|null=null,runtimeError=false;try{if(!isAdmin)runtime=await o.runtimeStatus(s);}catch{runtimeError=true;}
  const locks={command:await exists(join(o.dir,'command.lock')),serve:await exists(join(o.dir,'serve.lock')),workspace:!ownLock&&await workspaceBusy(o.root)};
  // A second file pass detects edits during Docker inspection without changing the files.
  if(await treeFingerprint(o.dir)!==fileHash||await privateRead(join(o.dir,'state.json'))!==raw)throw Error('UI23_RECOVERY_CHANGED');
  return assessRecovery(s,{stateHash:sha(raw),fileHash,containers,volumes:foundVolumes,networks,tags,runtime,runtimeError,locks,certificates,warnings},isAdmin);
 };
 const stopContainers=async(snapshot:RecoverySnapshot,ids:string[])=>{
  const current=await inspect(true);if(!current.stopAllowed||current.fingerprint!==snapshot.fingerprint)throw Error('UI23_RECOVERY_CHANGED');
  for(const id of ids){
   const owned=current.containers.find(c=>c.id===id);if(!owned)throw Error('UI23_RECOVERY_CONTAINER');
   const c=one<RecoveryContainer>(await o.docker(['inspect','--type','container',id]));validateContainer({...current.state,containers:{...current.state.containers,[owned.service]:id}},owned.service,c);
   if(typeof c.State?.Running!=='boolean'||c.State.Paused||c.State.Restarting)throw Error('UI23_RECOVERY_CONTAINER');
   if(c.State.Running){try{await o.docker(['container','stop','--time','-1',id]);}catch(error){throw failure('UI23_RECOVERY_STOP_UNCERTAIN',error);}}
  }
 };
 const archive=async(snapshot:RecoverySnapshot)=>{
  const current=await inspect(true);if(!current.recreateAllowed||current.fingerprint!==snapshot.fingerprint)throw Error('UI23_RECOVERY_CHANGED');
  const history=join(base,historyName);try{await mkdir(history,{mode:0o700});}catch(e){if((e as NodeJS.ErrnoException).code!=='EEXIST')throw e;}await checkDirectory(history);
  const id=randomUUID(),reservation=join(history,id);await mkdir(reservation,{mode:0o700});const destination=join(reservation,'target');
  const receipt={version:1,project:current.project,fingerprint:current.fingerprint,at:new Date().toISOString(),phase:'planned',containers:current.containers,volumes:current.volumes};
  try{await privateWrite(join(reservation,'archive.json'),JSON.stringify(receipt));if(await exists(destination))throw Error('UI23_RECOVERY_ARCHIVE_EXISTS');
  await rename(o.dir,destination);
  const preserved=hash([sha(await privateRead(join(destination,'state.json'))),await treeFingerprint(destination)]);if(preserved!==current.dataFingerprint)throw Error('UI23_RECOVERY_ARCHIVE_CHANGED');
  await privateWrite(join(reservation,'archive.json'),JSON.stringify({...receipt,phase:'archived'}),true);
  return historyName+'/'+id+'/target';
  }catch(error){throw recoveryFailure('UI23_RECOVERY_ARCHIVE_FAILED',historyName+'/'+id+'/target',error);}
 };
 return {inspect,lock:f=>withWorkspaceLock(o.root,f),confirm:o.confirm??confirmRecovery,stopRuntime:o.stopRuntime,stopContainers,archive,prepare:o.prepare};
}
