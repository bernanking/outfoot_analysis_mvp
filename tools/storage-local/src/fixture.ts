import {randomUUID,createHash,createHmac} from 'node:crypto';
import {writeFile,unlink,lstat,readFile,readdir} from 'node:fs/promises';
import {join} from 'node:path';
import {DeleteObjectCommand,GetObjectCommand,PutObjectCommand,ListObjectsV2Command} from '@aws-sdk/client-s3';
import {createS3MediaStorage} from '../../../packages/server-adapters/src/storage/s3.ts';
import type {StoredObjectRef} from '@outfoot/api-core';
import {buckets,client,dir,loadTarget,options} from './target.ts';
export const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAADCAIAAAA2iEnWAAAAEElEQVR4nGMQMgkDIgYUCgAk4QOpnrITeQAAAABJRU5ErkJggg==','base64');
export const webp=Buffer.from('UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA','base64');
export const sha=(bytes:Uint8Array)=>createHash('sha256').update(bytes).digest('hex');
type Manifest={run:string;target:string;refs:StoredObjectRef[]};
export async function createFixture(){
 const target=await loadTarget(),config=await options(target),adminConfig=await options(target,'bootstrap');
 const bootstrap=await client(target,'bootstrap'),app=await client(target),adapter=createS3MediaStorage(config);
 const manifest:Manifest={run:randomUUID(),target:target.token,refs:[]};
 const path=join(dir,'fixture-'+manifest.run+'.json');
 async function save(){const body=JSON.stringify(manifest);await writeFile(path,JSON.stringify({body,signature:createHmac('sha256',adminConfig.credentials.secretAccessKey).update(body).digest('hex')}),{mode:0o600});}
 await save();
 async function pair(){
  const base=[manifest.run,randomUUID(),randomUUID()].join('/');
  const quarantine:StoredObjectRef={provider:'S3',bucket:buckets.quarantine,objectPath:base};
  const object:StoredObjectRef={provider:'S3',bucket:buckets.final,objectPath:base+'/'+randomUUID()};
  manifest.refs.push(quarantine,object);await save();return {quarantine,object,size:png.length,mime:'image/png' as const,sha256:sha(png)};
 }
 async function upload(ref:StoredObjectRef,body:Uint8Array=png,mime='image/png'){
  if(!manifest.refs.some(r=>r.bucket===ref.bucket&&r.objectPath===ref.objectPath))throw Error('LOCAL_S3_UNOWNED_FIXTURE');
  await bootstrap.send(new PutObjectCommand({Bucket:ref.bucket,Key:ref.objectPath,Body:body,ContentType:mime}));
 }
 async function bytes(ref:StoredObjectRef){const v=await bootstrap.send(new GetObjectCommand({Bucket:ref.bucket,Key:ref.objectPath}));return Buffer.from(await v.Body!.transformToByteArray());}
 return {target,config,bootstrap,app,adapter,pair,upload,bytes,manifest,
  /** Register API-created keys only under this invocation's generated organization UUID. */
  async track(refs:StoredObjectRef[]){
   if(refs.some(r=>r.provider!=='S3'||![buckets.quarantine,buckets.final].includes(r.bucket)||!r.objectPath.startsWith(manifest.run+'/')||!/^[a-f0-9/-]+$/.test(r.objectPath)))throw Error('LOCAL_S3_UNOWNED_FIXTURE');
   for(const r of refs)if(!manifest.refs.some(v=>v.bucket===r.bucket&&v.objectPath===r.objectPath))manifest.refs.push({...r});await save();
  },
  async close(){adapter.close();app.destroy();bootstrap.destroy();await cleanup(path);},
 };
}
export async function cleanup(path:string){
 const target=await loadTarget(),o=await options(target,'bootstrap');
 if(!new RegExp('^'+dir.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'/fixture-[a-f0-9-]{36}\\.json$').test(path))throw Error('LOCAL_S3_UNOWNED_FIXTURE');
 const stat=await lstat(path);if(!stat.isFile()||stat.isSymbolicLink()||(stat.mode&0o077)||stat.uid!==process.getuid?.())throw Error('LOCAL_S3_UNOWNED_FIXTURE');
 const envelope=JSON.parse(await readFile(path,'utf8')) as {body:string;signature:string};
 if(createHmac('sha256',o.credentials.secretAccessKey).update(envelope.body).digest('hex')!==envelope.signature)throw Error('LOCAL_S3_UNOWNED_FIXTURE');
 const m=JSON.parse(envelope.body) as Manifest;
 if(m.target!==target.token||path!==join(dir,'fixture-'+m.run+'.json')||m.refs.length>500||m.refs.some(r=>r.provider!=='S3'||![buckets.quarantine,buckets.final].includes(r.bucket)||!r.objectPath.startsWith(m.run+'/')||!/^[a-f0-9/-]+$/.test(r.objectPath)))throw Error('LOCAL_S3_UNOWNED_FIXTURE');
 const c=await client(target,'bootstrap');try{
  for(const ref of m.refs)await c.send(new DeleteObjectCommand({Bucket:ref.bucket,Key:ref.objectPath}));
  for(const bucket of [buckets.quarantine,buckets.final]){const remaining=await c.send(new ListObjectsV2Command({Bucket:bucket,Prefix:m.run+'/'}));if(remaining.Contents?.length)throw Error('LOCAL_S3_CLEANUP_REMAINS');}
  await unlink(path);
 }finally{c.destroy();}
}
export async function recoverFixtures(){for(const name of await readdir(dir))if(/^fixture-[a-f0-9-]{36}\.json$/.test(name))await cleanup(join(dir,name));}
