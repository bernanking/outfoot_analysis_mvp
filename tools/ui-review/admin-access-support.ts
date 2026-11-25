/** No filesystem, target, credential or database access. Safe for unit tests. */
import {isAbsolute,relative,resolve,sep} from 'node:path';
/** Entry guards supplement, never replace, launching with env -u NODE_OPTIONS. */
export function assertNodeOptionsAbsent(env:Record<string,string|undefined>):void{
 if(Object.hasOwn(env,'NODE_OPTIONS'))throw Error('ADMIN_ACCESS_NODE_OPTIONS');
}
export type SessionSnapshot={id:string;expiresAt:string};
export function sameSessions(before:SessionSnapshot[],after:SessionSnapshot[]):boolean{
 const entries=(rows:SessionSnapshot[])=>rows.map(r=>[r.id,r.expiresAt]).sort((a,b)=>a[0]!.localeCompare(b[0]!));
 return new Set(before.map(r=>r.id)).size===before.length&&new Set(after.map(r=>r.id)).size===after.length&&JSON.stringify(entries(before))===JSON.stringify(entries(after));
}
export function assertAuthIdentity(config:{identityToken:string;systemId:string},state:{token:string;systemId:string}):void{
 if(!state.token||!state.systemId||config.identityToken!==state.token||config.systemId!==state.systemId)throw Error('ADMIN_ACCESS_IDENTITY');
}
export function assertTargetConnection(config:{identityToken:string;systemId:string;host:string;port:number;database:string},state:{token:string;systemId:string;ports:{pg:number}}):void{
 assertAuthIdentity(config,state);
 if(config.host!=='127.0.0.1'||config.port!==state.ports.pg||config.database!=='outfoot_m02a')throw Error('ADMIN_ACCESS_CONNECTION_TARGET');
}
type TargetIdentity={token:string;project:string;systemId:string;ports:{api:number;pg:number;s3:number}};
export function assertProtectedTarget(target:TargetIdentity,raw:unknown):void{
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('ADMIN_ACCESS_PROTECTED_MANIFEST');
 const p=raw as TargetIdentity;
 if(Object.keys(p).sort().join(',')!=='ports,project,systemId,token'||p.project!=='outfoot-ui23-5991dbcf'||typeof p.token!=='string'||! /^[0-9a-f-]{36}$/i.test(p.token)||typeof p.systemId!=='string'||! /^\d+$/.test(p.systemId)||!p.ports||Object.keys(p.ports).sort().join(',')!=='api,pg,s3'||p.ports.api!==62550||p.ports.pg!==62551||p.ports.s3!==62552)throw Error('ADMIN_ACCESS_PROTECTED_MANIFEST');
 if(target.token===p.token||target.project===p.project||target.systemId===p.systemId||Object.values(target.ports).some(port=>Object.values(p.ports).includes(port)))throw Error('ADMIN_ACCESS_PROTECTED_TARGET');
}
export type SqlFailure={sqlstate:string;category:string;identifier:string};
export function classifySqlFailure(error:unknown):SqlFailure{
 const e=error as {code?:unknown;message?:unknown;severity?:unknown}|null;
 // Distinguish driver error shapes from five-character Node errno codes.
 // This is diagnostic classification, not a trust/authentication boundary.
 const databaseError=error instanceof Error&&(error.constructor.name==='DatabaseError'||error.constructor.name==='PostgresError')&&typeof e?.severity==='string'&&e.severity.trim().length>0;
 const sqlstate=databaseError&&typeof e?.code==='string'&&/^[A-Z0-9]{5}$/.test(e.code)?e.code:'OTHER';
 const identifier=e?.message==='AUTH_ISOLATION_UNSUPPORTED'?'AUTH_ISOLATION_UNSUPPORTED':e?.message==='AUTH_REJECTED'?'AUTH_REJECTED':typeof e?.message==='string'&&/^(ADMIN_ACCESS|UI23|CHECK|SYNTHETIC)_[A-Z0-9_]+$/.test(e.message)?e.message:'UNCLASSIFIED';
 const category=sqlstate==='25000'&&identifier==='AUTH_ISOLATION_UNSUPPORTED'?'ISOLATION_GUARD':sqlstate==='42501'?'AUTH_OR_PRIVILEGE':sqlstate==='40001'?'SERIALIZATION':sqlstate==='55P03'?'LOCK_TIMEOUT':'OTHER';
 return {sqlstate,category,identifier};
}
export function assertInjected(count:number,pendingObserved:boolean):void{
 if(count!==1||!pendingObserved)throw Error('ADMIN_ACCESS_INJECTION_NOT_OBSERVED');
}
export type CleanupStep={name:string;run:()=>Promise<unknown>};
export async function cleanupAll(steps:CleanupStep[]):Promise<{name:string;ok:boolean}[]>{
 const result=[];for(const step of steps){try{await step.run();result.push({name:step.name,ok:true});}catch{result.push({name:step.name,ok:false});}}return result;
}
export type ExecutionStage='ENVIRONMENT'|'LOCK'|'METADATA'|'LOAD_STATE'|'PROTECTED_TARGET'|'RESOURCE_BEFORE'|'PREFLIGHT'|'ATTEST'|'WORK'|'CLEANUP'|'RESOURCE_AFTER'|'EVIDENCE'|'UNLOCK';
export type EvidenceStart={head:string;dirty:boolean;statusSha256:string;hashes:Record<string,string>;command:string[];startedAt:string;nodeVersion:string;executorRole:'DEVELOPMENT_OPERATIONS'};
export type EvidenceData={passed:string[];isolation:Record<string,string>;protectedManifestSha256?:string;postgresVersions?:Record<string,string>;details?:Record<string,unknown>;assessment?:LedgerDecision;stage?:ExecutionStage;failureStage?:ExecutionStage;stages?:readonly ExecutionStage[]};
export function finishEvidence(start:EvidenceStart,data:EvidenceData,cleanup:{name:string;ok:boolean}[],failure:SqlFailure|undefined,endedAt:string){
 const failedCleanup=cleanup.filter(r=>!r.ok);
 const stopReasons=[...(data.assessment?.reasons??[]),...(failure?['FAILURE_'+failure.identifier]:[]),...failedCleanup.map(r=>'CLEANUP_'+r.name)];
 const decision=failure||failedCleanup.length?'STOP':data.assessment?.decision;
 return {schema:'OUTFOOT_ADMIN_ACCESS_EVIDENCE_V1',head:start.head,dirty:start.dirty,statusSha256:start.statusSha256,hashes:start.hashes,command:start.command,startedAt:start.startedAt,endedAt,nodeVersion:start.nodeVersion,executorRole:start.executorRole,protectedManifestSha256:data.protectedManifestSha256??null,postgresVersions:data.postgresVersions??{},exitCode:failure||failedCleanup.length||decision&&decision!=='READY'?1:0,checks:data.passed.length,passed:data.passed,isolation:data.isolation,details:data.details??{},cleanup,failure:failure??null,stage:data.stage,failureStage:data.failureStage??(failedCleanup.length?'CLEANUP':undefined),stages:data.stages,...(decision?{decision,...(data.assessment?{missing:data.assessment.missing}:{}),stopReasons}:{} )};
}
/** Never record process.execPath, raw argv, arbitrary option values or absolute paths. */
export function safeEvidenceCommand(root:string,script:string,execArgv:readonly string[]):string[]{
 const path=relative(resolve(root),resolve(root,script));
 if(!path||isAbsolute(path)||path==='..'||path.startsWith('..'+sep))throw Error('ADMIN_ACCESS_SCRIPT_OUTSIDE_REPOSITORY');
 if(execArgv.some(arg=>!['--experimental-transform-types','--no-warnings'].includes(arg)))throw Error('ADMIN_ACCESS_EXEC_OPTIONS');
 return ['node',...execArgv,path.split(sep).join('/')];
}
export function summarizeEvidence(report:ReturnType<typeof finishEvidence>&{evidenceFile:string}){
 return {...(report.decision?{decision:report.decision}:{}),exitCode:report.exitCode,evidenceFile:report.evidenceFile,protectedManifestSha256:report.protectedManifestSha256,failure:report.failure?.identifier??null,failureStage:report.failureStage??null};
}
export function compareLedger(expected:{name:string;sha256:string}[],actual:{name:string;sha256:string}[]):boolean{
 return expected.length===actual.length&&expected.every((e,i)=>e.name===actual[i]?.name&&e.sha256===actual[i]?.sha256);
}
export type FunctionShape={body:string;securityDefiner:boolean;config:string[];language:string;volatility:string;result:string;arguments:string};
export function compareFunction(source:string,actual:FunctionShape,result:string,args:string,language='plpgsql',volatility='v'):boolean{
 const body=source.match(/\bas \$\$([\s\S]*?)\$\$/i)?.[1];
 return body!==undefined&&body.trim()===actual.body.trim()&&actual.securityDefiner&&actual.language===language&&actual.volatility===volatility&&actual.result===result&&actual.arguments===args&&JSON.stringify(actual.config)===JSON.stringify(['search_path=pg_catalog']);
}

