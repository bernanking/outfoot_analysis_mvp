import {describe,it,expect} from 'vitest';
import {withNodeAuth} from './auth.ts';
describe('production authentication HTTP perimeter',()=>{
 const origin='http://127.0.0.1:5182';
 const handler=withNodeAuth(async()=>Response.json({business:true}),undefined,origin,()=>{});
 it('never exposes native signup/admin routes or substitutes a mock success',async()=>{
  for(const path of ['/sign-up/email','/admin/create-user','/sign-in/username'])expect((await handler(new Request(origin+'/api/v1/auth'+path,{method:'POST',headers:{origin}}))).status).toBe(404);
  expect((await handler(new Request(origin+'/api/v1/auth/session'))).status).toBe(503);
 });
 it('rejects foreign Origin, untrusted forwarding and unbound writes across all business routes',async()=>{
  for(const headers of [{origin:'https://foreign.test'},{forwarded:'host=trusted.test'},{}] as Record<string,string>[])expect((await handler(new Request(origin+'/api/v1/patients',{method:'POST',headers}))).status).toBe(403);
 });
 it('preserves method errors and a no-store error DTO',async()=>{
  const r=await handler(new Request(origin+'/api/v1/auth/login'));expect(r.status).toBe(405);expect(r.headers.get('cache-control')).toBe('no-store');expect((await r.json()).error.code).toBe('METHOD_NOT_ALLOWED');
 });
});

describe('exact direct-mode liveness exception',()=>{
 const origin='https://review.example.invalid';
 const handler=withNodeAuth(async()=>new Response(null,{status:204}),undefined,origin,()=>{});
 it.each(['#','?#','?','#section','?x=1'])('does not exempt a raw query/fragment delimiter %j',async suffix=>{
  const response=await handler(new Request('http://internal.invalid/api/v1/live'+suffix));
  expect(response.status).toBe(403);
 });
 it('still permits exact GET live at an internal health authority',async()=>{
  expect((await handler(new Request('http://internal.invalid/api/v1/live'))).status).toBe(204);
 });
});


describe('HTTP request identity for optional authentication access',()=>{
 const origin='https://synthetic.invalid';
 function fixture(){
  let expected:Request;
  const auth={
   login:async(_login:string,_password:string,request?:Request)=>({status:request===expected?200:401,headers:new Headers()}),
   session:async(_headers:Headers,request?:Request)=>({data:null,headers:new Headers({'set-cookie':'synthetic-refresh=must-not-leak'}),denied:request!==expected}),
   logout:async()=>new Headers(),
  };
  const handler=withNodeAuth(async()=>new Response(null,{status:204}),auth,origin,()=>{});
  return {handler,trust:(request:Request)=>{expected=request;}};
 }
 it('passes the final login Request rather than a new wrapper or headers alone',async()=>{
  const f=fixture(),r=new Request(origin+'/api/v1/auth/login',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({loginId:'synthetic',password:'synthetic-password'})});
  f.trust(r);expect((await f.handler(r)).status).toBe(200);
 });
 it('passes the final session Request for current ADMIN network checks',async()=>{
  const f=fixture(),r=new Request(origin+'/api/v1/auth/session');f.trust(r);expect((await f.handler(r)).status).toBe(200);
 });
 it('does not return refreshed cookies or session data on network denial',async()=>{
  const f=fixture(),r=await f.handler(new Request(origin+'/api/v1/auth/session'));
  expect(r.status).toBe(401);expect(r.headers.getSetCookie()).toEqual([]);expect(r.headers.get('cache-control')).toBe('no-store');expect((await r.json()).error.code).toBe('AUTH_INVALID');
 });
});


