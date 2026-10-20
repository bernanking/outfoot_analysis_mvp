import {createNodeMediaStore} from "../../../packages/server-adapters/src/storage/mediaStore.ts";
import {createRegistryStorage,parseNodeStorageConfig} from "../../../packages/server-adapters/src/storage/registry.ts";
import {createNodeAccountAdmin,createNodeAdminRecordsStore} from '../../../packages/server-adapters/src/auth/accounts.ts';
import {createAuthRuntime,type AuthRuntime} from '../../../packages/server-adapters/src/auth/runtime.ts';
import {parseAuthConfig} from '../../../packages/server-adapters/src/auth/config.ts';
import {withNodeAuth} from './auth.ts';
import {open,constants} from 'node:fs/promises';
import {
 createMediaService,createPublicQuestionnaireService,createPatientService,createConsultationService,createVisitService,createFootprintJobService,createAiJobService,
 createFinalReportService,createAdminRecordsService,createWebCryptoPhoneProtector,parsePhoneKey,type EnvReader,
} from '@outfoot/api-core';
import {createApiDatabase,parseDatabaseConfig,createPostgresStaffDirectory,withApiRole,createPostgresPatientStore,createPostgresConsultationStore,createPostgresVisitStore,
 createPostgresPublicQuestionnaireStore,createPostgresFootprintJobStore,createPostgresAiJobStore,createPostgresFinalReportStore} from '@outfoot/server-adapters';
import type {RuntimeChecks} from '@outfoot/contracts';
import {createNodeHandler,type NodeLog,type NodeServices} from './server.ts';
import {createStaticHandler} from './static.ts';

export async function readDatabaseFile(path:string,appEnv:string) {
 try {
  const file=await open(path,constants.O_RDONLY|constants.O_NOFOLLOW);
  try {
   const s=await file.stat();
   if(!s.isFile()||s.size>65536||(s.mode&0o077)!==0||(process.getuid&&s.uid!==process.getuid()))throw Error();
   return parseDatabaseConfig(JSON.parse(await file.readFile('utf8')),appEnv);
  }finally{await file.close();}
 }catch{throw Error('DATABASE_CONFIG_INVALID');}
}

