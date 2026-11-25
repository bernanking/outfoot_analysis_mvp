import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {createAdminRecordsService,type StaffPrincipal,type StaffRecord} from '@outfoot/api-core';
import type {AuthConfig} from './config.ts';
import {createAuthRuntime} from './runtime.ts';
type AuditStage='PENDING'|'APPROVED'|'REJECTED';
const fx=vi.hoisted(()=>({sessions:new Map<string,string>(),sessionAttempts:new Map<string,string>(),events:[] as string[],stages:[] as {id:string;stage:AuditStage}[],afterCreate:undefined as (()=>void)|undefined,deleted:[] as unknown[][],refreshes:0,deleteFails:false,beforeRefresh:undefined as (()=>void)|undefined,auditReady:true,insertFenceReady:true,insertFenceType:7,insertFenceConditional:false,failStage:undefined as AuditStage|undefined,unknownStage:undefined as AuditStage|undefined,createUnknown:false,handlerStatus:200,authIsolation:'read committed',collectorIsolation:'read committed'}));
// External password/session engine and PG only are replaced. Production access
// hooks, AsyncLocalStorage, current-role lookup, cookie filtering and cleanup run.
vi.mock('./pool.ts',()=>({openAuthPool:async(_config:unknown,collector=false)=>({end:async()=>{},query:async(sql:string,params:unknown[])=>{
 if(sql.startsWith("select current_setting('transaction_isolation')"))return {rows:[{isolation:collector?fx.collectorIsolation:fx.authIsolation}]};
 if(sql.startsWith('select staff_auth.admit_login'))return {rows:[{allowed:true}]};
 if(sql.startsWith('select has_function_privilege'))return {rows:[{ok:(!sql.includes('begin_request_login')||fx.auditReady)&&(!sql.includes('pg_trigger')||fx.insertFenceReady)&&(!sql.includes('t.tgtype=7')||fx.insertFenceType===7)&&(!sql.includes('t.tgqual is null')||!fx.insertFenceConditional)}]};
 if(sql.startsWith('select "auditEventId"'))return {rows:[]};
 if(sql.startsWith('select staff_auth_audit.begin_request_login')||sql.startsWith('select staff_auth_audit.finish_request_login')){
  const id=String(params[0]),stage=sql.includes('.begin_')?'PENDING':params[1] as AuditStage;
  if(fx.failStage===stage)throw Error('synthetic audit unavailable: '+stage);
  fx.stages.push({id,stage});if(fx.unknownStage===stage)throw Error('synthetic audit commit unknown: '+stage);return {rows:[]};
 }
 if(sql.startsWith('delete from staff_auth.session')){fx.deleted.push(params);if(fx.deleteFails)throw Error('synthetic cleanup unavailable');for(const [id,user] of fx.sessions)if(user===params[1]&&(sql.includes('"auditEventId"')?fx.sessionAttempts.get(id)===params[0]:id===params[0]))fx.sessions.delete(id);return {rowCount:1};}
 throw Error('unexpected synthetic SQL');
}})}));
vi.mock('@better-auth/kysely-adapter',()=>({createKyselyAdapter:async()=>({kysely:{},transaction:{}}),kyselyAdapter:()=>()=>({findOne:async()=>({id:'00000000-0000-4000-8000-000000000001',authVersion:1})})}));
type SyntheticSession={userId:string;id?:string;auditEventId?:string};
type SyntheticOptions={database:(options:unknown)=>{findOne:(input:{model:string;where:{field:string}[]})=>Promise<unknown>};databaseHooks:{session:{create:{before:(session:SyntheticSession)=>Promise<{data:SyntheticSession}>,after:(session:SyntheticSession)=>Promise<void>},update?:{before:(session:object)=>Promise<unknown>}}}};
vi.mock('better-auth',()=>({betterAuth:(options:SyntheticOptions)=>{
 return {handler:async()=>{
  await options.database(options).findOne({model:'user',where:[{field:'username'}]});
  const before=await options.databaseHooks.session.create.before({userId:'00000000-0000-4000-8000-000000000001'});
  const session={...before.data,id:'new-session'};fx.sessions.set(session.id,session.userId);
  fx.events.push(session.auditEventId!);fx.sessionAttempts.set(session.id,session.auditEventId!);
  if(fx.createUnknown)throw Error('synthetic session commit unknown');
  await options.databaseHooks.session.create.after(session);fx.afterCreate?.();
  return new Response(null,{status:fx.handlerStatus,headers:{'set-cookie':'synthetic-session=new-session; HttpOnly; Secure'}});
 },api:{getSession:async(input:{query?:{disableRefresh?:boolean};returnHeaders?:boolean})=>{
  if(!input.query?.disableRefresh){fx.beforeRefresh?.();try{await options.databaseHooks.session.update?.before({expiresAt:new Date('2030-01-01T00:00:00Z')});}catch{throw Error('synthetic engine INTERNAL_SERVER_ERROR');}fx.refreshes++;}
  const response={user:{id:'00000000-0000-4000-8000-000000000001',username:'synthetic'},session:{id:'old-session',expiresAt:new Date('2030-01-01T00:00:00Z')}};
  return input.returnHeaders?{response,headers:input.query?.disableRefresh?new Headers():new Headers({'set-cookie':'synthetic-refresh=must-not-leak'})}:response;
 },signOut:async()=>({headers:new Headers({'set-cookie':'synthetic-session=; Max-Age=0'})})}};
}}));
const record:StaffRecord={authUserId:'00000000-0000-4000-8000-000000000001',appUserId:'00000000-0000-4000-8000-000000000002',organizationId:'00000000-0000-4000-8000-000000000003',organizationName:'Synthetic',organizationStatus:'ACTIVE',role:'ADMIN',status:'ACTIVE',loginId:'synthetic',displayName:'Synthetic',passwordChangeRequired:false};
const config={origin:'https://synthetic.invalid',secret:'synthetic-unused-secret',expiresIn:3600,updateAge:600,loginWindowSeconds:60,loginMax:10} as AuthConfig;
let afterLastLogin:(()=>void)|undefined;let current:StaffRecord;let reads:number;let failingRead:number|undefined;let policyAllowed:boolean;let runtime:Awaited<ReturnType<typeof createAuthRuntime>>|undefined;
const trusted=new Request(config.origin+'/api/v1/me');
const access=(p:StaffPrincipal,r:Request|undefined)=>p.role==='PRACTITIONER'||r===trusted&&policyAllowed;
async function start(withPolicy=true){
 runtime=await createAuthRuntime(config,{findByAuthUserId:async()=>{reads++;if(reads===failingRead)throw Error('synthetic DB unavailable');return {...current};}},async()=>{afterLastLogin?.();return null;},withPolicy?access:undefined);
 return runtime;
}
beforeEach(()=>{fx.sessions.clear();fx.sessions.set('unrelated-session','other-user');fx.sessionAttempts.clear();fx.events=[];fx.stages=[];fx.deleted=[];fx.refreshes=0;fx.deleteFails=false;fx.beforeRefresh=undefined;fx.afterCreate=undefined;fx.auditReady=true;fx.insertFenceReady=true;fx.insertFenceType=7;fx.insertFenceConditional=false;fx.failStage=undefined;fx.unknownStage=undefined;fx.createUnknown=false;fx.handlerStatus=200;fx.authIsolation='read committed';fx.collectorIsolation='read committed';current={...record};reads=0;failingRead=undefined;policyAllowed=true;afterLastLogin=undefined;});
afterEach(async()=>{await runtime?.close();runtime=undefined;});
describe('optional request access at authentication boundaries',()=>{
 it.each(['missing','untrusted','policy-denied'])('blocks ADMIN before session creation: %s',async mode=>{
  const a=await start();if(mode==='policy-denied')policyAllowed=false;
  const r=await a.login('synthetic','synthetic-password',mode==='missing'?undefined:mode==='untrusted'?new Request(trusted):trusted);
  expect(r.status).toBe(401);expect(r.headers.getSetCookie()).toEqual([]);expect([...fx.sessions.keys()]).toEqual(['unrelated-session']);
 });
 it.each(['ADMIN','PRACTITIONER'] as const)('preserves permitted %s login and returns only the session cookie',async role=>{
  current.role=role;const a=await start();const r=await a.login('synthetic','synthetic-password',role==='ADMIN'?trusted:undefined);
  expect(r.status).toBe(200);expect(r.headers.getSetCookie()).toHaveLength(1);expect(fx.sessions.has('new-session')).toBe(true);
 });
 it('removes only the newly issued session if role changes to ADMIN during creation',async()=>{
  current.role='PRACTITIONER';fx.afterCreate=()=>{current.role='ADMIN';};const a=await start();
  const r=await a.login('synthetic','synthetic-password');expect(r.status).toBe(401);expect(r.headers.getSetCookie()).toEqual([]);
  expect([...fx.sessions.keys()]).toEqual(['unrelated-session']);expect(fx.deleted).toEqual([[fx.events[0],record.authUserId]]);
 });
 it('rechecks a policy revoked while creating the session',async()=>{
  fx.afterCreate=()=>{policyAllowed=false;};const a=await start();const r=await a.login('synthetic','synthetic-password',trusted);
  expect(r.status).toBe(401);expect(r.headers.getSetCookie()).toEqual([]);expect(fx.sessions.has('new-session')).toBe(false);
 });
 it('removes the new session and never returns cookies if the final role lookup fails',async()=>{
  failingRead=2;const a=await start();await expect(a.login('synthetic','synthetic-password',trusted)).rejects.toThrow();
  expect(fx.sessions.has('new-session')).toBe(false);expect(fx.sessions.has('unrelated-session')).toBe(true);
 });
 it.each(['INACTIVE','PENDING'] as const)('does not grant a session after current account status changes to %s',async status=>{
  fx.afterCreate=()=>{current.status=status;};const a=await start();const r=await a.login('synthetic','synthetic-password',trusted);
  expect(r.status).toBe(401);expect(r.headers.getSetCookie()).toEqual([]);expect(fx.sessions.has('new-session')).toBe(false);
 });
 it('fails closed without retrying or returning a cookie if new-session cleanup fails',async()=>{
  current.role='PRACTITIONER';fx.afterCreate=()=>{current.role='ADMIN';};fx.deleteFails=true;const a=await start();
  await expect(a.login('synthetic','synthetic-password')).rejects.toThrow('AUTH_LOGIN_RECOVERY_INCOMPLETE');expect(fx.deleted).toHaveLength(1);
 });
 it('does not extend session expiry through denied ADMIN session or business requests',async()=>{
  const a=await start();await a.session(new Headers());await a.authenticator.authenticate(new Request(trusted));expect(fx.refreshes).toBe(0);
 });
 it.each(['ADMIN','PRACTITIONER'] as const)('allows verified %s session refresh',async role=>{
  current.role=role;const a=await start();const s=await a.session(new Headers(),role==='ADMIN'?trusted:undefined);
  expect(s.data?.authUserId).toBe(record.authUserId);expect(s.headers.getSetCookie()).toHaveLength(1);expect(fx.refreshes).toBe(1);
 });
 it.each(['policy','role'])('checks permission at the refresh write boundary: %s',async change=>{
  if(change==='role')current.role='PRACTITIONER';
  fx.beforeRefresh=()=>{if(change==='policy')policyAllowed=false;else current.role='ADMIN';};
  const a=await start();const s=await a.session(new Headers(),change==='policy'?trusted:undefined);
  expect(s.data).toBeNull();expect(s.denied).toBe(true);expect(s.headers.getSetCookie()).toEqual([]);expect(fx.refreshes).toBe(0);
 });
 it.each(['policy','role'])('rejects a business request when access changes at refresh: %s',async change=>{
  if(change==='role')current.role='PRACTITIONER';
  fx.beforeRefresh=()=>{if(change==='policy')policyAllowed=false;else current.role='ADMIN';};
  const a=await start();const r=await a.authenticator.authenticate(change==='policy'?trusted:new Request(trusted));
  expect(r).toEqual({ok:false,code:'AUTH_INVALID',reason:'INVALID_TOKEN'});expect(fx.refreshes).toBe(0);
 });
 it.each(['ADMIN','PRACTITIONER'] as const)('preserves rolling session refresh for permitted %s business requests',async role=>{
  current.role=role;const a=await start();const r=await a.authenticator.authenticate(role==='ADMIN'?trusted:new Request(trusted));
  expect(r.ok).toBe(true);expect(fx.refreshes).toBe(1);
 });
 it('preserves refresh in the default mode without an access policy',async()=>{
  const a=await start(false);expect((await a.session(new Headers())).data).not.toBeNull();expect(fx.refreshes).toBe(1);
 });
 it('allows conditional logout without refreshing the denied session',async()=>{
  const a=await start();const h=await a.logout(new Headers(),'old-session');expect(h.getSetCookie()).toHaveLength(1);expect(fx.refreshes).toBe(0);
 });
 it('keeps existing default behavior when no policy is supplied',async()=>{
  const a=await start(false);expect((await a.login('synthetic','synthetic-password')).status).toBe(200);
 });
 it.each([undefined,new Request(trusted)])('does not return ADMIN session data or refreshed cookies without a trusted request',async r=>{
  const a=await start();const s=await a.session(new Headers(),r);
  expect(s.data).toBeNull();expect(s.denied).toBe(true);expect(s.headers.getSetCookie()).toEqual([]);
 });
 it.each(['policy','role'])('rechecks access after waiting for last-login metadata: %s',async change=>{
  if(change==='role')current.role='PRACTITIONER';
  afterLastLogin=()=>{if(change==='policy')policyAllowed=false;else current.role='ADMIN';};
  const a=await start();const s=await a.session(new Headers(),change==='policy'?trusted:undefined);
  expect(s.data).toBeNull();expect(s.denied).toBe(true);expect(s.headers.getSetCookie()).toEqual([]);
 });
 it('allows current PRACTITIONER session lookup without an IP restriction',async()=>{
  current.role='PRACTITIONER';const a=await start();expect((await a.session(new Headers())).data?.authUserId).toBe(record.authUserId);
 });
 it('checks current role again for every authenticated business request',async()=>{
  const a=await start();const untrusted=new Request(trusted);
  expect(await a.authenticator.authenticate(untrusted)).toEqual({ok:false,code:'AUTH_INVALID',reason:'INVALID_TOKEN'});
  expect((await a.authenticator.authenticate(trusted)).ok).toBe(true);
  current.role='PRACTITIONER';expect((await a.authenticator.authenticate(untrusted)).ok).toBe(true);
  current.role='ADMIN';expect((await a.authenticator.authenticate(untrusted)).ok).toBe(false);
 });
});

