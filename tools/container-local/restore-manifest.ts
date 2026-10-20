/** Private synthetic backup integrity only; not provider authenticity or retention policy. */
import {createHash,createHmac,timingSafeEqual} from 'node:crypto';
import {open,lstat,realpath} from 'node:fs/promises';
import {constants} from 'node:fs';
import {join} from 'node:path';
export const sha=(b:string|Uint8Array)=>createHash('sha256').update(b).digest('hex');
export type Artifact={path:string;bytes:number;sha256:string};
export function seal(body:unknown,key:string){const text=JSON.stringify(body);return {body:text,signature:createHmac('sha256',key).update(text).digest('hex')};}
export function unseal<T=unknown>(e:{body:string;signature:string},key:string):T{
 if(typeof e.body!=='string'||e.body.length>2*1024*1024||!/^\w{64}$/.test(e.signature))throw Error('M06C_MANIFEST');
 const expected=createHmac('sha256',key).update(e.body).digest(),actual=Buffer.from(e.signature,'hex');
 if(actual.length!==expected.length||!timingSafeEqual(actual,expected))throw Error('M06C_SIGNATURE');
 const body=JSON.parse(e.body);if(body.state!=='COMPLETE'||typeof body.batch!=='string'||!Array.isArray(body.artifacts)||body.artifacts.length>4096)throw Error('M06C_INCOMPLETE');return body;
}
async function read(root:string,path:string){
 if(!/^[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9_-]+)*(?:\/[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9_-]+)*)*$/.test(path)||await realpath(root)!==root)throw Error('M06C_PATH');
 let current=root;for(const part of path.split('/')){current=join(current,part);if((await lstat(current)).isSymbolicLink())throw Error('M06C_SYMLINK');}
 const file=await open(current,constants.O_RDONLY|constants.O_NOFOLLOW);try{const st=await file.stat();if(!st.isFile()||st.uid!==process.getuid?.()||(st.mode&0o077)||st.size>64*1024*1024)throw Error('M06C_PRIVATE_ARTIFACT');return await file.readFile();}finally{await file.close();}
}
export async function artifact(root:string,path:string):Promise<Artifact>{const b=await read(root,path);return {path,bytes:b.length,sha256:sha(b)};}
export async function readArtifact(root:string,a:Artifact){const b=await read(root,a.path);if(b.length!==a.bytes||sha(b)!==a.sha256)throw Error('M06C_ARTIFACT_MISMATCH');return b;}
