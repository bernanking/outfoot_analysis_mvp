import {createServer,request} from 'node:http';
import assert from 'node:assert/strict';
import {createS3MediaStorage} from '../../../packages/server-adapters/src/storage/s3.ts';
import type {createFixture} from './fixture.ts';
import {png,webp} from './fixture.ts';

/** Synthetic loopback fault proxy to the owned REAL S3. Never imported by production. */
export async function storageFaults(f:Awaited<ReturnType<typeof createFixture>>,check:(name:string,work:()=>Promise<void>)=>Promise<void>){
 for(const mode of ['swap','lost','before','read-failure','timeout','cancel'] as const){
  const p=await f.pair();await f.upload(p.quarantine);let writes=0;
  const server=createServer(async(req,res)=>{
   try{
    const final=req.url?.startsWith('/'+p.object.bucket+'/');
    if(mode==='timeout'||mode==='cancel')return;
    if(final&&req.method==='GET'&&mode==='read-failure'){res.writeHead(503).end();return;}
    if(final&&req.method==='PUT'){writes++;if(mode==='before'){req.socket.destroy();return;}}
    const chunks:Buffer[]=[];for await(const b of req)chunks.push(b);
    // node:http preserves the signed incoming Host; fetch rewrites Host to the destination.
    const response=await new Promise<{status:number;headers:typeof req.headers;body:Buffer}>((resolve,reject)=>{
     const forward=request(f.config.endpoint+req.url,{method:req.method,headers:{...req.headers,connection:'close'},signal:AbortSignal.timeout(3000)},r=>{
      const parts:Buffer[]=[];r.on('data',b=>parts.push(b));r.on('error',reject);r.on('end',()=>resolve({status:r.statusCode!,headers:r.headers,body:Buffer.concat(parts)}));
     });forward.on('error',reject);forward.end(req.method==='PUT'?Buffer.concat(chunks):undefined);
    });
    const body=response.body;
    if(!final&&req.method==='GET'&&mode==='swap')await f.upload(p.quarantine,webp,'image/webp');
    if(final&&req.method==='PUT'&&mode==='lost'){req.socket.destroy();return;}
    for(const [k,v] of Object.entries(response.headers))if(v!==undefined&&!['connection','transfer-encoding','content-encoding'].includes(k))res.setHeader(k,v);res.writeHead(response.status).end(body);
   }catch{res.destroy();}
  });
  await new Promise<void>((r,j)=>{server.once('error',j);server.listen(0,'127.0.0.1',r);});
  const adapter=createS3MediaStorage({...f.config,endpoint:'http://127.0.0.1:'+(server.address() as {port:number}).port,timeoutMs:mode==='timeout'?100:3000});
  try{await check('actual S3 via fault proxy: '+mode,async()=>{
   if(mode==='swap'||mode==='lost'){assert.deepEqual(await adapter.inspectAndPromote(p),{width:2,height:3});assert.deepEqual(await f.bytes(p.object),png);assert.equal(writes,1);if(mode==='swap')assert.deepEqual(await f.bytes(p.quarantine),webp);}
   else if(mode==='cancel'){const pending=adapter.inspectAndPromote(p);const rejected=assert.rejects(pending,/media:storage_unavailable/);await new Promise(r=>setTimeout(r,50));adapter.close();await rejected;}
   else {await assert.rejects(adapter.inspectAndPromote(p),/media:storage_unavailable/);assert.equal(writes,mode==='before'?1:0);}
  });}finally{adapter.close();server.closeAllConnections();await new Promise<void>(r=>server.close(()=>r()));}
 }
}
