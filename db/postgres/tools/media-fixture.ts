import {randomBytes,randomUUID} from 'node:crypto';
import {writeFile,unlink,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {composeNodeApplication} from '../../../apps/api/src/composition.ts';
import {startNodeServer} from '../../../apps/api/src/server.ts';
import {createFixture,png,sha} from '../../../tools/storage-local/src/fixture.ts';
import {createAuthFixture} from './auth-fixture.ts';
import {cleanupAccountFixture} from './account-fixture-cleanup.ts';
import {readLocalAuth} from './auth-local.ts';
import {apiConfigPath} from './api-local.ts';
import {localDir} from './target.ts';
import {prepareStorage,storageConfigPath} from './storage-local.ts';
import {createApiDatabase,parseDatabaseConfig} from '../../../packages/server-adapters/src/postgres/pool.ts';

export async function createMediaFixture(webRoot?:string,mock=false){
 await prepareStorage();
 const s3=await createFixture();let f:Awaited<ReturnType<typeof createAuthFixture>>;
 try{f=await createAuthFixture(true,s3.manifest.run,true);}catch(e){await s3.close();throw e;}
 const auth=await readLocalAuth(),temp=join(localDir,'m04b-'+randomUUID()+'.json');
 let handler:(r:Request)=>Promise<Response>=async()=>new Response(null,{status:503});
 const logs:unknown[]=[];const server=await startNodeServer({port:0,handler:r=>handler(r),log:e=>logs.push(e)});
 auth.origin=server.url;auth.loginMax=10000;await writeFile(temp,JSON.stringify(auth),{mode:0o600,flag:'wx'});
 const config=parseDatabaseConfig(JSON.parse(await readFile(apiConfigPath,'utf8')),'local'),db=createApiDatabase(config);
 const env:Record<string,string>={APP_ENV:'local',AI_MODE:'disabled',FOOTPRINT_MOCK_ENABLED:String(mock),AI_MOCK_ENABLED:String(mock),ALLOWED_ORIGINS:server.url,OUTFOOT_DATABASE_CONFIG:apiConfigPath,OUTFOOT_AUTH_CONFIG:temp,OUTFOOT_STORAGE_CONFIG:storageConfigPath,
  OUTFOOT_PHONE_ENCRYPTION_KEY:randomBytes(32).toString('base64'),OUTFOOT_PHONE_LOOKUP_KEY:randomBytes(32).toString('base64'),...(webRoot?{OUTFOOT_WEB_ROOT:webRoot}:{})};
 let app:Awaited<ReturnType<typeof composeNodeApplication>>|undefined;
 const request=(path:string,method='GET',body?:unknown,cookie='',key?:string)=>fetch(server.url+'/api/v1'+path,{method,signal:AbortSignal.timeout(25000),headers:{origin:server.url,...(body===undefined?{}:{'content-type':'application/json'}),...(cookie?{cookie}:{}),...(key?{'idempotency-key':key}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})});
 const login=async(loginId:string,password:string)=>{const r=await request('/auth/login','POST',{loginId,password});if(r.status!==200)throw Error('MEDIA_FIXTURE_LOGIN');return r.headers.getSetCookie().map(v=>v.split(';')[0]).join('; ');};
 let adminCookie='';
 async function call(path:string,method='GET',body?:unknown,cookie=adminCookie,key?:string){const r=await request(path,method,body,cookie,key);return {status:r.status,json:await r.json()};}
 const track=async()=>{const rows=await f.owner`select quarantine_path,object_path from public.media_assets where organization_id=${f.org}`;await s3.track(rows.flatMap(r=>[{provider:'S3' as const,bucket:s3.config.quarantineBucket,objectPath:r.quarantine_path},{provider:'S3' as const,bucket:s3.config.finalBucket,objectPath:r.object_path}]));};
 const close=async()=>{
  await server.close();await app?.close();await db.close();
  // Authenticate ownership again before deleting exact objects and then dependent rows.
  await track();await s3.close();
  await cleanupMediaDatabase(f);
  await cleanupAccountFixture(f);await f.cleanup();await unlink(temp);
 };
 try{
  app=await composeNodeApplication(n=>env[n],e=>logs.push(e));handler=app.handler;const admin=f.staff[0]!;adminCookie=await login(admin.loginId,admin.password);
  return {f,s3,db,config,app,env,server,logs,call,request,login,track,close,adminCookie,png,checksum:sha(png),
   async staff(){const loginId='m04b'+randomBytes(6).toString('hex');const r=await call('/admin/users','POST',{loginId,displayName:'M04B 합성 시술자',role:'PRACTITIONER'},adminCookie,randomUUID());if(r.status!==201)throw Error('MEDIA_FIXTURE_STAFF');return {...r.json.data,cookie:await login(loginId,r.json.data.temporaryPassword)};},
   async consultation(practitionerId:string){const p=await call('/patients','POST',{name:'M04B 합성 고객',phone:'010'+String(Math.floor(Math.random()*1e8)).padStart(8,'0')});if(p.status!==201)throw Error('MEDIA_FIXTURE_PATIENT');const r=await call('/patients/'+p.json.data.patient.id+'/consultations','POST',{practitionerId,expectedSequence:1,requestKey:randomUUID()});if(r.status!==201)throw Error('MEDIA_FIXTURE_CONSULTATION');return r.json.data.consultation;},
  };
 }catch(e){await close();throw e;}
}

export async function cleanupMediaDatabase(f:Pick<Awaited<ReturnType<typeof createAuthFixture>>, "owner"|"org">){
  await f.owner.begin(async tx=>{
   for(const table of ['file_storage.activations','file_storage.locations']){
    await tx.unsafe('alter table '+table+' disable trigger user');
    await tx.unsafe('delete from '+table+' where media_id in(select id from public.media_assets where organization_id=$1)',[f.org]);
    await tx.unsafe('alter table '+table+' enable trigger user');
   }
   for(const table of ['final_report_requests','final_report_drafts','final_report_revisions','consultation_delete_requests','ai_job_responses','ai_job_events','footprint_job_events','ai_jobs','footprint_jobs','ai_synthetic_approvals','footprint_synthetic_approvals','audit_logs','media_assessments','footprint_slot_records','media_assets','visit_records','questionnaire_submissions','questionnaire_links','consultation_concern_types','consultations','patients']){
    await tx.unsafe('alter table public.'+table+' disable trigger user');
    await tx.unsafe('delete from public.'+table+' where organization_id=$1',[f.org]);
    await tx.unsafe('alter table public.'+table+' enable trigger user');
   }
  });
}
