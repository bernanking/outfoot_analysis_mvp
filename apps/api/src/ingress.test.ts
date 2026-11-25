import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { connect } from 'node:net';
import { request, Agent } from 'node:http';
import { createApiHandler, createPatientService, type PatientStore, type StaffPrincipal } from '@outfoot/api-core';
import type { AuthRuntime } from '../../../packages/server-adapters/src/auth/runtime.ts';
import { inspectIngress, normalizeIngressRequest } from './ingress.ts';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createNodeHandler, startNodeServer } from './server.ts';
import { createStaticHandler } from './static.ts';
import { withNodeAuth } from './auth.ts';
const origin='https://review.example.invalid';
const policy={mode:'fixed-https' as const,origin};
const headers={host:'review.example.invalid','x-forwarded-host':'review.example.invalid','x-forwarded-proto':'https'};
const env:Record<string,string>={APP_ENV:'staging',AI_MODE:'disabled',ALLOWED_ORIGINS:origin};
const servers:Awaited<ReturnType<typeof startNodeServer>>[]=[];
let directory:string;
beforeEach(async()=>{directory=await mkdtemp(join(tmpdir(),'outfoot-ingress-'));await writeFile(join(directory,'index.html'),'<html>synthetic</html>');await writeFile(join(directory,'outfoot-build.json'),JSON.stringify({platform:'node',version:1}));});
afterEach(async()=>{await Promise.all(servers.splice(0).map(s=>s.close()));await rm(directory,{recursive:true,force:true});});
async function start(handler:(r:Request)=>Promise<Response>,ingress=policy){const s=await startNodeServer({port:0,handler,log:()=>{},ingress});servers.push(s);return s;}
async function wire(port:number,target:string,extra:string[]=[],method='GET'){
 return new Promise<string>((resolve,reject)=>{const socket=connect(port,'127.0.0.1');let data='';socket.setTimeout(2500,()=>socket.destroy(Error('synthetic_socket_timeout')));socket.on('error',reject);socket.on('data',b=>{data+=b.toString();});socket.on('end',()=>resolve(data));socket.on('connect',()=>socket.write(`${method} ${target} HTTP/1.1\r\nHost: review.example.invalid\r\nConnection: close\r\n${extra.length?extra.join('\r\n')+'\r\n':''}\r\n`));});
}
async function send(url:string,options:{headers?:Record<string,string>;method?:string;body?:string}={}) {
 return new Promise<Response>((resolve,reject)=>{const q=request(url,{headers:options.headers,method:options.method},r=>{const parts:Buffer[]=[];r.on('data',b=>parts.push(b));r.on('end',()=>{const h=new Headers();for(const [name,value]of Object.entries(r.headers)){if(Array.isArray(value))for(const v of value)h.append(name,v);else if(value!==undefined)h.set(name,value);}resolve(new Response([204,304].includes(r.statusCode!)?null:Buffer.concat(parts),{status:r.statusCode,headers:h}));});});q.on('error',reject);q.end(options.body);});
}
const status=(raw:string)=>Number(raw.match(/^HTTP\/1.1 (\d{3})/)?.[1]);
const forwarding=['X-Forwarded-Host: review.example.invalid','X-Forwarded-Proto: https'];