describe('incomplete login recovery correlation',()=>{
 const origin='https://synthetic.invalid',attemptId='00000000-0000-4000-8000-000000000111';
 async function run(error:Error){
  const logs:unknown[]=[];
  const auth={login:async()=>{throw error;},session:async()=>({data:null,headers:new Headers()}),logout:async()=>new Headers()};
  const response=await withNodeAuth(async()=>new Response(),auth,origin,e=>{logs.push(e);})(new Request(origin+'/api/v1/auth/login',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({loginId:'synthetic',password:'synthetic-password'})}));
  return {response,body:await response.json(),logs};
 }
 it('logs only the attempt and matching request UUID without changing the public error',async()=>{
  const error=Object.assign(new AggregateError([Error('SQL synthetic-secret')],'AUTH_LOGIN_RECOVERY_INCOMPLETE'),{attemptId});
  const {response,body,logs}=await run(error);
  expect(response.status).toBe(503);expect(body.error.code).toBe('INTERNAL_ERROR');expect(body.error.attemptId).toBeUndefined();
  expect(logs).toContainEqual({event:'auth_login_recovery_incomplete',attemptId,requestId:body.error.requestId});
  expect(JSON.stringify(logs)).not.toContain('synthetic-secret');expect(response.headers.getSetCookie()).toEqual([]);
 });
 it.each([Error('ordinary'),Object.assign(new AggregateError([],'AUTH_LOGIN_RECOVERY_INCOMPLETE'),{attemptId:'invalid secret'})])('does not log untrusted correlation values',async error=>{
  const {logs}=await run(error);expect(logs).toHaveLength(1);expect(JSON.stringify(logs)).not.toContain('invalid secret');
 });
});

describe('own temporary password change', () => {
 const origin = 'https://synthetic.invalid';
 const sessionId = '00000000-0000-4000-8000-000000000123';
 const input = {currentPassword:'synthetic-issued',newPassword:'synthetic-replacement'};
 const request = (body:unknown, headers:Record<string,string>={}) => new Request(origin+'/api/v1/auth/change-password', {
  method:'POST', headers:{origin,'content-type':'application/json','x-outfoot-session':sessionId,...headers},body:JSON.stringify(body),
 });
 function fixture(outcome:'CHANGED'|'INCORRECT_PASSWORD'|'AUTH_INVALID'='CHANGED') {
  const calls:unknown[]=[];
  const auth = {
   login:async()=>({status:401,headers:new Headers()}),
   session:async()=>({data:null,headers:new Headers()}),
   logout:async()=>new Headers(),
   changePassword:async(body:unknown, source:Request, requestId:string)=>{calls.push({body,source,requestId});return outcome;},
  };
  const logs:unknown[]=[];
  return {handler:withNodeAuth(async()=>new Response(),auth,origin,e=>{logs.push(e);}),calls,logs};
 }
 it('binds the change to the original request and exposes only the success flag',async()=>{
  const f=fixture(),r=request(input);
  const response=await f.handler(r);
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({data:{ok:true}});
  expect(response.headers.get('cache-control')).toBe('no-store');
  expect(f.calls).toEqual([{body:input,source:r,requestId:expect.any(String)}]);
  expect(JSON.stringify(f.logs)).not.toContain('synthetic-issued');
 });
 it('rejects extra target fields, missing session binding and foreign origins before using credentials',async()=>{
  const f=fixture();
  expect((await f.handler(request({...input,userId:sessionId}))).status).toBe(400);
  expect((await f.handler(request(input,{'x-outfoot-session':''}))).status).toBe(401);
  expect((await f.handler(request(input,{origin:'https://foreign.invalid'}))).status).toBe(403);
  expect(f.calls).toHaveLength(0);
 });
 it.each([['INCORRECT_PASSWORD',400,'INCORRECT_PASSWORD'],['AUTH_INVALID',401,'AUTH_INVALID']] as const)('returns the bounded outcome %s',async(outcome,status,code)=>{
  const f=fixture(outcome);
  const response=await f.handler(request(input));
  expect(response.status).toBe(status);
  expect((await response.json()).error.code).toBe(code);
  expect(JSON.stringify(f.logs)).not.toContain('synthetic-issued');
 });
});