/** Only environment, database and HTTP assembly. There is no test-auth switch. */
export async function composeNodeApplication(readEnv:EnvReader,log:NodeLog) {
 let db:ReturnType<typeof createApiDatabase>|undefined;
 let databaseIdentity:Awaited<ReturnType<typeof readDatabaseFile>>|undefined;
 let auth:AuthRuntime|undefined;
 let authOrigin:string|undefined;
 let storage:ReturnType<typeof createRegistryStorage>|undefined;
 let invalid=false;
 const appEnv=readEnv('APP_ENV')??'';
 const path=readEnv('OUTFOOT_DATABASE_CONFIG');
 if(path!==undefined) {
  try {databaseIdentity=await readDatabaseFile(path,appEnv);db=createApiDatabase(databaseIdentity);}
  catch{invalid=true;log({event:'database_config_invalid',code:'DATABASE_CONFIG_INVALID'});}
 }
 const checkHealth=async():Promise<RuntimeChecks>=>({
  database:db?await db.probe():{state:invalid?'CONFIG_INVALID':'NOT_CONFIGURED',checkedAt:null},
  auth:auth&&await auth.probe()?'CONFIGURED':'NOT_CONNECTED',storage:storage&&await storage.probe()?'CONFIGURED':'NOT_CONNECTED',businessReady:false,
 });
 const services:NodeServices={checkHealth};
 const close=async()=>{
  const results=await Promise.allSettled([storage?.close(),auth?.close(),db?.close()]);
  if(results.some(r=>r.status==='rejected'))throw Error('RESOURCE_CLOSE_FAILED');
 };
 try {
  // No Docker, DDL, seed or legacy environment fallback at runtime. Do not wire
  // business stores to a target whose identity/permissions have not been checked.
  if(db&&(await db.probe()).state==='CONNECTED') {
   const authPath=readEnv('OUTFOOT_AUTH_CONFIG');
   if(authPath){
    const f=await open(authPath,constants.O_RDONLY|constants.O_NOFOLLOW);
    let value:unknown;
    try{const s=await f.stat();if(!s.isFile()||s.size>65536||(s.mode&0o077)!==0||s.uid!==process.getuid?.())throw Error('AUTH_CONFIG_INVALID');value=JSON.parse(await f.readFile('utf8'));}finally{await f.close();}
    const c=parseAuthConfig(value,appEnv);
    if(!databaseIdentity||c.identityToken!==databaseIdentity.identityToken||c.systemId!==databaseIdentity.systemId||c.host!==databaseIdentity.host||c.port!==databaseIdentity.port||c.database!==databaseIdentity.database)throw Error('AUTH_TARGET_MISMATCH');
    authOrigin=c.origin;
    const database=db;
    auth=await createAuthRuntime(c,createPostgresStaffDirectory(db.sql),async(id)=>{
     const [r]=await withApiRole(database.sql,tx=>tx`select staff_auth_audit.last_login(${id}::uuid) as at`);
     return r?.at?new Date(r.at).toISOString():null;
    });
    services.staffAuthenticator=auth.authenticator;
    services.accountAdmin=createNodeAccountAdmin(db.sql);
   }
   const storagePath=readEnv('OUTFOOT_STORAGE_CONFIG');
   if(storagePath){
    if(!authOrigin||!databaseIdentity)throw Error('STORAGE_AUTH_REQUIRED');
    const f=await open(storagePath,constants.O_RDONLY|constants.O_NOFOLLOW);let raw:unknown;
    try{const s=await f.stat();if(!s.isFile()||s.size>65536||(s.mode&0o077)!==0||s.uid!==process.getuid?.())throw Error('STORAGE_CONFIG_INVALID');raw=JSON.parse(await f.readFile('utf8'));}finally{await f.close();}
    storage=createRegistryStorage(parseNodeStorageConfig(raw,databaseIdentity,appEnv),databaseIdentity,db.sql,authOrigin);
    if(!await storage.probe())throw Error('STORAGE_UNAVAILABLE');
    services.mediaService=createMediaService({store:createNodeMediaStore(db.sql),storage:storage.storage,referenceVersion:'media-ref-v2',bucket:'outfoot-media-v2',quarantineBucket:'outfoot-quarantine-v2'});
    services.publicQuestionnaireService=createPublicQuestionnaireService({store:createPostgresPublicQuestionnaireStore(db.sql)});
   }
   const config={appEnv:appEnv as 'local'|'staging'|'production',mockEnabled:readEnv('FOOTPRINT_MOCK_ENABLED')==='true'};
   const aiConfig={...config,mockEnabled:readEnv('AI_MOCK_ENABLED')==='true'};
   services.footprintJobService=createFootprintJobService(createPostgresFootprintJobStore(db.sql),config);
   services.aiJobService=createAiJobService(createPostgresAiJobStore(db.sql),aiConfig);
   services.finalReportService=createFinalReportService(createPostgresFinalReportStore(db.sql),aiConfig);
   services.adminRecordsService=createAdminRecordsService(createNodeAdminRecordsStore(db.sql));
   // These explicit Node names never read the old Supabase key settings.
   const encryptionKey=parsePhoneKey(readEnv('OUTFOOT_PHONE_ENCRYPTION_KEY'));
   const lookupKey=parsePhoneKey(readEnv('OUTFOOT_PHONE_LOOKUP_KEY'));
   if(encryptionKey&&lookupKey&&!encryptionKey.every((v,i)=>v===lookupKey[i])) {
    const phone=createWebCryptoPhoneProtector({encryptionKey,lookupKey});
    services.patientService=createPatientService({store:createPostgresPatientStore(db.sql),phone});
    services.consultationService=createConsultationService({store:createPostgresConsultationStore(db.sql),phone});
    services.visitService=createVisitService({store:createPostgresVisitStore(db.sql),phone});
   }
  }
  const api=withNodeAuth(createNodeHandler(readEnv,log,services),auth,authOrigin,log);
  const web=readEnv('OUTFOOT_WEB_ROOT');
  const handler=web===undefined?api:await createStaticHandler(web,api,storage?[storage.connectOrigin]:[]);
  return {handler,close};
 }catch(cause){await close();throw Error('START_FAILED',{cause});}
}
