import { mkdtemp,mkdir,writeFile,symlink,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { request } from 'node:http';
import { beforeEach,afterEach,expect,it } from 'vitest';
import { createNodeHandler,startNodeServer } from './server.ts';
import { createStaticHandler } from './static.ts';
let directory:string;let app:Awaited<ReturnType<typeof startNodeServer>>;
const env:Record<string,string>={APP_ENV:'local',AI_MODE:'disabled',ALLOWED_ORIGINS:'http://localhost:5173'};
beforeEach(async()=>{
 directory=await mkdtemp(join(tmpdir(),'outfoot-m02b-static-')); const root=join(directory,'web');await mkdir(join(root,'assets'),{recursive:true});
 await writeFile(join(root,'index.html'),'<html><body>Node synthetic build</body></html>');
 await writeFile(join(root,'outfoot-build.json'),JSON.stringify({platform:'node',version:1}));
 await writeFile(join(root,'assets/app-abcdefgh.js'),'console.log("static synthetic")');
 await writeFile(join(root,'.env'),'M02B_PRIVATE_CANARY');await writeFile(join(root,'source.ts'),'M02B_PRIVATE_CANARY');
 await writeFile(join(root,'assets/private.map'),'M02B_PRIVATE_CANARY');await writeFile(join(directory,'outside.js'),'M02B_PRIVATE_CANARY');
 await symlink(join(directory,'outside.js'),join(root,'assets/link.js'));
 app=await startNodeServer({port:0,log:()=>undefined,handler:await createStaticHandler(root,createNodeHandler(n=>env[n],()=>undefined))});
});
afterEach(async()=>{await app?.close();await rm(directory,{recursive:true,force:true});});
it('serves known frontend routes as HTML with CSP and no-store, not arbitrary paths',async()=>{
 for(const path of ['/','/home','/login','/patients/10000000-0000-4000-8000-000000000001','/consultations/id/analysis','/capture/10000000-0000-4000-8000-000000000001','/admin/records/audit','/q/synthetic/complete']) {
  const r=await fetch(app.url+path);expect(r.status).toBe(200);expect(r.headers.get('content-type')).toContain('text/html');
  expect(r.headers.get('cache-control')).toBe('no-store');expect(r.headers.get('content-security-policy')).toContain("connect-src 'self'");
 }
 expect((await fetch(app.url+'/invented/route')).status).toBe(404);
});
it('serves hashed assets with MIME/cache; HEAD preserves headers without a body',async()=>{
 const r=await fetch(app.url+'/assets/app-abcdefgh.js');expect(r.status).toBe(200);expect(r.headers.get('content-type')).toContain('javascript');
 expect(r.headers.get('cache-control')).toContain('immutable');expect(r.headers.get('x-content-type-options')).toBe('nosniff');
 const head=await fetch(app.url+'/assets/app-abcdefgh.js',{method:'HEAD'});expect(head.status).toBe(200);expect(await head.text()).toBe('');
 expect(head.headers.get('content-length')).toBe(r.headers.get('content-length'));
});
it('keeps API errors and missing assets out of the SPA fallback',async()=>{
 for(const path of ['/api','/api/v1/no-such-route','/assets/missing.js','/assets/missing.css','/missing.png']) {
  const r=await fetch(app.url+path);expect(r.status).toBe(404);expect(r.headers.get('content-type')).not.toContain('text/html');
 }
 const r=await fetch(app.url+'/api/v1/health',{method:'POST'});expect(r.status).toBe(405);expect((await r.json()).error.code).toBe('METHOD_NOT_ALLOWED');
 const health=await fetch(app.url+'/api/v1/health');expect(health.headers.get('cache-control')).toBe('no-store');
});
it('rejects unsafe paths, private source/maps and symlink escapes without copying content',async()=>{
 for(const path of ['/.env','/%2eenv','/source.ts','/assets/private.map','/assets/link.js','/assets/','/%252e%252e/outside.js']) {
  const r=await fetch(app.url+path);expect(r.status).toBeGreaterThanOrEqual(400);expect(await r.text()).not.toContain('M02B_PRIVATE_CANARY');
 }
 const raw=await new Promise<number>(resolve=>{const q=request(app.url,{path:'/%2e%2e/login'},r=>{r.resume();resolve(r.statusCode!);});q.end();});
 expect(raw).toBe(400);
});
it('does not serve static files for mutation methods',async()=>{
 const r=await fetch(app.url+'/login',{method:'POST',body:'synthetic'});expect(r.status).toBe(405);expect(r.headers.get('allow')).toBe('GET, HEAD');
 expect(await r.text()).not.toContain('Node synthetic build');
});
it('refuses a missing or non-Node build instead of serving another platform',async()=>{
 await expect(createStaticHandler(join(directory,'missing'),createNodeHandler(n=>env[n],()=>undefined))).rejects.toThrow('STATIC_BUILD_INVALID');
 await writeFile(join(directory,'web/outfoot-build.json'),JSON.stringify({platform:'supabase',version:1}));
 await expect(createStaticHandler(join(directory,'web'),createNodeHandler(n=>env[n],()=>undefined))).rejects.toThrow('STATIC_BUILD_INVALID');
});
