import postgres from 'postgres';
import {requiredMigrationsMatch} from './required-migrations.ts';
export interface DatabaseConfig {
 host: string; port: number; database: string; username: 'outfoot_api_connection'; password: string;
 tls: 'local-only'|'verify-full'; ca?: string; identityToken: string; systemId: string;
 expectedMigrations: {name:string;sha256:string}[];
}
export function parseDatabaseConfig(value: unknown, appEnv: string): DatabaseConfig {
 const bad=()=>{throw Error('DATABASE_CONFIG_INVALID');};
 if(!value||typeof value!=='object'||Array.isArray(value))return bad();
 const v=value as Record<string,unknown>;
 const fields=['host','port','database','username','password','tls','ca','identityToken','systemId','expectedMigrations'];
 if(Object.keys(v).some(k=>!fields.includes(k)))return bad();
 if(typeof v.host!=='string'||!v.host||/[\s/@,]/.test(v.host)||typeof v.port!=='number'||!Number.isInteger(v.port)||v.port<1024||v.port>65535||
  typeof v.database!=='string'||!/^[a-z_][a-z0-9_]{0,62}$/.test(v.database)||v.username!=='outfoot_api_connection'||
  typeof v.password!=='string'||!v.password||v.password.length>1024||!['local','staging','production'].includes(appEnv)||
  typeof v.identityToken!=='string'||!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(v.identityToken)||
  typeof v.systemId!=='string'||!/^\d+$/.test(v.systemId))return bad();
 if(v.tls!=='local-only'&&v.tls!=='verify-full')return bad();
 if(v.tls==='local-only'&&(appEnv!=='local'||!['127.0.0.1','::1'].includes(v.host)))return bad();
 if(v.ca!==undefined&&(v.tls!=='verify-full'||typeof v.ca!=='string'||!v.ca.includes('BEGIN CERTIFICATE')))return bad();
 if(!Array.isArray(v.expectedMigrations)||v.expectedMigrations.length<2||v.expectedMigrations.length>1000)return bad();
 const expected=v.expectedMigrations as Record<string,unknown>[];
 if(expected.some((r,i)=>!r||Object.keys(r).length!==2||typeof r.name!=='string'||!/^\d{4}_[a-z_]+\.sql$/.test(r.name)||
  typeof r.sha256!=='string'||!/^[a-f0-9]{64}$/.test(r.sha256)||(i>0&&String(expected[i-1]!.name)>=r.name)))return bad();
 const migrations=expected.map(r=>({name:String(r.name),sha256:String(r.sha256)}));
 if(appEnv==='production'&&!requiredMigrationsMatch(migrations))return bad();
 return {...v,expectedMigrations:migrations} as DatabaseConfig;
}

