import * as fs from 'node:fs/promises';
import {constants,type BigIntStats} from 'node:fs';
import {dirname,isAbsolute,join,normalize} from 'node:path';
import {z} from 'zod';
import {parsePrivateJson} from './json.ts';
import {scopeIdentitySchema,privateFileNameSchema,privateFileLimit,sameScopeIdentity,sameFileStamp,
 type PrivateFileStamp,type PrivateFileReceipt} from './file-contract.ts';

type Handle=Awaited<ReturnType<typeof fs.open>>;
type DirectoryPin={path:string;dev:bigint;ino:bigint;uid:bigint;mode:bigint};
type ReadResult={bytes:Uint8Array;receipt:PrivateFileReceipt};
export interface PrivateReadScope {read(name:unknown):Promise<ReadResult>;close():Promise<void>;}
const optionsSchema=z.strictObject({parent:z.string().min(1),identity:scopeIdentitySchema});
function directoryPin(path:string,s:BigIntStats,uid:number):DirectoryPin {
 if(!s.isDirectory()||(s.uid!==BigInt(uid)&&s.uid!==0n)||(s.mode&0o022n)!==0n)throw Error();
 return {path,dev:s.dev,ino:s.ino,uid:s.uid,mode:s.mode};
}
function sameDirectory(pin:DirectoryPin,s:BigIntStats):boolean {
 return s.isDirectory()&&s.dev===pin.dev&&s.ino===pin.ino&&s.uid===pin.uid&&s.mode===pin.mode;
}
function fileStamp(s:BigIntStats,uid:number,limit:number):PrivateFileStamp {
 const mode=Number(s.mode&0o7777n);
 if(!s.isFile()||s.uid!==BigInt(uid)||![0o400,0o600].includes(mode)||s.nlink!==1n||s.size<0n||s.size>BigInt(limit))throw Error();
 return {dev:String(s.dev),ino:String(s.ino),size:String(s.size),mtimeNs:String(s.mtimeNs),ctimeNs:String(s.ctimeNs),
  uid:Number(s.uid),mode:mode as 0o400|0o600,nlink:1};
}
async function closeHandles(handles:(Handle|undefined)[]):Promise<void> {
 const results=await Promise.allSettled(handles.map(h=>h?.close()));
 if(results.some(result=>result.status==='rejected'))throw Error('PRIVATE_SCOPE_CLOSE_FAILED');
}

/** Read-only POSIX helper. Trusted ancestors/no hostile same-UID writer are preconditions. */
export async function openPrivateReadScope(rawOptions:unknown):Promise<PrivateReadScope> {
 let parentHandle:Handle|undefined,anchorHandle:Handle|undefined;
 try {
  if(typeof process.getuid!=='function'||!constants.O_NOFOLLOW||!constants.O_DIRECTORY||!constants.O_NONBLOCK)throw Error();
  const uid=process.getuid(),{parent,identity}=optionsSchema.parse(rawOptions);
  if(!isAbsolute(parent)||normalize(parent)!==parent||parent.endsWith('/')||parent.includes('\0'))throw Error();
  const pins:DirectoryPin[]=[];
  for(let path=parent;;path=dirname(path)){
   pins.push(directoryPin(path,await fs.lstat(path,{bigint:true}),uid));
   if(path===dirname(path))break;
  }
  const parentPin=pins[0]!;
  if(parentPin.uid!==BigInt(uid)||(parentPin.mode&0o7777n)!==0o700n)throw Error();
  parentHandle=await fs.open(parent,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_DIRECTORY);
  if(!sameDirectory(parentPin,await parentHandle.stat({bigint:true})))throw Error();
  const anchor=join(parent,identity.generation);
  const anchorPin=directoryPin(anchor,await fs.lstat(anchor,{bigint:true}),uid);
  if(anchorPin.uid!==BigInt(uid)||(anchorPin.mode&0o7777n)!==0o700n)throw Error();
  anchorHandle=await fs.open(anchor,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_DIRECTORY);
  if(!sameDirectory(anchorPin,await anchorHandle.stat({bigint:true})))throw Error();
  pins.unshift(anchorPin);
  let closed=false,closing:Promise<void>|undefined;
  const active=new Set<Promise<ReadResult>>();
  const assertPins=async()=>{
   if(closed)throw Error();
   for(const pin of pins)if(!sameDirectory(pin,await fs.lstat(pin.path,{bigint:true})))throw Error();
   if(!sameDirectory(parentPin,await parentHandle!.stat({bigint:true}))||!sameDirectory(anchorPin,await anchorHandle!.stat({bigint:true})))throw Error();
  };
  const readChecked=async(name:string,limit:number,expected?:PrivateFileStamp)=>{
   await assertPins();const path=join(anchor,name);
   const file=await fs.open(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
   try {
    const before=fileStamp(await file.stat({bigint:true}),uid,limit);
    if(expected&&!sameFileStamp(before,expected))throw Error();
    const buffer=new Uint8Array(limit+1);let count=0;
    for(;;){
     const {bytesRead}=await file.read(buffer,count,Math.min(8192,buffer.length-count),count);
     count+=bytesRead;
     if(count>limit)throw Error();
     if(bytesRead===0)break;
    }
    const after=fileStamp(await file.stat({bigint:true}),uid,limit);
    const named=fileStamp(await fs.lstat(path,{bigint:true}),uid,limit);
    if(!sameFileStamp(before,after)||!sameFileStamp(after,named)||String(count)!==after.size)throw Error();
    await assertPins();
    return {bytes:buffer.slice(0,count),stamp:after};
   }finally{await file.close();}
  };
  const firstMarker=await readChecked('scope.json',4096);
  const markerIdentity=scopeIdentitySchema.parse(parsePrivateJson(firstMarker.bytes));
  if(!sameScopeIdentity(markerIdentity,identity))throw Error();
  const verifyMarker=async()=>{
   const marker=await readChecked('scope.json',4096,firstMarker.stamp);
   if(!sameScopeIdentity(scopeIdentitySchema.parse(parsePrivateJson(marker.bytes)),identity))throw Error();
  };
  const read=async(rawName:unknown):Promise<ReadResult>=>{
   try{
    const name=privateFileNameSchema.parse(rawName),limit=privateFileLimit(name,identity.service);
    await verifyMarker();const result=await readChecked(name,limit);await verifyMarker();
    if(closed)throw Error();
    return {bytes:result.bytes,receipt:{identity:structuredClone(identity),name,stamp:result.stamp}};
   }catch{throw Error('PRIVATE_FILE_INVALID');}
  };
  return {
   read(name){
    if(closed)return Promise.reject(Error('PRIVATE_FILE_INVALID'));
    const operation=read(name);active.add(operation);
    void operation.then(()=>active.delete(operation),()=>active.delete(operation));
    return operation;
   },
   close(){
    return closing??=(async()=>{closed=true;await Promise.allSettled([...active]);await closeHandles([parentHandle,anchorHandle]);})();
   },
  };
 }catch{
  await closeHandles([parentHandle,anchorHandle]).catch(()=>{});
  throw Error('PRIVATE_SCOPE_INVALID');
 }
}
