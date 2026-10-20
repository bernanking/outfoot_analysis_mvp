import {AsyncLocalStorage} from 'node:async_hooks';
import {randomUUID} from 'node:crypto';
import {betterAuth,type BetterAuthOptions} from 'better-auth';
import {username} from 'better-auth/plugins';
import {createKyselyAdapter,kyselyAdapter} from '@better-auth/kysely-adapter';
import {hashPassword,verifyPassword} from 'better-auth/crypto';
import {loginIdSchema,normalizeLoginId,type NodeSession} from '@outfoot/contracts';
import {authenticateStaffRecord,type StaffDirectory,type StaffAuthenticator} from '@outfoot/api-core';
import {openAuthPool} from './pool.ts';
import type {AuthConfig} from './config.ts';

type Attempt={id:string;target?:string;version?:number;sessionId?:string;userId?:string};
function isCredentialDenial(error:unknown){
 let e=error;for(let depth=0;depth<5&&e instanceof Error;depth++){
  if((e as Error&{code?:string}).code==='42501'&&e.message==='AUTH_REJECTED')return true;
  e=e.cause;
 }return false;
}
export type AuthRuntime=Awaited<ReturnType<typeof createAuthRuntime>>;
export async function createAuthRuntime(c:AuthConfig,directory:StaffDirectory,lastLogin:(id:string)=>Promise<string|null>){
 const authPool=await openAuthPool(c);
 let collector:Awaited<ReturnType<typeof openAuthPool>>;
 try{collector=await openAuthPool(c,true);}catch(e){await authPool.end();throw e;}
 const close=()=>Promise.all([authPool.end(),collector.end()]).then(()=>undefined);
 try{
  const attempts=new AsyncLocalStorage<Attempt>();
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
    return {data:{...session,ipAddress:null,userAgent:null,auditEventId:a.id,auditOccurredAt:new Date(),authVersion:a.version}};
   },after:async(session)=>{const a=attempts.getStore();if(!a)throw Error('AUTH_CONTEXT_INVALID');a.sessionId=session.id;a.userId=session.userId;}}}},
  });
  async function readSession(headers:Headers){
   const s=await auth.api.getSession({headers,query:{disableCookieCache:true},returnHeaders:true});
   if(!s.response)return null;
   const value=s.response,found=await directory.findByAuthUserId(value.user.id);
   if(found?.loginId!==(value.user as {username?:string}).username)return {invalid:true as const};
   const result=authenticateStaffRecord(found,value.user.id);
   return {result,value,headers:s.headers};
  }
  const authenticator:StaffAuthenticator={authenticate:async(request)=>{
   // Bearer tokens and caller identity headers never authenticate a Node request.
   if(request.headers.has('authorization'))return {ok:false,code:'AUTH_INVALID',reason:'MALFORMED_HEADER'};
   const s=await readSession(request.headers);
   if(!s||'invalid'in s)return {ok:false,code:'AUTH_INVALID',reason:'INVALID_TOKEN'};
   const expected=request.headers.get('x-outfoot-session');
   if(expected&&expected!==s.value.session.id)return {ok:false,code:'AUTH_INVALID',reason:'INVALID_TOKEN'};
   return s.result;
  }};
  return {
   authenticator,close,
   async probe(){try{await authPool.query('select "auditEventId" from staff_auth.session limit 0');await collector.query("select has_function_privilege(current_user,'staff_auth_audit.password_mismatch(uuid,timestamptz,uuid)','EXECUTE') as ok").then(r=>{if(!r.rows[0].ok)throw Error();});return true;}catch{return false;}},
   async login(loginId:string,password:string){
    const allowed=await authPool.query('select staff_auth.admit_login($1,$2) as allowed',[c.loginWindowSeconds,c.loginMax]);
    if(!allowed.rows[0].allowed)return {status:429,headers:new Headers()};
    const a:Attempt={id:randomUUID()};
    return attempts.run(a,async()=>{
     let r:Response;
     try{r=await auth.handler(new Request(c.origin+'/api/v1/auth/sign-in/username',{method:'POST',headers:{'content-type':'application/json',origin:c.origin},body:JSON.stringify({username:loginId,password})}));}
     catch(error){if(isCredentialDenial(error))return {status:401,headers:new Headers()};throw error;}
     if(!r.ok)return {status:r.status>=500?503:401,headers:new Headers()};
     if(!a.sessionId||!a.userId)throw Error('AUTH_SESSION_UNCONFIRMED');
     // No raw library JSON (token/internal email) escapes this module.
     const h=new Headers();for(const cookie of r.headers.getSetCookie())h.append('set-cookie',cookie);
     return {status:200,headers:h};
    });
   },
   async session(headers:Headers):Promise<{data:NodeSession|null;headers:Headers;disabled?:boolean}>{
    const s=await readSession(headers);if(!s||'invalid'in s)return {data:null,headers:new Headers()};
    if(!s.result.ok)return {data:null,headers:new Headers(),disabled:true};
    return {data:{authUserId:s.value.user.id,sessionId:s.value.session.id,expiresAt:s.value.session.expiresAt.toISOString(),lastLoginAt:await lastLogin(s.value.user.id),authenticationCoverage:'CONFIRMED_PASSWORD_MISMATCH'},headers:s.headers};
   },
   async logout(headers:Headers,expected?:string){
    // Conditional sign-out cannot delete a different/new browser session.
    const s=await auth.api.getSession({headers,query:{disableCookieCache:true}});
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
