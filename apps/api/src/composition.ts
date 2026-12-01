import {createCareOpenAiProvider} from "./care-openai.ts";
import {createIngressPolicy,readIngressMode} from './ingress.ts';
import {prepareRuntimeConfiguration} from '../../../packages/server-adapters/src/runtime-private/runtime.ts';
import {startupFailureCode} from '../../../packages/server-adapters/src/startup.ts';
import {createNodeMediaStore} from "../../../packages/server-adapters/src/storage/mediaStore.ts";
import {createRegistryStorage,parseNodeStorageConfig} from "../../../packages/server-adapters/src/storage/registry.ts";
import {createNodeAccountAdmin,createNodeAdminRecordsStore} from '../../../packages/server-adapters/src/auth/accounts.ts';
import {createAuthRuntime,type AuthRuntime} from '../../../packages/server-adapters/src/auth/runtime.ts';
import {parseAuthConfig} from '../../../packages/server-adapters/src/auth/config.ts';
import {withNodeAuth} from './auth.ts';
import {open,constants} from 'node:fs/promises';
import {
 createMediaService,createPublicQuestionnaireService,createPatientService,createConsultationService,createVisitService,createFootprintJobService,createAiJobService,
 createCareAnalysisService,createFinalReportService,createAdminRecordsService,createRecoverableQuestionnaireTokens,createWebCryptoPhoneProtector,parsePhoneKey,type EnvReader,
} from '@outfoot/api-core';
import {createApiDatabase,parseDatabaseConfig,createPostgresStaffDirectory,withApiRole,createPostgresPatientStore,createPostgresConsultationStore,createPostgresVisitStore,
 createPostgresPublicQuestionnaireStore,createPostgresFootprintJobStore,createPostgresAiJobStore,createPostgresFinalReportStore,createPostgresCareAnalysisStore} from '@outfoot/server-adapters';
