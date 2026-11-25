/** Stable lock survives moving the fixed target into history. No stale-lock deletion. */
import {mkdir,lstat,rmdir} from 'node:fs/promises';
import {join} from 'node:path';
import {checkDirectory} from './files.ts';
export const workspaceLockPath=(root:string)=>join(root,'.local','ui23-command.lock');
export async function workspaceBusy(root:string):Promise<boolean>{try{await lstat(workspaceLockPath(root));return true;}catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return false;throw e;}}
export async function withWorkspaceLock<T>(root:string,work:()=>Promise<T>,retain:()=>boolean=()=>false):Promise<T>{
 await checkDirectory(join(root,'.local'));const path=workspaceLockPath(root);
 try{await mkdir(path,{mode:0o700});}catch(e){if((e as NodeJS.ErrnoException).code==='EEXIST')throw Error('UI23_BUSY',{cause:e});throw e;}
 const owned=await lstat(path);
 const release=async()=>{const current=await lstat(path);if(current.isSymbolicLink()||current.ino!==owned.ino||current.dev!==owned.dev)throw Error('UI23_BUSY');await rmdir(path);};
 try{return await work();}finally{if(!retain())await release();}
}
