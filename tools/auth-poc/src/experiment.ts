import {AsyncLocalStorage} from 'node:async_hooks';
import {randomUUID} from 'node:crypto';
import {betterAuth,type BetterAuthOptions} from 'better-auth';
import {createKyselyAdapter,kyselyAdapter} from '@better-auth/kysely-adapter';
import {hashPassword,verifyPassword} from 'better-auth/crypto';
import bcrypt from 'bcryptjs';
import {loginIdInputSchema} from '@outfoot/contracts';
import {baseOptions} from './options.ts';
import {makePool} from './pools.ts';
import type {State} from './target.ts';

type Attempt={id:string;at:Date;subject?:string;sessionId?:string;failureWritten?:boolean;authTarget?:{id:string;banned:boolean}};
export type Stage='MISMATCH_STORED'|'SESSION_CREATED'|'SUCCESS_STORED'|'BEFORE_RESPONSE';
export type ExperimentOptions={origin:string;secret:string;cache?:boolean;legacyBcrypt?:boolean;rateLimit?:boolean;auditMode?:'separate'|'atomic';onStage?:(stage:Stage)=>Promise<void>};
const json=(data:unknown,status=200,headers?:Headers)=>{const h=new Headers();for(const cookie of headers?.getSetCookie()??[])h.append('set-cookie',cookie);h.set('content-type','application/json');h.set('cache-control','no-store');h.set('x-content-type-options','nosniff');return new Response(JSON.stringify(data),{status,headers:h});};
export async function createExperiment(state:State,config:ExperimentOptions){
 const opened:Awaited<ReturnType<typeof makePool>>[]=[];
 async function open(role:Parameters<typeof makePool>[1]){const p=await makePool(state,role);opened.push(p);return p;}
 let authPool:Awaited<ReturnType<typeof makePool>>,apiPool:typeof authPool,collector:typeof authPool;
 try{authPool=await open('poc_auth');apiPool=await open('poc_api');collector=await open('poc_collector');}
 catch(e){await Promise.all(opened.map(p=>p.end()));throw e;}
 const attempts=new AsyncLocalStorage<Attempt>();
 const base=baseOptions(authPool,config.secret,config.origin,config.cache);
 // Observe the real library adapter result, not a second username/hash lookup.
 // This also preserves attribution when imported credentials share a hash.
 const db=await createKyselyAdapter(base).catch(async e=>{await Promise.all(opened.map(p=>p.end()));throw e;});
 if(!db.kysely){await Promise.all(opened.map(p=>p.end()));throw Error('NOT_READY');}
 const factory=kyselyAdapter(db.kysely,{type:'postgres',transaction:db.transaction});
 const database=(options:BetterAuthOptions)=>{
  const adapter=factory(options),find=adapter.findOne.bind(adapter);
  adapter.findOne=async <T>(input:Parameters<typeof find>[0]):Promise<T|null>=>{
   const result=await find<T>(input),a=attempts.getStore();
   if(a&&input.model==='user'&&input.where.some(w=>w.field==='username')&&result){
    const user=result as {id?:unknown;banned?:boolean};
    if(typeof user.id!=='string')throw Error('NOT_READY');
    a.authTarget={id:user.id,banned:!!user.banned};
   }
   return result;
  };
  return adapter;
 };
 const errors:string[]=[];
 const append=async(a:Attempt,kind:'LOGIN_SUCCEEDED'|'PASSWORD_MISMATCH',subject:string)=>{
  await collector.query('select poc_audit.append_event($1,$2,$3,$4,$5)',['M03A_AUTH',a.id,a.at,kind,subject]);
 };
 const auth=betterAuth({...base,database,
  rateLimit:config.rateLimit?{enabled:true,window:60,max:100,storage:'memory',customRules:{'/sign-in/username':{window:60,max:2}}}:base.rateLimit,
  // In the rate-limit experiment no client IP header is trusted or persisted;
  // the library's shared "no-trusted-ip" memory bucket is exercised.
  advanced:{...base.advanced,ipAddress:config.rateLimit?{ipAddressHeaders:[],disableIpTracking:false}:base.advanced.ipAddress},
  emailAndPassword:{...base.emailAndPassword,password:{hash:hashPassword,verify:async({hash,password})=>{
   const valid=config.legacyBcrypt&&/^\$2[aby]\$/.test(hash)?await bcrypt.compare(password,hash):await verifyPassword({hash,password});
   const attempt=attempts.getStore();
   if(!valid&&attempt){
    if(!attempt.authTarget)throw Error('NOT_READY');
    if(!attempt.authTarget.banned){
     attempt.at=new Date();await append(attempt,'PASSWORD_MISMATCH',attempt.authTarget.id);attempt.failureWritten=true;
     await config.onStage?.('MISMATCH_STORED');
    }
   }
   return valid;
  }}},
  databaseHooks:{session:{create:{
   before:async(session)=>{const a=attempts.getStore();if(a)a.at=new Date();return {data:{...session,ipAddress:null,userAgent:null,pocEventId:config.auditMode==='atomic'&&a?a.id:null,pocOccurredAt:config.auditMode==='atomic'&&a?a.at:null}};},
   after:async(session)=>{const a=attempts.getStore();if(a){if(config.auditMode!=='atomic')a.at=new Date();a.subject=session.userId;a.sessionId=session.id;await config.onStage?.('SESSION_CREATED');}},
  }}},
 });
 async function principal(headers:Headers){
  const s=await auth.api.getSession({headers,query:{disableCookieCache:true}});
  if(!s)return null;
  const r=await apiPool.query('select s.id,s.auth_id,s.login_id,s.organization_id,s.role,s.status,o.status as org_status from poc_app.staff s join poc_app.organizations o on o.id=s.organization_id where s.auth_id=$1',[s.user.id]);
  if(r.rowCount!==1)return {error:'UNMAPPED'} as const;
  const u=r.rows[0];if(u.login_id!==s.user.username)return {error:'MAPPING_MISMATCH'} as const;
  if(u.status!=='ACTIVE'||u.org_status!=='ACTIVE')return {error:'ACCOUNT_DISABLED'} as const;
  return {id:u.id as string,authId:u.auth_id as string,organizationId:u.organization_id as string,role:u.role as 'ADMIN'|'PRACTITIONER'};
 }
 async function handler(request:Request):Promise<Response>{
  const url=new URL(request.url);
  if(url.origin!==config.origin||request.headers.has('forwarded')||request.headers.has('x-forwarded-host')||request.headers.has('x-forwarded-proto')||request.headers.has('x-forwarded-for'))return json({error:'UNTRUSTED_ORIGIN'},403);
  if(request.headers.has('origin')&&request.headers.get('origin')!==config.origin)return json({error:'UNTRUSTED_ORIGIN'},403);
  if(request.method==='POST'&&request.headers.get('origin')!==config.origin)return json({error:'ORIGIN_REQUIRED'},403);
  if(request.method==='POST'&&!request.headers.get('content-type')?.startsWith('application/json'))return json({error:'JSON_REQUIRED'},415);
  try{
   if(url.pathname==='/poc/me'&&request.method==='GET'){
    const p=await principal(request.headers);if(!p)return json({error:'AUTH_INVALID'},401);if('error'in p)return json(p,403);
    const last=await apiPool.query('select poc_audit.last_login($1) as at',[p.authId]);
    return json({synthetic:true,id:p.id,role:p.role,lastLogin:last.rows[0].at});
   }
   if(url.pathname==='/poc/audit'&&request.method==='GET'){
    const p=await principal(request.headers);if(!p)return json({error:'AUTH_INVALID'},401);if('error'in p||p.role!=='ADMIN')return json({error:'FORBIDDEN'},403);
    const r=await apiPool.query('select poc_audit.for_admin($1) as events',[p.authId]);
    return json({synthetic:true,coverage:'CONFIRMED_PASSWORD_MISMATCH',events:r.rows[0].events});
   }
   if(url.pathname==='/poc/auth/sign-in/username'&&request.method==='POST'){
    const body=await request.text();if(body.length>4096)return json({error:'BODY_LIMIT'},413);
    let input:Record<string,unknown>;try{input=JSON.parse(body);}catch{return json({error:'INVALID_INPUT'},400);}
    if(!input||typeof input!=='object'||Object.keys(input).some(x=>!['username','password'].includes(x))||typeof input.password!=='string'||input.password.length>128)return json({error:'INVALID_INPUT'},400);
    const parsed=loginIdInputSchema.safeParse(input.username);if(!parsed.success)return json({error:'INVALID_INPUT'},400);
    const a:Attempt={id:randomUUID(),at:new Date()};
    return await attempts.run(a,async()=>{
     const response=await auth.handler(new Request(request.url,{method:'POST',headers:request.headers,body:JSON.stringify({username:parsed.data,password:input.password})}));
     if(response.ok){
      if(!a.subject||!a.sessionId)throw Error('SESSION_NOT_CONFIRMED');
      if(config.auditMode!=='atomic')await append(a,'LOGIN_SUCCEEDED',a.subject);
      await config.onStage?.('SUCCESS_STORED');
     }
     await config.onStage?.('BEFORE_RESPONSE');
     // No raw library response (session token/internal email/metadata) in browser DTO.
     return json(response.ok?{ok:true,synthetic:true}:{error:response.status>=500?'AUTH_UNAVAILABLE':'AUTH_REJECTED'},response.status,response.headers);
    });
   }
   if(url.pathname==='/poc/auth/sign-out'&&request.method==='POST'){
    const r=await auth.handler(request);return json({ok:r.ok},r.status,r.headers);
   }
   if(url.pathname==='/poc/auth/get-session'&&request.method==='GET'){
    const r=await auth.handler(request),value=await r.json();
    return json(value?.session?{session:{expiresAt:value.session.expiresAt},user:{id:value.user.id}}:null,r.status,r.headers);
   }
   return json({error:'NOT_FOUND'},404);
  }catch{errors.push('AUTH_OR_AUDIT_UNAVAILABLE');return json({error:'AUTH_OR_AUDIT_UNAVAILABLE'},503);}
 }
 const request=(path:string,body?:unknown,cookie='',headers:Record<string,string>={})=>handler(new Request(config.origin+path,{method:body===undefined?'GET':'POST',headers:{...(body===undefined?{}:{'content-type':'application/json',origin:config.origin}),...(cookie?{cookie}:{}),...headers},...(body===undefined?{}:{body:JSON.stringify(body)})}));
 return {auth,authPool,apiPool,collector,handler,request,principal,errors,close:async()=>{await Promise.all([authPool.end(),apiPool.end(),collector.end()]);}};
}
