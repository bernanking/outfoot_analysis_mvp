import { createHash } from 'node:crypto';
import { S3Client, GetObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { mediaLimits } from '@outfoot/contracts';
import { MediaValidationError, type MediaObjectStorage, type StoredObjectRef } from '@outfoot/api-core';
import { verifyMediaImage } from '../../../api-core/src/modules/media/image.ts';

export interface S3StorageOptions {
  endpoint: string; publicEndpoint?: string; region: string; credentials: { accessKeyId: string; secretAccessKey: string };
  /** Optional bucket-scoped key; legacy local storage can keep its shared credential. */
  quarantineCredentials?: { accessKeyId: string; secretAccessKey: string };
  quarantineBucket: string; finalBucket: string; forcePathStyle?: boolean;
  /** Only explicit local loopback HTTP, never remote TLS bypass. */
  allowLoopbackHttp?: boolean; timeoutMs?: number;
}
export interface S3UploadGrant { url: string; expiresAt: string; method: 'PUT'; headers: { 'if-none-match': '*' } }
export interface S3MediaStorage extends MediaObjectStorage {
  createUploadUrl(ref: StoredObjectRef): Promise<S3UploadGrant>;
  stageBytes(input:{signal?:AbortSignal;quarantine:StoredObjectRef;bytes:Uint8Array;size:number;mime:'image/png'|'image/jpeg'|'image/webp';sha256:string}):Promise<void>;
  probe():Promise<boolean>;
  close(): void;
}
const unavailable=()=>new Error('media:storage_unavailable');
const uuid='[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const keyPattern=new RegExp('^'+uuid+'(?:/'+uuid+'){2,3}$');

/** Server-only adapter; M04B uses the registry boundary, never browser-selected physical paths. */
export function createS3MediaStorage(input:S3StorageOptions):S3MediaStorage {
  const o={...input,credentials:{...input.credentials},quarantineCredentials:{...(input.quarantineCredentials??input.credentials)}};
  let endpoint:URL;try{endpoint=new URL(o.endpoint);}catch{throw unavailable();}
  if(endpoint.username||endpoint.password||endpoint.pathname!=='/'||endpoint.search||endpoint.hash||
    !(endpoint.protocol==='https:'||o.allowLoopbackHttp===true&&endpoint.protocol==='http:'&&endpoint.hostname==='127.0.0.1')||
    !/^[a-z0-9-]{1,40}$/.test(o.region)||!o.credentials.accessKeyId||!o.credentials.secretAccessKey||!o.quarantineCredentials.accessKeyId||!o.quarantineCredentials.secretAccessKey||
    o.quarantineBucket===o.finalBucket||[o.quarantineBucket,o.finalBucket].some(b=>! /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(b)))throw unavailable();
  let publicEndpoint:URL;
  try{publicEndpoint=new URL(o.publicEndpoint??o.endpoint);}catch{throw unavailable();}
  if(publicEndpoint.username||publicEndpoint.password||publicEndpoint.pathname!=='/'||publicEndpoint.search||publicEndpoint.hash||
    !(publicEndpoint.protocol==='https:'||o.allowLoopbackHttp===true&&publicEndpoint.protocol==='http:'&&publicEndpoint.hostname==='127.0.0.1'))throw unavailable();
  const timeout=o.timeoutMs??20_000;if(!Number.isInteger(timeout)||timeout<50||timeout>60_000)throw unavailable();
  const client=new S3Client({endpoint:endpoint.origin,region:o.region,credentials:o.credentials,forcePathStyle:o.forcePathStyle??false,
    followRegionRedirects:false,maxAttempts:1,requestChecksumCalculation:'WHEN_REQUIRED',responseChecksumValidation:'WHEN_REQUIRED',
    requestHandler:{connectionTimeout:Math.min(timeout,3000),requestTimeout:timeout}});
  // A separate signing client never sends network requests. Sign with the final
  // browser authority, never rewrite an already signed URL or accept caller URLs.
  const signer=new S3Client({endpoint:publicEndpoint.origin,region:o.region,credentials:o.credentials,forcePathStyle:o.forcePathStyle??false,followRegionRedirects:false,maxAttempts:1});
  const quarantineClient=new S3Client({endpoint:endpoint.origin,region:o.region,credentials:o.quarantineCredentials,forcePathStyle:o.forcePathStyle??false,
    followRegionRedirects:false,maxAttempts:1,requestChecksumCalculation:'WHEN_REQUIRED',responseChecksumValidation:'WHEN_REQUIRED',
    requestHandler:{connectionTimeout:Math.min(timeout,3000),requestTimeout:timeout}});
  const quarantineSigner=new S3Client({endpoint:publicEndpoint.origin,region:o.region,credentials:o.quarantineCredentials,forcePathStyle:o.forcePathStyle??false,followRegionRedirects:false,maxAttempts:1});
  let closed=false,inspections=0;const active=new Set<AbortController>();
  const ref=(r:StoredObjectRef,bucket:string)=>{if(closed||r.provider!=='S3'||r.bucket!==bucket||!keyPattern.test(r.objectPath))throw unavailable();return {Bucket:bucket,Key:r.objectPath};};
  async function operation<T>(work:(signal:AbortSignal)=>Promise<T>,external?:AbortSignal):Promise<T>{
    if(closed)throw unavailable();const abort=new AbortController();active.add(abort);const cancel=()=>abort.abort();external?.addEventListener("abort",cancel,{once:true});if(external?.aborted)abort.abort();const timer=setTimeout(()=>abort.abort(),timeout);
    try{return await work(abort.signal);}catch(e){if(e instanceof MediaValidationError)throw e;throw unavailable();}
    finally{clearTimeout(timer);external?.removeEventListener("abort",cancel);active.delete(abort);}
  }
  async function read(r:StoredObjectRef,signal:AbortSignal){
    let response;
    try{response=await (r.bucket===o.quarantineBucket?quarantineClient:client).send(new GetObjectCommand({Bucket:r.bucket,Key:r.objectPath}),{abortSignal:signal});}
    catch(e){if((e as {name?:string}).name==='NoSuchKey')return null;throw e;}
    const body=response.Body;
    if(!body||!('destroy' in body)||!('on' in body))throw unavailable();
    const abort=()=>body.destroy();signal.addEventListener('abort',abort,{once:true});
    try{
      if(signal.aborted)throw unavailable();
      if((response.ContentLength??0)>mediaLimits.maxBytes)throw new MediaValidationError('SIZE');
      const parts:Buffer[]=[];let size=0;
      for await(const chunk of body){const b=Buffer.from(chunk);size+=b.length;if(size>mediaLimits.maxBytes)throw new MediaValidationError('SIZE');parts.push(b);}
      if(signal.aborted)throw unavailable();
      return {bytes:Buffer.concat(parts),owner:response.Metadata?.['outfoot-source']};
    }finally{signal.removeEventListener('abort',abort);body.destroy();}
  }
  return {
    async probe(){
      try{return await operation(async signal=>{
        // Read permission only; no writes/listing or claim about remote write durability.
        const path='00000000-0000-4000-8000-000000000000/00000000-0000-4000-8000-000000000000/00000000-0000-4000-8000-000000000000';
        return await read({provider:'S3',bucket:o.quarantineBucket,objectPath:path},signal)===null &&
          await read({provider:'S3',bucket:o.finalBucket,objectPath:path+'/00000000-0000-4000-8000-000000000000'},signal)===null;
      });}catch{return false;}
    },
    async stageBytes(e){
      const target=ref(e.quarantine,o.quarantineBucket);
      if(e.quarantine.objectPath.split('/').length!==3||e.bytes.byteLength>mediaLimits.maxBytes||e.bytes.byteLength!==e.size)throw new MediaValidationError('SIZE');
      if(inspections>=2)throw unavailable();inspections++;
      try{await operation(async signal=>{
        if(signal.aborted)throw unavailable();const bytes=Buffer.from(e.bytes);await verifyMediaImage(bytes,e);
        const existing=await read(e.quarantine,signal);
        if(existing){await verifyMediaImage(existing.bytes,e);return;}
        try{await quarantineClient.send(new PutObjectCommand({...target,Body:bytes,ContentType:e.mime,IfNoneMatch:'*',ChecksumSHA256:Buffer.from(e.sha256,'hex').toString('base64')}),{abortSignal:signal});}
        catch{const stored=await read(e.quarantine,signal);if(!stored)throw unavailable();await verifyMediaImage(stored.bytes,e);}
      },e.signal);}finally{inspections--;}
    },
    async createUploadUrl(r){
      const target=ref(r,o.quarantineBucket);if(r.objectPath.split('/').length!==3)throw unavailable();
      try{return {url:await getSignedUrl(quarantineSigner,new PutObjectCommand({...target,IfNoneMatch:'*'}),{expiresIn:7200,signableHeaders:new Set(['if-none-match'])}),
        expiresAt:new Date(Date.now()+7200_000).toISOString(),method:'PUT',headers:{'if-none-match':'*'}};}
      catch{throw unavailable();}
    },
    async createReadUrl(r,seconds){
      const target=ref(r,o.finalBucket);if(r.objectPath.split('/').length!==4||!Number.isInteger(seconds)||seconds<1||seconds>mediaLimits.downloadSeconds)throw unavailable();
      try{return {url:await getSignedUrl(signer,new GetObjectCommand({...target,ResponseCacheControl:'private, no-store'}),{expiresIn:seconds}),expiresAt:new Date(Date.now()+seconds*1000).toISOString()};}
      catch{throw unavailable();}
    },
    async inspectAndPromote(expected){
      // Snapshot caller input before awaiting; untrusted paths never select another endpoint/bucket.
      const e={...expected,quarantine:{...expected.quarantine},object:{...expected.object}};
      ref(e.quarantine,o.quarantineBucket);const target=ref(e.object,o.finalBucket);
      if(e.quarantine.objectPath.split('/').length!==3||e.object.objectPath.split('/').length!==4||!e.object.objectPath.startsWith(e.quarantine.objectPath+'/')||
        !Number.isInteger(e.size)||e.size<1||e.size>mediaLimits.maxBytes||!['image/png','image/jpeg','image/webp'].includes(e.mime)||!/^[a-f0-9]{64}$/.test(e.sha256)||inspections>=2)throw unavailable();
      const owner=createHash('sha256').update(JSON.stringify([e.quarantine.bucket,e.quarantine.objectPath,e.object.bucket,e.object.objectPath])).digest('hex');
      inspections++;
      try{return await operation(async signal=>{
        const verifyFinal=async(value:NonNullable<Awaited<ReturnType<typeof read>>>)=>{
          if(value.owner!==owner)throw unavailable();return verifyMediaImage(value.bytes,e);
        };
        const existing=await read(e.object,signal);if(existing)return verifyFinal(existing);
        const source=await read(e.quarantine,signal);if(!source)throw new MediaValidationError('MISSING');
        const dimensions=await verifyMediaImage(source.bytes,e);
        try{
          // Never CopyObject: publish this exact bounded verified buffer. No SDK automatic write retries.
          await client.send(new PutObjectCommand({...target,Body:source.bytes,ContentType:e.mime,CacheControl:'private, no-store',
            IfNoneMatch:'*',ChecksumSHA256:Buffer.from(e.sha256,'hex').toString('base64'),Metadata:{'outfoot-source':owner}}),{abortSignal:signal});
          return dimensions;
        }catch{
          // Read-only reconciliation. If transport/timeout prevents verification, caller sees unavailable.
          const final=await read(e.object,signal);if(final)return verifyFinal(final);throw unavailable();
        }
      });}finally{inspections--;}
    },
    close(){closed=true;for(const abort of active)abort.abort();client.destroy();signer.destroy();quarantineClient.destroy();quarantineSigner.destroy();},
  };
}
