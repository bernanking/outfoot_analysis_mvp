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
