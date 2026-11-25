import postgres from 'postgres';
import {z} from 'zod';
import type {MediaObjectStorage,StoredObjectRef} from '@outfoot/api-core';
import {withApiRole,createPostgresMediaStore} from '../postgres/stores.ts';
import type {DatabaseConfig} from '../postgres/pool.ts';
import {createS3MediaStorage} from './s3.ts';

const schema=z.strictObject({configurationId:z.string().regex(/^[a-z][a-z0-9-]{0,39}$/),endpoint:z.url(),publicEndpoint:z.url().optional(),region:z.string(),
 credentials:z.strictObject({accessKeyId:z.string().min(1),secretAccessKey:z.string().min(1)}),
 quarantineCredentials:z.strictObject({accessKeyId:z.string().min(1),secretAccessKey:z.string().min(1)}).optional(),
 quarantineBucket:z.string(),finalBucket:z.string(),forcePathStyle:z.boolean(),allowLoopbackHttp:z.boolean(),verifierPassword:z.string().min(1).max(1024),
 identityToken:z.uuid(),systemId:z.string().regex(/^\d+$/)});
export type NodeStorageConfig=z.infer<typeof schema>;
export function parseNodeStorageConfig(raw:unknown,db:DatabaseConfig,appEnv:string):NodeStorageConfig{
 const c=schema.parse(raw);
 if(c.identityToken!==db.identityToken||c.systemId!==db.systemId||c.allowLoopbackHttp&&appEnv!=='local')throw Error('STORAGE_CONFIG_INVALID');
 return c;
}
/** Physical locations never enter snapshots. Network calls happen outside API transactions. */
export async function createRegistryStorage(c:NodeStorageConfig,db:DatabaseConfig,sql:postgres.Sql,origin:string){
 const s3=createS3MediaStorage(c);
 let connectOrigin:string;
 try{
  // Resolve with the same signer as real reads, including SDK virtual-host/IP rules.
  // This synthetic one-second URL is never requested, returned or logged. Only its
  // origin reaches CSP; do not add any extra base endpoint or quarantine origin.
  const objectPath=Array(4).fill('00000000-0000-4000-8000-000000000000').join('/');
  connectOrigin=new URL((await s3.createReadUrl({provider:'S3',bucket:c.finalBucket,objectPath},1)).url).origin;
 }catch{s3.close();throw Error('media:storage_unavailable');}
 const store=createPostgresMediaStore(sql);
 const verifier=postgres({host:db.host,port:db.port,database:db.database,username:'outfoot_storage_connection',password:c.verifierPassword,
  ssl:db.tls==='verify-full'?{rejectUnauthorized:true,...(db.ca?{ca:db.ca}:{})}:false,max:1,prepare:false,connect_timeout:3,idle_timeout:20,onnotice:()=>{},
  connection:{application_name:'outfoot-storage-verifier',statement_timeout:5000,lock_timeout:1000,idle_in_transaction_session_timeout:5000}});
 const fail=()=>Error('media:storage_unavailable');
 const physical=(ref:StoredObjectRef,final:boolean):StoredObjectRef=>{
  if(ref.provider!=='S3'||final&&(ref.refVersion!=='media-ref-v2'||ref.bucket!=='outfoot-media-v2')||!final&&ref.bucket!=='outfoot-quarantine-v2')throw fail();
  return {provider:'S3',bucket:final?c.finalBucket:c.quarantineBucket,objectPath:ref.objectPath};
 };
 const storage:MediaObjectStorage={
  async createUploadUrl(ref){
   physical(ref,false);const [org,consultation,id]=ref.objectPath.split('/');
   const row=await store.findMedia(org!,id!);if(!row||row.consultationId!==consultation)throw fail();
   return {url:origin+'/api/v1/'+(row.source==='STAFF'?`consultations/${consultation}`:'public/questionnaire')+'/media/transfer',expiresAt:row.expiresAt,transport:'NODE_JSON'};
  },
  async stageBytes(e){await s3.stageBytes({...e,quarantine:physical(e.quarantine,false)});},
  async inspectAndPromote(e){
   const object=physical(e.object,true),quarantine=physical(e.quarantine,false);
   const dimensions=await s3.inspectAndPromote({...e,object,quarantine});
   try{
    const storageReceipt=await verifier.begin(async tx=>{
     await tx`set local role outfoot_storage_verifier`;
     const [r]=await tx`select file_storage.record_verified(${object.objectPath.split('/')[2]}::uuid,${e.sha256},${e.size},${dimensions.width},${dimensions.height},${c.configurationId},${object.bucket},${object.objectPath},'UPLOAD')::text as id`;
     return String(r!.id);
    });return {...dimensions,storageReceipt};
   }catch{throw fail();}
  },
  async createReadUrl(ref,seconds){
   try{
    const [r]=await withApiRole(sql,tx=>tx`select * from file_storage.resolve(${ref.bucket},${ref.objectPath})`);
    if(!r||r.configuration_id!==c.configurationId||r.provider!=='S3'||r.bucket!==c.finalBucket)throw fail();
    return await s3.createReadUrl({provider:'S3',bucket:r.bucket,objectPath:r.object_key},seconds);
   }catch{throw fail();}
  },
 };
 return {storage,connectOrigin,async probe(){
  try{
   const [identity]=await verifier`select token::text,system_id,current_database() as database,session_user as login from outfoot_control.target_identity`;
   const [role]=await verifier`select rolsuper or rolbypassrls or rolcreatedb or rolcreaterole or rolreplication or rolinherit as elevated from pg_roles where rolname=session_user`;
   const memberships=await verifier`select p.rolname,m.admin_option,m.inherit_option from pg_auth_members m join pg_roles p on p.oid=m.roleid join pg_roles c on c.oid=m.member where c.rolname=session_user`;
   if(identity?.token!==db.identityToken||identity.system_id!==db.systemId||identity.database!==db.database||identity.login!=='outfoot_storage_connection'||!role||role.elevated||memberships.length!==1||memberships[0]?.rolname!=='outfoot_storage_verifier'||memberships[0]?.admin_option||memberships[0]?.inherit_option)return false;
   const ok=await verifier.begin(async tx=>{await tx`set local role outfoot_storage_verifier`;const [r]=await tx`select has_function_privilege(current_user,'file_storage.record_verified(uuid,text,integer,integer,integer,text,text,text,text)','EXECUTE') and file_storage.configuration_matches(${c.configurationId},${c.finalBucket}) as ok`;return r?.ok===true;});
   await withApiRole(sql,tx=>tx`select * from file_storage.resolve('outfoot-media-v2','unassigned')`);
   return ok&&await s3.probe();
  }catch{return false;}
 },async close(){s3.close();await verifier.end({timeout:2});}};
}
