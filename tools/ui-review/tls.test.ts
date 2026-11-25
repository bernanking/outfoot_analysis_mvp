import {it} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createServer,connect,checkServerIdentity} from 'node:tls';
import {connect as tcpConnect} from 'node:net';
import {X509Certificate} from 'node:crypto';
import {certificateExtensions} from './safety.ts';
it('the local PG certificate validates the real Node socket fallback without disabling TLS checks',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'ui23-tls-'));
 try{
  const config=join(dir,'openssl.cnf'),key=join(dir,'key.pem'),cert=join(dir,'cert.pem');
  await writeFile(config,'[req]\ndistinguished_name=dn\nx509_extensions=server\n[dn]\n[server]\n'+certificateExtensions('postgres'),{mode:0o600});
  await promisify(execFile)('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=postgres','-config',config,'-keyout',key,'-out',cert]);
  const pem=await readFile(cert,'utf8'),certificate=new X509Certificate(pem).toLegacyObject();
  for(const name of ['postgres','127.0.0.1'])assert.equal(checkServerIdentity(name,certificate),undefined);
  assert.equal((checkServerIdentity('foreign.example',certificate) as NodeJS.ErrnoException)?.code,'ERR_TLS_CERT_ALTNAME_INVALID');
  const server=createServer({key:await readFile(key),cert:pem});server.on('tlsClientError',()=>{});
  await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));
  try{
   const port=(server.address() as {port:number}).port;
   await new Promise<void>((resolve,reject)=>{
    const socket=tcpConnect(port,'127.0.0.1');
    socket.once('connect',()=>{
     // postgres 3.4.9 wraps an IP socket without host/servername; Node verifies localhost.
     const secure=connect({socket,ca:pem,rejectUnauthorized:true});
     secure.once('secureConnect',()=>{try{assert.equal(secure.authorized,true);resolve();}catch(e){reject(e);}finally{secure.destroy();}});
     secure.once('error',e=>{secure.destroy();reject(e);});
    });socket.once('error',reject);
   });
  }finally{await new Promise<void>((r,e)=>server.close(err=>err?e(err):r()));}
 }finally{await rm(dir,{recursive:true,force:true});}
});