import type {RuntimeChecks} from '@outfoot/contracts';
import {createNodeHandler,type NodeLog,type NodeServices} from './server.ts';
import {createStaticHandler} from './static.ts';
import {withLocalMediaRead} from './local-media-read.ts';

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
 let runtime:Awaited<ReturnType<typeof prepareRuntimeConfiguration>>;
 try{runtime=await prepareRuntimeConfiguration(readEnv,'api');}catch(cause){throw Error('RUNTIME_INPUT_INVALID',{cause});}
 try{
  const app=await composeConfiguredApplication(runtime.readEnv,log);
  return {...app,close:async()=>{try{await app.close();await runtime.close();}catch(cause){log({event:'runtime_files_preserved',code:'PRIVATE_RUNTIME_PRESERVED'});throw cause;}}};
 }catch(error){
  if(!(error instanceof Error&&error.message==='RESOURCE_CLOSE_FAILED'))await runtime.close();
  else log({event:'runtime_files_preserved',code:'PRIVATE_RUNTIME_PRESERVED'});
  throw Error(startupFailureCode(error),{cause:error});
 }
}
async function composeConfiguredApplication(readEnv:EnvReader,log:NodeLog) {
 let ingressMode:ReturnType<typeof readIngressMode>;
 try{ingressMode=readIngressMode(readEnv('OUTFOOT_INGRESS_MODE'));}catch(cause){throw Error('INGRESS_CONFIG_INVALID',{cause});}
 let db:ReturnType<typeof createApiDatabase>|undefined;
 let databaseIdentity:Awaited<ReturnType<typeof readDatabaseFile>>|undefined;
 let auth:AuthRuntime|undefined;
 let authOrigin:string|undefined;
 let deriveQuestionnaireToken:ReturnType<typeof createRecoverableQuestionnaireTokens>|undefined;
 let storage:Awaited<ReturnType<typeof createRegistryStorage>>|undefined;
 let invalid=false;
 const appEnv=readEnv('APP_ENV')??'';
 const production=appEnv==='production';
 if(production&&(ingressMode!=='fixed-https'||readEnv('AI_MODE')!=='disabled'||
  ['FOOTPRINT_MOCK_ENABLED','AI_MOCK_ENABLED'].some(key=>readEnv(key)!==undefined&&readEnv(key)!=='false')||
  ['OUTFOOT_DATABASE_CONFIG','OUTFOOT_AUTH_CONFIG','OUTFOOT_STORAGE_CONFIG','OUTFOOT_PHONE_ENCRYPTION_KEY','OUTFOOT_PHONE_LOOKUP_KEY'].some(key=>!readEnv(key))))throw Error('PRODUCTION_CONFIG_INVALID');
 const path=readEnv('OUTFOOT_DATABASE_CONFIG');
 if(path!==undefined) {
  try {databaseIdentity=await readDatabaseFile(path,appEnv);db=createApiDatabase(databaseIdentity);}
  catch{invalid=true;log({event:'database_config_invalid',code:'DATABASE_CONFIG_INVALID'});}
 }
 let servicesReady=false;
 const checkHealth=async():Promise<RuntimeChecks>=>{
  const [database,authReady,storageReady]=await Promise.all([
   db?db.probe():Promise.resolve({state:invalid?'CONFIG_INVALID' as const:'NOT_CONFIGURED' as const,checkedAt:null}),
   auth?auth.probe().catch(()=>false):false,storage?storage.probe().catch(()=>false):false,
  ]);
  return {database,auth:authReady?'CONFIGURED':'NOT_CONNECTED',storage:storageReady?'CONFIGURED':'NOT_CONNECTED',
   businessReady:servicesReady&&database.state==='CONNECTED'&&authReady&&storageReady};
 };
 const services:NodeServices={checkHealth};
 const close=async()=>{
  const results=await Promise.allSettled([storage?.close(),auth?.close(),db?.close()]);
  if(results.some(r=>r.status==='rejected'))throw Error('RESOURCE_CLOSE_FAILED');
 };
 let phase='DATABASE_NOT_READY';
 try {
  // No Docker, DDL, seed or legacy environment fallback at runtime. Do not wire
  // business stores to a target whose identity/permissions have not been checked.
  if(db&&(await db.probe()).state==='CONNECTED') {
   phase='AUTH_NOT_READY';
   const authPath=readEnv('OUTFOOT_AUTH_CONFIG');
   if(authPath){
    const f=await open(authPath,constants.O_RDONLY|constants.O_NOFOLLOW);
    let value:unknown;
    try{const s=await f.stat();if(!s.isFile()||s.size>65536||(s.mode&0o077)!==0||s.uid!==process.getuid?.())throw Error('AUTH_CONFIG_INVALID');value=JSON.parse(await f.readFile('utf8'));}finally{await f.close();}
    const c=parseAuthConfig(value,appEnv);
    if(!databaseIdentity||c.identityToken!==databaseIdentity.identityToken||c.systemId!==databaseIdentity.systemId||c.host!==databaseIdentity.host||c.port!==databaseIdentity.port||c.database!==databaseIdentity.database)throw Error('AUTH_TARGET_MISMATCH');
    authOrigin=c.origin;
    deriveQuestionnaireToken=createRecoverableQuestionnaireTokens(c.secret);
    const database=db;
    auth=await createAuthRuntime(c,createPostgresStaffDirectory(db.sql),async(id)=>{
     const [r]=await withApiRole(database.sql,tx=>tx`select staff_auth_audit.last_login(${id}::uuid) as at`);
     return r?.at?new Date(r.at).toISOString():null;
    });
    services.staffAuthenticator=auth.authenticator;
    services.accountAdmin=createNodeAccountAdmin(db.sql);
   }
   phase='STORAGE_NOT_READY';
   const storagePath=readEnv('OUTFOOT_STORAGE_CONFIG');
   if(storagePath){
    if(!authOrigin||!databaseIdentity)throw Error('STORAGE_AUTH_REQUIRED');
    const f=await open(storagePath,constants.O_RDONLY|constants.O_NOFOLLOW);let raw:unknown;
    try{const s=await f.stat();if(!s.isFile()||s.size>65536||(s.mode&0o077)!==0||s.uid!==process.getuid?.())throw Error('STORAGE_CONFIG_INVALID');raw=JSON.parse(await f.readFile('utf8'));}finally{await f.close();}
    storage=await createRegistryStorage(parseNodeStorageConfig(raw,databaseIdentity,appEnv),databaseIdentity,db.sql,authOrigin);
    if(!await storage.probe())throw Error('STORAGE_UNAVAILABLE');
    services.mediaService=createMediaService({store:createNodeMediaStore(db.sql),storage:storage.storage,referenceVersion:'media-ref-v2',bucket:'outfoot-media-v2',quarantineBucket:'outfoot-quarantine-v2'});
    services.publicQuestionnaireService=createPublicQuestionnaireService({store:createPostgresPublicQuestionnaireStore(db.sql)});
   }
   phase='BUSINESS_NOT_READY';
   const config={appEnv:appEnv as 'local'|'staging'|'production',mockEnabled:readEnv('FOOTPRINT_MOCK_ENABLED')==='true'};
   const aiConfig={...config,mockEnabled:readEnv('AI_MOCK_ENABLED')==='true'};
   services.footprintJobService=createFootprintJobService(createPostgresFootprintJobStore(db.sql),config);
   const careSchemaInstalled=databaseIdentity?.expectedMigrations.some(m=>m.name==="0021_care_analysis_runs.sql") ?? false;
   services.careAnalysisService=createCareAnalysisService(
     createPostgresCareAnalysisStore(db.sql,{schemaInstalled:careSchemaInstalled}),
     careSchemaInstalled ? createCareOpenAiProvider(readEnv) : null,
     readEnv("OUTFOOT_CARE_EXTERNAL_DATA_APPROVED")==="true",
   );
   services.aiJobService=createAiJobService(createPostgresAiJobStore(db.sql),aiConfig);
   services.finalReportService=createFinalReportService(createPostgresFinalReportStore(db.sql),aiConfig);
   services.adminRecordsService=createAdminRecordsService(createNodeAdminRecordsStore(db.sql));
   // These explicit Node names never read the old Supabase key settings.
   const encryptionKey=parsePhoneKey(readEnv('OUTFOOT_PHONE_ENCRYPTION_KEY'));
   const lookupKey=parsePhoneKey(readEnv('OUTFOOT_PHONE_LOOKUP_KEY'));
   if(encryptionKey&&lookupKey&&!encryptionKey.every((v,i)=>v===lookupKey[i])) {
    const phone=createWebCryptoPhoneProtector({encryptionKey,lookupKey});
    const addressUpdates=databaseIdentity?.expectedMigrations.some(m=>m.name==='0017_patient_address_update.sql');
    services.patientService=createPatientService({store:createPostgresPatientStore(db.sql,{addresses:true,addressUpdates}),phone});
    services.consultationService=createConsultationService({store:createPostgresConsultationStore(db.sql,{careAnalysis:careSchemaInstalled}),phone,deriveToken:deriveQuestionnaireToken});
    services.visitService=createVisitService({store:createPostgresVisitStore(db.sql),phone});
   }
  }
  servicesReady=!!(services.staffAuthenticator&&services.accountAdmin&&services.patientService&&services.consultationService&&
   services.visitService&&services.publicQuestionnaireService&&services.mediaService&&services.adminRecordsService);
  const health=(production||servicesReady)?await checkHealth():undefined;
  const startupReady=health?.businessReady??false;
  if(production&&!startupReady){phase=health?.database.state!=='CONNECTED'?'DATABASE_NOT_READY':health.auth!=='CONFIGURED'?'AUTH_NOT_READY':health.storage!=='CONFIGURED'?'STORAGE_NOT_READY':'BUSINESS_NOT_READY';throw Error(phase);}
  phase='INGRESS_CONFIG_INVALID';
  const ingress=createIngressPolicy(ingressMode,{appEnv,authOrigin,authConfigured:!!auth,allowedOrigins:readEnv('ALLOWED_ORIGINS')});
  phase='AUTH_NOT_READY';
  if(ingress&&(!auth||!await auth.probe()))throw Error('INGRESS_AUTH_UNAVAILABLE');
  phase='BUSINESS_NOT_READY';
  const routes=createNodeHandler(readEnv,log,services);
  const media=appEnv==='local'&&storage?withLocalMediaRead(routes,storage.connectOrigin):routes;
  const api=withNodeAuth(media,auth,authOrigin,log);
  const web=readEnv('OUTFOOT_WEB_ROOT');
  phase='WEB_ROOT_INVALID';
  const handler=web===undefined?api:await createStaticHandler(web,api,storage?[storage.connectOrigin]:[]);
  return {handler,close,ingress,businessReady:startupReady};
 }catch(cause){await close();throw Error(phase,{cause});}
}