export type DatabaseProbeState = 'CONNECTED'|'UNAVAILABLE'|'TIMEOUT'|'PERMISSION_DENIED'|'SCHEMA_MISSING'|'TARGET_MISMATCH';
export interface DatabaseProbe { state: DatabaseProbeState; checkedAt: string }
function failureState(e: unknown): DatabaseProbeState {
 const code=(e as {code?:string})?.code;
 if(code==='42501')return 'PERMISSION_DENIED';
 if(code==='42P01'||code==='42703'||code==='42883')return 'SCHEMA_MISSING';
 if(code==='57014'||code==='55P03'||code==='CONNECT_TIMEOUT')return 'TIMEOUT';
 return 'UNAVAILABLE';
}
export function createApiDatabase(config: DatabaseConfig) {
 // All connection fields are explicit; never let PG*/Supabase env choose the target.
 const sql=postgres({host:config.host,port:config.port,database:config.database,username:config.username,password:config.password,
  ssl:config.tls==='verify-full'?{rejectUnauthorized:true,...(config.ca?{ca:config.ca}:{})}:false,
  max:2,prepare:false,connect_timeout:3,idle_timeout:20,onnotice:()=>undefined,
  connection:{application_name:'outfoot-node-api',statement_timeout:5000,lock_timeout:1000,idle_in_transaction_session_timeout:5000}});
 let closing: Promise<void>|undefined;
 let pending: Promise<DatabaseProbe>|undefined;
 async function inspect(): Promise<DatabaseProbe> {
  let state:DatabaseProbeState;
  try {
   const [identity]=await sql`select token::text,system_id,current_database() as database,current_setting('server_version_num')::int as version,
    session_user as login from outfoot_control.target_identity`;
   if(!identity||identity.token!==config.identityToken||identity.system_id!==config.systemId||identity.database!==config.database||
    identity.login!==config.username||Math.floor(identity.version/10000)!==17)state='TARGET_MISMATCH';
   else {
    const [role]=await sql`select rolsuper or rolbypassrls or rolcreatedb or rolcreaterole or rolreplication or rolinherit as elevated from pg_roles where rolname=session_user`;
    const memberships=await sql`select p.rolname,m.admin_option,m.inherit_option from pg_auth_members m join pg_roles p on p.oid=m.roleid join pg_roles c on c.oid=m.member where c.rolname=session_user`;
    if(!role||role.elevated||memberships.length!==1||memberships[0]!.rolname!=='outfoot_api'||memberships[0]!.admin_option||memberships[0]!.inherit_option)state='PERMISSION_DENIED';
    else {
     const applied=await sql`select name,sha256 from outfoot_migrations.applied order by name`;
     if(config.expectedMigrations.some(e=>!applied.some(a=>a.name===e.name&&a.sha256===e.sha256)))state='SCHEMA_MISSING';
     else state=await sql.begin(async tx=>{
      await tx.unsafe('set local role outfoot_api');
      const names=['organizations','app_users','patients','consultations','consultation_concern_types','questionnaire_links','questionnaire_submissions','questionnaire_submission_requests','visit_records',
       'media_assets','media_assessments','footprint_slot_records','footprint_jobs','footprint_job_events','ai_jobs','ai_job_events','final_report_drafts','final_report_revisions','final_report_requests','consultation_delete_requests','audit_logs'];
      const tables=await tx`select name,to_regclass('public.'||name) as target from unnest(${names}::text[]) name`;
      if(tables.some(t=>t.target===null))return 'SCHEMA_MISSING' as const;
      // Read exactly allowed columns. SELECT 1 alone cannot establish the adapter's permissions.
      await tx`select id from public.patients limit 0`;
      await tx`select id from public.consultations limit 0`;
      await tx`select id from public.visit_records limit 0`;
      await tx`select submission_key from public.questionnaire_submission_requests limit 0`;
      await tx`select id from public.media_assets limit 0`;
      await tx`select id from public.ai_jobs limit 0`;
      await tx`select id from public.footprint_jobs limit 0`;
      await tx`select report from public.final_report_revisions limit 0`;
      if(config.expectedMigrations.some(m=>m.name==='0021_care_analysis_runs.sql')){
       await tx`select id,organization_id,consultation_id,actor_id,request_key,previous_run_id,input_hash,model,run_order,
        created_at,status,result,opinion,save_version,saved_at from public.care_analysis_runs limit 0`;
      }
      const [functions]=await tx`select has_function_privilege(current_user,'public.admin_records(uuid,uuid,text,jsonb,uuid,text)','EXECUTE')
       and has_function_privilege(current_user,'public.lock_final_identity(uuid,uuid)','EXECUTE') as allowed`;
      return functions!.allowed?'CONNECTED' as const:'PERMISSION_DENIED' as const;
     }) as DatabaseProbeState;
    }
   }
  } catch(e) {state=failureState(e);}
  return {state,checkedAt:new Date().toISOString()};
 }
 async function probe():Promise<DatabaseProbe> {
  if(closing)return {state:'UNAVAILABLE',checkedAt:new Date().toISOString()};
  // At most one probe is queued even when the pool is busy. A timeout never turns
  // the last successful observation into a fresh CONNECTED response.
  pending??=inspect().finally(()=>{pending=undefined;});
  let timer:ReturnType<typeof setTimeout>|undefined;
  try {return await Promise.race([pending,new Promise<DatabaseProbe>(resolve=>{timer=setTimeout(()=>resolve({state:'TIMEOUT',checkedAt:new Date().toISOString()}),3500);})]);}
  finally {if(timer)clearTimeout(timer);}
 }
 return {sql,probe,close:()=>closing??=sql.end({timeout:2}).then(()=>undefined)};
}
