import {mkdtemp,open,lstat,readdir,unlink,rmdir,realpath,constants} from 'node:fs/promises';
import type {BigIntStats} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {validatePrivateBundle,type PrivateService} from './input.ts';
import {PRIVATE_JSON_MAX_BYTES} from './json.ts';
type EnvReader=(name:string)=>string|undefined;
const scalarKeys=['OUTFOOT_DATABASE_CONFIG','OUTFOOT_AUTH_CONFIG','OUTFOOT_STORAGE_CONFIG','OUTFOOT_WORKER_DATABASE_CONFIG','OUTFOOT_PHONE_ENCRYPTION_KEY','OUTFOOT_PHONE_LOOKUP_KEY'];
const inputKeys=['OUTFOOT_RUNTIME_BUNDLE_JSON','OUTFOOT_RUNTIME_MANIFEST_JSON','OUTFOOT_RUNTIME_DEPLOYMENT_ID'];
const sameFile=(a:BigIntStats,b:BigIntStats)=>['dev','ino','uid','mode','nlink','size','mtimeNs','ctimeNs'].every(key=>a[key as keyof BigIntStats]===b[key as keyof BigIntStats]);

/** Per-process private scalar files only. No existing paths, credentials, DBs or services are changed.
 * Assumes trusted process/OS and no hostile same-UID writer, as do the existing private readers.
 * The operator supplies the manifest independently; schema equality is not an approval attestation.
 */
export async function prepareRuntimeConfiguration(readEnv:EnvReader,service:PrivateService){
 if(inputKeys.every(key=>readEnv(key)===undefined))return {readEnv,close:async()=>{}};
 let root:string|undefined,anchor:BigIntStats|undefined;
 const created=new Map<string,BigIntStats>();
 let closing:Promise<void>|undefined;
 const close=()=>closing??=(async()=>{
  if(!root||!anchor)return;
  try{
   const current=await lstat(root,{bigint:true});
   if(!current.isDirectory()||current.dev!==anchor.dev||current.ino!==anchor.ino||current.uid!==anchor.uid||current.mode!==anchor.mode)throw Error();
   const names=await readdir(root);
   if(names.length!==created.size||names.some(name=>!created.has(name)))throw Error();
   // Check the entire generation before deleting any of it. Changed/unknown files are preserved.
   for(const [name,stamp] of created)if(!sameFile(stamp,await lstat(join(root,name),{bigint:true})))throw Error();
   for(const [name,stamp] of created){
    if(!sameFile(stamp,await lstat(join(root,name),{bigint:true})))throw Error();
    await unlink(join(root,name));
   }
   await rmdir(root);
  }catch{throw Error('PRIVATE_RUNTIME_PRESERVED');}
 })();
 try{
  if(typeof process.getuid!=='function'||scalarKeys.some(key=>readEnv(key)!==undefined))throw Error();
  const bytes=(name:string)=>{
   const raw=readEnv(name);if(raw===undefined||raw.length>PRIVATE_JSON_MAX_BYTES)throw Error();
   return new TextEncoder().encode(raw);
  };
  const bundle=validatePrivateBundle(bytes(inputKeys[0]!),bytes(inputKeys[1]!),service);
  if(bundle.environment!==readEnv('APP_ENV')||bundle.deploymentId!==readEnv('OUTFOOT_RUNTIME_DEPLOYMENT_ID'))throw Error();
  const values:Record<string,string>={APP_ENV:bundle.environment};
  root=await mkdtemp(join(await realpath(tmpdir()),'outfoot-runtime-'));
  anchor=await lstat(root,{bigint:true});
  if(anchor.uid!==BigInt(process.getuid())||(anchor.mode&0o7777n)!==0o700n)throw Error();
  const write=async(name:string,value:unknown,key:string)=>{
   const path=join(root!,name),file=await open(path,constants.O_WRONLY|constants.O_CREAT|constants.O_EXCL|constants.O_NOFOLLOW,0o600);
   try{await file.writeFile(JSON.stringify(value));await file.sync();}
   finally{created.set(name,await file.stat({bigint:true}));await file.close();}
   const stamp=created.get(name)!;
   if(!stamp.isFile()||stamp.uid!==anchor!.uid||(stamp.mode&0o7777n)!==0o600n||stamp.nlink!==1n)throw Error();
   values[key]=path;
  };
  await write('database.json',bundle.database,service==='api'?'OUTFOOT_DATABASE_CONFIG':'OUTFOOT_WORKER_DATABASE_CONFIG');
  if(bundle.service==='api'){
   await write('auth.json',bundle.auth,'OUTFOOT_AUTH_CONFIG');await write('storage.json',bundle.storage,'OUTFOOT_STORAGE_CONFIG');
   values.OUTFOOT_PHONE_ENCRYPTION_KEY=bundle.phoneKeys.encryptionKey;values.OUTFOOT_PHONE_LOOKUP_KEY=bundle.phoneKeys.lookupKey;
  }
  return {readEnv:(name:string)=>inputKeys.includes(name)?undefined:values[name]??readEnv(name),close};
 }catch{
  await close().catch(()=>{});
  throw Error('PRIVATE_RUNTIME_INVALID');
 }
}
