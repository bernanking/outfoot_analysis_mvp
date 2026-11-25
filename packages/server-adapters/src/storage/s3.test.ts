import { afterEach, describe, expect, it } from 'vitest';
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { createS3MediaStorage } from './s3.ts';
import type { StoredObjectRef } from '@outfoot/api-core';

const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAADCAIAAAA2iEnWAAAAEElEQVR4nGMQMgkDIgYUCgAk4QOpnrITeQAAAABJRU5ErkJggg==','base64');
const path='11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222/33333333-3333-4333-8333-333333333333';
const q:StoredObjectRef={provider:'S3',bucket:'test-quarantine',objectPath:path};
const f:StoredObjectRef={provider:'S3',bucket:'test-final',objectPath:path+'/44444444-4444-4444-8444-444444444444'};
const expected={quarantine:q,object:f,size:png.length,mime:'image/png' as const,sha256:createHash('sha256').update(png).digest('hex')};
const closers:(()=>Promise<void>|void)[]=[];
afterEach(async()=>{for(const close of closers.reverse())await close();closers.length=0;});
async function fixture(mode='normal'){
 let final:Buffer|undefined,owner:string|undefined,puts=0,source:Buffer|undefined=mode==='split'?undefined:Buffer.from(png);
 const server=createServer(async(req,res)=>{
  if(mode==='delay'){return;}
  if(mode==='redirect'){res.writeHead(307,{location:'http://127.0.0.1:1/secret'}).end();return;}
  if(mode==='denied'){res.writeHead(403,{'content-type':'application/xml'}).end('<Error><Code>AccessDenied</Code><Message>private-secret</Message></Error>');return;}
  const isFinal=req.url?.startsWith('/test-final/');
  if(mode==='split'&&!req.headers.authorization?.includes('Credential='+(isFinal?'synthetic-access':'synthetic-quarantine')+'/')){
   res.writeHead(403,{'content-type':'application/xml'}).end('<Error><Code>AccessDenied</Code></Error>');return;
  }
  if(req.method==='GET'){
   const b=isFinal?final:source;if(!b){res.writeHead(404,{'content-type':'application/xml'}).end('<Error><Code>NoSuchKey</Code></Error>');return;}
   if(mode==='large'&&!isFinal){res.writeHead(200);res.end(Buffer.alloc(10*1024*1024+1));return;}
   res.writeHead(200,{'content-type':'image/png',...(owner&&isFinal?{'x-amz-meta-outfoot-source':owner}:{})});res.end(b);
   if(!isFinal&&mode==='replace')source=Buffer.from('changed-after-read');
  }else if(req.method==='PUT'){
   puts++;if(mode==='unsupported'){res.writeHead(501,{'content-type':'application/xml'}).end('<Error><Code>NotImplemented</Code></Error>');return;}
   if((isFinal?final:source)||req.headers['if-none-match']!=='*'){res.writeHead(412,{'content-type':'application/xml'}).end('<Error><Code>PreconditionFailed</Code></Error>');return;}
   if(mode==='split'&&!isFinal){const parts:Buffer[]=[];for await(const p of req)parts.push(p);source=Buffer.concat(parts);res.writeHead(200).end();return;}
   const parts:Buffer[]=[];for await(const p of req)parts.push(p);final=Buffer.concat(parts);owner=String(req.headers['x-amz-meta-outfoot-source']);
   if(mode==='lost')req.socket.destroy();else res.writeHead(200,{etag:'"not-a-sha256"'}).end();
  }else res.writeHead(405).end();
 });
 await new Promise<void>((r,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',r);});
 closers.push(()=>{server.closeAllConnections();return new Promise<void>(r=>server.close(()=>r()));});
 const options={endpoint:'http://127.0.0.1:'+(server.address() as {port:number}).port,region:'us-east-1',credentials:{accessKeyId:'synthetic-access',secretAccessKey:'synthetic-secret'},quarantineBucket:q.bucket,finalBucket:f.bucket,allowLoopbackHttp:true,forcePathStyle:true,timeoutMs:200};
 const adapter=createS3MediaStorage({...options,...(mode==='split'?{quarantineCredentials:{accessKeyId:'synthetic-quarantine',secretAccessKey:'synthetic-quarantine-secret'}}:{})});closers.push(()=>adapter.close());
 return {adapter,options,final:()=>final,puts:()=>puts};
}
describe('M04A adapter / synthetic HTTP wire fixture (not S3 integration)',()=>{
 it('uses each bucket credential for its reads, conditional writes and signatures',async()=>{
  const x=await fixture('split');
  const upload=new URL((await x.adapter.createUploadUrl(q)).url),download=new URL((await x.adapter.createReadUrl(f,60)).url);
  expect(upload.searchParams.get('X-Amz-Credential')).toMatch(/^synthetic-quarantine\//);
  expect(download.searchParams.get('X-Amz-Credential')).toMatch(/^synthetic-access\//);
  await x.adapter.stageBytes({...expected,bytes:png});
  expect(await x.adapter.inspectAndPromote(expected)).toEqual({width:2,height:3});expect(x.final()).toEqual(png);expect(x.puts()).toBe(2);
 });
 it('signs only quarantine PUT and binds no-overwrite header',async()=>{const {adapter}=await fixture();const g=await adapter.createUploadUrl(q);expect(g.method).toBe('PUT');expect(g.headers['if-none-match']).toBe('*');expect(new URL(g.url).searchParams.get('X-Amz-SignedHeaders')).toContain('if-none-match');await expect(adapter.createUploadUrl(f)).rejects.toThrow('media:storage_unavailable');});
 it('rejects non-S3 / traversal / alternate bucket / expired TTL',async()=>{const {adapter}=await fixture();for(const ref of [{...q,provider:'SUPABASE_STORAGE' as const},{...q,objectPath:'../x'},{...q,bucket:'elsewhere'}])await expect(adapter.createUploadUrl(ref)).rejects.toThrow('media:storage_unavailable');for(const ttl of [0,61,1.5])await expect(adapter.createReadUrl(f,ttl)).rejects.toThrow('media:storage_unavailable');});
 it('rejects unsafe endpoints and default HTTP',async()=>{const {options}=await fixture();for(const endpoint of ['http://example.com','https://u:p@example.com','https://example.com/path','https://example.com/?secret=x'])expect(()=>createS3MediaStorage({...options,endpoint})).toThrow('media:storage_unavailable');expect(()=>createS3MediaStorage({...options,allowLoopbackHttp:false})).toThrow();});
 it('publishes verified bytes even when quarantine changes after GET',async()=>{const x=await fixture('replace');expect(await x.adapter.inspectAndPromote(expected)).toEqual({width:2,height:3});expect(x.final()).toEqual(png);});
 it('same reservation replay verifies final without another PUT',async()=>{const x=await fixture();await x.adapter.inspectAndPromote(expected);await x.adapter.inspectAndPromote(expected);expect(x.puts()).toBe(1);});
 it('different content cannot replace final',async()=>{const x=await fixture();await x.adapter.inspectAndPromote(expected);await expect(x.adapter.inspectAndPromote({...expected,sha256:'0'.repeat(64)})).rejects.toThrow('media:hash');expect(x.final()).toEqual(png);});
 it('different source reservation cannot adopt identical final',async()=>{const x=await fixture();await x.adapter.inspectAndPromote(expected);await expect(x.adapter.inspectAndPromote({...expected,quarantine:{...q,objectPath:path.replace('33333333','55555555')}})).rejects.toThrow('media:storage_unavailable');});
 it('response lost after write reconciles content without automatic PUT retry',async()=>{const x=await fixture('lost');expect(await x.adapter.inspectAndPromote(expected)).toEqual({width:2,height:3});expect(x.puts()).toBe(1);});
 it('hash, size and wrong MIME fail before PUT',async()=>{const x=await fixture();for(const patch of [{size:png.length+1},{sha256:'0'.repeat(64)},{mime:'image/jpeg' as const}])await expect(x.adapter.inspectAndPromote({...expected,...patch})).rejects.toThrow(/^media:/);expect(x.puts()).toBe(0);});
 it('stream limit rejects body without trusting content length',async()=>{const x=await fixture('large');await expect(x.adapter.inspectAndPromote(expected)).rejects.toThrow('media:size');expect(x.puts()).toBe(0);});
 it('permission error is not missing, and provider message is sanitized',async()=>{const x=await fixture('denied');await expect(x.adapter.inspectAndPromote(expected)).rejects.toThrow(/^media:storage_unavailable$/);expect(x.puts()).toBe(0);});
 it('redirect is not followed',async()=>{const x=await fixture('redirect');await expect(x.adapter.inspectAndPromote(expected)).rejects.toThrow(/^media:storage_unavailable$/);});
 it('unsupported conditional PUT never falls back to unconditional write',async()=>{const x=await fixture('unsupported');await expect(x.adapter.inspectAndPromote(expected)).rejects.toThrow(/^media:storage_unavailable$/);expect(x.puts()).toBe(1);expect(x.final()).toBeUndefined();});
 it('bounds concurrent buffered inspections and aborts both on close',async()=>{const x=await fixture('delay');const a=expect(x.adapter.inspectAndPromote(expected)).rejects.toThrow('media:storage_unavailable'),b=expect(x.adapter.inspectAndPromote(expected)).rejects.toThrow('media:storage_unavailable');await expect(x.adapter.inspectAndPromote(expected)).rejects.toThrow('media:storage_unavailable');x.adapter.close();await Promise.all([a,b]);});
 it('timeouts and close abort in-flight work and deny later signing',async()=>{const x=await fixture('delay');await expect(x.adapter.inspectAndPromote(expected)).rejects.toThrow(/^media:storage_unavailable$/);const pending=x.adapter.inspectAndPromote(expected);x.adapter.close();await expect(pending).rejects.toThrow(/^media:storage_unavailable$/);await expect(x.adapter.createReadUrl(f,60)).rejects.toThrow();});
});