it.each(['API-only','static-wrapper'])('applies ingress and rejects the legacy alias in %s',async mode=>{
 const api=withNodeAuth(createNodeHandler(n=>env[n],()=>{}),undefined,origin,()=>{});
 const server=await start(mode==='API-only'?api:await createStaticHandler(directory,api));
 expect((await send(server.url+'/api/v1/health',{headers})).status).toBe(200);
 for(const path of ['/unknown','/index.html','/api/v1/ready','/api/v1/internal/ai-jobs/run'])expect((await send(server.url+path,{headers:{host:'foreign.invalid'}})).status).toBe(403);
 expect((await send(server.url+'/api/v1/health',{headers:{...headers,host:'foreign.example.invalid'}})).status).toBe(403);
 for(const path of ['/functions/v1/api/v1/health','/functions/v1/api/v1/live','/functions/v1/api/v1/patients'])expect((await send(server.url+path,{headers})).status).toBe(404);
});
it('does not leave legacy aliases exposed in direct Node mode',async()=>{
 const api=withNodeAuth(createNodeHandler(n=>env[n],()=>{}),undefined,origin,()=>{});
 const server=await startNodeServer({port:0,handler:api,log:()=>{}});servers.push(server);
 expect((await send(server.url+'/functions/v1/api/v1/health')).status).toBe(404);
});
it('preserves the exact query and only replaces the internal origin',async()=>{
 const server=await start(withNodeAuth(async r=>Response.json({url:r.url,headers:Object.fromEntries(r.headers)}),undefined,origin,()=>{}));
 const target='/api/v1/echo?next=https%3A%2F%2Fother.invalid%2Fa&x=+&x=%2f&bare&blank=&';
 const r=await send(server.url+target,{headers:{...headers,'x-forwarded-for':'192.0.2.1','x-real-ip':'192.0.2.2',cookie:'synthetic=fixture'}});
 expect(r.status).toBe(200);const data=await r.json();expect(data.url).toBe(origin+target);expect(data.headers.cookie).toBe('synthetic=fixture');
 for(const h of ['x-forwarded-host','x-forwarded-proto','x-forwarded-for','x-real-ip'])expect(data.headers[h]).toBeUndefined();
});
it.each(['//foreign.example.invalid/api/v1/live','/api//v1/live','/api%2fv1/live','/api%5cv1/live','/api%3fv1/live','/api%23v1/live','/api%252fv1/live','/a/../api/v1/live','/api/v1/%2e%2e/live','/api/v1/live#fragment','/api/v1/live?x=#fragment','/api/v1/live?x=%00','/api/v1/live?x=%zz','https://review.example.invalid/api/v1/live','*'])('rejects raw target before normalization/health: %s',async target=>{
 let entered=0;const server=await start(async()=>{entered++;return new Response(null,{status:204});});
 expect(status(await wire(server.port,target,forwarding))).toBe(400);expect(entered).toBe(0);
});
it.each(['/api/v1/live?','/api/v1/live?a=1','/api/v1/live/','/api/v1/%6cive','/api/v1/ready','/api/v1/live-other'])('does not grant a liveness exception to %s',async target=>{
 let entered=0;const server=await start(async()=>{entered++;return new Response(null,{status:204});});
 expect(status(await wire(server.port,target))).toBe(403);expect(entered).toBe(0);
});
it('allows only exact GET live without forwarding after raw checks',async()=>{
 const server=await start(async()=>new Response(null,{status:204}));
 expect(status(await wire(server.port,'/api/v1/live'))).toBe(204);
 expect(status(await wire(server.port,'/api/v1/live',[],'HEAD'))).toBe(403);
 expect(status(await wire(server.port,'/api/v1/live',['Host: review.example.invalid']))).toBe(400);
});
it.each([
 ['Host: review.example.invalid'],['hOsT: foreign.example.invalid'],['Origin: '+origin,'origin: '+origin],
 ['X-Forwarded-Proto: https'],['X-Forwarded-Host: review.example.invalid'],
].map(extra=>({extra})))('rejects duplicate raw authority/origin headers before handler: $extra',async ({extra})=>{
 let entered=0;const server=await start(async()=>{entered++;return new Response(null,{status:204});});
 expect(status(await wire(server.port,'/api/v1/health',[...forwarding,...extra]))).toBe(400);expect(entered).toBe(0);
});
it.each([
 {'x-forwarded-proto':'http'}, {'x-forwarded-proto':'https, https'}, {'x-forwarded-host':'foreign.example.invalid'},
 {'x-forwarded-host':'review.example.invalid:443'}, {forwarded:'host=review.example.invalid;proto=https'},
] as Record<string,string>[])('rejects inconsistent proxy metadata: %j',async patch=>{
 let entered=0;const server=await start(async()=>{entered++;return new Response(null,{status:204});});
 expect((await send(server.url+'/api/v1/health',{headers:{...headers,...patch}})).status).toBe(403);expect(entered).toBe(0);
});