// Models the documented append-only projection, not PostgreSQL execution. The
// independent DB integration must validate the SQL implementation of this rule.
function visibleOutcome(id:string){
 const stages=fx.stages.filter(s=>s.id===id).map(s=>s.stage);
 return stages.includes('REJECTED')?'FAILED':!stages.includes('PENDING')||stages.includes('APPROVED')?'SUCCEEDED':'UNKNOWN';
}
describe('request login final audit outcome',()=>{
 it('never exposes issuance as a success while the final decision is pending',async()=>{
  const pending:string[]=[];fx.afterCreate=()=>{pending.push(visibleOutcome(fx.events[0]!));};
  const a=await start();expect((await a.login('synthetic','synthetic-password',trusted)).status).toBe(200);
  expect(pending).toEqual(['UNKNOWN']);expect(fx.stages.map(s=>s.stage)).toEqual(['PENDING','APPROVED']);expect(visibleOutcome(fx.events[0]!)).toBe('SUCCEEDED');
 });
 it('preserves the original issued event and appends rejection on final policy denial',async()=>{
  fx.afterCreate=()=>{policyAllowed=false;};const a=await start();
  expect((await a.login('synthetic','synthetic-password',trusted)).status).toBe(401);
  expect(fx.events).toHaveLength(1);expect(fx.stages.map(s=>s.stage)).toEqual(['PENDING','REJECTED']);expect(visibleOutcome(fx.events[0]!)).toBe('FAILED');
 });
 it('does not register or finalize a login rejected before creation',async()=>{
  const a=await start();expect((await a.login('synthetic','synthetic-password')).status).toBe(401);expect(fx.stages).toEqual([]);
 });
 it('preserves legacy login without new audit functions',async()=>{
  fx.auditReady=false;const a=await start(false);expect((await a.login('synthetic','synthetic-password')).status).toBe(200);expect(fx.stages).toEqual([]);
 });
 it('refuses access-enabled startup if the new audit migration or grants are missing',async()=>{
  fx.auditReady=false;await expect(start()).rejects.toThrow('AUTH_START_FAILED');expect(fx.sessions.has('new-session')).toBe(false);
 });
 it('refuses access-enabled startup if the session insertion fence is absent or disabled',async()=>{
  fx.insertFenceReady=false;await expect(start()).rejects.toThrow('AUTH_START_FAILED');
 });
 it.each([5,6,11])('rejects a same-named trigger with incorrect event, timing or row scope: %s',async type=>{
  fx.insertFenceType=type;await expect(start()).rejects.toThrow('AUTH_START_FAILED');
 });
 it('rejects a conditional fence that can skip rows, including WHEN(false)',async()=>{
  fx.insertFenceConditional=true;await expect(start()).rejects.toThrow('AUTH_START_FAILED');
 });
 it('reports failed readiness after audit capability is lost',async()=>{
  const a=await start();fx.auditReady=false;expect(await a.probe()).toBe(false);
 });
 it('rejects and removes the attempt if the engine returns an error response after creation',async()=>{
  fx.handlerStatus=503;const a=await start();const result=await a.login('synthetic','synthetic-password',trusted);
  expect(result.status).toBe(503);expect(result.headers.getSetCookie()).toEqual([]);expect(visibleOutcome(fx.events[0]!)).toBe('FAILED');expect(fx.sessions.has('new-session')).toBe(false);
 });
 it('rejects and deletes by attempt identity if session commit loses its acknowledgement',async()=>{
  fx.sessions.set('same-user-existing-session',record.authUserId);fx.sessionAttempts.set('same-user-existing-session','different-attempt');
  fx.createUnknown=true;const a=await start();await expect(a.login('synthetic','synthetic-password',trusted)).rejects.toThrow('synthetic session commit unknown');
  expect(visibleOutcome(fx.events[0]!)).toBe('FAILED');expect(fx.sessions.has('new-session')).toBe(false);expect(fx.sessions.has('unrelated-session')).toBe(true);expect(fx.sessions.has('same-user-existing-session')).toBe(true);
 });
 it('still appends rejection when session cleanup fails',async()=>{
  fx.afterCreate=()=>{policyAllowed=false;};fx.deleteFails=true;const a=await start();
  await expect(a.login('synthetic','synthetic-password',trusted)).rejects.toThrow('AUTH_LOGIN_RECOVERY_INCOMPLETE');
  expect(visibleOutcome(fx.events[0]!)).toBe('FAILED');expect(fx.sessions.has('new-session')).toBe(true);expect(fx.deleted).toHaveLength(1);
 });
 it('keeps an unknown outcome and still deletes the session when rejection cannot be recorded',async()=>{
  fx.afterCreate=()=>{policyAllowed=false;};fx.failStage='REJECTED';const a=await start();
  await expect(a.login('synthetic','synthetic-password',trusted)).rejects.toThrow('AUTH_LOGIN_RECOVERY_INCOMPLETE');
  expect(visibleOutcome(fx.events[0]!)).toBe('UNKNOWN');expect(fx.sessions.has('new-session')).toBe(false);expect(fx.deleted).toHaveLength(1);
 });
 it('keeps both recovery errors rather than replacing one with another',async()=>{
  fx.afterCreate=()=>{policyAllowed=false;};fx.failStage='REJECTED';fx.deleteFails=true;const a=await start();
  const error=await a.login('synthetic','synthetic-password',trusted).catch(e=>e) as AggregateError;
  expect(error).toBeInstanceOf(AggregateError);expect(error.errors.map((e:Error)=>e.message)).toEqual(['AUTH_REQUEST_DENIED','synthetic audit unavailable: REJECTED','synthetic cleanup unavailable']);
 });
 it.each(['PENDING','APPROVED','REJECTED'] as const)('does not return success or retry an unknown %s commit',async stage=>{
  fx.unknownStage=stage;if(stage==='REJECTED')fx.afterCreate=()=>{policyAllowed=false;};const a=await start();
  await expect(a.login('synthetic','synthetic-password',trusted)).rejects.toThrow();
  expect(fx.stages.filter(s=>s.stage===stage)).toHaveLength(1);expect(fx.sessions.has('new-session')).toBe(false);
  if(fx.events.length)expect(visibleOutcome(fx.events[0]!)).toBe('FAILED');
 });
 it('surfaces unknown approval plus failed correction even if DB projection remains approved',async()=>{
  fx.unknownStage='APPROVED';fx.failStage='REJECTED';const a=await start();
  const error=await a.login('synthetic','synthetic-password',trusted).catch(e=>e) as AggregateError;
  expect(error.message).toBe('AUTH_LOGIN_RECOVERY_INCOMPLETE');expect(error.errors.map((e:Error)=>e.message)).toEqual(['synthetic audit commit unknown: APPROVED','synthetic audit unavailable: REJECTED']);
  expect(visibleOutcome(fx.events[0]!)).toBe('SUCCEEDED');expect(fx.sessions.has('new-session')).toBe(false);
 });
});

