import {constants} from 'node:fs';
import {open,lstat,realpath,mkdir,rmdir,rename,unlink} from 'node:fs/promises';
import {dirname,join,resolve} from 'node:path';
import {randomUUID} from 'node:crypto';
export async function checkDirectory(path:string):Promise<void>{
 const st=await lstat(path);
 if(!st.isDirectory()||st.isSymbolicLink()||st.uid!==process.getuid?.()||(st.mode&0o077)||await realpath(path)!==resolve(path))throw Error('UI23_DIRECTORY');
}
export async function privateRead(path:string):Promise<string>{
 await checkDirectory(dirname(path));const f=await open(path,constants.O_RDONLY|constants.O_NOFOLLOW);
 try{const st=await f.stat();if(!st.isFile()||st.nlink!==1||st.uid!==process.getuid?.()||(st.mode&0o077)||st.size>1024*1024)throw Error('UI23_PRIVATE_FILE');return await f.readFile('utf8');}finally{await f.close();}
}
export async function privateWrite(path:string,value:string,replace=false):Promise<void>{
 await checkDirectory(dirname(path));
 if(!replace){const f=await open(path,constants.O_CREAT|constants.O_EXCL|constants.O_WRONLY|constants.O_NOFOLLOW,0o600);try{await f.writeFile(value);await f.sync();}finally{await f.close();}return;}
 await privateRead(path);const temp=join(dirname(path),'.write-'+randomUUID());
 try{await privateWrite(temp,value);await privateRead(path);await rename(temp,path);}finally{await unlink(temp).catch(e=>{if(e.code!=='ENOENT')throw e;});}
}
export async function withLock<T>(dir:string,work:()=>Promise<T>):Promise<T>{
 await checkDirectory(dir);const lock=join(dir,'command.lock');
 try{await mkdir(lock,{mode:0o700});}catch(e){if((e as NodeJS.ErrnoException).code==='EEXIST')throw Error('UI23_BUSY',{cause:e});throw e;}
 try{return await work();}finally{await rmdir(lock);}
}
