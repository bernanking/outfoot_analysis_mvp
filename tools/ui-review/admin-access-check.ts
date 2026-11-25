/** Actual BetterAuth/PostgreSQL checks, restricted to the separate synthetic target. */
import {runAdminAccess,recordIsolation} from './admin-access-run.ts';
import {assertTargetConnection,assertInjected,sameSessions,type SessionSnapshot} from './admin-access-support.ts';
import {privateRead} from './files.ts';
import {join} from 'node:path';
import {createApiDatabase,parseDatabaseConfig,createPostgresStaffDirectory,withApiRole} from '@outfoot/server-adapters';
import {createAuthRuntime,type AuthRuntime} from '../../packages/server-adapters/src/auth/runtime.ts';
import {parseAuthConfig} from '../../packages/server-adapters/src/auth/config.ts';
import {openAuthPool} from '../../packages/server-adapters/src/auth/pool.ts';
import {createAdminNetworkPolicy} from '../../apps/api/src/admin-network.ts';
import {createAdminRequestAccess} from '../../apps/api/src/admin-request-access.ts';
import {randomUUID} from 'node:crypto';
import {prepareAccountRecovery,type OriginalAccount} from './admin-access-lifecycle.ts';
import type postgres from 'postgres';

await runAdminAccess('check',async(run,target,state)=>{
const resources:{recovery?:Awaited<ReturnType<typeof prepareAccountRecovery>>;owner?:postgres.Sql;db?:ReturnType<typeof createApiDatabase>;auth?:AuthRuntime;collector?:Awaited<ReturnType<typeof openAuthPool>>;originalSessions?:SessionSnapshot[];sessionSnapshot?:()=>Promise<SessionSnapshot[]>}={};
const ownedSessions=new Set<string>();
const check=run.check;
run.cleanup.push(
 {name:'restore_original_role_status',run:async()=>{await resources.recovery?.restore();}},
 {name:'remove_owned_sessions',run:async()=>{if(resources.owner)for(const id of ownedSessions)await resources.owner`delete from staff_auth.session where id=${id} and "userId"=${state.admin.authId}`;}},
 {name:'preserve_existing_sessions',run:async()=>{if(resources.originalSessions&&resources.sessionSnapshot){const before=resources.originalSessions,after=await resources.sessionSnapshot();if(!sameSessions(before,after))throw Error('SESSION_CHANGED_OR_REMAINING');}}},
 {name:'auth_close',run:async()=>{await resources.auth?.close();}},
 {name:'collector_close',run:async()=>{await resources.collector?.end();}},
 {name:'api_close',run:async()=>{await resources.db?.close();}},
 {name:'owner_close',run:async()=>{await resources.owner?.end({timeout:2});}}
);
async function rejected(perform:()=>Promise<unknown>,name:string,expected:string){let denied=false;try{await run.step(async()=>(perform()));}catch(error){denied=error instanceof Error&&error.message===expected||!!error&&typeof error==='object'&&'code'in error&&error.code===expected;}check(denied,name);}
 const sql=resources.owner=await run.step(async()=>(target.connect(state)));
 const [empty]=await run.step(async()=>(sql`select (select count(*) from public.patients)::int patients,(select count(*) from public.consultations)::int consultations`));
 check(empty.patients===0&&empty.consultations===0,'empty_synthetic_business_scope');
 const config=parseAuthConfig(JSON.parse(await run.step(async()=>(privateRead(join(target.dir,'auth.json'))))),'local');
 const databaseConfig=parseDatabaseConfig(JSON.parse(await run.step(async()=>(privateRead(join(target.dir,'api.json'))))),'local');
 assertTargetConnection(config,state);assertTargetConnection(databaseConfig,state);check(true,'fixture_identity');await run.step(async()=>(recordIsolation(run,config)));
 const db=resources.db=createApiDatabase(databaseConfig);check((await run.step(async()=>(db.probe()))).state==='CONNECTED','database_probe');
 const database=db,directory=createPostgresStaffDirectory(database.sql);
 let policy=createAdminNetworkPolicy(['115.91.92.252']);const boundary=createAdminRequestAccess(()=>policy);
 const request=(address:string,path='/api/v1/me',cookie='')=>{const r=new Request(config.origin+path,{headers:cookie?{cookie}:{}});boundary.bind(r,address);return r;};
 const allowed=request('115.91.92.252','/api/v1/auth/login'),denied=request('192.0.2.1','/api/v1/auth/login');
 const lastLogin=async()=>{const [r]=await run.step(async()=>(withApiRole(database.sql,tx=>tx`select staff_auth_audit.last_login(${state.admin.authId}::uuid)::text as at`)));return r.at as string|null;};
 const rows=async()=>{const [r]=await run.step(async()=>(withApiRole(database.sql,tx=>tx`select staff_auth_audit.admin_records(${state.admin.userId}::uuid,${state.admin.organizationId}::uuid,'audit','{"limit":50}'::jsonb) as value`)));return r.value.records as {id:string;action:string;result:string}[];};
 const latest=async()=>{const [r]=await run.step(async()=>(sql`select event_id::text as id from staff_auth_audit.events where auth_id=${state.admin.authId} and kind='LOGIN_SUCCEEDED' order by occurred_at desc,event_id desc limit 1`));return r?.id as string|undefined;};
 const sessions=async():Promise<SessionSnapshot[]>=>Array.from(await sql<SessionSnapshot[]>`select id,"expiresAt"::text as "expiresAt" from staff_auth.session where "userId"=${state.admin.authId} order by id`);
 resources.sessionSnapshot=sessions;const originalSessions=resources.originalSessions=await run.step(async()=>(sessions()));
 const [original]=await run.step(async()=>(sql`select role,status from public.app_users where id=${state.admin.userId} and organization_id=${state.admin.organizationId}`));
 if(!original)throw Error('CHECK_ORIGINAL_ACCOUNT_MISSING');
 let mode:'normal'|'deny-second'|'fail-second'|'promote-second'='normal',reads=0,injections=0;let pendingObserved:boolean;
 const recovery=resources.recovery=await run.step(async()=>(prepareAccountRecovery(target.dir,run.runId,{userId:state.admin.userId,organizationId:state.admin.organizationId,authId:state.admin.authId,role:original.role as OriginalAccount['role'],status:original.status as OriginalAccount['status']},async value=>{
  await sql`update public.app_users set role=${value.role},status=${value.status} where id=${value.userId} and organization_id=${value.organizationId}`;
 })));
 run.details!.accountRecoveryFile=recovery.file;
 const auth=resources.auth=await run.step(async()=>(createAuthRuntime(config,{findByAuthUserId:async id=>{
  reads++;
  if(reads===2){
   const eid=await run.step(async()=>(latest()));if(!eid)throw Error('CHECK_PENDING_EVENT_MISSING');
   const issued=await run.step(async()=>(sql`select id from staff_auth.session where "auditEventId"=${eid} and "userId"=${state.admin.authId}`));
   for(const row of issued)if(!originalSessions!.some(s=>s.id===row.id))ownedSessions.add(row.id);
   if(mode!=='normal'){injections++;
   if(mode==='promote-second'){const [v]=await run.step(async()=>(sql`select staff_auth_audit.request_login_result(${eid}::uuid) as result`));pendingObserved=v.result==='UNKNOWN';}
   else{const entry=(await run.step(async()=>(rows()))).find(r=>r.id===eid);pendingObserved=entry?.action==='UNKNOWN'&&entry.result==='UNKNOWN';}
   if(mode==='deny-second')policy=createAdminNetworkPolicy(['192.0.2.200']);
   if(mode==='fail-second')throw Error('SYNTHETIC_FINAL_LOOKUP_FAILED');
   if(mode==='promote-second')await run.step(async()=>(recovery!.change(async()=>sql`update public.app_users set role='ADMIN' where id=${state.admin.userId} and organization_id=${state.admin.organizationId}`)));
   }
  }
  return directory.findByAuthUserId(id);
 }},async()=>{const at=await run.step(async()=>(lastLogin()));return at?new Date(at).toISOString():null;},boundary.access)));
 check(await run.step(async()=>(auth.probe())),'auth_probe');
 run.details!.stage='PRECREATE_DENIAL';reads=0;const before=await run.step(async()=>(sessions()));
 const bad=await run.step(async()=>(auth.login(state.admin.loginId,state.admin.password,denied)));
 check(bad.status===401&&bad.headers.getSetCookie().length===0,'admin_wrong_network_no_cookie');check(sameSessions(await run.step(async()=>(sessions())),before),'admin_wrong_network_no_session');
 run.details!.stage='APPROVED_LOGIN';reads=0;const ok=await run.step(async()=>(auth.login(state.admin.loginId,state.admin.password,allowed)));
 check(ok.status===200&&ok.headers.getSetCookie().length>0,'admin_allowed_network_login');
 const cookie=ok.headers.getSetCookie().map(v=>v.split(';')[0]).join('; '),headers=new Headers({cookie});
 const successId=await run.step(async()=>(latest()));check((await run.step(async()=>(rows()))).some(r=>r.id===successId&&r.action==='LOGIN_SUCCEEDED'&&r.result==='SUCCEEDED'),'approved_audit_success');
 if(!successId)throw Error('CHECK_APPROVED_EVENT_MISSING');
 const [issued]=await run.step(async()=>(sql`select id from staff_auth.session where "auditEventId"=${successId} and "userId"=${state.admin.authId}`));
 if(!issued)throw Error('CHECK_ISSUED_SESSION_MISSING');
 const priorLogin=await run.step(async()=>(lastLogin()));check(priorLogin!==null,'approved_last_login');
 run.details!.stage='DENIED_REFRESH';mode='normal';
 await run.step(async()=>(sql`update staff_auth.session set "expiresAt"=clock_timestamp()+interval '30 minutes',"updatedAt"=clock_timestamp()-interval '1 hour' where id=${issued.id} and "userId"=${state.admin.authId}`));
 const expiry=async()=>{const [r]=await run.step(async()=>(sql`select "expiresAt"::text at from staff_auth.session where id=${issued.id} and "userId"=${state.admin.authId}`));return r?.at as string|undefined;};
 const initialExpiry=await run.step(async()=>(expiry())),outside=request('192.0.2.1','/api/v1/me',cookie);
 const s=await run.step(async()=>(auth.session(headers,outside)));check(s.denied===true&&s.data===null&&s.headers.getSetCookie().length===0,'denied_session_private');
 check(!(await run.step(async()=>(auth.authenticator.authenticate(outside)))).ok,'denied_business_request');check(await run.step(async()=>(expiry()))===initialExpiry,'denied_request_does_not_extend_expiry');
 const inside=request('115.91.92.252','/api/v1/auth/session',cookie);const refreshed=await run.step(async()=>(auth.session(headers,inside)));
 check(refreshed.data!==null&&refreshed.headers.getSetCookie().length>0,'allowed_session_refresh');check(await run.step(async()=>(expiry()))!==initialExpiry,'allowed_expiry_extended');
 run.details!.stage='POSTCREATE_DENIAL';mode='deny-second';reads=0;pendingObserved=false;injections=0;const sessionsBefore=await run.step(async()=>(sessions()));
 const blocked=await run.step(async()=>(auth.login(state.admin.loginId,state.admin.password,allowed)));policy=createAdminNetworkPolicy(['115.91.92.252']);
 check(blocked.status===401&&blocked.headers.getSetCookie().length===0,'postcreate_denial_no_cookie');assertInjected(injections,pendingObserved);check(true,'single_pending_denial_injection');check(pendingObserved,'pending_audit_not_success');
 check(sameSessions(await run.step(async()=>(sessions())),sessionsBefore),'postcreate_denial_only_new_session_removed');const deniedId=await run.step(async()=>(latest()));
 check((await run.step(async()=>(rows()))).some(r=>r.id===deniedId&&r.action==='LOGIN_FAILED'&&r.result==='FAILED'),'postcreate_audit_failed');check(await run.step(async()=>(lastLogin()))===priorLogin,'denial_preserves_last_success');
 run.details!.stage='POSTCREATE_LOOKUP_ERROR';mode='fail-second';reads=0;pendingObserved=false;injections=0;
 await run.step(async()=>(rejected(()=>auth!.login(state.admin.loginId,state.admin.password,allowed),'final_lookup_error_fails','SYNTHETIC_FINAL_LOOKUP_FAILED')));
 assertInjected(injections,pendingObserved);check(true,'single_pending_lookup_failure_injection');
 check(sameSessions(await run.step(async()=>(sessions())),sessionsBefore),'lookup_error_session_removed');const failedId=await run.step(async()=>(latest()));
 check((await run.step(async()=>(rows()))).some(r=>r.id===failedId&&r.result==='FAILED'),'lookup_error_audit_failed');check(await run.step(async()=>(lastLogin()))===priorLogin,'lookup_error_preserves_last_success');
 run.details!.stage='PASSWORD_FAILURE';mode='normal';reads=0;
 const wrong=await run.step(async()=>(auth.login(state.admin.loginId,'synthetic-wrong-password',allowed)));check(wrong.status===401&&wrong.headers.getSetCookie().length===0,'password_mismatch_no_cookie');
 check((await run.step(async()=>(rows()))).some(r=>r.action==='LOGIN_FAILED'&&r.result==='FAILED'),'password_failure_projection_preserved');
 run.details!.stage='ROLE_CHANGE';
 // Only the newly created synthetic account is changed, then restored below.
 await run.step(async()=>(recovery.change(async()=>sql`update public.app_users set role='PRACTITIONER' where id=${state.admin.userId} and organization_id=${state.admin.organizationId}`)));
 reads=0;mode='normal';const practitioner=await run.step(async()=>(auth.login(state.admin.loginId,state.admin.password,denied)));
 check(practitioner.status===200,'practitioner_any_network');
 const promotionSessionsBefore=await run.step(async()=>(sessions()));mode='promote-second';reads=0;pendingObserved=false;injections=0;
 const promoted=await run.step(async()=>(auth.login(state.admin.loginId,state.admin.password,denied)));
 assertInjected(injections,pendingObserved);check(true,'single_pending_promotion_injection');
 check(promoted.status===401&&promoted.headers.getSetCookie().length===0,'promotion_during_login_denied');check(sameSessions(await run.step(async()=>(sessions())),promotionSessionsBefore),'promotion_removes_only_new_session');
 await run.step(async()=>(recovery.restore()));mode='normal';
 run.details!.stage='DATABASE_PERMISSIONS';const collector=resources.collector=await run.step(async()=>(openAuthPool(config,true)));
 await run.step(async()=>(rejected(()=>collector!.query('select * from staff_auth_audit.request_login_journal'),'collector_cannot_read_journal','42501')));
 const eid=randomUUID();await run.step(async()=>(collector.query('select staff_auth_audit.begin_request_login($1,$2)',[eid,state.admin.authId])));
 await run.step(async()=>(rejected(()=>collector!.query('select staff_auth_audit.finish_request_login($1,$2)',[eid,'APPROVED']),'cannot_approve_without_issued_session','42501')));
 await run.step(async()=>(collector.query('select staff_auth_audit.finish_request_login($1,$2)',[eid,'REJECTED'])));
 await run.step(async()=>(rejected(()=>collector!.query('select staff_auth_audit.finish_request_login($1,$2)',[eid,'APPROVED']),'cannot_approve_rejected_attempt','42501')));
 const [grants]=await run.step(async()=>(sql`select has_function_privilege('outfoot_api','staff_auth_audit.begin_request_login(uuid,uuid)','EXECUTE') api,has_function_privilege('outfoot_auth','staff_auth_audit.finish_request_login(uuid,text)','EXECUTE') auth`));
 check(grants.api===false&&grants.auth===false,'decision_functions_collector_only');
 await run.step(async()=>(rejected(()=>sql.begin(async tx=>{await run.step(async()=>(tx`set local role outfoot_owner`));await run.step(async()=>(tx`update staff_auth_audit.request_login_journal set stage='APPROVED' where event_id=${eid}`));throw Error('ROLLBACK_TEST_WRITE');}),'journal_immutable','42501')));
 const [journal]=await run.step(async()=>(sql`select count(*)::int n from staff_auth_audit.request_login_journal where event_id=${eid} and stage='APPROVED'`));check(journal.n===0,'journal_update_not_applied');
});
