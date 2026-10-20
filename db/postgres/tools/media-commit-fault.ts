import assert from 'node:assert/strict';
import {createServer,connect,type Socket} from 'node:net';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import type {createMediaFixture} from './media-fixture.ts';
import {loadTarget} from './target.ts';
import {composeNodeApplication} from '../../../apps/api/src/composition.ts';
import {startNodeServer} from '../../../apps/api/src/server.ts';

/** Owned loopback PostgreSQL wire failure: drop COMMIT acknowledgement after READY UPDATE.
 * No packet/SQL/credential data is retained or printed. Never connected to production imports. */
export async function commitFault(x:Awaited<ReturnType<typeof createMediaFixture>>,path:string,mediaId:string,cookie:string){
 const target=await loadTarget();assert.equal(target.port,x.config.port);assert.equal(target.systemId,x.config.systemId);
 const sockets=new Set<Socket>();let dropped=false;
 const proxy=createServer(client=>{
  const upstream=connect({host:'127.0.0.1',port:target.port});sockets.add(client);sockets.add(upstream);
  for(const s of [client,upstream]){s.on('error',()=>{});s.on('close',()=>{sockets.delete(s);(s===client?upstream:client).destroy();});}
  let front=Buffer.alloc(0),back=Buffer.alloc(0),startup=true,readyWrite=false;
  client.on('data',chunk=>{
   upstream.write(chunk);front=Buffer.concat([front,chunk]);
   for(;;){if(startup){if(front.length<4)return;const n=front.readInt32BE(0);if(front.length<n)return;front=front.subarray(n);startup=false;continue;}
    if(front.length<5)return;const n=1+front.readInt32BE(1);if(front.length<n)return;
    const type=String.fromCharCode(front[0]!);
    if(type==='Q'||type==='P'){
     const offset=type==='P'?front.indexOf(0,5)+1:5;
     const query=front.subarray(offset,front.indexOf(0,offset)).toString();
     if(/update\s+public\.media_assets\s+set\s+state\s*=\s*'READY'/i.test(query))readyWrite=true;
    }
    front=front.subarray(n);
   }
  });
  upstream.on('data',chunk=>{
   back=Buffer.concat([back,chunk]);
   while(back.length>=5){const n=1+back.readInt32BE(1);if(back.length<n)return;const frame=back.subarray(0,n);back=back.subarray(n);
    if(!dropped&&readyWrite&&frame[0]===67&&frame.subarray(5).toString()==='COMMIT\0'){dropped=true;client.destroy();upstream.destroy();return;}
    client.write(frame);
   }
  });
 });
 await new Promise<void>(r=>proxy.listen(0,'127.0.0.1',r));const port=(proxy.address() as {port:number}).port;
 const dir=await mkdtemp(join(tmpdir(),'outfoot-m04b-commit-'));let app:Awaited<ReturnType<typeof composeNodeApplication>>|undefined;
 let handler:(r:Request)=>Promise<Response>=async()=>new Response(null,{status:503});const server=await startNodeServer({port:0,handler:r=>handler(r),log:()=>{}});
 try{
  const auth=JSON.parse(await readFile(x.env.OUTFOOT_AUTH_CONFIG!,'utf8'));auth.port=port;auth.origin=server.url;
  const dbFile=join(dir,'db.json'),authFile=join(dir,'auth.json');
  await writeFile(dbFile,JSON.stringify({...x.config,port}),{mode:0o600});await writeFile(authFile,JSON.stringify(auth),{mode:0o600});
  const env={...x.env,OUTFOOT_DATABASE_CONFIG:dbFile,OUTFOOT_AUTH_CONFIG:authFile,ALLOWED_ORIGINS:server.url};
  app=await composeNodeApplication(n=>env[n as keyof typeof env],()=>{});handler=app.handler;
  const response=await fetch(server.url+'/api/v1'+path,{method:'POST',headers:{cookie,origin:server.url,'content-type':'application/json'},body:JSON.stringify({mediaId}),signal:AbortSignal.timeout(15000)});
  assert.equal(response.status,500);assert.equal(dropped,true);
  const [r]=await x.f.owner`select state,(select count(*)::int from public.audit_logs where entity_id=m.id and action='MEDIA_COMPLETED') audits from public.media_assets m where id=${mediaId}`;
  assert.equal(r!.state,'READY');assert.equal(r!.audits,1);
  assert.equal((await x.call(path,'POST',{mediaId},cookie)).status,200);
  const [after]=await x.f.owner`select count(*)::int n from public.audit_logs where entity_id=${mediaId} and action='MEDIA_COMPLETED'`;assert.equal(after!.n,1);
 }finally{
  await server.close();await app?.close();for(const s of sockets)s.destroy();await new Promise<void>(r=>proxy.close(()=>r()));await rm(dir,{recursive:true,force:true});
 }
}
