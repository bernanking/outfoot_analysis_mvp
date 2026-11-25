import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {composeNodeApplication} from './composition.ts';
import * as nodeServer from './server.ts';
import {request} from 'node:http';
const external=vi.hoisted(()=>({dbProbe:vi.fn(),dbClose:vi.fn(),authProbe:vi.fn(),authClose:vi.fn(),authStart:vi.fn()}));
// Only DB/Auth external effects are replaced. Config files, parsers and composition are real.
vi.mock('@outfoot/server-adapters',async importOriginal=>{
 const actual=await importOriginal<typeof import('@outfoot/server-adapters')>();
 return {...actual,createApiDatabase:()=>({sql:()=>{throw Error('unexpected SQL');},probe:external.dbProbe,close:external.dbClose})};
});
vi.mock('../../../packages/server-adapters/src/auth/runtime.ts',()=>({createAuthRuntime:external.authStart}));
let directory:string;
let values:Record<string,string>;
const origin='https://review.example.invalid';
beforeEach(async()=>{
 vi.resetAllMocks();external.dbProbe.mockResolvedValue({state:'CONNECTED',checkedAt:'2026-11-01T00:00:00Z'});external.authProbe.mockResolvedValue(true);
 external.authStart.mockResolvedValue({probe:external.authProbe,close:external.authClose,authenticator:{authenticate:async()=>({ok:false,code:'AUTH_INVALID',reason:'MISSING_TOKEN'})}});
 directory=await mkdtemp(join(tmpdir(),'outfoot-ingress-composition-'));
 const identity={host:'db.synthetic.invalid',port:5432,database:'synthetic',tls:'verify-full',identityToken:'00000000-0000-4000-8000-000000000000',systemId:'1'};
 const db=join(directory,'db.json'),auth=join(directory,'auth.json');
 await writeFile(db,JSON.stringify({...identity,username:'outfoot_api_connection',password:'not-real',expectedMigrations:[{name:'0001_a.sql',sha256:'0'.repeat(64)},{name:'0002_b.sql',sha256:'0'.repeat(64)}]}),{mode:0o600});
 await writeFile(auth,JSON.stringify({...identity,password:'synthetic-not-secret'.repeat(2),collectorPassword:'synthetic-not-secret'.repeat(2),secret:'synthetic-not-secret'.repeat(2),origin,expiresIn:3600,updateAge:600,loginWindowSeconds:60,loginMax:5}),{mode:0o600});
 values={APP_ENV:'staging',AI_MODE:'disabled',ALLOWED_ORIGINS:origin,OUTFOOT_DATABASE_CONFIG:db,OUTFOOT_AUTH_CONFIG:auth,OUTFOOT_INGRESS_MODE:'fixed-https'};
});
afterEach(async()=>{vi.restoreAllMocks();vi.unstubAllEnvs();await rm(directory,{recursive:true,force:true});});
it('produces the explicit policy only after verified auth assembly and probe',async()=>{
 const app=await composeNodeApplication(n=>values[n],()=>{});
 try{expect(app.ingress).toEqual({mode:'fixed-https',origin});expect(external.authProbe).toHaveBeenCalledTimes(1);expect((await app.handler(new Request(origin+'/api/v1/me'))).status).toBe(401);}finally{await app.close();}
 expect(external.dbClose).toHaveBeenCalledTimes(1);expect(external.authClose).toHaveBeenCalledTimes(1);
});
it.each(['not-connected','missing-auth','auth-start','auth-probe-false','auth-probe-throw','cors-mismatch'])('does not return an unauthenticated fallback and closes opened resources: %s',async failure=>{
 if(failure==='not-connected')external.dbProbe.mockResolvedValue({state:'UNAVAILABLE'});
 if(failure==='missing-auth')delete values.OUTFOOT_AUTH_CONFIG;
 if(failure==='auth-start')external.authStart.mockRejectedValue(Error('synthetic-private-cause'));
 if(failure==='auth-probe-false')external.authProbe.mockResolvedValue(false);
 if(failure==='auth-probe-throw')external.authProbe.mockRejectedValue(Error('synthetic-private-cause'));
 if(failure==='cors-mismatch')values.ALLOWED_ORIGINS='https://foreign.invalid';
 const logs:unknown[]=[];
 await expect(composeNodeApplication(n=>values[n],entry=>logs.push(entry))).rejects.toThrow(['auth-start','auth-probe-false','auth-probe-throw'].includes(failure)?'AUTH_NOT_READY':'INGRESS_CONFIG_INVALID');
 expect(external.dbClose).toHaveBeenCalledTimes(1);
 expect(external.authClose).toHaveBeenCalledTimes(['auth-probe-false','auth-probe-throw','cors-mismatch'].includes(failure)?1:0);
 expect(JSON.stringify(logs)).not.toContain('synthetic-private-cause');
});

it('passes valid fixed HTTPS configuration through the real index and listener',async()=>{
 // The real entrypoint reads only this temporary synthetic environment. No runtime test switch.
 for(const [name,value] of Object.entries({...values,PORT:'0',OUTFOOT_BIND_HOST:'127.0.0.1',OUTFOOT_WEB_ROOT:undefined,OUTFOOT_STORAGE_CONFIG:undefined,OUTFOOT_PHONE_ENCRYPTION_KEY:undefined,OUTFOOT_PHONE_LOOKUP_KEY:undefined}))vi.stubEnv(name,value);
 const oldExitCode=process.exitCode;
 const previous={SIGINT:new Set(process.listeners('SIGINT')),SIGTERM:new Set(process.listeners('SIGTERM'))};
 let instance:Awaited<ReturnType<typeof nodeServer.startNodeServer>>|undefined;
 const actualStart=nodeServer.startNodeServer;
 vi.spyOn(nodeServer,'startNodeServer').mockImplementation(async options=>{instance=await actualStart(options);return instance;});
 let listening!:(port:number)=>void,failed!:(error:Error)=>void,stopped!:()=>void;
 const ready=new Promise<number>((resolve,reject)=>{listening=resolve;failed=reject;}),closed=new Promise<void>(resolve=>{stopped=resolve;});
 vi.spyOn(nodeServer,'writeLog').mockImplementation(entry=>{
  if(entry.event==='listening')listening(Number(entry.port));
  if(entry.event==='startup_failed')failed(Error('synthetic entrypoint startup failed'));
  if(entry.event==='stopped')stopped();
 });
 try {
  await import('./index.ts');
  const port=await ready;
  const result=await new Promise<{status:number;body:string}>((resolve,reject)=>{
   const q=request({hostname:'127.0.0.1',port,path:'/api/v1/health',headers:{host:'review.example.invalid','x-forwarded-host':'review.example.invalid','x-forwarded-proto':'https',origin}},r=>{let body='';r.setEncoding('utf8');r.on('data',b=>{body+=b;});r.on('end',()=>resolve({status:r.statusCode!,body}));});q.on('error',reject);q.end();
  });
  expect(result.status).toBe(200);expect(JSON.parse(result.body).data.runtime).toBe('node');
  const stop=process.listeners('SIGTERM').find(listener=>!previous.SIGTERM.has(listener));
  expect(stop).toBeDefined();stop!('SIGTERM');await closed;
  expect(external.authClose).toHaveBeenCalledTimes(1);expect(external.dbClose).toHaveBeenCalledTimes(1);
 }finally{
  await instance?.close();
  for(const signal of ['SIGINT','SIGTERM'] as const)for(const listener of process.listeners(signal))if(!previous[signal].has(listener))process.off(signal,listener);
  process.exitCode=oldExitCode;
 }
});