describe('existing admin audit contract for final outcomes',()=>{
 it.each([
  ['UNKNOWN','UNKNOWN','UNVERIFIED',null],
  ['LOGIN_FAILED','FAILED','UNVERIFIED',null],
  ['LOGIN_SUCCEEDED','SUCCEEDED','AUTH',record.appUserId],
 ] as const)('accepts %s without new API or UI enums',async(action,result,actorType,actorId)=>{
  const service=createAdminRecordsService({execute:async()=>({records:[{id:record.authUserId,occurredAt:'2026-11-10T00:00:00Z',actorType,actorId,actorName:null,action,result,entityType:'APP_USER',entityId:record.appUserId,consultationId:null,requestId:null,source:'NODE_BETTER_AUTH',metadata:{reason:'LOGIN_NOT_COMPLETED'}}],nextCursor:null,authenticationCoverage:'PASSWORD_FAILURES',passwordFailureCollection:{runtimeStatus:'UNVERIFIED',lastCollectedAt:null}})});
  const response=await service.audit({role:'ADMIN'} as StaffPrincipal,{});
  expect(response.records[0]).toMatchObject({action,result,actorType,actorId,entityId:record.appUserId,summary:[]});
 });
});


describe('READ COMMITTED request audit prerequisite',()=>{
 it.each(['repeatable read','serializable'])('rejects access startup on %s authentication connection',async isolation=>{
  fx.authIsolation=isolation;await expect(start()).rejects.toThrow('AUTH_START_FAILED');
 });
 it('rejects a non-RC collector connection',async()=>{fx.collectorIsolation='repeatable read';await expect(start()).rejects.toThrow('AUTH_START_FAILED');});
 it('reports false readiness when the authentication isolation changes',async()=>{const a=await start();fx.authIsolation='repeatable read';expect(await a.probe()).toBe(false);});
 it('reports false readiness when collector isolation changes',async()=>{const a=await start();fx.collectorIsolation='serializable';expect(await a.probe()).toBe(false);});
 it('preserves the legacy runtime without the optional audit startup prerequisite',async()=>{fx.authIsolation='repeatable read';const a=await start(false);expect(a).toBeDefined();});
 it('surfaces the isolation guard as an engine error rather than a credential rejection',async()=>{
  const error=Object.assign(Error('AUTH_ISOLATION_UNSUPPORTED'),{code:'25000'});
  fx.afterCreate=()=>{throw error;};const a=await start();
  await expect(a.login('synthetic','synthetic-password',trusted)).rejects.toBe(error);
  expect(fx.sessions.has('new-session')).toBe(false);
 });
 it('attaches the same attempted audit UUID to incomplete recovery',async()=>{
  fx.afterCreate=()=>{policyAllowed=false;};fx.failStage='REJECTED';const a=await start();
  const error=await a.login('synthetic','synthetic-password',trusted).catch(e=>e);
  expect(error).toBeInstanceOf(AggregateError);expect(error.attemptId).toBe(fx.events[0]);expect(error.attemptId).toMatch(/^[0-9a-f-]{36}$/);
 });
});
