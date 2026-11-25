import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {mkdtemp,writeFile,rm,access} from 'node:fs/promises';
import {join,dirname} from 'node:path';
import {tmpdir} from 'node:os';
import {composeNodeApplication} from './composition.ts';
import {apiBundle,apiManifest} from '../../../packages/server-adapters/src/runtime-private/fixtures.test.data.ts';
import * as runtimeModule from '../../../packages/server-adapters/src/runtime-private/runtime.ts';

const external=vi.hoisted(()=>({dbProbe:vi.fn(),authProbe:vi.fn(),storageProbe:vi.fn(),dbClose:vi.fn(),authClose:vi.fn(),storageClose:vi.fn()}));
vi.mock('@outfoot/server-adapters',async importOriginal=>({
 ...await importOriginal<typeof import('@outfoot/server-adapters')>(),
 createApiDatabase:()=>({sql:()=>{throw Error('unexpected SQL');},probe:external.dbProbe,close:external.dbClose}),
}));
vi.mock('../../../packages/server-adapters/src/auth/runtime.ts',()=>({createAuthRuntime:async()=>({probe:external.authProbe,close:external.authClose,
 authenticator:{authenticate:async()=>({ok:false,code:'AUTH_INVALID',reason:'MISSING_TOKEN'})}})}));
