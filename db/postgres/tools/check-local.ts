import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import postgres from 'postgres';
import { join } from 'node:path';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import { loadTarget, connectTarget, safeFailure } from './target.ts';
import { migrationFiles, applyMigrations } from './migrate.ts';
import { buildMapping, translate, splitSql, stripComments, dbRoot, root, digest } from './mapping.ts';

let checks = 0;
async function check(name: string, work: () => Promise<unknown>) {
  try { await work(); checks++; console.log('PASS ' + name); }
  catch(e) { console.error('FAIL ' + name + ': ' + safeFailure(e)); throw new Error('CHECK_FAILED', { cause:e }); }
}
async function rejected(work: Promise<unknown>, code: string) {
  await assert.rejects(work, (e: unknown) => {
    const actual=e as {code:string;message:string};
    const matched=actual.code===code || actual.message===code;
    if(!matched)console.error('Expected rejection '+code+'; received '+safeFailure(e));
    return matched;
  });
}
type Query = (text: string, params?: postgres.ParameterOrJSON<never>[]) => Promise<postgres.RowList<postgres.Row[]>>;
const s = await loadTarget().catch(e => { console.error(safeFailure(e)); process.exit(1); });
async function openConnections() {
  let migration: postgres.Sql | undefined;
  try {
    migration = await connectTarget(s);
    return { migration, bootstrap: await connectTarget(s,'outfoot_bootstrap') };
  } catch(e) {
    await migration?.end({timeout:2}).catch(()=>undefined);
    console.error(safeFailure(e));
    process.exit(1);
  }
}
const { migration, bootstrap } = await openConnections();
const connections: postgres.Sql[] = [];
const runId = randomUUID(), org = randomUUID(), otherOrg = randomUUID(), admin = randomUUID(), practitioner = randomUUID(), otherUser = randomUUID(), patient = randomUUID();
const loginNames: string[] = [];
let fixtureCreated = false;
const owner: Query = (q,p=[]) => bootstrap.unsafe(q,p);
// Generated names are identifiers, never user input.
const qid = (name: string) => { if (!/^m02a_test_[a-f0-9_]+$/.test(name)) throw new Error('IDENTIFIER_INVALID'); return '"' + name + '"'; };
async function roleConnection(role: 'outfoot_api'|'outfoot_worker'|'outfoot_auth'): Promise<postgres.Sql> {
  const name = 'm02a_test_' + randomBytes(8).toString('hex');
  const password = randomBytes(32).toString('hex');
  loginNames.push(name);
  await owner('create role ' + qid(name) + " login noinherit password '" + password + "'");
  await owner('grant connect on database outfoot_m02a to ' + qid(name));
  await owner('grant ' + role + ' to ' + qid(name));
  const sql = postgres({ host:'127.0.0.1',port:s.port,database:'outfoot_m02a',user:name,password,max:1,prepare:false,onnotice:()=>undefined,
    connection:{application_name:'outfoot-m02a-synthetic',statement_timeout:5000,lock_timeout:1000} });
  connections.push(sql);
  await sql.unsafe('set role ' + role);
  return sql;
}
try {
  if (!(await owner('select pg_try_advisory_lock(17002,2) as ok'))[0]!.ok) throw new Error('MIGRATION_BUSY');
  // Claim functions scan the whole queue. Never test against a target that has
  // existing business rows (including leftovers from an interrupted test).
  for(const row of await owner("select tablename from pg_tables where schemaname='public'")) {
    const name=String(row.tablename);
    if(!/^[a-z_]+$/.test(name))throw new Error('TARGET_MISMATCH');
    if((await owner('select exists(select 1 from public."'+name+'") as present'))[0]!.present)throw new Error('TARGET_NOT_EMPTY');
  }
  await check('real target attestation rejects altered cluster identity before writes',async()=>{
    await rejected(connectTarget({...s,systemId:'0'}),'TARGET_MISMATCH');
    await rejected(connectTarget({...s,token:randomUUID()}),'TARGET_MISMATCH');
  });
  const files = await migrationFiles();
  await check('migration apply and exact replay', async () => {
    const first = await applyMigrations(migration,files);
    assert.ok(first.applied === files.length || first.applied === 0);
    console.log('INFO newly applied migrations: ' + first.applied);
    assert.deepEqual(await applyMigrations(migration,files),{applied:0,unchanged:files.length});
  });
  await check('applied checksum change rejected', async () => {
    const edited = files.map((f,i) => i === 0 ? {...f,sql:f.sql+'\n-- drift\n',sha256:digest(f.sql+'\n-- drift\n')} : f);
    await rejected(applyMigrations(migration,edited),'MIGRATION_DRIFT');
  });
  await check('missing applied file rejected', () => rejected(applyMigrations(migration,files.slice(1)),'MIGRATION_DRIFT'));
  await check('concurrent migrator rejected while same-target lock held, retry succeeds', async () => {
    await owner('select pg_advisory_lock(17002,1)');
    try { await rejected(applyMigrations(migration,files),'MIGRATION_BUSY'); }
    finally { await owner('select pg_advisory_unlock(17002,1)'); }
    assert.equal((await applyMigrations(migration,files)).applied,0);
  });
  const probeSql = 'create table public.m02a_failure_probe(id int); select 1/0;';
  const probe = {name:'9999_failure_probe.sql',sql:probeSql,sha256:digest(probeSql)};
  await check('DDL and history roll back together on middle failure; retry of real history succeeds', async () => {
    await rejected(applyMigrations(migration,[...files,probe]),'22012');
    assert.equal((await owner("select to_regclass('public.m02a_failure_probe') as x"))[0]!.x,null);
    assert.equal((await owner("select count(*)::int as n from outfoot_migrations.applied where name=$1",[probe.name]))[0]!.n,0);
    await applyMigrations(migration,files);
  });
  await check('terminated migration connection rolls DDL back and releases migration lock', async () => {
    const child=fork(join(dbRoot,'tools/interrupted-migration.ts'),[],{silent:true});
    child.stdout?.resume(); child.stderr?.resume();
    try {
      const [{pid}]=await once(child,'message',{signal:AbortSignal.timeout(5000)});
      assert.ok(Number.isInteger(pid));
      let waiting = false;
      for(let i=0;i<100;i++) {
        const [row] = await owner("select wait_event='PgSleep' as waiting from pg_stat_activity where pid=$1",[pid]);
        if(row?.waiting) { waiting=true; break; }
        await new Promise(r=>setTimeout(r,20));
      }
      assert.equal(waiting,true);
      await rejected(applyMigrations(migration,files),'MIGRATION_BUSY');
      const exited=once(child,'exit');
      child.kill('SIGKILL');
      await exited;
      for(let i=0;i<150;i++) {
        const [row]=await owner('select count(*)::int n from pg_stat_activity where pid=$1',[pid]);
        if(row!.n===0)break;
        await new Promise(r=>setTimeout(r,20));
      }
      assert.equal((await owner('select count(*)::int n from pg_stat_activity where pid=$1',[pid]))[0]!.n,0);
    }finally { if(child.exitCode===null && child.signalCode===null)child.kill('SIGKILL'); }
    assert.equal((await owner("select to_regclass('public.m02a_interrupted_probe') as x"))[0]!.x,null);
    assert.equal((await applyMigrations(migration,files)).applied,0);
  });
  await check('all mapped business functions have the exact final SQL bodies', async () => {
    const expected = new Map<string,string>();
    const {sources} = await buildMapping();
    for(const source of sources) {
      const text = await readFile(join(root,'supabase/migrations',source.file),'utf8');
      for(const statement of splitSql(text)) {
        const sql = translate(source.file,statement).sql;
        const name = sql?.match(/create (?:or replace )?function public\.([a-z_]+)/)?.[1];
        if(name) {
          const body = sql!.match(/\bas\s+(\$[a-z_]*\$)([\s\S]*?)\1/i)?.[2];
          assert.ok(body);
          expected.set(name,body);
        }
      }
    }
    // Versioned PostgreSQL follow-ups supersede only their declared function bodies.
    // The original mapping/checksums remain independently checked by migrationFiles().
    for(const file of files.slice(2))for(const statement of splitSql(file.sql)){
      const name=statement.match(/create (?:or replace )?function public\.([a-z_]+)/)?.[1];
      if(name){const body=statement.match(/\bas\s+(\$[a-z_]*\$)([\s\S]*?)\1/i)?.[2];assert.ok(body);expected.set(name,body);}
    }
    const rows = await owner("select proname,prosrc from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public'");
    assert.equal(rows.length,expected.size);
    for(const row of rows) assert.equal(row.prosrc.trim(),expected.get(row.proname)?.trim());
  });
  await check('mapped table/index/trigger/policy objects are present; deferred objects absent', async () => {
    const baseline = await readFile(join(dbRoot,'migrations/0001_business_baseline.sql'),'utf8');
    for(const m of baseline.matchAll(/create table public\.([a-z_]+)/g)) assert.ok((await owner('select to_regclass($1) as x',['public.'+m[1]]))[0]!.x);
    for(const m of baseline.matchAll(/create (?:unique )?index ([a-z_]+) on/g)) {
      // The first active-only sequence index remains in the history, matching the source.
      assert.ok((await owner('select to_regclass($1) as x',['public.'+m[1]]))[0]!.x);
    }
    const policies=new Set<string>(),triggers=new Set<string>(),constraints=new Set<string>();
    for(const statement of splitSql(baseline)) {
      const code=stripComments(statement);
      for(const [kind,set] of [['policy',policies],['trigger',triggers]] as const) {
        const m=code.match(new RegExp('^(create|drop) '+kind+' ([a-z_][a-z_0-9]*)'));
        if(m) { if(m[1]==='create')set.add(m[2]!);else set.delete(m[2]!); }
      }
      if(/^(create|alter) table/.test(code)) {
        for(const m of code.matchAll(/\b(drop )?constraint ([a-z_][a-z_0-9]*)/g)) { if(m[1])constraints.delete(m[2]!);else constraints.add(m[2]!); }
      }
    }
    const actualPolicies=new Set((await owner("select policyname from pg_policies where schemaname='public'")).map(r=>r.policyname));
    const actualTriggers=new Set((await owner("select tgname from pg_trigger where not tgisinternal")).map(r=>r.tgname));
    const actualConstraints=new Set((await owner("select conname from pg_constraint where connamespace='public'::regnamespace")).map(r=>r.conname));
    for(const name of policies)assert.ok(actualPolicies.has(name));
    for(const name of triggers)assert.ok(actualTriggers.has(name));
    for(const name of constraints){
      if(['media_assets_quarantine_bucket_check','media_assets_object_bucket_check'].includes(name))assert.ok(actualConstraints.has('media_logical_namespace'));
      else assert.ok(actualConstraints.has(name));
    }
    const schemas = await owner("select nspname from pg_namespace where nspname in ('auth','storage','net','vault','cron','extensions')");
    assert.equal(schemas.length,0);
    assert.equal((await owner("select count(*)::int n from pg_proc where proname in ('admin_audit_rows','hook_password_verification_attempt','consume_ai_invocation','consume_footprint_invocation')"))[0]!.n,0);
    assert.deepEqual((await owner('select extname from pg_extension order by extname')).map(r=>r.extname),['plpgsql']);
    assert.equal((await owner("select count(*)::int n from pg_roles where rolname in ('anon','authenticated','service_role','authenticator','supabase_auth_admin')"))[0]!.n,0);
  });
  await check('runtime roles cannot login, escalate, own objects or bypass RLS', async () => {
    const roles = await owner("select rolname,rolsuper,rolbypassrls,rolcreaterole,rolcreatedb,rolreplication,rolcanlogin from pg_roles where rolname in ('outfoot_owner','outfoot_api','outfoot_worker','outfoot_auth','outfoot_migrator')");
    assert.equal(roles.length,5);
    for(const r of roles) {
      for(const field of ['rolsuper','rolbypassrls','rolcreaterole','rolcreatedb','rolreplication']) assert.equal(r[field],false);
      assert.equal(r.rolcanlogin,r.rolname==='outfoot_migrator');
    }
    assert.equal((await owner("select count(*)::int n from pg_auth_members where member in (select oid from pg_roles where rolname in ('outfoot_api','outfoot_worker','outfoot_auth'))"))[0]!.n,0);
    assert.equal((await owner("select count(*)::int n from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind in ('r','p') and (not c.relrowsecurity or pg_get_userbyid(c.relowner)<>'outfoot_owner')"))[0]!.n,0);
    assert.equal((await owner("select count(*)::int n from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and (pg_get_userbyid(p.proowner)<>'outfoot_owner' or not coalesce(p.proconfig @> array['search_path=\"\"'],false))"))[0]!.n,0);
  });
  const api = await roleConnection('outfoot_api'), worker = await roleConnection('outfoot_worker'), auth = await roleConnection('outfoot_auth');
  const api2 = await roleConnection('outfoot_api'), worker2 = await roleConnection('outfoot_worker');
  await check('real limited login cannot SET ROLE owner or other runtime role', async () => {
    await rejected(api.unsafe('set role outfoot_owner'),'42501');
    await rejected(api.unsafe('set role outfoot_worker'),'42501');
    await rejected(api.unsafe('create table public.unwanted(id int)'),'42501');
    await rejected(api.unsafe('select * from outfoot_migrations.applied'),'42501');
  });
  await check('API cannot read audit/raw responses/lock token or call worker helpers', async () => {
    for(const q of ['select * from public.audit_logs','select * from public.ai_job_responses','select lock_token from public.ai_jobs','select public.claim_ai_job()',"select * from public.admin_history_items(null,null)"]) await rejected(api.unsafe(q),'42501');
  });
  await check('Auth role has no fabricated implementation or business access', async () => {
    await rejected(auth.unsafe('select * from public.app_users'),'42501');
    await rejected(auth.unsafe('select public.claim_ai_job()'),'42501');
  });
  await check('Worker cannot directly read or mutate business tables', async () => {
    await rejected(worker.unsafe('select * from public.patients'),'42501');
    await rejected(worker.unsafe("update public.ai_jobs set status='FAILED'"),'42501');
  });
  await check('PUBLIC EXECUTE and future defaults remain denied', async () => {
    const [r] = await owner("select count(*)::int n from pg_proc p join pg_namespace n on n.oid=p.pronamespace cross join lateral aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where n.nspname='public' and a.grantee=0 and a.privilege_type='EXECUTE'");
    assert.equal(r!.n,0);
    await bootstrap.begin(async tx => {
      await tx.unsafe('set local role outfoot_owner');
      await tx.unsafe('create function public.m02a_default_probe() returns int language sql as $$ select 1 $$');
      const [p] = await tx.unsafe("select has_function_privilege('outfoot_auth','public.m02a_default_probe()','EXECUTE') as allowed");
      assert.equal(p!.allowed,false);
      throw new Error('ROLLBACK_PROBE');
    }).catch(e=>{if(e.message!=='ROLLBACK_PROBE')throw e;});
  });
  // Explicit synthetic SQL fixture; not authentication and not a business API flow.
  await owner('insert into public.organizations(id,name) values($1,$2),($3,$4)',[org,'M02A SYNTHETIC '+runId,otherOrg,'M02A SYNTHETIC OTHER '+runId]);
  fixtureCreated = true;
  await owner("insert into public.app_users(id,organization_id,login_id,display_name,role) values($1,$2,$3,'M02A synthetic admin','ADMIN'),($4,$2,$5,'M02A synthetic practitioner','PRACTITIONER'),($6,$7,$8,'M02A synthetic other','ADMIN')",
    [admin,org,'m02a-'+admin,practitioner,'m02a-'+practitioner,otherUser,otherOrg,'m02a-'+otherUser].map((x,i)=>[2,4,7].includes(i)?String(x).slice(0,30):x));
  await api.unsafe('insert into public.patients(id,organization_id,name) values($1,$2,$3)',[patient,org,'M02A SYNTHETIC PATIENT']);
  async function consultation(status='INTAKE') {
    const id=randomUUID();
    // Bootstrap fixture chooses initial state; transitions are tested separately.
    await owner('insert into public.consultations(id,organization_id,patient_id,practitioner_id,sequence,status) select $1,$2,$3,$4,coalesce(max(sequence),0)+1,$5 from public.consultations where patient_id=$3',[id,org,patient,practitioner,status]);
    return id;
  }
  const consult=await consultation('QUESTIONNAIRE'), link=randomUUID(), submission=randomUUID();
  await owner("insert into public.questionnaire_links(id,organization_id,consultation_id,token_hash,issued_by,expires_at) values($1,$2,$3,$4,$5,now()+interval '1 day')",[link,org,consult,'a'.repeat(64),admin]);
  await api.unsafe("insert into public.questionnaire_submissions(id,organization_id,consultation_id,link_id,definition_version,submission_key,answers) values($1,$2,$3,$4,'synthetic-v1',$5,'{}')",[submission,org,consult,link,randomUUID()]);
  const visitSql = "insert into public.visit_records(organization_id,consultation_id,submission_id,definition_version,version,completion_state,confirmed_types,fields,additional_answers,confirmations,recorded_by) values($1,$2,$3,'synthetic-v1',$4,'DRAFT',array['NAIL'],'{}','{}','{}',$5)";
  await api.unsafe(visitSql,[org,consult,submission,1,practitioner]);
  await check('patient phone pair/format and cross-organization foreign keys enforced', async () => {
    await rejected(api.unsafe("update public.patients set phone_lookup_hash='plain' where id=$1",[patient]),'23514');
    await rejected(api.unsafe("insert into public.consultations(organization_id,patient_id,practitioner_id,sequence) values($1,$2,$3,99)",[otherOrg,patient,otherUser]),'23503');
    await api.unsafe("update public.patients set phone_encrypted=decode('01'||repeat('ab',29),'hex'),phone_lookup_hash=$2 where id=$1",[patient,'b'.repeat(64)]);
  });
  await check('original answers and visit revision cannot be overwritten or deleted by runtime', async () => {
    await rejected(api.unsafe("update public.questionnaire_submissions set answers='{}' where id=$1",[submission]),'42501');
    await rejected(api.unsafe('delete from public.questionnaire_submissions where id=$1',[submission]),'42501');
    await rejected(owner("update public.questionnaire_submissions set answers='{}' where id=$1",[submission]),'23514');
    await rejected(owner("update public.visit_records set fields='{}' where consultation_id=$1",[consult]),'23514');
    await rejected(api.unsafe(visitSql,[org,consult,submission,1,practitioner]),'23514');
  });
  await check('concurrent visit append has one winner and preserves ordered versions', async () => {
    const results=await Promise.allSettled([api.unsafe(visitSql,[org,consult,submission,2,practitioner]),api2.unsafe(visitSql,[org,consult,submission,2,practitioner])]);
    assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
    assert.equal((await owner('select count(*)::int n from public.visit_records where consultation_id=$1',[consult]))[0]!.n,2);
  });
  await check('optimistic patient update conflicts, original organization cannot change', async () => {
    assert.equal((await api.unsafe("update public.patients set version=version+1 where id=$1 and version=1 returning id",[patient])).length,1);
    assert.equal((await api.unsafe("update public.patients set version=version+1 where id=$1 and version=1 returning id",[patient])).length,0);
    await rejected(api.unsafe('update public.patients set organization_id=$2 where id=$1',[patient,otherOrg]),'42501');
  });
  async function adminOp(client: postgres.Sql, id:string, op:string, body:Record<string,unknown>, actor=admin) {
    return (await client.unsafe('select public.admin_records($1,$2,$3,$4::text::jsonb,$5,$6) as result',[actor,org,op,JSON.stringify(body),id,'m02a-synthetic']))[0]!.result;
  }
  await check('Auth audit/recent login operations explicitly unavailable, not empty success', async () => {
    for(const op of ['audit','logins']) await rejected(adminOp(api,consult,op,{}),'0A000');
    await rejected(adminOp(api,consult,'records',{},practitioner),'PT403');
    await rejected(adminOp(api,consult,'records',{},otherUser),'PT403');
  });
  const deletion=await consultation(), key=randomUUID();
  const request={version:1,idempotencyKey:key,reason:'M02A 합성 SQL 검증'};
  await check('logical deletion, audit and request replay preserve first facts', async () => {
    const first=await adminOp(api,deletion,'delete',request);
    assert.equal(first.replayed,false);
    assert.equal((await adminOp(api,deletion,'delete',request)).replayed,true);
    assert.equal((await owner("select count(*)::int n from public.audit_logs where entity_id=$1 and action='CONSULTATION_DELETED'",[deletion]))[0]!.n,1);
    await rejected(adminOp(api,deletion,'delete',{...request,reason:'different'}),'PT409');
    await rejected(adminOp(api,deletion,'delete',{...request,idempotencyKey:randomUUID()}),'PT409');
    await rejected(owner('update public.consultations set deletion_reason=$2 where id=$1',[deletion,'overwrite']),'23514');
  });
  await check('audits remain append-only for actual runtime role and immutable for owner updates', async () => {
    await rejected(api.unsafe('update public.audit_logs set metadata=metadata'),'42501');
    await rejected(api.unsafe('delete from public.audit_logs'),'42501');
    await rejected(owner('update public.audit_logs set metadata=metadata where organization_id=$1',[org]),'23514');
  });
  await check('failure after delete function rolls back deletion/audit/replay atomically', async () => {
    const id=await consultation();
    await rejected(api.begin(async tx => {
      await tx.unsafe('set local role outfoot_api');
      await tx.unsafe("select public.admin_records($1,$2,'delete',$3::text::jsonb,$4,null)",[admin,org,JSON.stringify({...request,idempotencyKey:randomUUID()}),id]);
      await tx.unsafe('select 1/0');
    }),'22012');
    assert.equal((await owner('select deleted_at,version from public.consultations where id=$1',[id]))[0]!.deleted_at,null);
    assert.equal((await owner('select count(*)::int n from public.audit_logs where entity_id=$1',[id]))[0]!.n,0);
    assert.equal((await owner('select count(*)::int n from public.consultation_delete_requests where consultation_id=$1',[id]))[0]!.n,0);
  });
  await check('current admin downgrade affects SQL boundary immediately', async () => {
    await owner("update public.app_users set role='PRACTITIONER' where id=$1",[admin]);
    try { await rejected(adminOp(api,consult,'records',{}),'PT403'); assert.ok((await api.unsafe('select id from public.patients where id=$1',[patient])).length); }
    finally { await owner("update public.app_users set role='ADMIN' where id=$1",[admin]); }
  });
  await check('audit storage failure rolls back delete metadata and request ledger',async()=>{
    const id=await consultation();
    await owner("alter table public.audit_logs add constraint m02a_injected_audit_failure check(organization_id<>'"+org+"'::uuid or action<>'CONSULTATION_DELETED') not valid");
    try {
      await rejected(adminOp(api,id,'delete',{...request,idempotencyKey:randomUUID()}),'23514');
      const [c]=await owner('select deleted_at,version from public.consultations where id=$1',[id]);
      assert.equal(c!.deleted_at,null);assert.equal(c!.version,1);
      assert.equal((await owner('select count(*)::int n from public.consultation_delete_requests where consultation_id=$1',[id]))[0]!.n,0);
    }finally { await owner('alter table public.audit_logs drop constraint m02a_injected_audit_failure'); }
  });
  await check('deleted consultation sequence remains part of next-sequence calculation',async()=>{
    const id=await consultation();
    const [before]=await owner('select sequence from public.consultations where id=$1',[id]);
    await adminOp(api,id,'delete',{...request,idempotencyKey:randomUUID()});
    const next=await consultation();
    const [after]=await owner('select sequence from public.consultations where id=$1',[next]);
    assert.equal(after!.sequence,before!.sequence+1);
  });
  const mediaConsult=await consultation('IN_VISIT'), mediaId=randomUUID(), objectId=randomUUID();
  await check('media reference/left mapping and READY transition preserved without Storage claims',async()=>{
    await api.unsafe("insert into public.media_assets(id,organization_id,consultation_id,source,uploaded_by,request_key,media_type,laterality,mime_type,size_bytes,checksum,quarantine_bucket,quarantine_path,object_bucket,object_path) values($1,$2,$3,'STAFF',$4,$5,'FOOTPRINT','LEFT','image/png',100,$6,'outfoot-quarantine',$7,'outfoot-media',$8)",
      [mediaId,org,mediaConsult,practitioner,randomUUID(),'e'.repeat(64),org+'/'+mediaConsult+'/'+mediaId,org+'/'+mediaConsult+'/'+mediaId+'/'+objectId]);
    await rejected(api.unsafe("update public.media_assets set state='READY',version=version+1,width=10,height=10,completed_at=now() where id=$1",[mediaId]),'23514');
    // SQL-only attestation fixture: does not claim S3 bytes or a normal upload API flow.
    const configuration='test-'+runId.replaceAll('-','');
    await owner("insert into file_storage.configurations(id,provider,final_bucket) values($1,'S3','synthetic-sql-only')",[configuration]);
    const [receipt]=await owner("select file_storage.record_verified($1,$2,100,10,10,$3,'synthetic-sql-only',$4,'UPLOAD') as id",[mediaId,'e'.repeat(64),configuration,org+'/'+mediaConsult+'/'+mediaId+'/'+objectId]);
    await api.unsafe('select file_storage.activate_pending($1,$2,10,10)',[mediaId,receipt!.id]);
    await api.unsafe("update public.media_assets set state='READY',version=version+1,width=10,height=10,completed_at=now() where id=$1",[mediaId]);
    await rejected(owner('update public.media_assets set checksum=$2,version=version+1 where id=$1',[mediaId,'f'.repeat(64)]),'23514');
    const [row]=await api.unsafe('select laterality,state,object_path from public.media_assets where id=$1',[mediaId]);
    assert.equal(row!.laterality,'LEFT');assert.equal(row!.state,'READY');assert.ok(row!.object_path.endsWith(objectId));
  });
  await check('quality/slot revision state and immutability; occupied left slot cannot become missing',async()=>{
    await api.unsafe("insert into public.media_assessments(organization_id,consultation_id,media_id,quality,version,recorded_by) values($1,$2,$3,'NEEDS_REVIEW',1,$4)",[org,mediaConsult,mediaId,practitioner]);
    await api.unsafe("insert into public.media_assessments(organization_id,consultation_id,media_id,quality,reason,version,recorded_by) values($1,$2,$3,'UNUSABLE','합성 품질 검사',2,$4)",[org,mediaConsult,mediaId,practitioner]);
    await rejected(owner("update public.media_assessments set quality='USABLE' where media_id=$1",[mediaId]),'23514');
    const slot="insert into public.footprint_slot_records(organization_id,consultation_id,laterality,state,version,recorded_by) values($1,$2,$3,'NOT_PROVIDED',1,$4)";
    await rejected(api.unsafe(slot,[org,mediaConsult,'LEFT',practitioner]),'23514');
    await api.unsafe(slot,[org,mediaConsult,'RIGHT',practitioner]);
    await rejected(owner("update public.footprint_slot_records set state='CAPTURE_UNAVAILABLE',reason='synthetic' where consultation_id=$1",[mediaConsult]),'23514');
  });
  const finalConsult=await consultation('IN_VISIT'), reportId=randomUUID();
  const content={decision:'ON_HOLD',sourceRunId:null,customer:{summary:'M02A 합성 과거 내용'}};
  const basis={consultationVersion:1}, report={id:reportId,consultationId:finalConsult,revision:1,finalizedBy:practitioner,
    finalizedAt:new Date().toISOString(),content,basis};
  await api.unsafe("insert into public.final_report_drafts(organization_id,consultation_id,version,content,basis,input_snapshot,saved_by) values($1,$2,1,$3::text::jsonb,$4::text::jsonb,'{}',$5)",
    [org,finalConsult,JSON.stringify(content),JSON.stringify(basis),practitioner]);
  const revisionSql="insert into public.final_report_revisions(id,organization_id,consultation_id,revision,draft_version,consultation_version_after,report,input_snapshot) values($1,$2,$3,1,1,2,$4::text::jsonb,'{}')";
  await check('finalization without immutable revision and wrong finalizer rejected',async()=>{
    await rejected(api.unsafe("update public.consultations set status='FINALIZED',version=2,final_decision='ON_HOLD' where id=$1",[finalConsult]),'23514');
    await rejected(api.unsafe(revisionSql,[reportId,org,finalConsult,JSON.stringify({...report,finalizedBy:admin})]),'23514');
  });
  await check('revision storage failure rolls back draft and consultation changes',async()=>{
    await rejected(api.begin(async tx=>{
      await tx.unsafe('set local role outfoot_api');
      await tx.unsafe('update public.final_report_drafts set version=2 where consultation_id=$1',[finalConsult]);
      await tx.unsafe(revisionSql,[reportId,org,finalConsult,JSON.stringify(report)]);
    }),'23514');
    assert.equal((await api.unsafe('select version from public.final_report_drafts where consultation_id=$1',[finalConsult]))[0]!.version,1);
  });
  await check('final report preserved while new draft is edited; role/owner cannot overwrite original',async()=>{
    await api.begin(async tx=>{
      await tx.unsafe('set local role outfoot_api');
      await tx.unsafe(revisionSql,[reportId,org,finalConsult,JSON.stringify(report)]);
      await tx.unsafe("update public.consultations set status='FINALIZED',version=2,final_decision='ON_HOLD' where id=$1",[finalConsult]);
      await tx.unsafe('update public.final_report_drafts set consumed_by=$2 where consultation_id=$1',[finalConsult,reportId]);
    });
    await rejected(api.unsafe("update public.final_report_revisions set report='{}' where id=$1",[reportId]),'42501');
    await rejected(owner("update public.final_report_revisions set report='{}' where id=$1",[reportId]),'23514');
    await rejected(api.unsafe('delete from public.final_report_revisions where id=$1',[reportId]),'42501');
    await api.unsafe("update public.final_report_drafts set version=2,base_revision_id=$2,consumed_by=null,content=$3::text::jsonb,basis=$4::text::jsonb where consultation_id=$1",
      [finalConsult,reportId,JSON.stringify({...content,customer:{summary:'M02A 합성 새 초안'}}),JSON.stringify({consultationVersion:2})]);
    assert.deepEqual((await api.unsafe('select report from public.final_report_revisions where id=$1',[reportId]))[0]!.report,report);
    assert.equal((await api.unsafe('select analysis_input_version from public.consultations where id=$1',[finalConsult]))[0]!.analysis_input_version,1);
    const historical=await adminOp(api,finalConsult,'history',{itemId:reportId});
    assert.deepEqual(historical.items[0].record,report);
    await adminOp(api,finalConsult,'delete',{...request,version:2,idempotencyKey:randomUUID()});
    assert.deepEqual((await adminOp(api,finalConsult,'history',{itemId:reportId})).items[0].record,report);
  });
  // Jobs are exercised as DB functions only: no Worker, provider or scheduler.
  for (const kind of ['footprint','ai']) {
    const id=await consultation('IN_VISIT'), jobKey=randomUUID();
    const snapshot={organizationId:org,consultationId:id,consultationVersion:1,schemaVersion:kind+'-input-v1',dataOrigin:'SYNTHETIC',...(kind==='ai'?{mode:'SUMMARY_ONLY',configuration:{}}:{})};
    const request={version:1,idempotencyKey:jobKey,...(kind==='ai'?{mode:'SUMMARY_ONLY'}:{})};
    const table='public.'+kind+'_jobs';
    await owner('insert into public.'+kind+"_synthetic_approvals(organization_id,consultation_id,version,scenario) values($1,$2,1,'SUCCESS')",[org,id]);
    const insert="insert into "+table+"(organization_id,consultation_id,requested_by,idempotency_key,request_payload,input_version,input_snapshot,input_hash,provenance) values($1,$2,$3,$4,$5::text::jsonb,1,$6::text::jsonb,$7,$8::text::jsonb) returning id";
    const values=[org,id,admin,jobKey,JSON.stringify(request),JSON.stringify(snapshot),'c'.repeat(64),JSON.stringify({kind:'MOCK',fixtureId:'SUCCESS'})];
    const [job]=await api.unsafe(insert,values);
    await check(kind+' claim skips consultation locked by business transaction',async()=>{
      let release!:()=>void, entered!:()=>void;
      const hold=new Promise<void>(r=>{release=r;}), ready=new Promise<void>(r=>{entered=r;});
      const locking=api.begin(async tx=>{
        await tx.unsafe('set local role outfoot_api');
        await tx.unsafe('select id from public.consultations where id=$1 for update',[id]);
        entered();await hold;
      });
      try { await ready;assert.equal((await worker.unsafe('select public.claim_'+kind+'_job() as j'))[0]!.j,null); }
      finally {release();await locking;}
    });
    await check(kind+' duplicate job key and immutable snapshot protection', async()=>{
      await rejected(api.unsafe(insert,values),'23505');
      await rejected(owner('update '+table+" set input_hash=$2 where id=$1",[job!.id,'d'.repeat(64)]),'23514');
      await rejected(api.unsafe('update '+table+" set status='RUNNING' where id=$1",[job!.id]),'42501');
    });
    let token:string='';
    await check(kind+' concurrent claim and token fencing',async()=>{
      const claimed=await Promise.all([worker.unsafe('select public.claim_'+kind+'_job() as j'),worker2.unsafe('select public.claim_'+kind+'_job() as j')]);
      const jobs=claimed.map(r=>r[0]!.j).filter(Boolean);
      assert.equal(jobs.length,1); assert.equal(jobs[0].id,job!.id); token=jobs[0].lock_token;
      assert.equal((await worker.unsafe('select public.dispatch_'+kind+'_job($1,$2) as ok',[job!.id,randomUUID()]))[0]!.ok,false);
    });
    await check(kind+' NOT_SENT expiry recovers safely and increments bounded attempts',async()=>{
      await owner('update '+table+" set locked_until=clock_timestamp()-interval '1 second' where id=$1",[job!.id]);
      assert.equal((await worker.unsafe('select public.claim_'+kind+'_job() as j'))[0]!.j,null);
      const [recovered]=await owner('select status,attempt,dispatch_state from '+table+' where id=$1',[job!.id]);
      assert.equal(recovered!.status,'QUEUED');assert.equal(recovered!.attempt,1);assert.equal(recovered!.dispatch_state,'NOT_SENT');
      await owner('update '+table+" set run_after=clock_timestamp()-interval '1 second' where id=$1",[job!.id]);
      const [claim]=await worker.unsafe('select public.claim_'+kind+'_job() as j'); token=claim!.j.lock_token;
      assert.equal(claim!.j.attempt,2);
    });
    await check(kind+' SENDING expiry is OUTCOME_UNKNOWN and never reclaimed; late finish rejected',async()=>{
      assert.equal((await worker.unsafe('select public.dispatch_'+kind+'_job($1,$2) as ok',[job!.id,token]))[0]!.ok,true);
      await owner('update '+table+" set locked_until=clock_timestamp()-interval '1 second' where id=$1",[job!.id]);
      await worker.unsafe('select public.claim_'+kind+'_job()');
      const [row]=await owner('select status,dispatch_state from '+table+' where id=$1',[job!.id]);
      assert.equal(row!.status,'OUTCOME_UNKNOWN');assert.equal(row!.dispatch_state,'SENDING');
      const tail=kind==='ai'?',null,null':'';
      assert.equal((await worker.unsafe('select public.finish_'+kind+"_job($1,$2,null,'PROVIDER_FAILED'"+tail+') as ok',[job!.id,token]))[0]!.ok,false);
      assert.equal((await worker.unsafe('select public.claim_'+kind+'_job() as j'))[0]!.j,null);
      assert.equal((await owner("select count(*)::int n from public.audit_logs where entity_id=$1",[job!.id]))[0]!.n,1);
    });
    await check(kind+' explicit retry preserves parent and acknowledgement; max attempts enforced',async()=>{
      const retryKey=randomUUID();
      const [retry]=await api.unsafe("insert into "+table+"(organization_id,consultation_id,requested_by,idempotency_key,request_payload,input_version,input_snapshot,input_hash,provenance,retry_of,retry_acknowledged_at) values($1,$2,$3,$4,$5::text::jsonb,1,$6::text::jsonb,$7,$8::text::jsonb,$9,clock_timestamp()) returning id",
        [org,id,admin,retryKey,JSON.stringify({...request,idempotencyKey:retryKey}),JSON.stringify(snapshot),'c'.repeat(64),values[7]!,job!.id]);
      for(let i=1;i<=3;i++) {
        const [r]=await worker.unsafe('select public.claim_'+kind+'_job() as j');assert.equal(r!.j.attempt,i);
        assert.equal((await worker.unsafe('select public.retry_'+kind+'_before_dispatch($1,$2) as ok',[retry!.id,r!.j.lock_token]))[0]!.ok,true);
        if(i<3)await owner('update '+table+" set run_after=clock_timestamp()-interval '1 second' where id=$1",[retry!.id]);
      }
      const [r]=await owner('select status,error_code,retry_of,retry_acknowledged_at from '+table+' where id=$1',[retry!.id]);
      assert.equal(r!.status,'FAILED');assert.equal(r!.error_code,'MAX_ATTEMPTS');assert.equal(r!.retry_of,job!.id);assert.ok(r!.retry_acknowledged_at);
    });
    await check(kind+' validated DB response stored atomically; terminal original cannot change',async()=>{
      const key=randomUUID();
      const [responseJob]=await api.unsafe(insert,[...values.slice(0,3),key,JSON.stringify({...request,idempotencyKey:key}),...values.slice(5)]);
      const [{j}]=await worker.unsafe('select public.claim_'+kind+'_job() as j');
      assert.equal(j.id,responseJob!.id);
      await worker.unsafe('select public.dispatch_'+kind+'_job($1,$2)',[j.id,j.lock_token]);
      const result={status:'SUCCEEDED',inputSnapshotHash:'c'.repeat(64),provenance:{kind:'MOCK',fixtureId:'SUCCESS'},
        schemaVersion:kind+'-result-v1',error:null,...(kind==='ai'?{mode:'SUMMARY_ONLY',configuration:{},reviewState:'UNREVIEWED_DRAFT',usage:null,validation:{status:'REVIEW_REQUIRED'},draft:{}}:{})};
      const finish='select public.finish_'+kind+'_job($1,$2,$3::text::jsonb,null'+(kind==='ai'?', $4, $5::text::jsonb':'')+') as ok';
      const extra=kind==='ai'?['M02A synthetic raw SQL fixture','{}']:[];
      await rejected(worker.unsafe(finish,[j.id,j.lock_token,JSON.stringify({...result,inputSnapshotHash:'d'.repeat(64)}),...extra]),'23514');
      assert.equal((await worker.unsafe(finish,[j.id,j.lock_token,JSON.stringify(result),...extra]))[0]!.ok,true);
      assert.equal((await worker.unsafe(finish,[j.id,j.lock_token,JSON.stringify(result),...extra]))[0]!.ok,false);
      await rejected(owner('update '+table+' set result=result where id=$1',[j.id]),'23514');
      if(kind==='ai') {
        assert.equal((await owner('select count(*)::int n from public.ai_job_responses where job_id=$1',[j.id]))[0]!.n,1);
        await rejected(owner("update public.ai_job_responses set raw_response='overwrite' where job_id=$1",[j.id]),'23514');
      }
    });
  }
  console.log('M02A real PostgreSQL checks passed: '+checks+'; SQL synthetic fixtures only; no Auth/API/Worker/provider success claim');
} catch(e) {
  console.error(safeFailure(e)); process.exitCode=1;
} finally {
  for(const sql of connections) await sql.end({timeout:2}).catch(()=>{process.exitCode=1;});
  // Only fixtures linked to this invocation's random organization IDs. No reset/seed/truncate.
  if(fixtureCreated) {
    try {
      await bootstrap.begin(async tx=>{
        const found=await tx.unsafe('select id from public.organizations where id in ($1,$2) and name like $3',[org,otherOrg,'%'+runId]);
        if(found.length!==2)throw Error('CLEANUP_TARGET_MISMATCH');
        for(const table of ['activations','locations','configurations']){
          await tx.unsafe('alter table file_storage.'+table+' disable trigger user');
          if(table==='configurations')await tx.unsafe('delete from file_storage.configurations where id=$1',['test-'+runId.replaceAll('-','')]);
          else await tx.unsafe('delete from file_storage.'+table+' where media_id in(select id from public.media_assets where organization_id=$1)',[org]);
          await tx.unsafe('alter table file_storage.'+table+' enable trigger user');
        }
        for(const table of ['final_report_requests','final_report_drafts','final_report_revisions','consultation_delete_requests',
          'ai_job_responses','ai_job_events','footprint_job_events','ai_jobs','footprint_jobs','ai_synthetic_approvals','footprint_synthetic_approvals',
          'audit_logs','media_assessments','footprint_slot_records','media_assets','visit_records','questionnaire_submissions','questionnaire_links',
          'consultation_concern_types','consultations','patients','auth_password_failures','app_users']) {
          await tx.unsafe('delete from public.'+table+' where organization_id in ($1,$2)',[org,otherOrg]);
        }
        await tx.unsafe('delete from public.organizations where id in ($1,$2)',[org,otherOrg]);
      });
      console.log('CLEANUP synthetic rows removed');
    }catch(e){console.error('CLEANUP FAILED: '+safeFailure(e));process.exitCode=1;}
  }
  for(const name of loginNames) {
    try { await owner('revoke connect on database outfoot_m02a from '+qid(name)); await owner('drop role '+qid(name)); }
    catch(e){console.error('CLEANUP ROLE FAILED: '+safeFailure(e));process.exitCode=1;}
  }
  for (const sql of [migration,bootstrap]) {
    await sql.end({timeout:2}).catch(e=>{console.error('CLEANUP CONNECTION FAILED: '+safeFailure(e));process.exitCode=1;});
  }
}