it.each(['/api/v1/%ED%95%9C%EA%B8%80?x=%23%25%5C&x=+', '/api/v1/health?', '/api/v1/health?x=%25&x=%2F'])('preserves valid encoded/empty query target %s', target => {
 expect(inspectIngress('GET', target, ['Host', headers.host, 'X-Forwarded-Host', headers.host, 'X-Forwarded-Proto', 'https'], policy)).toEqual({allowed:true,url:origin+target});
});
it.each(['/a\\b', '/a\t', '/a\x7f', '/a%00', '/a%7f', '/a%ff', '/a%ed%a0%80', '/a?x=%ff', 'authority:443'])('rejects raw/encoded ambiguous bytes independently of the HTTP parser: %j', target => {
 expect(inspectIngress('GET', target, ['Host', headers.host], policy)).toMatchObject({allowed:false,status:400});
});
it('keeps core Edge legacy routing but rejects it in the Node auth wrapper', async () => {
 const core = createApiHandler({runtime:'supabase-edge',readEnv:n=>env[n]});
 expect((await core(new Request(origin+'/functions/v1/api/v1/health'))).status).toBe(200);
 expect((await withNodeAuth(core,undefined,origin,()=>{})(new Request(origin+'/functions/v1/api/v1/health'))).status).toBe(404);
});
it.each([{}, {origin:'null'}, {origin:'https://foreign.invalid'}, {origin,'sec-fetch-site':'cross-site'}] as Record<string,string>[])('retains write CSRF protections after normalization: %j', async patch => {
 let entered=0; const server=await start(withNodeAuth(async()=>{entered++;return new Response(null,{status:204});},undefined,origin,()=>{}));
 expect((await send(server.url+'/api/v1/patients',{method:'POST',headers:{...headers,...patch},body:'synthetic'})).status).toBe(403);
 expect(entered).toBe(0);
});
it('preserves CORS and does not replace authentication with matching proxy headers', async()=>{
 const handler=withNodeAuth(createNodeHandler(n=>env[n],()=>{}),undefined,origin,()=>{}),server=await start(handler);
 const ok=await send(server.url+'/api/v1/health',{headers:{...headers,origin}});
 expect(ok.headers.get('access-control-allow-origin')).toBe(origin);
 expect((await send(server.url+'/api/v1/health',{headers:{...headers,origin:'https://foreign.invalid'}})).status).toBe(403);
 expect((await send(server.url+'/api/v1/me',{headers:{...headers,'x-user-role':'ADMIN','x-outfoot-session':'synthetic'}})).status).toBe(500);
});
it('retains real patient service organization scoping with synthetic identity/data ports', async()=>{
 const id='11111111-1111-4111-8111-111111111111';
 const principal:StaffPrincipal={authUserId:id,appUserId:id,organizationId:'org-a',organizationName:'Synthetic',role:'PRACTITIONER',loginId:'synthetic',displayName:'Synthetic',passwordChangeRequired:false};
 const get=vi.fn<PatientStore['get']>(async(org,patientId)=>org==='org-a'&&patientId===id?{id,organizationId:org,name:'Synthetic',phoneEncrypted:null,phoneLookupHash:null,sex:null,birthYear:null,ageAtRegistration:null,version:1,createdAt:'2026-11-01T00:00:00.000Z',updatedAt:'2026-11-01T00:00:00.000Z'}:null);
 const unused=async()=>{throw Error('unexpected data operation');};
 const service=createPatientService({store:{get,search:unused,listConsultations:unused,transaction:unused},phone:{encrypt:unused,decrypt:unused,lookupHash:unused}});
 const handler=createNodeHandler(n=>env[n],()=>{}, {patientService:service,staffAuthenticator:{authenticate:async r=>{
  if(r.headers.has('authorization')||!['synthetic=a','synthetic=b','synthetic=disabled'].includes(r.headers.get('cookie')??''))return {ok:false,code:'AUTH_INVALID',reason:'INVALID_TOKEN'};
  if(r.headers.get('cookie')==='synthetic=disabled')return {ok:false,code:'ACCOUNT_DISABLED',reason:'USER_INACTIVE'};
  return {ok:true,principal:{...principal,organizationId:r.headers.get('cookie')==='synthetic=b'?'org-b':'org-a'}};
 }}});
 const server=await start(withNodeAuth(handler,undefined,origin,()=>{}));
 for(const [cookie,expected] of [['synthetic=a',200],['synthetic=b',404],['synthetic=disabled',403],['invalid',401]] as const){
  expect((await send(server.url+'/api/v1/patients/'+id,{headers:{...headers,cookie,'x-organization-id':'org-a','x-role':'ADMIN'}})).status).toBe(expected);
 }
 expect(get.mock.calls.map(c=>c[0])).toEqual(['org-a','org-b']);
});
it('preserves auth cookie headers and conditional logout arguments without issuing real credentials',async()=>{
 const cookie='synthetic-session=value; Path=/api; Secure; HttpOnly; SameSite=Lax';
 const unused=async()=>{throw Error('unexpected auth operation');};
 const logout=vi.fn<AuthRuntime['logout']>(async(h,expected)=>h.get('cookie')==='synthetic-session=value'&&expected==='00000000-0000-4000-8000-000000000001'?new Headers({'set-cookie':'synthetic-session=; Path=/api; Secure; HttpOnly; SameSite=Lax; Max-Age=0'}):new Headers());
 const auth:AuthRuntime={authenticator:{authenticate:unused},close:unused,probe:unused,login:async()=>({status:200,headers:new Headers({'set-cookie':cookie})}),session:async()=>({data:null,headers:new Headers()}),logout,changePassword:unused,setDisabled:unused,resetPassword:unused,revokeSessions:unused};
 const server=await start(withNodeAuth(async()=>new Response(null,{status:404}),auth,origin,()=>{}));
 const r=await send(server.url+'/api/v1/auth/login',{method:'POST',headers:{...headers,origin,'content-type':'application/json'},body:JSON.stringify({loginId:'synthetic',password:'synthetic-test-only'})});
 expect(r.status).toBe(200);expect(r.headers.getSetCookie()).toEqual([cookie]);expect(r.headers.get('cache-control')).toBe('no-store');expect(cookie).not.toContain('Domain=');
 for(const sessionId of ['00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000001']){
  const out=await send(server.url+'/api/v1/auth/logout',{method:'POST',headers:{...headers,origin,'content-type':'application/json',cookie:'synthetic-session=value'},body:JSON.stringify({sessionId})});
  expect(out.status).toBe(200);expect(out.headers.getSetCookie().length).toBe(sessionId==='00000000-0000-4000-8000-000000000001'?1:0);
 }
 expect(logout.mock.calls.map(c=>c[1])).toEqual(['00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000001']);
});

