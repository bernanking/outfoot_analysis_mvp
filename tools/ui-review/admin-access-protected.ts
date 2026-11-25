/** Import-safe support for the separately approved, fixed-path extractor. */
import {constants} from 'node:fs';
import {open,lstat} from 'node:fs/promises';
import {dirname} from 'node:path';
import {createHash} from 'node:crypto';
import {checkDirectory,privateWrite} from './files.ts';

export type ProtectedManifest={token:string;project:string;systemId:string;ports:{api:number;pg:number;s3:number}};
const codes=['ADMIN_ACCESS_MANIFEST_CREATED','ADMIN_ACCESS_MANIFEST_SOURCE_INVALID','ADMIN_ACCESS_MANIFEST_JSON_INVALID','ADMIN_ACCESS_MANIFEST_EXISTS','ADMIN_ACCESS_MANIFEST_IO_FAILED','ADMIN_ACCESS_MANIFEST_USAGE','ADMIN_ACCESS_MANIFEST_LOCKED','ADMIN_ACCESS_NODE_OPTIONS'] as const;
type ManifestCode=typeof codes[number];
export function protectedManifest(value:unknown):ProtectedManifest{
 try{
  if(!value||typeof value!=='object'||Array.isArray(value))throw Error();
  const v=value as Record<string,unknown>,ports=v.ports as Record<string,unknown>|null;
  if(typeof v.token!=='string'||!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(v.token)||typeof v.systemId!=='string'||!/^\d+$/.test(v.systemId)||v.project!=='outfoot-ui23-5991dbcf'||v.project!=='outfoot-ui23-'+v.token.slice(0,8)||!ports||Object.keys(ports).sort().join(',')!=='api,pg,s3'||ports.api!==62550||ports.pg!==62551||ports.s3!==62552)throw Error();
  return {token:v.token,project:v.project,systemId:v.systemId,ports:{api:62550,pg:62551,s3:62552}};
 }catch{throw Error('ADMIN_ACCESS_MANIFEST_SOURCE_INVALID');}
}
export function parseProtectedState(text:string):ProtectedManifest{
 let value:unknown;try{value=JSON.parse(text);}catch{throw Error('ADMIN_ACCESS_MANIFEST_JSON_INVALID');}
 return protectedManifest(value);
}
export function parseProtectedManifest(text:string):ProtectedManifest{
 let value:unknown;try{value=JSON.parse(text);}catch{throw Error('ADMIN_ACCESS_MANIFEST_JSON_INVALID');}
 if(!value||typeof value!=='object'||Object.keys(value).sort().join(',')!=='ports,project,systemId,token')throw Error('ADMIN_ACCESS_MANIFEST_SOURCE_INVALID');
 return protectedManifest(value);
}
export function manifestOutput(code:ManifestCode,manifestSha256:string|null=null){
 return {code,manifestSha256};
}
export function manifestFailure(error:unknown){
 const message=error instanceof Error?error.message:'';
 const code=message==='UI23_BUSY'?'ADMIN_ACCESS_MANIFEST_LOCKED':codes.includes(message as ManifestCode)&&message!=='ADMIN_ACCESS_MANIFEST_CREATED'?message as ManifestCode:'ADMIN_ACCESS_MANIFEST_IO_FAILED';
 return manifestOutput(code);
}
/** One open and one bounded read; no write/lock/temp/save in the source directory. */
export async function createProtectedManifest(source:string,destination:string,expected?:ProtectedManifest){
 try{
  await checkDirectory(dirname(destination));
  try{await lstat(destination);throw Error('ADMIN_ACCESS_MANIFEST_EXISTS');}catch(error){if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error;}
  await checkDirectory(dirname(source));
  let file;
  try{file=await open(source,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);}catch{throw Error('ADMIN_ACCESS_MANIFEST_SOURCE_INVALID');}
  let value:ProtectedManifest;
  try{
   const before=await file.stat();
   if(!before.isFile()||before.nlink!==1||before.uid!==process.getuid?.()||(before.mode&0o7777)!==0o600||before.size<1||before.size>1024*1024)throw Error('ADMIN_ACCESS_MANIFEST_SOURCE_INVALID');
   const buffer=Buffer.alloc(before.size+1);
   const {bytesRead}=await file.read(buffer,0,buffer.length,0);
   const after=await file.stat();
   if(bytesRead!==before.size||before.size!==after.size||before.mtimeMs!==after.mtimeMs||before.ctimeMs!==after.ctimeMs)throw Error('ADMIN_ACCESS_MANIFEST_SOURCE_INVALID');
   value=parseProtectedState(new TextDecoder('utf-8',{fatal:true}).decode(buffer.subarray(0,bytesRead)));
  }finally{await file.close();}
  if(expected&&JSON.stringify(value)!==JSON.stringify(protectedManifest(expected)))throw Error('ADMIN_ACCESS_MANIFEST_SOURCE_INVALID');
  const body=JSON.stringify(value);
  // The destination race is closed by O_EXCL/O_NOFOLLOW, never by replacement.
  // eslint-disable-next-line preserve-caught-error -- Raw filesystem errors/paths must not survive in the extractor's error chain.
  try{await privateWrite(destination,body);}catch(error){if((error as NodeJS.ErrnoException).code==='EEXIST')throw Error('ADMIN_ACCESS_MANIFEST_EXISTS');throw error;}
  return manifestOutput('ADMIN_ACCESS_MANIFEST_CREATED',createHash('sha256').update(body).digest('hex'));
 // eslint-disable-next-line preserve-caught-error -- JSON/filesystem causes may contain secrets; retain only the fixed public code.
 }catch(error){throw Error(manifestFailure(error).code);}
}
