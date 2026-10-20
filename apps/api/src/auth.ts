import {randomUUID} from 'node:crypto';
import {nodeLoginSchema,nodeLogoutSchema,nodeSessionSchema,type ApiErrorCode} from '@outfoot/contracts';
import type {AuthRuntime} from '../../../packages/server-adapters/src/auth/runtime.ts';
import type {NodeLog} from './server.ts';
export function authJson(data:unknown,status=200,extra?:Headers){const headers=new Headers(extra);headers.set('content-type','application/json; charset=utf-8');headers.set('cache-control','no-store');headers.set('x-content-type-options','nosniff');return new Response(JSON.stringify({data}),{status,headers});}
function fail(code:ApiErrorCode,status:number,log:NodeLog){const requestId=randomUUID();log({event:'auth_request',requestId,status,code});return new Response(JSON.stringify({error:{code,requestId,message:status>=500?'로그인 상태를 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.':'로그인 정보 또는 요청을 확인해 주세요.'}}),{status,headers:{'content-type':'application/json','cache-control':'no-store','x-request-id':requestId,'x-content-type-options':'nosniff'}});}
async function readBody(request:Request){
 if(!/^application\/json(?:;|$)/i.test(request.headers.get('content-type')??''))throw Error('INVALID_BODY');
 const reader=request.body?.getReader();if(!reader)throw Error('INVALID_BODY');let n=0,text='';const decoder=new TextDecoder('utf-8',{fatal:true});
 try{for(;;){const r=await reader.read();if(r.done)break;n+=r.value.byteLength;if(n>4096)throw Error('INVALID_BODY');text+=decoder.decode(r.value,{stream:true});}text+=decoder.decode();return JSON.parse(text);}finally{await reader.cancel().catch(()=>{});}
}
export function withNodeAuth(api:(r:Request)=>Promise<Response>,auth:AuthRuntime|undefined,origin:string|undefined,log:NodeLog){
 return async(request:Request)=>{
  const url=new URL(request.url),isAuth=url.pathname.startsWith('/api/v1/auth');
  // Process-only liveness is also probed at the container's internal authority.
  // Every business/auth/readiness route keeps the fixed public-origin checks.
  const liveness=request.method==='GET'&&url.pathname==='/api/v1/live';
  if(origin&&url.pathname.startsWith('/api')&&!liveness){
   if(url.origin!==origin||['forwarded','x-forwarded-host','x-forwarded-proto','x-forwarded-for'].some(h=>request.headers.has(h))||
    (request.headers.has('origin')&&request.headers.get('origin')!==origin)||request.headers.get('sec-fetch-site')==='cross-site'||
    (!['GET','HEAD','OPTIONS'].includes(request.method)&&request.headers.get('origin')!==origin))return fail('ORIGIN_NOT_ALLOWED',403,log);
  }
  if(!isAuth)return api(request);
  const method=({'/api/v1/auth/login':'POST','/api/v1/auth/session':'GET','/api/v1/auth/logout':'POST'} as Record<string,string>)[url.pathname];
  if(!method)return fail('NOT_FOUND',404,log);
  if(request.method!==method)return fail('METHOD_NOT_ALLOWED',405,log);
  if(!auth)return fail('CONFIG_INVALID',503,log);
  if(request.headers.has('authorization'))return fail('AUTH_INVALID',401,log);
  try{
   if(url.pathname.endsWith('/session')){
    const s=await auth.session(request.headers);
    if(s.disabled)return fail('ACCOUNT_DISABLED',403,log);
    return authJson(s.data?nodeSessionSchema.parse(s.data):null,200,s.headers);
   }
   let body:unknown;try{body=await readBody(request);}catch{return fail('VALIDATION_ERROR',400,log);}
   if(url.pathname.endsWith('/login')){
    const p=nodeLoginSchema.safeParse(body);if(!p.success)return fail('VALIDATION_ERROR',400,log);
    const r=await auth.login(p.data.loginId,p.data.password);
    if(r.status!==200)return fail(r.status===401?'AUTH_INVALID':'INTERNAL_ERROR',r.status,log);
    return authJson({ok:true},200,r.headers);
   }
   const p=nodeLogoutSchema.safeParse(body);if(!p.success)return fail('VALIDATION_ERROR',400,log);
   return authJson({ok:true},200,await auth.logout(request.headers,p.data.sessionId));
  }catch{return fail('INTERNAL_ERROR',503,log);}
 };
}
