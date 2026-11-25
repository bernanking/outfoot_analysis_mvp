/** Real row-lock checks on the new synthetic target, never an existing database. */
import {runAdminAccess,recordIsolation} from './admin-access-run.ts';
import {assertTargetConnection} from './admin-access-support.ts';
import {privateRead} from './files.ts';
import {join} from 'node:path';
import {randomBytes,randomUUID} from 'node:crypto';
import {parseAuthConfig} from '../../packages/server-adapters/src/auth/config.ts';
import type {PoolClient} from 'pg';
import type postgres from 'postgres';
await runAdminAccess('races',async(run,t,s)=>{
const check=run.check;
const ownedSessions=new Set<string>();
const resources:{owner?:postgres.Sql;ac?:PoolClient;cc?:PoolClient}={};
run.cleanup.push({name:'auth_rollback',run:async()=>{await resources.ac?.query('rollback');}},{name:'collector_rollback',run:async()=>{await resources.cc?.query('rollback');}},{name:'auth_release',run:async()=>{resources.ac?.release();}},{name:'collector_release',run:async()=>{resources.cc?.release();}},{name:'remove_owned_sessions',run:async()=>{if(resources.owner)for(const id of ownedSessions)await resources.owner`delete from staff_auth.session where id=${id} and "userId"=${s.admin.authId}`;}},{name:'owner_close',run:async()=>{await resources.owner?.end({timeout:2});}});
 const sql=resources.owner=await run.step(async()=>(t.connect(s)));
 const cfg=parseAuthConfig(JSON.parse(await run.step(async()=>(privateRead(join(t.dir,'auth.json'))))),'local');
 assertTargetConnection(cfg,s);const pools=await run.step(async()=>(recordIsolation(run,cfg)));
 const a=pools.auth,c=pools.collector,ac=resources.ac=await run.step(async()=>(a.connect())),cc=resources.cc=await run.step(async()=>(c.connect()));
 const aid=(await run.step(async()=>(ac.query('select pg_backend_pid() id')))).rows[0].id as number,cid=(await run.step(async()=>(cc.query('select pg_backend_pid() id')))).rows[0].id as number;
 const [u]=await run.step(async()=>(sql`select "authVersion" as version from staff_auth."user" where id=${s.admin.authId}`));
 const insert=(id:string,eid:string)=>run.step(async()=>{ownedSessions.add(id);return ac!.query('insert into staff_auth.session(id,"expiresAt",token,"updatedAt","userId","auditEventId","auditOccurredAt","authVersion") values($1,clock_timestamp()+interval \'1 hour\',$2,clock_timestamp(),$3,$4,clock_timestamp(),$5)',[id,randomBytes(32).toString('hex'),s.admin.authId,eid,u.version]);});
 async function blocked(waiter:number,blocker:number){
  for(let i=0;i<20;i++){const [r]=await run.step(async()=>(sql`select ${blocker}::int=any(pg_blocking_pids(${waiter}::int)) as blocked`));if(r.blocked)return true;await run.step(async()=>(new Promise(r=>setTimeout(r,20))));}return false;
 }
 run.details!.stage='ISSUANCE_FIRST';const eid=randomUUID(),id=randomUUID();
 await run.step(async()=>(cc.query('select staff_auth_audit.begin_request_login($1,$2)',[eid,s.admin.authId])));
 await run.step(async()=>(ac.query('begin')));await run.step(async()=>(insert(id,eid)));
 const reject=run.step(()=>cc.query('select staff_auth_audit.finish_request_login($1,$2)',[eid,'REJECTED'])).then(()=>({ok:true}),()=>({ok:false}));
 check(await run.step(async()=>(blocked(cid,aid))),'rejection_waits_for_issuance_transaction');
 await run.step(async()=>(ac.query('commit')));check((await run.step(async()=>(reject))).ok,'rejection_finishes_after_issuance_commit');
 await run.step(async()=>(ac.query('delete from staff_auth.session where "auditEventId"=$1 and "userId"=$2',[eid,s.admin.authId])));
 const [after]=await run.step(async()=>(sql`select (select count(*)::int from staff_auth.session where id=${id}) sessions,staff_auth_audit.request_login_result(${eid}::uuid) outcome`));
 check(after.sessions===0&&after.outcome==='FAILED','committed_issuance_rejected_and_cleaned');
 run.details!.stage='REJECTION_FIRST';const eid2=randomUUID(),id2=randomUUID();
 await run.step(async()=>(cc.query('select staff_auth_audit.begin_request_login($1,$2)',[eid2,s.admin.authId])));
 await run.step(async()=>(cc.query('begin')));await run.step(async()=>(cc.query('select staff_auth_audit.finish_request_login($1,$2)',[eid2,'REJECTED'])));
 await run.step(async()=>(ac.query('begin')));
 const late=insert(id2,eid2).then(()=>({ok:true,code:''}),error=>({ok:false,code:String(error.code)}));
 check(await run.step(async()=>(blocked(aid,cid))),'late_issuance_waits_for_rejection_transaction');
 await run.step(async()=>(cc.query('commit')));const outcome=await run.step(async()=>(late));check(!outcome.ok&&outcome.code==='42501','late_issuance_denied_after_rejection');await run.step(async()=>(ac.query('rollback')));
 const [absent]=await run.step(async()=>(sql`select (select count(*)::int from staff_auth.session where id=${id2}) sessions,(select count(*)::int from staff_auth_audit.events where event_id=${eid2}) events`));
 check(absent.sessions===0&&absent.events===0,'late_issuance_has_no_session_or_success_event');
 const retry=await run.step(async()=>(insert(randomUUID(),eid2).then(()=>({ok:true,code:''}),error=>({ok:false,code:String(error.code)}))));
 check(!retry.ok&&retry.code==='42501','already_rejected_attempt_cannot_issue_later');
});
