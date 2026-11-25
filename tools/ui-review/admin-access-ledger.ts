/** Approval A only. Collect independent read-only facts; never repair a target. */
import {readFile,readdir} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import type postgres from 'postgres';
import {runAdminAccess} from './admin-access-run.ts';
import {privateRead} from './files.ts';
import {assertTargetConnection,classifyLedger,collectFact,selectAuditDefinition,assessAuditDefinition,auditFunctionContracts,hasIsolationGuard,classifyAuditObjects,journalPrivilegesMatch,decideLedger,type FileHash,type FactCheck,type LedgerClassification,type AuditFunction,type AuditObjects} from './admin-access-support.ts';
import {parseAuthConfig} from '../../packages/server-adapters/src/auth/config.ts';
import {openAuthPool} from '../../packages/server-adapters/src/auth/pool.ts';
import {splitSql,stripComments} from '../../db/postgres/tools/mapping.ts';

const hash=(s:string)=>createHash('sha256').update(s).digest('hex');
const booleanFact=(ok:boolean)=>({ok,classification:ok?'MATCH':'MISMATCH'});
await runAdminAccess('ledger',async(run,target,state)=>{
 // Safety prerequisites still stop before connecting to an untrusted target.
 const config=parseAuthConfig(JSON.parse(await run.step(async()=>(privateRead(join(target.dir,'auth.json'))))),'local');
 assertTargetConnection(config,state);
 const checks:FactCheck[]=[];run.details!.ledgerChecks=checks;
 const read=<T>(name:string,query:()=>Promise<T>,assess:(value:T)=>{ok:boolean;classification:string})=>collectFact(checks,name,query,assess);
 // Identity/attestation failure is a safety stop, not a migration mismatch.
 const owner=await run.step(async()=>(target.connect(state,'outfoot_bootstrap',true)));
 checks.push({name:'owner_connection',status:'PASS',classification:'MATCH'});
 run.cleanup.push({name:'ledger_owner_close',run:()=>owner.end({timeout:2})});
 async function ownerRead<T>(query:(sql:postgres.TransactionSql)=>Promise<T>):Promise<T>{
  // A failed SELECT aborts only this fact's read-only transaction.
  return await run.step(async()=>(owner.begin('read only',query))) as T;
 }
 const identity=await run.step(async()=>(read('database_identity',()=>ownerRead(async sql=>{
  const [identity]=await run.step(async()=>(sql`select token::text,system_id,current_database() as database from outfoot_control.target_identity`));
  const [system]=await run.step(async()=>(sql`select system_identifier::text as id from pg_control_system()`));
  return {matches:identity?.token===state.token&&identity.system_id===state.systemId&&system?.id===state.systemId&&identity.database==='outfoot_m02a',systemId:String(system?.id??'')};
 }),v=>booleanFact(v.matches))));
 run.details!.identity=identity;
 await run.step(async()=>(read('owner_read_only_rc',()=>ownerRead(async sql=>{
  const [value]=await run.step(async()=>(sql`select current_setting('transaction_isolation') as actual,current_setting('default_transaction_isolation') as default_value,current_setting('transaction_read_only') as readonly,current_setting('server_version') as version`));
  (run.postgresVersions??={}).owner=value.version;run.isolation.owner=value.actual;run.isolation.owner_default=value.default_value;return value;
 }),v=>booleanFact(v.readonly==='on'&&v.actual==='read committed'&&v.default_value==='read committed'))));

 const ledgers:Partial<Record<'migrations'|'role-migrations',LedgerClassification>>={};
 let applied:FileHash[]|undefined;
 for(const [directory,table] of [['migrations','outfoot_migrations.applied'],['role-migrations','outfoot_control.role_migrations']] as const){
  await run.step(async()=>(read(directory+'_ledger',async()=>{
   const path=join(target.root,'db/postgres',directory);
   const expected=await run.step(async()=>(Promise.all((await run.step(async()=>(readdir(path)))).filter(n=>n.endsWith('.sql')).sort().map(async name=>({name,sha256:hash(await run.step(async()=>(readFile(join(path,name),'utf8'))))})))));
   // Both identifiers come from the literal pair above, never caller input.
   const actual=await run.step(async()=>(ownerRead(async sql=>Array.from(await run.step(async()=>(sql.unsafe<FileHash[]>('select name,sha256 from '+table+' order by name')))))));
   if(directory==='migrations')applied=actual;
   const classification=classifyLedger(expected,actual);ledgers[directory]=classification;
   run.details![directory]={expected,actual,...classification};return classification;
  },v=>({ok:v.classification==='MATCH',classification:v.classification}))));
 }

 for(const name of Object.keys(auditFunctionContracts) as AuditFunction[]){
  const referenceFile=applied?selectAuditDefinition(name,applied):null;
  run.details![name]={referenceFile,definitionSha256:null,sourceStatementSha256:null};
  await run.step(async()=>(read(name+'_definition',async()=>{
   const signature='staff_auth_audit.'+name+auditFunctionContracts[name].signature;
   const actual=await run.step(async()=>(ownerRead(async sql=>{
    const [row]=await run.step(async()=>(sql`select p.prosrc as body,p.prosecdef as "securityDefiner",p.proconfig as config,l.lanname as language,p.provolatile as volatility,pg_get_function_result(p.oid) as result,pg_get_function_identity_arguments(p.oid) as arguments,pg_get_functiondef(p.oid) as definition from pg_proc p join pg_language l on l.oid=p.prolang where p.oid=to_regprocedure(${signature})`));
    return row??null;
   })));
   run.details![name]={referenceFile,definitionSha256:actual?hash(actual.definition):null,sourceStatementSha256:null};
   const source=referenceFile?await run.step(async()=>(readFile(join(target.root,'db/postgres/migrations',referenceFile),'utf8'))):undefined;
   const statement=source?splitSql(source).find(s=>new RegExp('^create (?:or replace )?function staff_auth_audit\\.'+name+'\\(').test(stripComments(s))):undefined;
   const shape=actual?{body:String(actual.body),securityDefiner:actual.securityDefiner===true,config:actual.config as string[],language:String(actual.language),volatility:String(actual.volatility),result:String(actual.result),arguments:String(actual.arguments)}:null;
   const comparison=applied?assessAuditDefinition(name,applied,statement,shape):{referenceFile:null,matches:false,classification:'LEDGER_UNAVAILABLE'};
   run.details![name]={...comparison,definitionSha256:actual?hash(actual.definition):null,sourceStatementSha256:statement?hash(statement):null};
   return comparison;
  },v=>({ok:v.matches,classification:v.classification}))));
 }

 await run.step(async()=>(read('audit_objects',()=>ownerRead(async sql=>{
  const [v]=await run.step(async()=>(sql`select
   to_regclass('staff_auth_audit.request_login_journal') is not null as journal,
   exists(select 1 from pg_class where oid=to_regclass('staff_auth_audit.request_login_journal') and relrowsecurity) as "journalRls",
   exists(select 1 from pg_trigger where tgrelid=to_regclass('staff_auth_audit.request_login_journal') and tgname='immutable' and not tgisinternal) as "journalImmutable",
   exists(select 1 from pg_trigger where tgrelid=to_regclass('staff_auth_audit.request_login_journal') and tgname='immutable' and not tgisinternal and tgenabled in ('O','A') and tgtype=27 and tgqual is null and tgfoid=to_regprocedure('staff_auth_audit.immutable()')) as "journalImmutableValid",
   to_regprocedure('staff_auth_audit.begin_request_login(uuid,uuid)') is not null as "begin",
   to_regprocedure('staff_auth_audit.finish_request_login(uuid,text)') is not null as finish,
   to_regprocedure('staff_auth_audit.request_login_result(uuid)') is not null as result,
   to_regprocedure('staff_auth_audit.request_login_gate()') is not null as "gateFunction",
   exists(select 1 from pg_trigger where tgrelid=to_regclass('staff_auth.session') and tgname='request_login_gate' and not tgisinternal) as "gateTrigger",
   exists(select 1 from pg_trigger where tgrelid=to_regclass('staff_auth.session') and tgname='request_login_gate' and not tgisinternal and tgenabled in ('O','A') and tgtype=7 and tgqual is null and tgfoid=to_regprocedure('staff_auth_audit.request_login_gate()')) as "gateTriggerValid",
   (select prosrc from pg_proc where oid=to_regprocedure('staff_auth_audit.request_login_gate()')) as body`));
  const objects:AuditObjects={journal:v.journal,journalRls:v.journalRls,journalImmutable:v.journalImmutable,journalImmutableValid:v.journalImmutableValid,begin:v.begin,finish:v.finish,result:v.result,gateFunction:v.gateFunction,gateTrigger:v.gateTrigger,gateTriggerValid:v.gateTriggerValid,isolationGuard:hasIsolationGuard(v.body??'')};
  const comparison=applied?classifyAuditObjects(applied,objects):undefined;
  run.details!.auditObjects={observed:objects,comparison:comparison??null};
  return {ok:!!comparison&&comparison.every(r=>r.classification==='MATCH'),classification:comparison?'OBJECT_LEDGER_MATCH':'LEDGER_UNAVAILABLE'};
 }),v=>({ok:v.ok,classification:v.ok?v.classification:v.classification==='LEDGER_UNAVAILABLE'?v.classification:'DRIFT'}))));

 await run.step(async()=>(read('database_role_defaults_rc',()=>ownerRead(async sql=>{
  // Read only this GUC; unrelated settings can contain credentials.
  const settings=await run.step(async()=>(sql`select coalesce(d.datname,'ALL') as database,coalesce(r.rolname,'ALL') as role,split_part(setting,'=',2) as isolation from pg_db_role_setting s left join pg_database d on d.oid=s.setdatabase left join pg_roles r on r.oid=s.setrole cross join lateral unnest(s.setconfig) setting where (s.setdatabase=0 or d.datname=current_database()) and (s.setrole=0 or r.rolname in ('outfoot_auth','outfoot_auth_connection','outfoot_auth_collector','outfoot_auth_collector_connection')) and split_part(setting,'=',1)='default_transaction_isolation' order by database,role`));
  run.details!.databaseRoleIsolation=Array.from(settings);return settings.every(s=>s.isolation==='read committed');
 }),booleanFact)));

 await run.step(async()=>(read('journal_no_direct_role_access',()=>ownerRead(async sql=>{
  // Effective table AND column privileges; never SELECT journal contents.
  const rows=await run.step(async()=>(sql`select r as role,to_regrole(r) is not null as "exists",
   coalesce(has_table_privilege(to_regrole(r),to_regclass('staff_auth_audit.request_login_journal'),'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER'),false) as "table",
   coalesce(has_any_column_privilege(to_regrole(r),to_regclass('staff_auth_audit.request_login_journal'),'SELECT,INSERT,UPDATE,REFERENCES'),false) as "column"
   from unnest(array['outfoot_auth','outfoot_api','outfoot_archive_importer','outfoot_auth_collector']) as r order by r`));
  const values=rows.map(v=>({role:String(v.role),exists:v.exists===true,table:v.table===true,column:v.column===true}));
  run.details!.journalRolePrivileges=values;return journalPrivilegesMatch(values);
 }),booleanFact)));

 let collectorPool:Awaited<ReturnType<typeof openAuthPool>>|undefined;
 for(const collector of [false,true]){
  const name=collector?'collector':'auth';
  const pool=await run.step(async()=>(read(name+'_connection',()=>openAuthPool(config,collector,true),()=>booleanFact(true))));
  if(pool){run.cleanup.push({name:'ledger_'+name+'_close',run:()=>pool.end()});if(collector)collectorPool=pool;}
  await run.step(async()=>(read(name+'_read_only_rc',async()=>{
   if(!pool)throw Error('ADMIN_ACCESS_POOL_UNAVAILABLE');
   const {rows}=await run.step(async()=>(pool.query("select current_setting('transaction_isolation') as actual,current_setting('default_transaction_isolation') as default_value,current_setting('transaction_read_only') as readonly,current_setting('server_version') as version")));
   (run.postgresVersions??={})[name]=rows[0]?.version;run.isolation[name]=rows[0]?.actual;run.isolation[name+'_default']=rows[0]?.default_value;
   return rows[0];
  },v=>booleanFact(v?.actual==='read committed'&&v?.default_value==='read committed'&&v?.readonly==='on'))));
 }
 await run.step(async()=>(read('collector_function_privileges',async()=>{
  if(!collectorPool)throw Error('ADMIN_ACCESS_POOL_UNAVAILABLE');
  const {rows}=await run.step(async()=>(collectorPool.query("select p.proname as name,pg_get_function_identity_arguments(p.oid) as arguments,has_function_privilege(current_user,p.oid,'EXECUTE') as allowed from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='staff_auth_audit' order by p.proname,p.oid")));
  const allowed=rows.filter(g=>g.allowed).map(g=>g.name+'('+g.arguments+')').sort();
  const expected=['password_mismatch(eid uuid, happened timestamp with time zone, subject uuid)',...(applied?.some(r=>r.name==='0012_request_login_audit.sql')?['begin_request_login(eid uuid, subject uuid)','finish_request_login(eid uuid, decision text)']:[])].sort();
  run.details!.collectorFunctions=rows;return applied!==undefined&&JSON.stringify(allowed)===JSON.stringify(expected);
 },booleanFact)));
 await run.step(async()=>(read('collector_no_direct_audit_table_access',async()=>{
  if(!collectorPool)throw Error('ADMIN_ACCESS_POOL_UNAVAILABLE');
  // OID overload safely handles the absence of the not-yet-recorded journal.
  const {rows}=await run.step(async()=>(collectorPool.query("select coalesce(has_table_privilege(current_user,to_regclass('staff_auth_audit.request_login_journal'),'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER'),false) as journal,has_table_privilege(current_user,to_regclass('staff_auth_audit.events'),'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') as events")));
  run.details!.collectorTables=rows[0];return rows[0]?.journal===false&&rows[0]?.events===false;
 },booleanFact)));
 const passed=(...names:string[])=>names.every(n=>checks.some(c=>c.name===n&&c.status==='PASS'));
 run.assessment=decideLedger(ledgers.migrations,ledgers['role-migrations'],{
  identity:passed('owner_connection','database_identity','auth_connection','collector_connection'),protectedTarget:true,
  isolation:passed('owner_read_only_rc','database_role_defaults_rc','auth_read_only_rc','collector_read_only_rc'),
  permissions:passed('collector_function_privileges','collector_no_direct_audit_table_access','journal_no_direct_role_access'),
  objects:passed('audit_objects'),functions:passed(...Object.keys(auditFunctionContracts).map(name=>name+'_definition')),
 });
 run.passed.push(...checks.filter(c=>c.status==='PASS').map(c=>c.name));
});
