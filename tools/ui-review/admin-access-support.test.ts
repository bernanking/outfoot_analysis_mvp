import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseError} from 'pg';
import postgres from 'postgres';
import {readFile} from 'node:fs/promises';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {splitSql,stripComments} from '../../db/postgres/tools/mapping.ts';
import * as revised from './admin-access-support.ts';
import {sameSessions,assertAuthIdentity,assertTargetConnection,assertProtectedTarget,classifySqlFailure,assertInjected,cleanupAll,finishEvidence,compareLedger,compareFunction} from './admin-access-support.ts';
const token='00000000-0000-4000-8000-000000000001';
const pgError=(code:string,message='secret SQL')=>Object.assign(new DatabaseError(message,0,'error'),{code,severity:'ERROR'});
test('NODE_OPTIONS presence is rejected without exposing empty or preload values',()=>{
 const guard=(revised as unknown as {assertNodeOptionsAbsent?:(env:Record<string,string|undefined>)=>void}).assertNodeOptionsAbsent;
 assert.equal(typeof guard,'function');
 assert.doesNotThrow(()=>guard!({}));
 for(const value of ['', '--require=/private/secret.cjs', '--import=data:text/javascript,secret']){
  assert.throws(()=>guard!({NODE_OPTIONS:value}),error=>{
   assert.equal((error as Error).message,'ADMIN_ACCESS_NODE_OPTIONS');
   assert.equal(JSON.stringify(classifySqlFailure(error)).includes('secret'),false);return true;
  });
 }
});
test('localized pg severity still classifies real isolation guards and other SQLSTATEs',()=>{
 for(const severity of ['오류','FEHLER','ERREUR','ERROR']){
  const error=Object.assign(pgError('25000','AUTH_ISOLATION_UNSUPPORTED'),{severity});
  assert.equal(classifySqlFailure(error).category,'ISOLATION_GUARD');
  assert.equal(revised.classifyInsertion({inserted:false,error}).denied,true);
 }
 for(const severity of ['', '   '])assert.equal(classifySqlFailure(Object.assign(pgError('42501'),{severity})).sqlstate,'OTHER');
 for(const code of ['ELOOP','EPERM'])assert.equal(classifySqlFailure(Object.assign(Error('private value'),{code,severity:'오류'})).sqlstate,'OTHER');
});
test('session preservation compares IDs and expiry, not counts or order',()=>{
 const before=[{id:'a',expiresAt:'2030-01-01'},{id:'b',expiresAt:'2030-02-01'}];
 assert.equal(sameSessions(before,[before[1]!,before[0]!]),true);
 assert.equal(sameSessions(before,[before[0]!,{id:'c',expiresAt:'2030-02-01'}]),false);
 assert.equal(sameSessions(before,[before[0]!,{id:'b',expiresAt:'2031-02-01'}]),false);
});
test('auth identity requires both full token and system ID',()=>{
 assert.doesNotThrow(()=>assertAuthIdentity({identityToken:token,systemId:'10'},{token,systemId:'10'}));
 for(const value of [{identityToken:token,systemId:'11'},{identityToken:token+'x',systemId:'10'}])assert.throws(()=>assertAuthIdentity(value,{token,systemId:'10'}));
});
test('connection config cannot target a protected or different port even with the correct claimed identity',()=>{
 const state={token,systemId:'10',ports:{pg:63001}};
 const config={identityToken:token,systemId:'10',host:'127.0.0.1',port:63001,database:'outfoot_m02a'};
 assert.doesNotThrow(()=>assertTargetConnection(config,state));
 for(const patch of [{port:62551},{host:'remote.test'},{database:'other'},{identityToken:token+'x'}])assert.throws(()=>assertTargetConnection({...config,...patch},state));
});
test('protected target rejects either exact identity, never uses a shared prefix',()=>{
 const protectedTarget={token,project:'outfoot-ui23-5991dbcf',systemId:'10',ports:{api:62550,pg:62551,s3:62552}};
 const fresh={token:'00000000-0000-4000-8000-000000000002',project:'outfoot-ui23-new12345',systemId:'11',ports:{api:63001,pg:63002,s3:63003}};
 assert.doesNotThrow(()=>assertProtectedTarget(fresh,protectedTarget));
 for(const patch of [{token},{project:protectedTarget.project},{systemId:'10'},{ports:{...fresh.ports,pg:62551}}])assert.throws(()=>assertProtectedTarget({...fresh,...patch},protectedTarget));
 assert.throws(()=>assertProtectedTarget(fresh,{...protectedTarget,project:'outfoot-ui23-madeup'}));
});
test('SQLSTATE and bounded identifier distinguish isolation guard, auth, locking and other errors',()=>{
 assert.deepEqual(classifySqlFailure(pgError('25000','AUTH_ISOLATION_UNSUPPORTED')),{sqlstate:'25000',category:'ISOLATION_GUARD',identifier:'AUTH_ISOLATION_UNSUPPORTED'});
 for(const code of ['42501','40001','55P03'])assert.equal(classifySqlFailure(pgError(code)).sqlstate,code);
 assert.equal(classifySqlFailure({code:'secret',message:'password'}).sqlstate,'OTHER');
 assert.ok(!JSON.stringify(classifySqlFailure(Error('secret SQL'))).includes('secret'));
});
test('injection requires exactly one call and observed pending state',()=>{
 assert.doesNotThrow(()=>assertInjected(1,true));
 for(const n of [0,2])assert.throws(()=>assertInjected(n,true));assert.throws(()=>assertInjected(1,false));
});
test('cleanup failure does not skip later cleanup and fails final evidence',async()=>{
 const called:string[]=[];
 const cleanup=await cleanupAll([{name:'first',run:async()=>{called.push('first');throw Error('secret');}},{name:'second',run:async()=>{called.push('second');}}]);
 assert.deepEqual(called,['first','second']);assert.deepEqual(cleanup,[{name:'first',ok:false},{name:'second',ok:true}]);
 const report=finishEvidence({head:'abc',dirty:true,statusSha256:'status',hashes:{source:'123'},command:['node','tool.ts'],startedAt:'start',nodeVersion:'v24.22.0',executorRole:'DEVELOPMENT_OPERATIONS' as const}, {passed:['case'],isolation:{auth:'read committed'}},cleanup,undefined,'end');
 assert.equal(report.exitCode,1);assert.equal(report.endedAt,'end');assert.deepEqual(report.cleanup,cleanup);
 assert.equal(finishEvidence({head:'abc',dirty:false,statusSha256:'status',hashes:{},command:[],startedAt:'start',nodeVersion:'v24.22.0',executorRole:'DEVELOPMENT_OPERATIONS' as const},{passed:[],isolation:{}},[],{sqlstate:'OTHER',category:'OTHER',identifier:'UNCLASSIFIED'},'end').exitCode,1);
});
test('ledger comparison rejects omissions, extras, order and modified applied hashes',()=>{
 const expected=[{name:'0012.sql',sha256:'a'},{name:'0013.sql',sha256:'b'}];
 assert.equal(compareLedger(expected,expected),true);
 for(const rows of [expected.slice(1),[...expected,{name:'0014.sql',sha256:'c'}],[...expected].reverse(),[{...expected[0]!,sha256:'x'},expected[1]!]])assert.equal(compareLedger(expected,rows),false);
});
test('function matching requires body and security attributes, not only its name',()=>{
 const source="create function x() returns trigger language plpgsql security definer set search_path=pg_catalog as $$\nbegin return new; end\n$$;";
 const actual={body:'\nbegin return new; end\n',securityDefiner:true,config:['search_path=pg_catalog'],language:'plpgsql',volatility:'v',result:'trigger',arguments:''};
 assert.equal(compareFunction(source,actual,'trigger',''),true);
 for(const patch of [{body:'begin return null; end'},{securityDefiner:false},{config:['search_path=public']},{result:'void'}])assert.equal(compareFunction(source,{...actual,...patch},'trigger',''),false);
});

