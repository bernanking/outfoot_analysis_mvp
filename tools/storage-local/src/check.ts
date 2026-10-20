import assert from 'node:assert/strict';
import {readFile,writeFile,lstat} from 'node:fs/promises';
import {join} from 'node:path';
import {GetObjectCommand,PutObjectCommand,DeleteObjectCommand,ListObjectsV2Command,S3Client} from '@aws-sdk/client-s3';
import {getSignedUrl} from '@aws-sdk/s3-request-presigner';
import {createFixture,png,webp,sha,cleanup,recoverFixtures} from './fixture.ts';
import {buckets,safeFailure,loadTarget,dir} from './target.ts';
import {storageFaults} from './faults.ts';
let stage='setup',passed=0;
const check=async(name:string,work:()=>Promise<void>)=>{stage=name;await work();passed++;console.log('PASS '+name);};
try{
 const f=await createFixture();
 try{
  await check('owned target and separate runtime credentials',async()=>{await loadTarget();await assert.rejects(f.app.send(new ListObjectsV2Command({Bucket:buckets.control})));});
  const p=await f.pair();
  await check('anonymous read/write/list denied',async()=>{for(const [path,method] of [['/'+p.quarantine.bucket+'/'+p.quarantine.objectPath,'PUT'],['/'+p.object.bucket+'/'+p.object.objectPath,'GET'],['/'+buckets.final+'?list-type=2','GET']]){const r=await fetch(f.config.endpoint+path,{method,redirect:'error'});assert.ok([401,403].includes(r.status));await r.body?.cancel();}});
  await check('incorrect credential denied',async()=>{const c=new S3Client({...f.config,credentials:{accessKeyId:'unknown',secretAccessKey:'synthetic-wrong'},maxAttempts:1});try{await assert.rejects(c.send(new GetObjectCommand({Bucket:p.object.bucket,Key:p.object.objectPath})));}finally{c.destroy();}});
  await check('signed quarantine upload and overwrite refused',async()=>{const g=await f.adapter.createUploadUrl(p.quarantine);const r=await fetch(g.url,{method:g.method,headers:g.headers,body:png});assert.equal(r.status,200);await r.body?.cancel();const again=await fetch(g.url,{method:g.method,headers:g.headers,body:webp});assert.equal(again.status,412);await again.body?.cancel();});
  await check('signed header omission, path, query and method tamper denied',async()=>{const n=await f.pair(),g=await f.adapter.createUploadUrl(n.quarantine);for(const [url,method,headers] of [[g.url,'PUT',{}],[g.url.replace(n.quarantine.objectPath,n.quarantine.objectPath+'f'),'PUT',g.headers],[g.url+'&unexpected=value','PUT',g.headers],[g.url,'GET',g.headers]] as const){const r=await fetch(url,{method,headers,...(method==='PUT'?{body:png}:{})});assert.ok(r.status>=400);await r.body?.cancel();}});
  await check('expired signature denied',async()=>{const url=await getSignedUrl(f.app,new GetObjectCommand({Bucket:p.quarantine.bucket,Key:p.quarantine.objectPath}),{expiresIn:1,signingDate:new Date(Date.now()-120000)});const r=await fetch(url);assert.ok(r.status>=400);await r.body?.cancel();});
  await check('actual bytes promoted and readable by short signed grant',async()=>{assert.deepEqual(await f.adapter.inspectAndPromote(p),{width:2,height:3});assert.deepEqual(await f.bytes(p.object),png);const g=await f.adapter.createReadUrl(p.object,60);const r=await fetch(g.url);assert.equal(r.status,200);assert.deepEqual(Buffer.from(await r.arrayBuffer()),png);});
  await check('same request replays unchanged final',async()=>{assert.deepEqual(await f.adapter.inspectAndPromote(p),{width:2,height:3});assert.deepEqual(await f.bytes(p.object),png);});
  await check('same key different content rejected without overwrite',async()=>{await assert.rejects(f.adapter.inspectAndPromote({...p,sha256:'0'.repeat(64)}),/media:hash/);assert.deepEqual(await f.bytes(p.object),png);});
  await check('existing foreign final cannot be adopted despite identical content',async()=>{const n=await f.pair();await f.upload(n.object);await assert.rejects(f.adapter.inspectAndPromote(n),/media:storage_unavailable/);});
  await check('runtime final delete and bucket list denied',async()=>{await assert.rejects(f.app.send(new DeleteObjectCommand({Bucket:p.object.bucket,Key:p.object.objectPath})));await assert.rejects(f.app.send(new ListObjectsV2Command({Bucket:p.object.bucket})));assert.deepEqual(await f.bytes(p.object),png);});
  await check('missing is validation failure',async()=>{const n=await f.pair();await assert.rejects(f.adapter.inspectAndPromote(n),/media:missing/);});
  await check('wrong size, checksum and MIME rejected',async()=>{const n=await f.pair();await f.upload(n.quarantine);for(const patch of [{size:png.length+1},{sha256:'0'.repeat(64)},{mime:'image/jpeg' as const}])await assert.rejects(f.adapter.inspectAndPromote({...n,...patch}));});
  await check('malformed image bytes rejected',async()=>{const n=await f.pair(),b=Buffer.from('not-image');await f.upload(n.quarantine,b);await assert.rejects(f.adapter.inspectAndPromote({...n,size:b.length,sha256:sha(b)}),/media:structure/);});
  await check('WebP accepted from actual bytes',async()=>{const n=await f.pair();await f.upload(n.quarantine,webp,'application/octet-stream');assert.deepEqual(await f.adapter.inspectAndPromote({...n,size:webp.length,mime:'image/webp',sha256:sha(webp)}),{width:1,height:1});});
  await check('oversize quarantine allowed by PUT but never promoted',async()=>{const n=await f.pair(),g=await f.adapter.createUploadUrl(n.quarantine);const r=await fetch(g.url,{method:g.method,headers:g.headers,body:Buffer.alloc(10*1024*1024+1)});assert.equal(r.status,200);await r.body?.cancel();await assert.rejects(f.adapter.inspectAndPromote(n),/media:size/);await assert.rejects(f.bootstrap.send(new GetObjectCommand({Bucket:n.object.bucket,Key:n.object.objectPath})));});
  await check('actual concurrent conditional writes yield exactly one winner',async()=>{const n=await f.pair();const result=await Promise.allSettled(Array.from({length:8},(_,i)=>f.app.send(new PutObjectCommand({Bucket:n.object.bucket,Key:n.object.objectPath,Body:Buffer.from('synthetic-'+i),IfNoneMatch:'*'}))));assert.equal(result.filter(r=>r.status==='fulfilled').length,1);assert.equal(result.filter(r=>r.status==='rejected'&&(r.reason as {$metadata?:{httpStatusCode?:number}}).$metadata?.httpStatusCode===412).length,7);const winner=result.findIndex(r=>r.status==='fulfilled');assert.deepEqual(await f.bytes(n.object),Buffer.from('synthetic-'+winner));});
  await check('two concurrent adapter promotions preserve exact bytes',async()=>{const n=await f.pair();await f.upload(n.quarantine);const result=await Promise.all([f.adapter.inspectAndPromote(n),f.adapter.inspectAndPromote(n)]);assert.equal(result.length,2);assert.deepEqual(await f.bytes(n.object),png);});
  await check('discarded completed response then explicit replay preserves final',async()=>{const n=await f.pair();await f.upload(n.quarantine);await f.adapter.inspectAndPromote(n);assert.deepEqual(await f.adapter.inspectAndPromote(n),{width:2,height:3});assert.deepEqual(await f.bytes(n.object),png);});
  await storageFaults(f,check);
  await check('tampered cleanup manifest rejected before deletion',async()=>{
   const path=join(dir,'fixture-'+f.manifest.run+'.json'),original=await readFile(path,'utf8'),bad=JSON.parse(original);bad.signature='0'.repeat(64);
   try{await writeFile(path,JSON.stringify(bad),{mode:0o600});await assert.rejects(cleanup(path),/LOCAL_S3_UNOWNED_FIXTURE/);assert.deepEqual(await f.bytes(p.object),png);}
   finally{await writeFile(path,original,{mode:0o600});}
  });
 }finally{try{await f.close();console.log('PASS owned fixture cleanup');}catch{console.error('FAIL fixture cleanup LOCAL_S3_CLEANUP_FAILED');process.exitCode=1;}}
 await check('persisted owned manifest recovers after simulated interruption',async()=>{
  const abandoned=await createFixture(),p=await abandoned.pair();
  try{await abandoned.upload(p.quarantine);}finally{abandoned.adapter.close();abandoned.app.destroy();abandoned.bootstrap.destroy();}
  await recoverFixtures();await assert.rejects(lstat(join(dir,'fixture-'+abandoned.manifest.run+'.json')),{code:'ENOENT'});
 });
 if(process.exitCode!==1)console.log('M04A actual S3 '+passed+' scenarios; cleanup complete');
}catch(e){console.error('FAIL '+stage+' '+safeFailure(e));process.exitCode=1;}