export type FileHash={name:string;sha256:string};
export type LedgerClassification={classification:'MATCH'|'MISSING_TAIL'|'DRIFT';missing:string[];reasons:string[]};
export function classifyLedger(expected:readonly FileHash[],actual:readonly FileHash[]):LedgerClassification{
 const reasons:string[]=[];
 if(actual.length>expected.length)reasons.push('UNKNOWN_OR_EXTRA');
 for(let i=0;i<actual.length;i++){
  if(actual[i]!.name!==expected[i]?.name)reasons.push('ORDER_OR_NAME');
  else if(actual[i]!.sha256!==expected[i]?.sha256)reasons.push('HASH_MISMATCH');
 }
 if(reasons.length)return {classification:'DRIFT',missing:[],reasons:[...new Set(reasons)]};
 const missing=expected.slice(actual.length).map(r=>r.name);
 return {classification:missing.length?'MISSING_TAIL':'MATCH',missing,reasons:[]};
}
const auditFiles={journal:'0012_request_login_audit.sql',gate:'0013_request_login_insert_fence.sql',guard:'0014_request_login_read_committed.sql'};
export const auditFunctionContracts={
 request_login_gate:{files:[auditFiles.gate,auditFiles.guard],signature:'()',result:'trigger',args:'',language:'plpgsql',volatility:'v'},
 begin_request_login:{files:[auditFiles.journal],signature:'(uuid,uuid)',result:'void',args:'eid uuid, subject uuid',language:'plpgsql',volatility:'v'},
 finish_request_login:{files:[auditFiles.journal],signature:'(uuid,text)',result:'void',args:'eid uuid, decision text',language:'plpgsql',volatility:'v'},
 request_login_result:{files:[auditFiles.journal],signature:'(uuid)',result:'text',args:'eid uuid',language:'sql',volatility:'s'},
 last_login:{files:['0003_node_auth.sql',auditFiles.journal],signature:'(uuid)',result:'timestamp with time zone',args:'actor uuid',language:'plpgsql',volatility:'v'},
 admin_records:{files:['0007_admin_auth_records.sql',auditFiles.journal],signature:'(uuid,uuid,text,jsonb)',result:'jsonb',args:'actor uuid, org uuid, operation text, f jsonb',language:'plpgsql',volatility:'v'},
 admin_rows:{files:['0007_admin_auth_records.sql','0008_auth_archive.sql',auditFiles.journal],signature:'(uuid)',result:'TABLE(id uuid, at timestamp with time zone, item jsonb)',args:'org uuid',language:'sql',volatility:'s'},
};
export type AuditFunction=keyof typeof auditFunctionContracts;
export function selectAuditDefinition(name:AuditFunction,applied:readonly FileHash[]):string|null{
 const candidates=auditFunctionContracts[name].files;
 return candidates.filter(file=>applied.some(r=>r.name===file)).at(-1)??null;
}
export function assessAuditDefinition(name:AuditFunction,applied:readonly FileHash[],source:string|undefined,actual:Parameters<typeof compareFunction>[1]|null){
 const referenceFile=selectAuditDefinition(name,applied);
 if(!referenceFile)return {referenceFile,matches:actual===null,classification:actual?'UNRECORDED':'ABSENT'};
 const c=auditFunctionContracts[name];
 const matches=!!source&&!!actual&&compareFunction(source,actual,c.result,c.args,c.language,c.volatility);
 return {referenceFile,matches,classification:matches?'MATCH':actual?'DEFINITION_MISMATCH':'MISSING_OBJECT'};
}
export function hasIsolationGuard(body:string):boolean{
 const sql=body.replace(/--[^\n]*/g,'').replace(/\/\*[\s\S]*?\*\//g,'');
 return /current_setting\s*\(\s*'transaction_isolation'\s*\)/i.test(sql)&&/'read committed'/i.test(sql)&&/raise exception\s+'AUTH_ISOLATION_UNSUPPORTED'\s+using\s+errcode\s*=\s*'25000'/i.test(sql);
}
export type AuditObjects={journal:boolean;journalRls:boolean;journalImmutable:boolean;journalImmutableValid:boolean;begin:boolean;finish:boolean;result:boolean;gateFunction:boolean;gateTrigger:boolean;gateTriggerValid:boolean;isolationGuard:boolean};
export function classifyAuditObjects(applied:readonly FileHash[],objects:AuditObjects){
 return ([
  [auditFiles.journal,['journal','journalRls','journalImmutable','journalImmutableValid','begin','finish','result']],
  [auditFiles.gate,['gateFunction','gateTrigger','gateTriggerValid']],
  [auditFiles.guard,['isolationGuard']],
 ] as [string,(keyof AuditObjects)[]][]).map(([migration,keys])=>{
  const recorded=applied.some(r=>r.name===migration);
  const mismatch=keys.filter(k=>objects[k]!==recorded);
  return {migration,recorded,classification:mismatch.length?'DRIFT' as const:'MATCH' as const,reasons:mismatch.map(k=>(recorded?'MISSING_OR_INVALID_':'UNRECORDED_')+k)};
 });
}
export type JournalPrivilege={role:string;exists:boolean;table:boolean;column:boolean};
export function journalPrivilegesMatch(rows:readonly JournalPrivilege[]):boolean{
 const expected=['outfoot_auth','outfoot_api','outfoot_archive_importer','outfoot_auth_collector'];
 return rows.length===expected.length&&expected.every(role=>rows.filter(r=>r.role===role).length===1&&rows.some(r=>r.role===role&&r.exists===true&&r.table===false&&r.column===false));
}
export type LedgerFacts=Record<'identity'|'protectedTarget'|'isolation'|'permissions'|'objects'|'functions',boolean>;
export type LedgerDecision={decision:'READY'|'MISSING_ONLY'|'STOP';missing:{migrations:string[];roleMigrations:string[]};reasons:string[]};
export function decideLedger(business:LedgerClassification|undefined,roles:LedgerClassification|undefined,facts:LedgerFacts):LedgerDecision{
 const reasons:string[]=[];
 for(const [name,value] of [['MIGRATIONS',business],['ROLE_MIGRATIONS',roles]] as const){
  if(!value)reasons.push(name+'_UNAVAILABLE');else if(value.classification==='DRIFT')reasons.push(name+'_DRIFT');
 }
 for(const name of ['identity','protectedTarget','isolation','permissions','objects','functions'] as const)if(facts[name]!==true)reasons.push(name+'_NOT_CONFIRMED');
 const missing={migrations:business?.missing??[],roleMigrations:roles?.missing??[]};
 return {decision:reasons.length?'STOP':missing.migrations.length||missing.roleMigrations.length?'MISSING_ONLY':'READY',missing,reasons};
}
export type FactCheck={name:string;status:'PASS'|'FAIL'|'ERROR';classification:string;failure?:SqlFailure};
/** Each caller-owned read is isolated; a failed fact never skips the next read. */
export async function collectFact<T>(checks:FactCheck[],name:string,read:()=>Promise<T>,assess:(value:T)=>{ok:boolean;classification:string}):Promise<T|undefined>{
 try{const value=await read(),result=assess(value);checks.push({name,status:result.ok?'PASS':'FAIL',classification:result.classification});return value;}
 catch(error){checks.push({name,status:'ERROR',classification:'QUERY_ERROR',failure:classifySqlFailure(error)});return undefined;}
}
export function classifyInsertion(outcome:{inserted:true}|{inserted:false;error:unknown}){
 const failure=outcome.inserted?null:classifySqlFailure(outcome.error);
 return {inserted:outcome.inserted,denied:failure?.category==='ISOLATION_GUARD',failure};
}
/** Critical called implementations, their export boundaries and all versioned SQL. */
export function evidenceSourcePaths(migrations:readonly string[],roles:readonly string[]):string[]{
 return [...new Set([
  'package-lock.json','packages/server-adapters/package.json','packages/api-core/package.json','packages/contracts/package.json',
  'packages/server-adapters/src/auth/runtime.ts','packages/server-adapters/src/auth/pool.ts','packages/server-adapters/src/auth/config.ts',
  'packages/server-adapters/src/index.ts','packages/server-adapters/src/postgres/pool.ts','packages/server-adapters/src/postgres/stores.ts',
  'supabase/functions/api/database.ts','packages/api-core/src/index.ts','packages/api-core/src/modules/auth/staffAuthenticator.ts','packages/api-core/src/modules/auth/accessToken.ts',
  'packages/contracts/src/index.ts','packages/contracts/src/nodeAuth.ts',
  'apps/api/src/composition.ts','apps/api/src/ingress.ts','apps/api/src/index.ts','apps/worker/src/composition.ts','apps/worker/src/index.ts','packages/server-adapters/src/runtime-private/runtime.ts','packages/server-adapters/src/runtime-private/input.ts','packages/server-adapters/src/startup.ts','packages/server-adapters/src/postgres/required-migrations.ts','scripts/check-required-migrations.ts','apps/api/vite.config.ts','apps/worker/vite.config.ts',
  'apps/api/src/readiness-composition.test.ts','apps/api/src/ingress-composition.test.ts','packages/server-adapters/src/startup.test.ts','apps/api/src/auth.ts','apps/api/src/admin-network.ts','apps/api/src/admin-request-access.ts','db/postgres/tools/mapping.ts',
  ...['cli.ts','safety.test.ts','second-org.ts','second-org.test.ts','synthetic-administrator.ts','admin-access-cli.ts','admin-access-recovery.ts','admin-access-generation.ts','recovery.ts','recovery-target.ts','recovery-policy.ts','workspace.ts','approval.ts','bootstrap.ts','admin-access-check.ts','admin-access-races.ts','admin-access-isolation.ts','admin-access-ledger.ts','admin-access-run.ts','admin-access-lifecycle.ts','admin-access-resources.ts','admin-access-support.ts','admin-access-preflight.ts','admin-access-protected.ts','admin-access-protected-manifest.ts','target.ts','target-scope.ts','files.ts','safety.ts','commands.ts','errors.ts','postgres-readiness.ts'].map(p=>'tools/ui-review/'+p),
  ...migrations.map(p=>'db/postgres/migrations/'+p),...roles.map(p=>'db/postgres/role-migrations/'+p),
 ])].sort();
}
/** JSON.stringify defaults: no whitespace/newline; sort keys by UTF-16 code units, not locale. */
export function sourceHashesJson(hashes:Record<string,string>):string{
 return JSON.stringify(Object.entries(hashes).sort(([a],[b])=>a<b?-1:a>b?1:0));
}
export function sameSourceEvidence(before:Pick<EvidenceStart,'head'|'statusSha256'|'hashes'|'nodeVersion'>,after:Pick<EvidenceStart,'head'|'statusSha256'|'hashes'|'nodeVersion'>):boolean{
 return before.head===after.head&&before.statusSha256===after.statusSha256&&before.nodeVersion===after.nodeVersion&&sourceHashesJson(before.hashes)===sourceHashesJson(after.hashes);
}
