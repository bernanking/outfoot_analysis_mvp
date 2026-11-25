/** Regression: stale RR snapshots must not bypass the new synthetic login fence. */
import {runAdminAccess,recordIsolation} from './admin-access-run.ts';
import {assertTargetConnection,classifyInsertion,type SqlFailure} from './admin-access-support.ts';
import {privateRead} from './files.ts';
import {join} from 'node:path';
import {randomBytes,randomUUID} from 'node:crypto';
import {parseAuthConfig} from '../../packages/server-adapters/src/auth/config.ts';
import type {PoolClient} from 'pg';
await runAdminAccess('isolation',async(run,t,s)=>{
const resources:{owner?:Awaited<ReturnType<typeof t.connect>>;client?:PoolClient}={};
const results:{scenario:string;inserted:boolean;denied:boolean;failure:SqlFailure|null;rolledBack:boolean}[]=[];run.details!.scenarios=results;
run.cleanup.push({name:'auth_rollback',run:async()=>{await resources.client?.query('rollback');}},{name:'auth_release',run:async()=>{resources.client?.release();}},{name:'owner_close',run:async()=>{await resources.owner?.end({timeout:2});}});
 const owner=resources.owner=await run.step(async()=>(t.connect(s)));const cfg=parseAuthConfig(JSON.parse(await run.step(async()=>(privateRead(join(t.dir,'auth.json'))))),'local');
 assertTargetConnection(cfg,s);const pools=await run.step(async()=>(recordIsolation(run,cfg)));
 const a=pools.auth,c=pools.collector,client=resources.client=await run.step(async()=>(a.connect()));
 const [u]=await run.step(async()=>(owner`select "authVersion" version from staff_auth."user" where id=${s.admin.authId}`));
 for(const scenario of ['snapshot_after_pending','snapshot_before_pending']){
  const eid=randomUUID();
  if(scenario==='snapshot_after_pending')await run.step(async()=>(c.query('select staff_auth_audit.begin_request_login($1,$2)',[eid,s.admin.authId])));
  await run.step(async()=>(client.query('begin isolation level repeatable read')));await run.step(async()=>(client.query('select count(*) from staff_auth.session')));
  if(scenario==='snapshot_before_pending')await run.step(async()=>(c.query('select staff_auth_audit.begin_request_login($1,$2)',[eid,s.admin.authId])));
  await run.step(async()=>(c.query('select staff_auth_audit.finish_request_login($1,$2)',[eid,'REJECTED'])));
  const isolation=await run.step(async()=>(client.query("select current_setting('transaction_isolation') as isolation")));
  run.isolation[scenario]=isolation.rows[0].isolation;
  const result={scenario,inserted:false,denied:false,failure:null as SqlFailure|null,rolledBack:false};results.push(result);
  try{await run.step(async()=>(client.query('insert into staff_auth.session(id,"expiresAt",token,"updatedAt","userId","auditEventId","auditOccurredAt","authVersion") values($1,clock_timestamp()+interval \'1 hour\',$2,clock_timestamp(),$3,$4,clock_timestamp(),$5)',[randomUUID(),randomBytes(32).toString('hex'),s.admin.authId,eid,u.version])));Object.assign(result,classifyInsertion({inserted:true}));}
  catch(error){Object.assign(result,classifyInsertion({inserted:false,error}));}
  finally{await run.step(async()=>(client.query('rollback')));result.rolledBack=true;}
  run.check(result.denied&&run.isolation[scenario]==='repeatable read',scenario+'_guarded');
 }
});