vi.mock('../../../packages/server-adapters/src/storage/registry.ts',async importOriginal=>({
 ...await importOriginal<typeof import('../../../packages/server-adapters/src/storage/registry.ts')>(),
 createRegistryStorage:async()=>({probe:external.storageProbe,close:external.storageClose,storage:{},connectOrigin:'https://store.synthetic.invalid'}),
}));
let directory:string;
let values:Record<string,string>;
const generated:string[]=[];
function runtimeValues(){
 const bundle={...apiBundle(),environment:'production'},manifest={...apiManifest(),environment:'production'};
 return {APP_ENV:'production',AI_MODE:'disabled',ALLOWED_ORIGINS:bundle.auth.origin,OUTFOOT_INGRESS_MODE:'fixed-https',
  OUTFOOT_RUNTIME_BUNDLE_JSON:JSON.stringify(bundle),OUTFOOT_RUNTIME_MANIFEST_JSON:JSON.stringify(manifest),OUTFOOT_RUNTIME_DEPLOYMENT_ID:bundle.deploymentId};
}
beforeEach(async()=>{
 vi.resetAllMocks();
 const prepare=runtimeModule.prepareRuntimeConfiguration;
 vi.spyOn(runtimeModule,'prepareRuntimeConfiguration').mockImplementation(async(reader,service)=>{
  const result=await prepare(reader,service);
  if(reader('OUTFOOT_RUNTIME_BUNDLE_JSON')!==undefined)generated.push(dirname(result.readEnv('OUTFOOT_DATABASE_CONFIG')!));
  return result;
 });
 external.dbProbe.mockResolvedValue({state:'CONNECTED',checkedAt:'2026-11-13T00:00:00Z'});
 external.authProbe.mockResolvedValue(true);external.storageProbe.mockResolvedValue(true);
 directory=await mkdtemp(join(tmpdir(),'outfoot-readiness-'));
 const bundle=apiBundle();
 values={APP_ENV:'production',AI_MODE:'disabled',ALLOWED_ORIGINS:bundle.auth.origin,OUTFOOT_INGRESS_MODE:'fixed-https',
  OUTFOOT_PHONE_ENCRYPTION_KEY:bundle.phoneKeys.encryptionKey,OUTFOOT_PHONE_LOOKUP_KEY:bundle.phoneKeys.lookupKey};
 for(const [section,key] of [['database','OUTFOOT_DATABASE_CONFIG'],['auth','OUTFOOT_AUTH_CONFIG'],['storage','OUTFOOT_STORAGE_CONFIG']] as const){
  values[key]=join(directory,section+'.json');await writeFile(values[key],JSON.stringify(bundle[section]),{mode:0o600});
 }
});
afterEach(async()=>{vi.restoreAllMocks();await rm(directory,{recursive:true,force:true});for(const root of generated.splice(0))await rm(root,{recursive:true,force:true});});
it('reports readiness only for assembled services and fresh database/auth/storage checks',async()=>{
 const app=await composeNodeApplication(n=>values[n],()=>{});
 try{
  expect((await app.handler(new Request(apiBundle().auth.origin+'/api/v1/ready'))).status).toBe(200);
  for(const key of ['dbProbe','authProbe','storageProbe'] as const){
   external[key].mockResolvedValueOnce(key==='dbProbe'?{state:'UNAVAILABLE',checkedAt:null}:false);
   const response=await app.handler(new Request(apiBundle().auth.origin+'/api/v1/ready'));
   expect(response.status).toBe(503);expect((await response.json()).data.businessReady).toBe(false);
  }
  expect((await app.handler(new Request(apiBundle().auth.origin+'/api/v1/live'))).status).toBe(200);
 }finally{await app.close();}
 expect(external.dbClose).toHaveBeenCalledTimes(1);expect(external.authClose).toHaveBeenCalledTimes(1);expect(external.storageClose).toHaveBeenCalledTimes(1);
});
it.each(['OUTFOOT_DATABASE_CONFIG','OUTFOOT_AUTH_CONFIG','OUTFOOT_STORAGE_CONFIG','OUTFOOT_PHONE_ENCRYPTION_KEY','OUTFOOT_PHONE_LOOKUP_KEY'])('blocks production startup without %s',async key=>{
 delete values[key];await expect(composeNodeApplication(n=>values[n],()=>{})).rejects.toThrow();
});
it.each(['FOOTPRINT_MOCK_ENABLED','AI_MOCK_ENABLED'])('rejects a production mock configuration: %s',async key=>{
 values[key]='true';await expect(composeNodeApplication(n=>values[n],()=>{})).rejects.toThrow();
});
it('rejects equal phone keys and direct production ingress',async()=>{
 values.OUTFOOT_PHONE_LOOKUP_KEY=values.OUTFOOT_PHONE_ENCRYPTION_KEY!;
 await expect(composeNodeApplication(n=>values[n],()=>{})).rejects.toThrow();
 values.OUTFOOT_PHONE_LOOKUP_KEY=apiBundle().phoneKeys.lookupKey;values.OUTFOOT_INGRESS_MODE='direct';
 await expect(composeNodeApplication(n=>values[n],()=>{})).rejects.toThrow();
});
it('connects runtime input through real scalar files and composition to readiness',async()=>{
 const env:Record<string,string>=runtimeValues();
 const app=await composeNodeApplication(n=>env[n],()=>{});
 try{expect((await app.handler(new Request(apiBundle().auth.origin+'/api/v1/ready'))).status).toBe(200);}finally{await app.close();}
 expect(external.dbClose).toHaveBeenCalledTimes(1);
});
it('does not announce readiness for assembled local services when an auth probe fails',async()=>{
 values.APP_ENV='local';values.OUTFOOT_INGRESS_MODE='direct';external.authProbe.mockResolvedValue(false);
 const app=await composeNodeApplication(n=>values[n],()=>{});
 try{expect(app.businessReady).toBe(false);}finally{await app.close();}
});
it('accepts the launcher local scalar and direct ingress contract with loopback TLS endpoints',async()=>{
 values.APP_ENV='local';delete values.OUTFOOT_INGRESS_MODE;values.ALLOWED_ORIGINS='http://127.0.0.1:52141';
 for(const [section,key] of [['database','OUTFOOT_DATABASE_CONFIG'],['auth','OUTFOOT_AUTH_CONFIG'],['storage','OUTFOOT_STORAGE_CONFIG']] as const){
  const config=apiBundle()[section];
  const patch=section==='database'?{host:'127.0.0.1',port:52142}:section==='auth'?{host:'127.0.0.1',port:52142,origin:values.ALLOWED_ORIGINS}:{endpoint:'https://127.0.0.1:52143',publicEndpoint:'https://127.0.0.1:52143',forcePathStyle:true};
  await writeFile(values[key]!,JSON.stringify({...config,...patch}),{mode:0o600});
 }
 const app=await composeNodeApplication(n=>values[n],()=>{});
 try{expect(app.ingress).toBeUndefined();expect(app.businessReady).toBe(true);expect((await app.handler(new Request(values.ALLOWED_ORIGINS+'/api/v1/ready'))).status).toBe(200);}finally{await app.close();}
});
it('removes its generated configuration after a startup failure once resources are closed',async()=>{
 external.storageProbe.mockResolvedValue(false);const env:Record<string,string>=runtimeValues();
 await expect(composeNodeApplication(n=>env[n],()=>{})).rejects.toThrow();expect(generated).toHaveLength(1);
 await expect(access(generated[0]!)).rejects.toThrow();
});
it('preserves generated configuration when closing an application resource fails',async()=>{
 const env:Record<string,string>=runtimeValues(),app=await composeNodeApplication(n=>env[n],()=>{});
 external.dbClose.mockRejectedValueOnce(Error('synthetic-close-failure'));
 await expect(app.close()).rejects.toThrow('RESOURCE_CLOSE_FAILED');
 await expect(access(join(generated[0]!,'database.json'))).resolves.toBeUndefined();
 await app.close();await expect(access(generated[0]!)).rejects.toThrow();
});
it.each([['dbProbe','DATABASE_NOT_READY'],['authProbe','AUTH_NOT_READY'],['storageProbe','STORAGE_NOT_READY']] as const)('reports only a safe phase code when %s fails',async(key,code)=>{
 external[key].mockResolvedValue(key==='dbProbe'?{state:'UNAVAILABLE',checkedAt:null}:false);
 await expect(composeNodeApplication(n=>values[n],()=>{})).rejects.toThrow(code);
});
it('distinguishes invalid runtime, production, business and ingress settings without logging values',async()=>{
 const logs:unknown[]=[];const log=(entry:unknown)=>logs.push(entry);
 await expect(composeNodeApplication(n=>n==='OUTFOOT_RUNTIME_BUNDLE_JSON'?'SECRET_CANARY':values[n],log)).rejects.toThrow('RUNTIME_INPUT_INVALID');
 await expect(composeNodeApplication(n=>n==='AI_MODE'?'SECRET_CANARY':values[n],log)).rejects.toThrow('PRODUCTION_CONFIG_INVALID');
 await expect(composeNodeApplication(n=>n==='OUTFOOT_PHONE_LOOKUP_KEY'?values.OUTFOOT_PHONE_ENCRYPTION_KEY:values[n],log)).rejects.toThrow('BUSINESS_NOT_READY');
 await expect(composeNodeApplication(n=>n==='ALLOWED_ORIGINS'?'SECRET_CANARY':values[n],log)).rejects.toThrow('INGRESS_CONFIG_INVALID');
 expect(JSON.stringify(logs)).not.toContain('SECRET_CANARY');
});
it('reports an invalid web root separately from ingress settings',async()=>{
 values.OUTFOOT_WEB_ROOT=join(directory,'missing-web');
 await expect(composeNodeApplication(n=>values[n],()=>{})).rejects.toThrow('WEB_ROOT_INVALID');
});
it.each(['false','throw'])('reports an ingress auth probe failure as auth readiness: %s',async mode=>{
 external.authProbe.mockResolvedValueOnce(true);
 if(mode==='false')external.authProbe.mockResolvedValueOnce(false);else external.authProbe.mockRejectedValueOnce(Error('SECRET_CANARY'));
 await expect(composeNodeApplication(n=>values[n],()=>{})).rejects.toThrow('AUTH_NOT_READY');
});