async function raw(port:number,payload:string) {
 return new Promise<string>((resolve,reject)=>{const socket=connect(port,'127.0.0.1');let data='';socket.setTimeout(2500,()=>socket.destroy(Error('synthetic_socket_timeout')));socket.on('error',reject);socket.on('data',b=>{data+=b.toString();});socket.on('close',()=>resolve(data));socket.on('connect',()=>socket.write(payload));});
}
it.each(['Content-Length: 999999999','Transfer-Encoding: chunked','Expect: 100-continue\r\nContent-Length: 999999999'])('bounds denial without reading a delayed upload: %s',async framing=>{
 let entered=0;const logs:unknown[]=[];const server=await startNodeServer({port:0,ingress:policy,log:e=>logs.push(e),handler:async()=>{entered++;return new Response(null,{status:204});}});servers.push(server);
 const result=await raw(server.port,`POST /api/v1/media/transfer?synthetic-private HTTP/1.1\r\nHost: wrong.invalid\r\nX-Forwarded-Proto: https\r\nX-Forwarded-Host: review.example.invalid\r\nCookie: synthetic-private\r\n${framing}\r\n\r\n`);
 expect(status(result)).toBe(403);expect(result).not.toContain('100 Continue');expect(result).toMatch(/connection: close/i);expect(entered).toBe(0);expect(JSON.stringify(logs)).not.toMatch(/synthetic-private|wrong.invalid/);
});
it('does not run a pipelined request after a rejected body',async()=>{
 let entered=0;const server=await start(async()=>{entered++;return new Response(null,{status:204});});
 const result=await raw(server.port,'POST /api/v1/health HTTP/1.1\r\nHost: wrong.invalid\r\nContent-Length: 4\r\n\r\nbodyGET /api/v1/live HTTP/1.1\r\nHost: review.example.invalid\r\n\r\n');
 expect(status(result)).toBe(403);expect(result).not.toContain('204');expect(entered).toBe(0);
});
it('rejects conflicting framing before handler',async()=>{
 let entered=0;const server=await start(async()=>{entered++;return new Response(null,{status:204});});
 expect(status(await raw(server.port,'POST /api/v1/live HTTP/1.1\r\nHost: review.example.invalid\r\nContent-Length: 2\r\nTransfer-Encoding: chunked\r\n\r\n'))).toBe(400);expect(entered).toBe(0);
});
it('preserves allowed chunked streaming and sequential keep-alive',async()=>{
 const bodies:string[]=[];const server=await start(withNodeAuth(async r=>{bodies.push(await r.text());return Response.json({url:r.url});},undefined,origin,()=>{}));
 const agent=new Agent({keepAlive:true,maxSockets:1});const sockets:unknown[]=[];
 try {for(let i=0;i<2;i++)await new Promise<void>((resolve,reject)=>{
  const q=request(server.url+'/api/v1/echo',{method:'POST',agent,headers:{...headers,origin,'content-type':'application/octet-stream'}},r=>{expect(r.statusCode).toBe(200);r.resume();r.on('end',resolve);});q.on('socket',s=>sockets.push(s));q.on('error',reject);q.write('first-');q.end('second');
 });} finally{agent.destroy();}
 expect(bodies).toEqual(['first-second','first-second']);expect(sockets[0]).toBe(sockets[1]);
});
it('preserves cancellation and does not pre-consume the normalized body',async()=>{
 const controller=new AbortController();const original=new Request('http://internal.invalid/api/v1/echo',{method:'POST',body:'synthetic',signal:controller.signal});
 const normalized=normalizeIngressRequest(original,origin+'/api/v1/echo');expect(original.bodyUsed).toBe(false);controller.abort();expect(normalized.signal.aborted).toBe(true);expect(await normalized.text()).toBe('synthetic');expect(original.bodyUsed).toBe(true);
});
it('propagates an interrupted HTTP upload signal to the normalized handler',async()=>{
 let began!:()=>void;const started=new Promise<void>(r=>{began=r;});let aborted!:()=>void;const finished=new Promise<void>(r=>{aborted=r;});
 const server=await start(async r=>{r.signal.addEventListener('abort',()=>aborted(),{once:true});began();try{await r.text();}catch{/* intentional interruption */}return new Response(null,{status:204});});
 const socket=connect(server.port,'127.0.0.1');socket.on('error',()=>{});socket.write(`POST /api/v1/echo HTTP/1.1\r\nHost: review.example.invalid\r\n${forwarding.join('\r\n')}\r\nContent-Length: 10000\r\n\r\npartial`);await started;socket.destroy();await finished;
});

it.each([{method:'TRACE',expected:405},{method:'TRACK',expected:400}])('rejects unsupported method $method before Request normalization',async ({method,expected})=>{
 let entered=0;const logs:unknown[]=[];
 const server=await startNodeServer({port:0,ingress:policy,log:e=>logs.push(e),handler:async()=>{entered++;return new Response(null,{status:204});}});servers.push(server);
 const response=await wire(server.port,'/api/v1/health',forwarding,method);
 expect(status(response)).toBe(expected);expect(entered).toBe(0);expect(response).toContain(expected===405?'METHOD_NOT_ALLOWED':'VALIDATION_ERROR');expect(response).not.toContain('TypeError');
 expect(logs).not.toEqual(expect.arrayContaining([expect.objectContaining({event:'adapter_error'})]));
});
