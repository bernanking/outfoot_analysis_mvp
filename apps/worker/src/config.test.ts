import {requiredMigrations} from '../../../packages/server-adapters/src/postgres/required-migrations.ts';
import {expect,it} from 'vitest';
import {parseWorkerDatabaseConfig} from '../../../packages/server-adapters/src/postgres/worker.ts';
import {composeWorker} from './composition.ts';
const config={host:'127.0.0.1',port:5555,database:'outfoot_m02a',username:'outfoot_worker_connection',password:'synthetic-test-only',tls:'local-only',identityToken:'00000000-0000-4000-8000-000000000001',systemId:'123',expectedMigrations:[{name:'0001_business_baseline.sql',sha256:'a'.repeat(64)},{name:'0002_baseline_assertions.sql',sha256:'b'.repeat(64)}]};
it('rejects privileged and other runtime credentials and unknown configuration',()=>{
 for(const username of ['outfoot_owner','outfoot_bootstrap','outfoot_api_connection','outfoot_auth_connection'])expect(()=>parseWorkerDatabaseConfig({...config,username},'local')).toThrow('WORKER_CONFIG_INVALID');
 expect(()=>parseWorkerDatabaseConfig({...config,fixture:true},'local')).toThrow('WORKER_CONFIG_INVALID');
 expect(parseWorkerDatabaseConfig(config,'local').username).toBe('outfoot_worker_connection');
});
it('never permits local TLS exception in production or an arbitrary environment',()=>{
 for(const env of ['production','staging',''])expect(()=>parseWorkerDatabaseConfig(config,env)).toThrow('WORKER_CONFIG_INVALID');
 expect(()=>parseWorkerDatabaseConfig({...config,host:'remote.test'},'local')).toThrow('WORKER_CONFIG_INVALID');
 expect(parseWorkerDatabaseConfig({...config,tls:'verify-full',host:'remote.test',expectedMigrations:requiredMigrations},'production').tls).toBe('verify-full');
});
it('requires explicit target and environment without fallback or secret-bearing errors',async()=>{
 for(const env of [{},{APP_ENV:'local'},{APP_ENV:'invalid',OUTFOOT_WORKER_DATABASE_CONFIG:'secret-path'}])await expect(composeWorker(n=>env[n as keyof typeof env],()=>{})).rejects.toThrow('WORKER_CONFIG_INVALID');
});
