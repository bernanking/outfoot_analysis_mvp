import assert from 'node:assert/strict';
import {readdir,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {ListObjectsV2Command} from '@aws-sdk/client-s3';
import {load,attest,connect,s3Client,buckets,dir,docker,stop,status} from './target.ts';
import {migrationFiles} from '../../db/postgres/tools/migrate.ts';
import {dbRoot,digest} from '../../db/postgres/tools/mapping.ts';
try{
 const s=await load();await attest(s);const sql=await connect(s);
 try{
  const [r]=await sql`select (select count(*) from organizations)::int organizations,(select count(*) from app_users)::int users,(select count(*) from staff_auth.session)::int sessions,(select count(*) from staff_auth."user")::int auth_users,(select count(*) from staff_auth.account)::int auth_accounts,(select count(*) from staff_auth_audit.events)::int auth_events,(select count(*) from footprint_jobs where status in('QUEUED','RUNNING'))::int footprint,(select count(*) from ai_jobs where status in('QUEUED','RUNNING'))::int ai,(select count(*) from pg_trigger where tgenabled='D')::int disabled_triggers,(select count(*) from pg_proc where proname like 'm06a_%' or proname like 'm06b_%')::int fault_functions,(select count(*) from pg_constraint where conname like 'm06b_%')::int fault_constraints`;
  assert.ok(Object.values(r!).every(v=>v===0));
  const applied=await sql`select name,sha256 from outfoot_migrations.applied order by name`;
  assert.deepEqual(Array.from(applied,r=>({...r})),(await migrationFiles()).map(f=>({name:f.name,sha256:f.sha256})));
  const roles=await sql`select name,sha256 from outfoot_control.role_migrations order by name`;
  const files=(await readdir(join(dbRoot,'role-migrations'))).filter(n=>n.endsWith('.sql')).sort();
  assert.deepEqual(Array.from(roles,r=>({...r})),await Promise.all(files.map(async name=>({name,sha256:digest(await readFile(join(dbRoot,'role-migrations',name),'utf8'))}))));
  console.log('CLEAN '+JSON.stringify({...r,migrations:applied.length,roleMigrations:roles.length}));
 }finally{await sql.end({timeout:2});}
 const client=await s3Client(s);try{for(const bucket of Object.values(buckets)){const r=await client.send(new ListObjectsV2Command({Bucket:bucket,MaxKeys:1}));assert.equal(r.Contents?.length??0,0);}}finally{client.destroy();}
 assert.equal((await readdir(dir)).filter(n=>n.startsWith('fixture-')).length,0);
 const containers=(await docker(['ps','-aq','--filter','label=outfoot.token='+s.token])).split('\n').filter(Boolean);assert.equal(containers.length,5);
 const volumes=(await docker(['volume','ls','-q','--filter','label=outfoot.token='+s.token])).split('\n').filter(Boolean);assert.equal(volumes.length,6);
 await stop(s);const final=await status(s);
 for(const v of Object.values(final.services) as {running:boolean;exitCode:number}[]){assert.equal(v.running,false);assert.equal(v.exitCode,0);}
 console.log('CLEAN owned objects/fixture manifests/temporary containers/volumes; 5 services stopped exit0; 6 resumable volumes preserved');
}catch{console.error('M06A_FINISH_FAILED');process.exitCode=1;}
