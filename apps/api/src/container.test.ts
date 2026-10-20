import {expect,it} from 'vitest';
import {readBindHost,startNodeServer,createNodeHandler} from './server.ts';
import {withNodeAuth} from './auth.ts';

it('keeps loopback default and accepts only explicit container wildcard',async()=>{
 expect(readBindHost(undefined)).toBe('127.0.0.1');
 expect(readBindHost('0.0.0.0')).toBe('0.0.0.0');
 for(const host of ['','internal-host','https://host',' 0.0.0.0','secret'])expect(()=>readBindHost(host)).toThrow('BIND_HOST_INVALID');
 const server=await startNodeServer({host:'0.0.0.0',port:0,handler:async()=>new Response('ok'),log:()=>{}});
 try{expect(server.host).toBe('0.0.0.0');expect(await(await fetch(server.url)).text()).toBe('ok');}finally{await server.close();}
});
it('permits only GET liveness at an internal authority while preserving business origin rejection',async()=>{
 const origin='http://127.0.0.1:64433';
 const core=createNodeHandler(n=>(({APP_ENV:'local',AI_MODE:'disabled',ALLOWED_ORIGINS:origin} as Record<string,string>)[n]),()=>{});
 const handler=withNodeAuth(core,undefined,origin,()=>{});
 expect((await handler(new Request('http://127.0.0.1:8080/api/v1/live'))).status).toBe(200);
 for(const path of ['/me','/health','/ready','/auth/session'])expect((await handler(new Request('http://127.0.0.1:8080/api/v1'+path))).status).toBe(403);
 expect((await handler(new Request('http://127.0.0.1:8080/api/v1/live',{method:'POST'}))).status).toBe(403);
});
it('liveness is independent of unavailable business dependencies and never claims readiness',async()=>{
 const handler=createNodeHandler(n=>(({APP_ENV:'local',AI_MODE:'disabled',ALLOWED_ORIGINS:'http://127.0.0.1:1'} as Record<string,string>)[n]),()=>{},
 {checkHealth:async()=>({database:{state:'UNAVAILABLE',checkedAt:null},auth:'NOT_CONNECTED',storage:'NOT_CONNECTED',businessReady:false})});
 const live=await handler(new Request('http://localhost/api/v1/live'));
 expect(live.status).toBe(200);expect(live.headers.get('cache-control')).toBe('no-store');
 expect((await live.json()).data).toEqual({alive:true,runtime:'node'});
 expect((await handler(new Request('http://localhost/api/v1/ready'))).status).toBe(503);
});
