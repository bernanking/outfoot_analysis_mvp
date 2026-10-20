import {readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {loadTarget,connectTarget,localDir} from './target.ts';
import {loadTarget as storageTarget,options,dir} from '../../../tools/storage-local/src/target.ts';
import {S3Client,ListObjectsV2Command,GetBucketCorsCommand} from '@aws-sdk/client-s3';
try{
 const db=await connectTarget(await loadTarget(),'outfoot_bootstrap');
 try{
  const [r]=await db`select
   (select count(*)::int from public.organizations where name like 'M03B 합성%') as synthetic_organizations,
   (select count(*)::int from file_storage.locations) as locations,
   (select count(*)::int from file_storage.activations) as activations,
   (select count(*)::int from public.footprint_jobs where status in ('QUEUED','RUNNING')) as footprint_jobs,
   (select count(*)::int from public.ai_jobs where status in ('QUEUED','RUNNING')) as ai_jobs,
   (select count(*)::int from pg_trigger where not tgisinternal and tgenabled='D') as disabled_triggers,
   (select count(*)::int from pg_constraint where conname like 'm04b_fault_%') as fault_constraints,
   (select count(*)::int from pg_proc where proname='m04b_pause') as fault_functions,
   (select count(*)::int from pg_stat_activity where usename in ('outfoot_api_connection','outfoot_auth_connection','outfoot_auth_collector_connection','outfoot_storage_connection')) as runtime_connections`;
  console.log(JSON.stringify(r));if(Object.values(r!).some(v=>v!==0))throw Error('CLEANUP_REMAINS');
  const [versions]=await db`select (select count(*)::int from outfoot_migrations.applied) as migrations,(select count(*)::int from outfoot_control.role_migrations) as role_migrations`;console.log(JSON.stringify(versions));
 }finally{await db.end({timeout:2});}
 const s=await storageTarget(),o=await options(s,'bootstrap'),client=new S3Client({...o,maxAttempts:1});
 try{for(const [kind,bucket] of [['quarantine',o.quarantineBucket],['final',o.finalBucket]]){
  const r=await client.send(new ListObjectsV2Command({Bucket:bucket,MaxKeys:1}));console.log(JSON.stringify({kind,ownedBucketEmpty:!r.KeyCount}));if(r.KeyCount)throw Error('CLEANUP_REMAINS');
  try{const cors=await client.send(new GetBucketCorsCommand({Bucket:bucket}));console.log(JSON.stringify({kind,corsRules: cors.CORSRules?.length??0}));}
  catch(e){if((e as {name?:string}).name!=='NoSuchCORSConfiguration')throw e;console.log(JSON.stringify({kind,corsRules:0}));}
 }}finally{client.destroy();}
 const residual={temporaryConfigs:(await readdir(localDir)).filter(n=>/^m04b-.*\.json$/.test(n)).length,
  ownedManifests:(await readdir(dir)).filter(n=>/^fixture-.*\.json$/.test(n)).length,
  temporaryDirectories:(await readdir(tmpdir())).filter(n=>/^outfoot-m04b-(browser|commit)-/.test(n)).length};
 console.log(JSON.stringify(residual));if(Object.values(residual).some(n=>n!==0))throw Error('CLEANUP_REMAINS');
 console.log('M04B owned local cleanup verified; no deletion performed');
}catch{console.error('M04B_CLEANUP_CHECK_FAILED');process.exitCode=1;}
