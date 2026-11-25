import {afterEach,expect,it} from 'vitest';
import {readFile,stat,lstat,writeFile,rm,access} from 'node:fs/promises';
import {dirname} from 'node:path';
import {prepareRuntimeConfiguration} from './runtime.ts';
import {apiBundle,apiManifest,workerBundle,workerManifest} from './fixtures.test.data.ts';
import {parseDatabaseConfig} from '../postgres/pool.ts';
import {parseAuthConfig} from '../auth/config.ts';
import {parseNodeStorageConfig} from '../storage/registry.ts';
const roots:string[]=[];
afterEach(async()=>{for(const root of roots.splice(0))await rm(root,{recursive:true,force:true});});
function settings(service:'api'|'worker'='api'){
 const bundle={...(service==='api'?apiBundle():workerBundle()),environment:'production'};
 const manifest={...(service==='api'?apiManifest():workerManifest()),environment:'production'};
 return {APP_ENV:'production',OUTFOOT_RUNTIME_BUNDLE_JSON:JSON.stringify(bundle),OUTFOOT_RUNTIME_MANIFEST_JSON:JSON.stringify(manifest),OUTFOOT_RUNTIME_DEPLOYMENT_ID:bundle.deploymentId};
}
it('materializes only the API scalar files with private permissions and removes only its own generation',async()=>{
 const env=settings(),input=JSON.stringify(env),prepared=await prepareRuntimeConfiguration(n=>env[n as keyof typeof env],'api');
 const path=prepared.readEnv('OUTFOOT_DATABASE_CONFIG')!,root=dirname(path);roots.push(root);
 expect((await stat(root)).mode&0o777).toBe(0o700);
 const config:Record<string,unknown>={};
 for(const key of ['DATABASE','AUTH','STORAGE']){
  const file=prepared.readEnv('OUTFOOT_'+key+'_CONFIG')!;
  const s=await lstat(file);expect(s.mode&0o777).toBe(0o600);expect(s.nlink).toBe(1);expect(s.uid).toBe(process.getuid?.());
  config[key]=JSON.parse(await readFile(file,'utf8'));
 }
 const db=parseDatabaseConfig(config.DATABASE,'production');
 expect(parseAuthConfig(config.AUTH,'production').identityToken).toBe(db.identityToken);
 expect(parseNodeStorageConfig(config.STORAGE,db,'production').identityToken).toBe(db.identityToken);
 expect(prepared.readEnv('OUTFOOT_PHONE_ENCRYPTION_KEY')).toBe(apiBundle().phoneKeys.encryptionKey);
 expect(prepared.readEnv('OUTFOOT_RUNTIME_BUNDLE_JSON')).toBeUndefined();
 expect(JSON.stringify(env)).toBe(input);
 await prepared.close();await prepared.close();await expect(access(root)).rejects.toThrow();
});
it('keeps the worker generation free of API, Auth, phone and storage credentials',async()=>{
 const env=settings('worker'),prepared=await prepareRuntimeConfiguration(n=>env[n as keyof typeof env],'worker');
 const path=prepared.readEnv('OUTFOOT_WORKER_DATABASE_CONFIG')!;roots.push(dirname(path));
 expect(JSON.parse(await readFile(path,'utf8')).username).toBe('outfoot_worker_connection');
 for(const key of ['OUTFOOT_AUTH_CONFIG','OUTFOOT_STORAGE_CONFIG','OUTFOOT_PHONE_ENCRYPTION_KEY'])expect(prepared.readEnv(key)).toBeUndefined();
 await prepared.close();
});
it.each(['manifest','deployment','environment','mixed-file','missing-bundle','wrong-service','malformed'])('rejects invalid runtime input before connecting: %s',async failure=>{
 const env:Record<string,string>=settings();
 if(failure==='manifest')delete env.OUTFOOT_RUNTIME_MANIFEST_JSON;
 if(failure==='deployment')env.OUTFOOT_RUNTIME_DEPLOYMENT_ID='different';
 if(failure==='environment')env.APP_ENV='staging';
 if(failure==='mixed-file')env.OUTFOOT_DATABASE_CONFIG='/do-not-read-existing';
 if(failure==='missing-bundle')delete env.OUTFOOT_RUNTIME_BUNDLE_JSON;
 if(failure==='malformed')env.OUTFOOT_RUNTIME_BUNDLE_JSON='private-canary';
 await expect(prepareRuntimeConfiguration(n=>env[n],failure==='wrong-service'?'worker':'api')).rejects.toThrow(/^PRIVATE_RUNTIME_INVALID$/);
});
it('preserves a changed generation instead of deleting an unowned or changed file',async()=>{
 const env=settings(),prepared=await prepareRuntimeConfiguration(n=>env[n as keyof typeof env],'api');
 const path=prepared.readEnv('OUTFOOT_AUTH_CONFIG')!;roots.push(dirname(path));
 await writeFile(path,'changed-synthetic-file');
 await expect(prepared.close()).rejects.toThrow(/^PRIVATE_RUNTIME_PRESERVED$/);
 expect(await readFile(path,'utf8')).toBe('changed-synthetic-file');
});
it('preserves existing file configuration without reading or deleting it',async()=>{
 const env={OUTFOOT_DATABASE_CONFIG:'/existing-do-not-read'},prepared=await prepareRuntimeConfiguration(n=>env[n as keyof typeof env],'api');
 expect(prepared.readEnv('OUTFOOT_DATABASE_CONFIG')).toBe(env.OUTFOOT_DATABASE_CONFIG);await prepared.close();
});
