import {runtimeScenarios} from './runtime-scenarios.ts';
import {adapterScenarios} from './adapter-scenarios.ts';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {apiConfigPath,prepareApi} from './api-local.ts';
import {parseDatabaseConfig,createApiDatabase} from '../../../packages/server-adapters/src/postgres/pool.ts';
import { loadTarget, connectTarget, safeFailure } from './target.ts';
let checks=0;
async function check(name:string,work:()=>Promise<unknown>) { console.log('CHECK '+name);await work();checks++;console.log('PASS '+name); }
// M02B SQL/adapter checks use only the independently attested M02A target.
try {
 const s=await loadTarget();
 const sql=await connectTarget(s,'outfoot_bootstrap');
 try {
  const rows=await sql.unsafe("select rolcanlogin,rolsuper,rolbypassrls,rolcreaterole,rolcreatedb,rolinherit from pg_roles where rolname='outfoot_api_connection'");
  console.log('INFO dedicated API role rows: '+rows.length);
  assert.equal(rows.length,1,'dedicated API connection role is missing');
  assert.deepEqual({...rows[0]}, {rolcanlogin:true,rolsuper:false,rolbypassrls:false,rolcreaterole:false,rolcreatedb:false,rolinherit:false});
  console.log('PASS dedicated API connection is limited and separate from owner');
  await check('dedicated role migration replay/checksum and concurrent migration exclusion',async()=>{
   const before=(await sql`select sha256 from outfoot_control.role_migrations`)[0].sha256;
   await prepareApi(s);await prepareApi(s);
   assert.equal((await sql`select sha256 from outfoot_control.role_migrations`)[0].sha256,before);
   await sql`select pg_advisory_lock(17002,1)`;
   try{await assert.rejects(prepareApi(s),{message:'MIGRATION_BUSY'});}finally{await sql`select pg_advisory_unlock(17002,1)`;}
  });
  const config=parseDatabaseConfig(JSON.parse(await readFile(apiConfigPath,'utf8')),'local');
  const db=createApiDatabase(config);
  try {
   assert.equal((await db.probe()).state,'CONNECTED');
   await assert.rejects(db.sql.unsafe('set role outfoot_owner'),{code:'42501'});
   await assert.rejects(db.sql.unsafe('set role outfoot_worker'),{code:'42501'});
   await assert.rejects(db.sql.unsafe('create table public.should_not_exist(id int)'),{code:'42501'});
   assert.equal((await db.sql.unsafe('select current_user as role'))[0].role,'outfoot_api_connection');
   await assert.rejects(db.sql.begin(async tx=>{await tx.unsafe('set local role outfoot_api');await tx.unsafe('select 1/0');}),{code:'22012'});
   assert.equal((await db.sql.unsafe('select current_user as role'))[0].role,'outfoot_api_connection');
   await assert.rejects(db.sql.begin(async tx=>{await tx.unsafe('set local role outfoot_api');await tx.unsafe('select pg_sleep(6)');}),{code:'57014'});
   assert.equal((await db.sql.unsafe('select current_user as role'))[0].role,'outfoot_api_connection');
   const mismatched=createApiDatabase({...config,identityToken:'10000000-0000-4000-8000-000000000001'});
   try {assert.equal((await mismatched.probe()).state,'TARGET_MISMATCH');}finally{await mismatched.close();}
   console.log('PASS actual pool identity/least privilege/rollback/timeout and role restoration');
   await check('pool pins transaction queries and bounds lock waits without leaking role/session state',async()=>{
    const results=await Promise.all(['first','second'].map(value=>db.sql.begin(async tx=>{
     await tx`set local role outfoot_api`;await tx`select set_config('outfoot.m02b_probe',${value},true)`;
     const pid=(await tx`select pg_backend_pid() pid`)[0].pid;await tx`select pg_sleep(0.05)`;
     assert.equal((await tx`select current_setting('outfoot.m02b_probe') value`)[0].value,value);
     assert.equal((await tx`select pg_backend_pid() pid`)[0].pid,pid);return pid;
    })));
    assert.equal(new Set(results).size,2);
    assert.equal((await db.sql`select current_user role`)[0].role,'outfoot_api_connection');
    await sql`select pg_advisory_lock(17002,9)`;
    try{await assert.rejects(db.sql.begin(tx=>tx`select pg_advisory_xact_lock(17002,9)`),{code:'55P03'});}
    finally{await sql`select pg_advisory_unlock(17002,9)`;}
   });
   await adapterScenarios(db.sql,sql,check);
   console.log('M02B adapter scenario count: '+checks);
  } finally {await db.close();}
  await runtimeScenarios(config,sql,check);
  assert.equal((await sql.unsafe("select count(*)::int n from pg_stat_activity where application_name='outfoot-node-api'"))[0].n,0);
  console.log('PASS API pool closed without leftover connections');
  console.log('M02B real PostgreSQL/production scenarios passed: '+checks+'; plus 3 foundational role/pool assertions; no real Auth/Storage/Worker');
 } finally {await sql.end({timeout:2});}
} catch(e) {console.error(safeFailure(e));process.exitCode=1;}
