import postgres from 'postgres';
import {parseDatabaseConfig,type DatabaseConfig} from './pool.ts';
export {createPostgresFootprintWorkerStore} from '../../../../supabase/functions/api/footprintDatabase.ts';
export {createPostgresAiWorkerStore} from '../../../../supabase/functions/api/aiDatabase.ts';
export type WorkerDatabaseConfig=Omit<DatabaseConfig,'username'>&{username:'outfoot_worker_connection'};
export function parseWorkerDatabaseConfig(value:unknown,appEnv:string):WorkerDatabaseConfig{
 if(!value||typeof value!=='object'||Array.isArray(value)||(value as {username?:unknown}).username!=='outfoot_worker_connection')throw Error('WORKER_CONFIG_INVALID');
 try{return {...parseDatabaseConfig({...value,username:'outfoot_api_connection'},appEnv),username:'outfoot_worker_connection'};}
 catch{throw Error('WORKER_CONFIG_INVALID');}
}
export function createWorkerDatabase(c:WorkerDatabaseConfig){
 const sql=postgres({host:c.host,port:c.port,database:c.database,username:c.username,password:c.password,
  ssl:c.tls==='verify-full'?{rejectUnauthorized:true,...(c.ca?{ca:c.ca}:{})}:false,max:2,prepare:false,connect_timeout:3,idle_timeout:20,onnotice:()=>undefined,
  connection:{application_name:'outfoot-node-worker',statement_timeout:5000,lock_timeout:1000,idle_in_transaction_session_timeout:5000}});
 let closing:Promise<void>|undefined;
 async function probe(){
  try{
   const [i]=await sql`select token::text,system_id,current_database() as database,current_setting('server_version_num')::int as version,session_user as login from outfoot_control.target_identity`;
   if(!i||i.token!==c.identityToken||i.system_id!==c.systemId||i.database!==c.database||i.login!==c.username||Math.floor(i.version/10000)!==17)return false;
   const [r]=await sql`select rolsuper or rolbypassrls or rolcreatedb or rolcreaterole or rolreplication or rolinherit as elevated from pg_roles where rolname=session_user`;
   const memberships=await sql`select p.rolname,m.admin_option,m.inherit_option from pg_auth_members m join pg_roles p on p.oid=m.roleid join pg_roles u on u.oid=m.member where u.rolname=session_user`;
   if(!r||r.elevated||memberships.length!==1||memberships[0]!.rolname!=='outfoot_worker'||memberships[0]!.admin_option||memberships[0]!.inherit_option)return false;
   const [worker]=await sql`select rolsuper or rolbypassrls or rolcreatedb or rolcreaterole or rolreplication or rolcanlogin as elevated from pg_roles where rolname='outfoot_worker'`;
   const inherited=await sql`select 1 from pg_auth_members where member=(select oid from pg_roles where rolname='outfoot_worker')`;
   if(!worker||worker.elevated||inherited.length)return false;
   const applied=await sql`select name,sha256 from outfoot_migrations.applied`;
   if(c.expectedMigrations.some(e=>!applied.some(a=>a.name===e.name&&a.sha256===e.sha256)))return false;
   return await sql.begin(async tx=>{
    await tx`set local role outfoot_worker`;
    const signatures=['claim_footprint_job()','claim_ai_job()','dispatch_footprint_job(uuid,uuid)','dispatch_ai_job(uuid,uuid)',
     'finish_footprint_job(uuid,uuid,jsonb,text)','finish_ai_job(uuid,uuid,jsonb,text,text,jsonb)',
     'retry_footprint_before_dispatch(uuid,uuid)','retry_ai_before_dispatch(uuid,uuid)'];
    const rows=await tx`select has_function_privilege(current_user,'public.'||s,'EXECUTE') as ok from unnest(${signatures}::text[]) s`;
    return rows.every(v=>v.ok);
   });
  }catch{return false;}
 }
 return {sql,probe,close:()=>closing??=sql.end({timeout:2}).then(()=>undefined)};
}
