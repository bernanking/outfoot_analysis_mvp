import assert from 'node:assert/strict';
import {readdir,unlink} from 'node:fs/promises';
import {join} from 'node:path';
import {ListObjectsV2Command} from '@aws-sdk/client-s3';
import {sourceTarget as source} from './target.ts';
import {createRestoreSuite} from './restore-suite.ts';
import {migrationFiles} from '../../db/postgres/tools/migrate.ts';
import {dbRoot,digest} from '../../db/postgres/tools/mapping.ts';
import {readFile} from 'node:fs/promises';
import {fail} from './e2e-support.ts';
let stage='finish';
try{
 const suites=[createRestoreSuite('restore'),createRestoreSuite('history')],results=[];
 for(const target of [source,...suites.map(s=>s.restored)]){
  stage=target.kind;const s=await target.up();await target.waitServices(s);const db=await target.connect(s);
  try{
   const rows=await db`select (select count(*) from organizations)::int organizations,(select count(*) from patients)::int patients,(select count(*) from consultations)::int consultations,(select count(*) from app_users)::int users,(select count(*) from staff_auth.session)::int sessions,(select count(*) from staff_auth."user")::int auth_users,(select count(*) from staff_auth.account)::int accounts,(select count(*) from staff_auth.account_requests)::int account_requests,(select count(*) from staff_auth_audit.events)::int events,(select count(*) from staff_auth_audit.archive_events)::int archives,(select count(*) from staff_auth_audit.archive_batches)::int batches,(select count(*) from staff_auth_audit.archive_approvals)::int approvals,(select count(*) from footprint_jobs)::int footprint,(select count(*) from ai_jobs)::int ai,(select count(*) from media_assets)::int media,(select count(*) from file_storage.locations)::int locations,(select count(*) from pg_trigger where tgenabled='D')::int disabled_triggers,(select count(*) from pg_proc where proname like 'm06a_%' or proname like 'm06b_%' or proname like 'm06c_%')::int fault_functions,(select count(*) from pg_constraint where conname like 'm06b_%' or conname like 'm06c_%')::int fault_constraints`;
   assert.ok(Object.values(rows[0]!).every(v=>v===0));
   const applied=Array.from(await db`select name,sha256 from outfoot_migrations.applied order by name`,r=>({...r}));assert.deepEqual(applied,(await migrationFiles()).map(f=>({name:f.name,sha256:f.sha256})));
   const roleFiles=(await readdir(join(dbRoot,'role-migrations'))).filter(n=>n.endsWith('.sql')).sort();assert.deepEqual(Array.from(await db`select name,sha256 from outfoot_control.role_migrations order by name`,r=>({...r})),await Promise.all(roleFiles.map(async name=>({name,sha256:digest(await readFile(join(dbRoot,'role-migrations',name),'utf8'))}))));
  }finally{await db.end({timeout:2});}
  const client=await target.s3Client(s);try{for(const Bucket of Object.values(target.buckets))assert.equal((await client.send(new ListObjectsV2Command({Bucket,MaxKeys:1}))).Contents?.length??0,0);}finally{client.destroy();}
  assert.equal((await readdir(target.dir)).filter(n=>n.startsWith('fixture-')||n==='restore.sql').length,0);
  for(const n of await readdir(join(target.dir,'certs')))if(/\.(srl|csr|ext)$/.test(n))await unlink(join(target.dir,'certs',n));
  const containers=(await target.docker(['ps','-aq','--filter','label=outfoot.token='+s.token])).split('\n').filter(Boolean);assert.equal(containers.length,5);
  const volumes=(await target.docker(['volume','ls','-q','--filter','label=outfoot.token='+s.token])).split('\n').filter(Boolean);assert.equal(volumes.length,6);
  const start=Date.now();await target.stop(s);const state=await target.status(s);for(const item of Object.values(state.services) as {running:boolean;exitCode:number}[]){assert.equal(item.running,false);assert.equal(item.exitCode,0);}
  results.push({target:target.kind,rows:0,objects:0,faults:0,services:5,volumes:6,exitCode:0,stopSeconds:(Date.now()-start)/1000});console.log('CLEAN '+target.kind+' rows/objects/faults0; five services exit0; six volumes preserved');
 }
 for(const suite of suites){const c=await suite.loadControl();assert.equal(c.phase,'CLEANED');assert.equal((await readdir(suite.bundle(c))).length,0);assert.equal((await readdir(suite.controlDir)).filter(n=>['scenario.json','browser.png','catalog-proof.json'].includes(n)).length,0);await suite.privateWrite(join(suite.controlDir,'control.json'),{...c,key:''});}
 await suites[0]!.privateWrite(join(suites[0]!.controlDir,'finish-results.json'),{results,at:new Date().toISOString()});console.log('CLEAN sensitive backup/key/session copies and one-time signing keys; resumable private settings retained');
}catch(e){fail(e,stage);}
