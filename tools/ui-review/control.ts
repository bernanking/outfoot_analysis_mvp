import {diagnostic,failure} from './errors.ts';
import {createServer,createConnection} from 'node:net';
import {lstat,chmod} from 'node:fs/promises';
import {dirname} from 'node:path';
import {timingSafeEqual} from 'node:crypto';
import {checkDirectory} from './files.ts';
export type RuntimeStatus={pid:number;childPid:number;listening?:boolean};
const equal=(a:unknown,b:string)=>typeof a==='string'&&Buffer.byteLength(a)===Buffer.byteLength(b)&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
export async function openControl(path:string,token:string,status:()=>RuntimeStatus,stop:()=>Promise<void>):Promise<()=>Promise<void>>{
 await checkDirectory(dirname(path));
 try{await lstat(path);throw Error('UI23_CONTROL_EXISTS');}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;}
 const server=createServer(socket=>{
  let data='',handled=false;socket.setTimeout(5000,()=>socket.destroy());socket.on('error',()=>{});
  socket.on('data',chunk=>{
   if(handled)return;data+=chunk.toString('utf8');if(data.length>1024){handled=true;socket.end('{"error":true}\n');return;}if(!data.includes('\n'))return;
   handled=true;
   void(async()=>{try{const v=JSON.parse(data.trim());if(!equal(v.token,token)||!['status','stop'].includes(v.action)||Object.keys(v).sort().join(',')!=='action,token')throw Error();if(v.action==='stop'){socket.setTimeout(35000,()=>socket.destroy());try{await stop();socket.end('{"stopped":true}\n');}catch(error){socket.end(JSON.stringify({error:true,code:diagnostic(error).code})+'\n');}}else socket.end(JSON.stringify(status())+'\n');}catch{socket.end('{"error":true}\n');}})();
  });
 });
 await new Promise<void>((r,e)=>{server.once('error',e);server.listen(path,()=>{server.off('error',e);r();});});await chmod(path,0o600);
 server.on('error',()=>{});
 return ()=>new Promise<void>((r,e)=>server.close(err=>err?e(err):r()));
}
export async function requestControl(path:string,token:string,action:'status'|'stop'):Promise<RuntimeStatus|{stopped:true}>{
 await checkDirectory(dirname(path));const st=await lstat(path);if(!st.isSocket()||st.isSymbolicLink()||st.uid!==process.getuid?.()||(st.mode&0o077))throw Error('UI23_CONTROL');
 return new Promise((resolve,reject)=>{
  const socket=createConnection(path);let data='';const fail=()=>{socket.destroy();reject(Error('UI23_CONTROL'));};
  socket.setTimeout(action==='stop'?35000:5000,fail);socket.on('error',fail);
  socket.on('connect',()=>socket.write(JSON.stringify({token,action})+'\n'));
  socket.on('data',chunk=>{data+=chunk.toString('utf8');if(data.length>1024)return fail();if(!data.includes('\n'))return;
   try{const v=JSON.parse(data.trim());if(v.error===true){socket.end();reject(failure('UI23_CONTROL',Error(typeof v.code==='string'?v.code:'')));return;}if(action==='stop'?v.stopped!==true:!Number.isInteger(v.pid)||v.pid<1||!Number.isInteger(v.childPid)||v.childPid<1)throw Error();socket.end();resolve(v);}catch{fail();}
  });
  socket.on('end',()=>{if(!data.includes('\n'))fail();});
 });
}
