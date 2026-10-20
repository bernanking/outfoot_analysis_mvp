import {randomUUID} from 'node:crypto';
import {readFile,readdir} from 'node:fs/promises';
import {once} from 'node:events';
import {loadTarget,readPrivate,safeError} from './target.ts';
import {acquireFixture} from './fixture.ts';
import {startServer} from './server.ts';

let close:(()=>Promise<void>)|undefined;
try{
 const assets=new Map<string,{body:Uint8Array;mime:string}>();
 const root=new URL('../dist/',import.meta.url);
 assets.set('/poc/',{body:await readFile(new URL('index.html',root)),mime:'text/html; charset=utf-8'});
 for(const name of await readdir(new URL('assets/',root)))if(/^[\w-]+\.(js|css)$/.test(name))assets.set('/poc/assets/'+name,{body:await readFile(new URL('assets/'+name,root)),mime:name.endsWith('.js')?'text/javascript':'text/css'});
 const state=await loadTarget(),fixture=await acquireFixture(state),{control}=fixture;
 let server:Awaited<ReturnType<typeof startServer>>|undefined=undefined;
 let closing:Promise<void>|undefined;
 close=()=>closing??=(async()=>{try{await server?.close();}finally{await fixture.close();}})();
 const password='Synthetic-'+randomUUID();
 server=await startServer(state,{secret:await readPrivate('auth.secret'),auditMode:'atomic'},async request=>{
  const url=new URL(request.url);if(!server||url.origin!==server.origin)return null;
  if(request.headers.has('origin')&&request.headers.get('origin')!==server.origin)return new Response(null,{status:403});
  // Only a disposable account for this fixture. No configurable account selector.
  if(url.pathname==='/poc/fixture-credential'){
   if(request.method!=='POST'||request.headers.get('origin')!==server.origin||request.headers.get('sec-fetch-site')!=='same-origin')return new Response(null,{status:403});
   return Response.json({username:'browser-synthetic',password},{headers:{'cache-control':'no-store'}});
  }
  if(url.pathname==='/poc/slow-me'&&request.method==='GET'){
   const response=await server.app.handler(new Request(server.origin+'/poc/me',{headers:request.headers}));
   await new Promise(r=>setTimeout(r,2500));return response;
  }
  const asset=assets.get(url.pathname);if(!asset)return null;
  if(!['GET','HEAD'].includes(request.method))return new Response(null,{status:405});
  return new Response(request.method==='HEAD'?null:new Uint8Array(asset.body),{headers:{'content-type':asset.mime,'cache-control':'no-store','x-content-type-options':'nosniff','content-security-policy':"default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'"}});
 });
 const uid=(await server.app.auth.api.createUser({body:{email:'browser@synthetic.invalid',name:'합성 실험',password,data:{username:'browser-synthetic'}}})).user.id;
 const org=randomUUID();await control`insert into poc_app.organizations values(${org},'ACTIVE')`;
 await control`insert into poc_app.staff(id,auth_id,organization_id,login_id,role,status) values(${randomUUID()},${uid},${org},'browser-synthetic','ADMIN','ACTIVE')`;
 console.log('M03A synthetic browser fixture: '+server.origin+'/poc/');
 console.log('Enter or SIGINT/SIGTERM cleans only this fixture and exits.');
 const stop=()=>process.stdin.emit('data','\n');process.once('SIGINT',stop);process.once('SIGTERM',stop);
 process.stdin.resume();await once(process.stdin,'data');process.stdin.pause();process.removeListener('SIGINT',stop);process.removeListener('SIGTERM',stop);
 await close();console.log('M03A browser fixture cleaned; pools/server closed.');
}catch(e){console.error(safeError(e));process.exitCode=1;}
finally{try{await close?.();}catch(e){console.error('CLEANUP_'+safeError(e));process.exitCode=1;}process.stdin.pause();}
