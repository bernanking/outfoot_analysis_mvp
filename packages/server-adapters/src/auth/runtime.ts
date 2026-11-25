import {AsyncLocalStorage} from 'node:async_hooks';
import {randomUUID} from 'node:crypto';
import {betterAuth,type BetterAuthOptions} from 'better-auth';
import {username} from 'better-auth/plugins';
import {createKyselyAdapter,kyselyAdapter} from '@better-auth/kysely-adapter';
import {hashPassword,verifyPassword} from 'better-auth/crypto';
import {loginIdSchema,normalizeLoginId,type NodeChangePassword,type NodeSession} from '@outfoot/contracts';
import {authenticateStaffRecord,type StaffDirectory,type StaffAuthenticator,type StaffPrincipal} from '@outfoot/api-core';
import {openAuthPool} from './pool.ts';
import type {AuthConfig} from './config.ts';

export type StaffRequestAccess=(principal:StaffPrincipal,request:Request|undefined)=>boolean;
type Attempt={id:string;target?:string;version?:number;sessionId?:string;userId?:string;request?:Request;auditStarted?:boolean};
class RequestAccessDenied extends Error {}
class LoginResponseDenied extends Error {constructor(readonly status:number){super('AUTH_LOGIN_RESPONSE_DENIED');}}
function isRequestAccessDenial(error:unknown){
 let e=error;for(let depth=0;depth<5&&e instanceof Error;depth++){if(e instanceof RequestAccessDenied)return true;e=e.cause;}return false;
}
function isCredentialDenial(error:unknown){
 let e=error;for(let depth=0;depth<5&&e instanceof Error;depth++){
  if((e as Error&{code?:string}).code==='42501'&&e.message==='AUTH_REJECTED')return true;
  e=e.cause;
 }return false;
}
export type AuthRuntime=Awaited<ReturnType<typeof createAuthRuntime>>;
export async function createAuthRuntime(c:AuthConfig,directory:StaffDirectory,lastLogin:(id:string)=>Promise<string|null>,access?:StaffRequestAccess){
 const authPool=await openAuthPool(c);
 let collector:Awaited<ReturnType<typeof openAuthPool>>;
 try{collector=await openAuthPool(c,true);}catch(e){await authPool.end();throw e;}
 const close=()=>Promise.all([authPool.end(),collector.end()]).then(()=>undefined);
 try{
  async function requireRequestAudit(){
   for(const pool of [authPool,collector]){
    const isolation=await pool.query("select current_setting('transaction_isolation') as isolation");
    if(isolation.rows[0]?.isolation!=='read committed')throw Error('AUTH_ISOLATION_UNSUPPORTED');
   }
   const r=await collector.query(`select has_function_privilege(current_user,'staff_auth_audit.begin_request_login(uuid,uuid)','EXECUTE')
    and has_function_privilege(current_user,'staff_auth_audit.finish_request_login(uuid,text)','EXECUTE')
    and exists(select 1 from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace
     where n.nspname='staff_auth' and c.relname='session' and t.tgname='request_login_gate' and not t.tgisinternal
      and t.tgenabled in ('O','A') and t.tgtype=7 and t.tgqual is null
      and t.tgfoid=to_regprocedure('staff_auth_audit.request_login_gate()')) as ok`);
   if(r.rows[0]?.ok!==true)throw Error('AUTH_REQUEST_AUDIT_UNAVAILABLE');
  }
  // Access mode must never silently fall back to legacy issuance-only auditing.
  if(access)await requireRequestAudit();
  const attempts=new AsyncLocalStorage<Attempt>();
  const refreshing=new AsyncLocalStorage<{userId:string;request:Request|undefined;denied:boolean}>();
  async function requireCurrentAccess(authUserId:string,request:Request|undefined){
   const result=authenticateStaffRecord(await directory.findByAuthUserId(authUserId),authUserId);
   if(!result.ok||!access?.(result.principal,request))throw new RequestAccessDenied('AUTH_REQUEST_DENIED');
  }
  const base:BetterAuthOptions={
   appName:'OUTFOOT',baseURL:c.origin,basePath:'/api/v1/auth',secret:c.secret,database:authPool,
   trustedOrigins:[c.origin],telemetry:{enabled:false},logger:{disabled:true},onAPIError:{throw:true},
   emailAndPassword:{enabled:true,disableSignUp:true,minPasswordLength:10,maxPasswordLength:128},
   user:{additionalFields:{authVersion:{type:'number',required:false,input:false,returned:false},banned:{type:'boolean',required:false,defaultValue:false,input:false,returned:false}}},
   session:{expiresIn:c.expiresIn,updateAge:c.updateAge,cookieCache:{enabled:false},additionalFields:{authVersion:{type:'number',required:true,input:false,returned:false},auditEventId:{type:'string',required:true,input:false,returned:false},auditOccurredAt:{type:'date',required:true,input:false,returned:false}}},
   rateLimit:{enabled:false},
   advanced:{database:{generateId:'uuid'},useSecureCookies:c.origin.startsWith('https:'),cookiePrefix:'outfoot-node',ipAddress:{disableIpTracking:true},defaultCookieAttributes:{httpOnly:true,sameSite:'lax',path:'/api'}},
   plugins:[username({minUsernameLength:3,maxUsernameLength:32,usernameNormalization:normalizeLoginId,usernameValidator:v=>loginIdSchema.safeParse(normalizeLoginId(v)).success,validationOrder:{username:'pre-normalization'}})],
  };
  const db=await createKyselyAdapter(base);
  if(!db.kysely)throw Error('AUTH_DATABASE_UNAVAILABLE');
  const factory=kyselyAdapter(db.kysely,{type:'postgres',transaction:db.transaction});
  const database=(options:BetterAuthOptions)=>{
   const adapter=factory(options),find=adapter.findOne.bind(adapter);
   adapter.findOne=async<T>(input:Parameters<typeof find>[0]):Promise<T|null>=>{
    const result=await find<T>(input),a=attempts.getStore();
    if(a&&input.model==='user'&&input.where.some(w=>w.field==='username')&&result){
     const id=(result as {id?:unknown}).id;if(typeof id!=='string')throw Error('AUTH_CONTEXT_INVALID');a.target=id;a.version=(result as {authVersion?:number}).authVersion;
    }return result;
   };return adapter;
  };
  const auth=betterAuth({...base,database,
   emailAndPassword:{...base.emailAndPassword,enabled:true,password:{hash:hashPassword,verify:async({hash,password})=>{
    const valid=await verifyPassword({hash,password}),a=attempts.getStore();
    if(!valid&&a){
     if(!a.target)throw Error('AUTH_CONTEXT_INVALID');
     // Separate autocommit connection. No password transaction rollback can erase this event.
     await collector.query('select staff_auth_audit.password_mismatch($1,$2,$3)',[a.id,new Date(),a.target]);
    }return valid;
   }}},
   databaseHooks:{session:{create:{before:async(session)=>{
    const a=attempts.getStore();if(!a||!a.target||!Number.isInteger(a.version)||session.userId!==a.target)throw Error('AUTH_CONTEXT_INVALID');
    if(access){
     await requireCurrentAccess(a.target,a.request);
     // Set before awaiting: a lost COMMIT acknowledgement still needs recovery.
     a.auditStarted=true;
     await collector.query('select staff_auth_audit.begin_request_login($1,$2)',[a.id,a.target]);
    }
    return {data:{...session,ipAddress:null,userAgent:null,auditEventId:a.id,auditOccurredAt:new Date(),authVersion:a.version}};
   },after:async(session)=>{const a=attempts.getStore();if(!a)throw Error('AUTH_CONTEXT_INVALID');a.sessionId=session.id;a.userId=session.userId;}},update:{before:async(session)=>{
    if(access){
     const scope=refreshing.getStore();if(!scope)throw new RequestAccessDenied('AUTH_REQUEST_DENIED');
     try{await requireCurrentAccess(scope.userId,scope.request);}
     catch(error){if(isRequestAccessDenial(error))scope.denied=true;throw error;}
    }
    return {data:session};
   }}}},
  });
  async function readSession(headers:Headers,refresh=false,readOnly=false){
   const s=await auth.api.getSession({headers,query:{disableCookieCache:true,...(readOnly||access&&!refresh?{disableRefresh:true}:{})},returnHeaders:true});
   if(!s.response)return null;
   const value=s.response,found=await directory.findByAuthUserId(value.user.id);
   if(found?.loginId!==(value.user as {username?:string}).username)return {invalid:true as const};
   const result=authenticateStaffRecord(found,value.user.id);
   return {result,value,headers:s.headers};
  }
  async function refreshAuthorized(headers:Headers,userId:string,request:Request|undefined){
   const scope={userId,request,denied:false};
   try{return await refreshing.run(scope,()=>readSession(headers,true));}
   catch(error){
    // BetterAuth session lookup wraps hook errors without preserving their cause.
    if(scope.denied)throw new RequestAccessDenied('AUTH_REQUEST_DENIED');
    throw error;
   }
  }
  const authenticator:StaffAuthenticator={authenticate:async(request)=>{
   // Bearer tokens and caller identity headers never authenticate a Node request.
   if(request.headers.has('authorization'))return {ok:false,code:'AUTH_INVALID',reason:'MALFORMED_HEADER'};
   const s=await readSession(request.headers);
   if(!s||'invalid'in s)return {ok:false,code:'AUTH_INVALID',reason:'INVALID_TOKEN'};
   const expected=request.headers.get('x-outfoot-session');
   if(expected&&expected!==s.value.session.id)return {ok:false,code:'AUTH_INVALID',reason:'INVALID_TOKEN'};
   if(s.result.ok&&access){
    if(!access(s.result.principal,request))return {ok:false,code:'AUTH_INVALID',reason:'INVALID_TOKEN'};
    try{
     const updated=await refreshAuthorized(request.headers,s.value.user.id,request);
     if(!updated||'invalid'in updated||updated.value.session.id!==s.value.session.id||updated.value.user.id!==s.value.user.id||updated.result.ok&&!access(updated.result.principal,request))return {ok:false,code:'AUTH_INVALID',reason:'INVALID_TOKEN'};
     return updated.result;
    }catch(error){if(isRequestAccessDenial(error))return {ok:false,code:'AUTH_INVALID',reason:'INVALID_TOKEN'};throw error;}
   }
   return s.result;
  }};
  return {
   authenticator,close,
   async probe(){try{await authPool.query('select "auditEventId" from staff_auth.session limit 0');await collector.query("select has_function_privilege(current_user,'staff_auth_audit.password_mismatch(uuid,timestamptz,uuid)','EXECUTE') as ok").then(r=>{if(!r.rows[0].ok)throw Error();});if(access)await requireRequestAudit();return true;}catch{return false;}},
   async login(loginId:string,password:string,request?:Request){
    const allowed=await authPool.query('select staff_auth.admit_login($1,$2) as allowed',[c.loginWindowSeconds,c.loginMax]);
    if(!allowed.rows[0].allowed)return {status:429,headers:new Headers()};
    const a:Attempt={id:randomUUID(),request};
    return attempts.run(a,async()=>{
     const rejectAttempt=async(error:unknown)=>{
      const failures:unknown[]=[];
      if(a.auditStarted){
       try{await collector.query('select staff_auth_audit.finish_request_login($1,$2)',[a.id,'REJECTED']);}catch(e){failures.push(e);}
      }
      // Recovery actions are independent and each is attempted once. Audit-ID
      // cleanup also covers an INSERT committed before the after hook was seen.
      try{
       if(a.auditStarted&&a.target)await authPool.query('delete from staff_auth.session where "auditEventId"=$1 and "userId"=$2',[a.id,a.target]);
       else if(a.sessionId&&a.userId)await authPool.query('delete from staff_auth.session where id=$1 and "userId"=$2',[a.sessionId,a.userId]);
      }catch(e){failures.push(e);}
      if(failures.length)throw Object.assign(new AggregateError([error,...failures],'AUTH_LOGIN_RECOVERY_INCOMPLETE',{cause:error}),{attemptId:a.id});
     };
     try{
      const r=await auth.handler(new Request(c.origin+'/api/v1/auth/sign-in/username',{method:'POST',headers:{'content-type':'application/json',origin:c.origin},body:JSON.stringify({username:loginId,password})}));
      if(!r.ok)throw new LoginResponseDenied(r.status>=500?503:401);
      if(!a.sessionId||!a.userId)throw Error('AUTH_SESSION_UNCONFIRMED');
      // Recheck current role/status and request policy after session creation.
      if(access)await requireCurrentAccess(a.userId,request);
      // No raw library JSON (token/internal email) escapes this module.
      const h=new Headers();for(const cookie of r.headers.getSetCookie())h.append('set-cookie',cookie);
      // APPROVED records the server decision above, not receipt of a cookie.
      // Nothing after this write awaits another authorization decision.
      if(access)await collector.query('select staff_auth_audit.finish_request_login($1,$2)',[a.id,'APPROVED']);
      return {status:200,headers:h};
     }catch(error){
      await rejectAttempt(error);
      if(error instanceof LoginResponseDenied)return {status:error.status,headers:new Headers()};
      if(isCredentialDenial(error)||isRequestAccessDenial(error))return {status:401,headers:new Headers()};
      throw error;
     }
    });
   },
   async session(headers:Headers,request?:Request):Promise<{data:NodeSession|null;headers:Headers;disabled?:boolean;denied?:boolean}>{
    let s=await readSession(headers);if(!s||'invalid'in s)return {data:null,headers:new Headers()};
    if(!s.result.ok)return {data:null,headers:new Headers(),disabled:true};
    if(access&&!access(s.result.principal,request))return {data:null,headers:new Headers(),denied:true};
    const lastLoginAt=await lastLogin(s.value.user.id);
    if(access){
     try{
      await requireCurrentAccess(s.value.user.id,request);
      // The update.before hook checks current role/policy again at the write.
      const updated=await refreshAuthorized(headers,s.value.user.id,request);
      if(!updated||'invalid'in updated)return {data:null,headers:new Headers()};
      if(!updated.result.ok)return {data:null,headers:new Headers(),disabled:true};
      if(updated.value.session.id!==s.value.session.id||updated.value.user.id!==s.value.user.id||!access(updated.result.principal,request))return {data:null,headers:new Headers(),denied:true};
      s=updated;
     }catch(error){if(isRequestAccessDenial(error))return {data:null,headers:new Headers(),denied:true};throw error;}
    }
    return {data:{authUserId:s.value.user.id,sessionId:s.value.session.id,expiresAt:s.value.session.expiresAt.toISOString(),lastLoginAt,authenticationCoverage:'CONFIRMED_PASSWORD_MISMATCH'},headers:s.headers};
   },
   async changePassword(input:NodeChangePassword,request:Request,requestId:string):Promise<'CHANGED'|'INCORRECT_PASSWORD'|'AUTH_INVALID'|'ACCOUNT_DISABLED'|'INVALID_STATE'> {
    const expected=request.headers.get('x-outfoot-session');
    if(!expected||request.headers.has('authorization'))return 'AUTH_INVALID';
    const session=await readSession(request.headers,false,true);
    if(!session||'invalid'in session||session.value.session.id!==expected)return 'AUTH_INVALID';
    if(!session.result.ok)return session.result.code;
    const p=session.result.principal;
    if(access&&!access(p,request))return 'AUTH_INVALID';
    if(!p.passwordChangeRequired)return 'INVALID_STATE';

    const current=await authPool.query<{password:string|null;version:number}>(
     `select a.password,u."authVersion" as version
        from staff_auth.account a join staff_auth."user" u on u.id=a."userId"
       where a."userId"=$1 and a."providerId"='credential'`,[p.authUserId]);
    const credential=current.rows[0];
    if(!credential?.password||!Number.isInteger(credential.version))return 'AUTH_INVALID';
    if(!await verifyPassword({hash:credential.password,password:input.currentPassword}))return 'INCORRECT_PASSWORD';

    const encoded=await hashPassword(input.newPassword);
    const changed=await authPool.query<{changed:boolean}>(
     'select staff_auth.change_temporary_password($1,$2,$3,$4,$5,$6,$7,$8) as changed',
     [p.appUserId,p.organizationId,p.authUserId,expected,p.role,credential.version,encoded,requestId]);
    return changed.rows[0]?.changed===true?'CHANGED':'AUTH_INVALID';
   },
   async logout(headers:Headers,expected?:string){
    // Conditional sign-out cannot delete a different/new browser session.
    const s=await auth.api.getSession({headers,query:{disableCookieCache:true,...(access?{disableRefresh:true}:{})}});
    if(expected&&s?.session.id!==expected)return new Headers();
    const r=await auth.api.signOut({headers,returnHeaders:true});return r.headers;
   },
   // Server-only hooks for the next account-management task; no public admin routes.
   async setDisabled(id:string,disabled:boolean){const r=await authPool.query('update staff_auth."user" set banned=$2,"updatedAt"=clock_timestamp() where id=$1',[id,disabled]);if(r.rowCount!==1)throw Error('AUTH_MAPPING_INVALID');},
   async resetPassword(id:string,password:string){
    if(password.length<10||password.length>128)throw Error('PASSWORD_INVALID');
    const hash=await hashPassword(password);
    // Trigger deletes ALL old sessions in the same UPDATE transaction.
    const r=await authPool.query('update staff_auth.account set password=$2,"updatedAt"=clock_timestamp() where "userId"=$1 and "providerId"=$3',[id,hash,'credential']);
    if(r.rowCount!==1)throw Error('AUTH_MAPPING_INVALID');
   },
   async revokeSessions(id:string){await authPool.query('delete from staff_auth.session where "userId"=$1',[id]);},
  };
 }catch(cause){await close();throw Error('AUTH_START_FAILED',{cause});}
}