const migration12={name:'0012_request_login_audit.sql',sha256:'a'.repeat(64)};
const migration13={name:'0013_request_login_insert_fence.sql',sha256:'b'.repeat(64)};
const migration14={name:'0014_request_login_read_committed.sql',sha256:'c'.repeat(64)};
const history=[migration12,migration13,migration14];
const facts={identity:true,protectedTarget:true,isolation:true,permissions:true,objects:true,functions:true};
const match={classification:'MATCH' as const,missing:[],reasons:[]};
const oldObjects={journal:true,journalRls:true,journalImmutable:true,journalImmutableValid:true,begin:true,finish:true,result:true,gateFunction:true,gateTrigger:true,gateTriggerValid:true,isolationGuard:false};
test('0014-only absence is a missing tail, not drift or ready',()=>{
 const business=revised.classifyLedger?.(history,[migration12,migration13]);
 assert.deepEqual(business,{classification:'MISSING_TAIL',missing:[migration14.name],reasons:[]});
 assert.deepEqual(revised.decideLedger?.(business!,match,facts),{decision:'MISSING_ONLY',missing:{migrations:[migration14.name],roleMigrations:[]},reasons:[]});
});
test('changed 0013 hash is drift, never a migration to apply',()=>{
 const result=revised.classifyLedger?.(history,[migration12,{...migration13,sha256:'d'.repeat(64)}]);
 assert.equal(result?.classification,'DRIFT');assert.deepEqual(result?.missing,[]);
});
test('extra, reordered and internally missing ledger entries are drift',()=>{
 for(const actual of [[...history,{name:'0015_unknown.sql',sha256:'e'.repeat(64)}],[migration13,migration12],[migration12,migration14]]){
  assert.equal(revised.classifyLedger?.(history,actual)?.classification,'DRIFT');
 }
});
test('role ledger drift alone stops an otherwise matching target',()=>{
 assert.equal(revised.decideLedger?.(match,{classification:'DRIFT',missing:[],reasons:['ORDER_OR_NAME']},facts)?.decision,'STOP');
});
test('fully matching facts are ready, but a missing fact cannot be assumed true',()=>{
 assert.equal(revised.decideLedger?.(match,match,facts)?.decision,'READY');
 assert.equal(revised.decideLedger?.(match,match,{...facts,isolation:false})?.decision,'STOP');
 assert.equal(revised.decideLedger?.(match,match,{} as typeof facts)?.decision,'STOP');
});
test('definition selection follows applied 0013 instead of unapplied 0014',()=>{
 assert.equal(revised.selectAuditDefinition?.('request_login_gate',[migration12,migration13]),migration13.name);
 assert.equal(revised.selectAuditDefinition?.('request_login_gate',history),migration14.name);
 assert.equal(revised.selectAuditDefinition?.('finish_request_login',history),migration12.name);
 assert.equal(revised.selectAuditDefinition?.('request_login_gate',[migration12]),null);
 // A hash drift still selects the recorded definition for comparison, without trusting the ledger.
 assert.equal(revised.selectAuditDefinition?.('request_login_gate',[migration12,{...migration13,sha256:'d'.repeat(64)}]),migration13.name);
});
test('function comparison accepts recorded 0013 but detects unrecorded or altered definitions',()=>{
 const body='begin return new; end';
 const source='create function staff_auth_audit.request_login_gate() returns trigger language plpgsql security definer set search_path=pg_catalog as $$'+body+'$$;';
 const actual={body,securityDefiner:true,config:['search_path=pg_catalog'],language:'plpgsql',volatility:'v',result:'trigger',arguments:''};
 assert.deepEqual(revised.assessAuditDefinition?.('request_login_gate',[migration12,migration13],source,actual),{referenceFile:migration13.name,matches:true,classification:'MATCH'});
 assert.equal(revised.assessAuditDefinition?.('request_login_gate',[migration12],undefined,actual)?.classification,'UNRECORDED');
 assert.equal(revised.assessAuditDefinition?.('request_login_gate',[migration12,migration13],source,{...actual,body:'begin return null; end'})?.matches,false);
 assert.equal(revised.assessAuditDefinition?.('request_login_gate',[migration12],undefined,null)?.classification,'ABSENT');
});
test('guard presence ignores comments and requires the isolation check and rejection',()=>{
 const guard="if current_setting('transaction_isolation') <> 'read committed' then raise exception 'AUTH_ISOLATION_UNSUPPORTED' using errcode='25000'; end if;";
 assert.equal(revised.hasIsolationGuard?.(guard),true);
 assert.equal(revised.hasIsolationGuard?.('-- '+guard+'\nbegin return new; end'),false);
 assert.equal(revised.hasIsolationGuard?.('/* '+guard+' */ begin return new; end'),false);
 assert.equal(revised.hasIsolationGuard?.('begin return new; end'),false);
});
test('0014 absence agrees with the intact 0012/0013 objects',()=>{
 const result=revised.classifyAuditObjects?.([migration12,migration13],oldObjects);
 assert.deepEqual(result?.map(r=>[r.migration,r.classification]),[[migration12.name,'MATCH'],[migration13.name,'MATCH'],[migration14.name,'MATCH']]);
});
test('unrecorded trigger or guard is drift instead of a missing-only migration',()=>{
 assert.equal(revised.classifyAuditObjects?.([migration12],oldObjects)?.[1]?.classification,'DRIFT');
 assert.equal(revised.classifyAuditObjects?.([migration12,migration13],{...oldObjects,isolationGuard:true})?.[2]?.classification,'DRIFT');
});
test('recorded migration with missing objects or disabled RLS/fence is drift',()=>{
 for(const patch of [{journal:false},{journalRls:false},{begin:false},{finish:false},{result:false},{gateFunction:false},{gateTrigger:false},{gateTriggerValid:false},{isolationGuard:false}]){
  assert.ok(revised.classifyAuditObjects?.(history,{...oldObjects,isolationGuard:true,...patch})?.some(r=>r.classification==='DRIFT'));
 }
});
test('fact collection continues after drift and a failed query, preserving each result',async()=>{
 const checks:revised.FactCheck[]=[];
 await revised.collectFact?.(checks,'business_ledger',async()=>1,()=>({ok:false,classification:'DRIFT'}));
 await revised.collectFact?.(checks,'function',async()=>{throw Error('CHECK_QUERY_FAILED');},()=>({ok:true,classification:'MATCH'}));
 const value=await revised.collectFact?.(checks,'collector',async()=>42,()=>({ok:true,classification:'MATCH'}));
 assert.equal(value,42);assert.deepEqual(checks.map(r=>[r.name,r.status,r.classification]),[['business_ledger','FAIL','DRIFT'],['function','ERROR','QUERY_ERROR'],['collector','PASS','MATCH']]);
 assert.equal(checks[1]?.failure?.identifier,'CHECK_QUERY_FAILED');
});
test('internal code identifiers are retained only in the permitted exact format',()=>{
 for(const message of ['ADMIN_ACCESS_IDENTITY','UI23_FILE_DRIFT','CHECK_QUERY_FAILED','SYNTHETIC_FINAL_LOOKUP_FAILED'])assert.equal(classifySqlFailure(Error(message)).identifier,message);
 for(const message of ['CHECK_QUERY_FAILED password=secret','CHECK_lower','SQL_SELECT','ADMIN_ACCESS_','postgres://secret','select secret'])assert.equal(classifySqlFailure(Error(message)).identifier,'UNCLASSIFIED');
});
test('insert success, guard rejection and non-SQL failure have distinct evidence',()=>{
 assert.deepEqual(revised.classifyInsertion?.({inserted:true}),{inserted:true,denied:false,failure:null});
 assert.deepEqual(revised.classifyInsertion?.({inserted:false,error:Error('CHECK_QUERY_FAILED')}),{inserted:false,denied:false,failure:{sqlstate:'OTHER',category:'OTHER',identifier:'CHECK_QUERY_FAILED'}});
 assert.equal(revised.classifyInsertion?.({inserted:false,error:pgError('25000','AUTH_ISOLATION_UNSUPPORTED')})?.denied,true);
});
test('OS error codes never masquerade as SQLSTATE; both actual driver error classes do',()=>{
 for(const code of ['ELOOP','EPERM','EBUSY','25000']){
  assert.equal(classifySqlFailure({code,message:'AUTH_ISOLATION_UNSUPPORTED'}).sqlstate,'OTHER');
  assert.equal(classifySqlFailure(Object.assign(Error('secret'),{code})).sqlstate,'OTHER');
 }
 // Installed JS accepts the protocol object; its declaration inherits Error's string constructor.
 const error=Reflect.construct(postgres.PostgresError,[{code:'25000',severity:'ERROR',message:'AUTH_ISOLATION_UNSUPPORTED'}]) as Error;
 assert.equal(classifySqlFailure(error).category,'ISOLATION_GUARD');
 assert.equal(revised.classifyInsertion({inserted:false,error}).denied,true);
 assert.equal(classifySqlFailure(Object.assign(Error('secret'),{code:'25000',severity:'ERROR'})).sqlstate,'OTHER');
});
test('0012 projections select the last recorded definition, including earlier baseline versions',()=>{
 const prior=[{name:'0003_node_auth.sql',sha256:'x'},{name:'0007_admin_auth_records.sql',sha256:'y'},{name:'0008_auth_archive.sql',sha256:'z'}];
 for(const name of ['begin_request_login','request_login_result','last_login','admin_records','admin_rows'] as const){
  assert.equal(revised.selectAuditDefinition(name,[...prior,...history]),migration12.name);
 }
 assert.equal(revised.selectAuditDefinition('last_login',prior),'0003_node_auth.sql');
 assert.equal(revised.selectAuditDefinition('admin_records',prior),'0007_admin_auth_records.sql');
 assert.equal(revised.selectAuditDefinition('admin_rows',prior),'0008_auth_archive.sql');
 assert.equal(revised.selectAuditDefinition('admin_rows',prior.slice(0,2)),'0007_admin_auth_records.sql');
});
test('SQL stable function contracts compare body, volatility, language, result and arguments',()=>{
 const source="create function staff_auth_audit.request_login_result(eid uuid) returns text language sql stable security definer set search_path=pg_catalog as $$select 'SUCCEEDED'::text$$;";
 const shape={body:"select 'SUCCEEDED'::text",securityDefiner:true,config:['search_path=pg_catalog'],language:'sql',volatility:'s',result:'text',arguments:'eid uuid'};
 assert.equal(revised.assessAuditDefinition('request_login_result',history,source,shape).matches,true);
 for(const patch of [{body:"select 'FAILED'::text"},{volatility:'v'},{language:'plpgsql'},{securityDefiner:false},{config:['search_path=public']},{result:'jsonb'},{arguments:'eid text'}]){
  const valid=revised.assessAuditDefinition('request_login_result',history,source,{...shape,...patch}).matches;
  assert.equal(valid,false);
  assert.equal(revised.decideLedger(match,match,{...facts,functions:valid}).decision,'STOP');
 }
});
test('missing or disabled journal immutable trigger is drift and STOP',()=>{
 const valid={...oldObjects,isolationGuard:true,journalImmutable:true,journalImmutableValid:true};
 for(const patch of [{journalImmutable:false},{journalImmutableValid:false}]){
  const result=revised.classifyAuditObjects(history,{...valid,...patch});
  assert.equal(result[0]?.classification,'DRIFT');
  assert.equal(revised.decideLedger(match,match,{...facts,objects:result.every(r=>r.classification==='MATCH')}).decision,'STOP');
 }
});
test('journal effective privileges reject any direct table or column grant or absent role',()=>{
 const rows=['outfoot_auth','outfoot_api','outfoot_archive_importer','outfoot_auth_collector'].map(role=>({role,exists:true,table:false,column:false}));
 assert.equal(revised.journalPrivilegesMatch?.(rows),true);
 for(const change of [{table:true},{column:true},{exists:false}]){
  const ok=revised.journalPrivilegesMatch?.(rows.map((r,i)=>i===0?{...r,...change}:r));
  assert.equal(ok,false);assert.equal(revised.decideLedger(match,match,{...facts,permissions:ok!}).decision,'STOP');
 }
 assert.equal(revised.journalPrivilegesMatch?.(rows.slice(1)),false);
});
test('every function created or replaced by 0012 has an explicit matching source contract',async()=>{
 const source=await readFile(new URL('../../db/postgres/migrations/0012_request_login_audit.sql',import.meta.url),'utf8');
 const definitions=splitSql(source).filter(s=>/^create (?:or replace )?function staff_auth_audit\./.test(stripComments(s)));
 const names=definitions.map(s=>stripComments(s).match(/^create (?:or replace )?function staff_auth_audit\.([a-z_]+)\(/)![1]);
 assert.deepEqual(names.sort(),['begin_request_login','finish_request_login','request_login_result','last_login','admin_records','admin_rows'].sort());
 for(const statement of definitions){
  const name=stripComments(statement).match(/^create (?:or replace )?function staff_auth_audit\.([a-z_]+)\(/)![1] as revised.AuditFunction;
  const contract=revised.auditFunctionContracts[name],header=statement.split('$$')[0]!;
  assert.ok(header.includes('language '+contract.language));assert.equal(/\bstable\b/.test(header),contract.volatility==='s');
  const shape={body:statement.match(/\bas \$\$([\s\S]*?)\$\$/)![1],securityDefiner:true,config:['search_path=pg_catalog'],language:contract.language,volatility:contract.volatility,result:contract.result,arguments:contract.args};
  assert.equal(revised.assessAuditDefinition(name,history,statement,shape).matches,true,name);
  assert.equal(revised.assessAuditDefinition(name,history,statement,{...shape,body:'tampered'}).matches,false,name);
 }
});
test('ledger missing-only exits nonzero and cleanup errors override ready or missing-only',()=>{
 const start={head:'a',dirty:true,statusSha256:'b',hashes:{},command:[],startedAt:'start',nodeVersion:'v24.22.0',executorRole:'DEVELOPMENT_OPERATIONS' as const};
 const assessment={decision:'MISSING_ONLY' as const,missing:{migrations:[migration14.name],roleMigrations:[]},reasons:[]};
 const data={passed:['fact'],isolation:{},assessment,stage:'CLEANUP' as const,failureStage:'WORK' as const,stages:['WORK','CLEANUP'] as const};
 const report=finishEvidence(start,data,[],undefined,'end');
 assert.equal(report.exitCode,1);assert.equal(report.decision,'MISSING_ONLY');assert.equal(report.failureStage,'WORK');assert.equal(report.statusSha256,'b');
 for(const decision of ['READY','MISSING_ONLY'] as const){
  const failed=finishEvidence(start,{...data,assessment:{...assessment,decision}},[{name:'pool_close',ok:false}],undefined,'end');
  assert.equal(failed.decision,'STOP');assert.equal(failed.exitCode,1);assert.ok(failed.stopReasons?.includes('CLEANUP_pool_close'));
 }
});
test('evidence paths include real DB/account/auth implementations, lockfile and every migration',()=>{
 const paths=revised.evidenceSourcePaths?.(['0001_business_baseline.sql',migration14.name,'0015_future.sql'],['0001_api_connection.sql','0008_future.sql']);
 for(const path of ['apps/api/src/admin-network.ts','apps/api/src/admin-request-access.ts','packages/server-adapters/src/auth/config.ts','packages/server-adapters/src/postgres/pool.ts','packages/server-adapters/src/postgres/stores.ts','supabase/functions/api/database.ts','packages/api-core/src/modules/auth/staffAuthenticator.ts','db/postgres/tools/mapping.ts','package-lock.json','db/postgres/migrations/0015_future.sql','db/postgres/role-migrations/0008_future.sql'])assert.ok(paths?.includes(path),path);
});
test('source comparison notices a changed git-status hash, file hash, added path or HEAD',()=>{
 const before={head:'a',statusSha256:'s',hashes:{x:'1'},nodeVersion:'v24.15.0'};
 assert.equal(revised.sameSourceEvidence?.(before,{...before,hashes:{x:'1'}}),true);
 for(const after of [{...before,statusSha256:'t'},{...before,head:'b'},{...before,hashes:{x:'2'}},{...before,hashes:{x:'1',y:'1'}},{...before,nodeVersion:'v24.22.0'}])assert.equal(revised.sameSourceEvidence?.(before,after),false);
});
test('evidence command uses a relative script and bounded options, never the account or executable path',()=>{
 const root=join(homedir(),'synthetic-review');
 const command=revised.safeEvidenceCommand?.(root,join(root,'tools/ui-review/admin-access-ledger.ts'),['--experimental-transform-types','--no-warnings']);
 assert.deepEqual(command,['node','--experimental-transform-types','--no-warnings','tools/ui-review/admin-access-ledger.ts']);
 const start={head:'h',dirty:true,statusSha256:'s',hashes:{},command:command!,startedAt:'start',nodeVersion:process.version,executorRole:'DEVELOPMENT_OPERATIONS' as const};
 const report={...finishEvidence(start,{passed:[],isolation:{}},[],undefined,'end'),evidenceFile:'ledger-evidence-00000000-0000-4000-8000-000000000001.json'};
 const summary=revised.summarizeEvidence?.(report);assert.ok(summary);
 for(const text of [JSON.stringify(report),JSON.stringify(summary)]){
  for(const path of [homedir(),'/Users/','/var/folders/',process.execPath])assert.ok(!text.includes(path));
 }
});
test('outside scripts and path-bearing or unknown execution options fail with a fixed identifier',()=>{
 const root='/synthetic/repo';
 for(const script of ['/var/folders/private/tool.ts','../tool.ts','/synthetic/repo-other/tool.ts'])assert.throws(()=>revised.safeEvidenceCommand?.(root,script,[]),{message:'ADMIN_ACCESS_SCRIPT_OUTSIDE_REPOSITORY'});
 for(const args of [['--require','/Users/secret/config.js'],['--eval=secret'],['--trace-warnings']])assert.throws(()=>revised.safeEvidenceCommand?.(root,'tools/ui-review/admin-access-ledger.ts',args),{message:'ADMIN_ACCESS_EXEC_OPTIONS'});
});
test('stdout summary excludes full evidence and includes only decision, outcome and safe references',()=>{
 const start={head:'h',dirty:true,statusSha256:'s',hashes:{source:'hash'},command:[],startedAt:'start',nodeVersion:process.version,executorRole:'DEVELOPMENT_OPERATIONS' as const};
 const data={passed:['case'],isolation:{auth:'read committed'},details:{large:'DETAIL_SENTINEL'},protectedManifestSha256:'a'.repeat(64),assessment:{decision:'STOP' as const,missing:{migrations:[],roleMigrations:[]},reasons:['FAILURE']},failureStage:'WORK' as const};
 const report={...finishEvidence(start,data,[],{identifier:'ADMIN_ACCESS_CHECK_FAILED',category:'OTHER',sqlstate:'OTHER'},'end'),evidenceFile:'ledger-evidence-00000000-0000-4000-8000-000000000001.json'};
 assert.deepEqual(revised.summarizeEvidence?.(report),{decision:'STOP',exitCode:1,evidenceFile:report.evidenceFile,protectedManifestSha256:data.protectedManifestSha256,failure:'ADMIN_ACCESS_CHECK_FAILED',failureStage:'WORK'});
 const noDecision={...report,decision:undefined};assert.equal(Object.hasOwn(revised.summarizeEvidence?.(noDecision)??{},'decision'),false);
 assert.ok(!JSON.stringify(revised.summarizeEvidence?.(report)).includes('DETAIL_SENTINEL'));
});
test('source hash serialization uses UTF-16 code-unit order and compact JSON, independent of locale',()=>{
 assert.equal(revised.sourceHashesJson?.({'z.ts':'3','a.ts':'2','A.ts':'1'}),'[["A.ts","1"],["a.ts","2"],["z.ts","3"]]');
 assert.equal(revised.sourceHashesJson?.({'a.ts':'2','A.ts':'1','z.ts':'3'}),revised.sourceHashesJson?.({'z.ts':'3','a.ts':'2','A.ts':'1'}));
});
test('evidence preserves runtime, non-personal executor and manifest hash without manifest identities',()=>{
 const start={head:'h',dirty:true,statusSha256:'s',hashes:{},command:[],startedAt:'start',nodeVersion:'v24.22.0',executorRole:'DEVELOPMENT_OPERATIONS' as const};
 const data={passed:[],isolation:{},protectedManifestSha256:'d'.repeat(64),postgresVersions:{auth:'17.11',collector:'17.11'}};
 const report=finishEvidence(start,data,[],undefined,'end');
 assert.equal(report.nodeVersion,start.nodeVersion);assert.equal(report.executorRole,start.executorRole);
 assert.equal(report.protectedManifestSha256,data.protectedManifestSha256);assert.deepEqual(report.postgresVersions,data.postgresVersions);
 assert.equal(Object.hasOwn(report,'token'),false);assert.equal(Object.hasOwn(report,'systemId'),false);assert.equal(Object.hasOwn(report,'manifest'),false);
});
