import { describe,expect,it } from 'vitest';
import { parseDatabaseConfig } from './pool.ts';
const valid={host:'127.0.0.1',port:32778,database:'outfoot_m02a',username:'outfoot_api_connection',password:'synthetic-secret',tls:'local-only',
 identityToken:'10000000-0000-4000-8000-000000000001',systemId:'123456789',expectedMigrations:[{name:'0001_business_baseline.sql',sha256:'a'.repeat(64)},{name:'0002_owner_and_audit_boundary.sql',sha256:'b'.repeat(64)}]};
describe('explicit database settings',()=>{
 it('keeps the complete reviewed local identity and never infers absent connection values',()=>{
  expect(parseDatabaseConfig(valid,'local')).toEqual(valid);
  for(const k of ['host','port','database','username','password','tls','identityToken','systemId','expectedMigrations']) {
   const v={...valid} as Record<string,unknown>;delete v[k];expect(()=>parseDatabaseConfig(v,'local')).toThrow('DATABASE_CONFIG_INVALID');
  }
 });
 it('refuses privileged identities and driver option injection without echoing values',()=>{
  for(const v of [{...valid,username:'outfoot_bootstrap'},{...valid,username:'outfoot_migrator'},{...valid,username:'outfoot_owner'},
   {...valid,connection:{role:'outfoot_owner'}},{...valid,password:''},{...valid,port:0}]) {
   expect(()=>parseDatabaseConfig(v,'local')).toThrow(/^DATABASE_CONFIG_INVALID$/);
  }
 });
 it('allows plaintext only for explicit local loopback; remote TLS must verify certificates',()=>{
  expect(()=>parseDatabaseConfig(valid,'production')).toThrow();
  expect(()=>parseDatabaseConfig({...valid,host:'db.internal'},'local')).toThrow();
  expect(parseDatabaseConfig({...valid,tls:'verify-full',host:'db.internal'},'staging')).toMatchObject({tls:'verify-full'});
  expect(()=>parseDatabaseConfig({...valid,tls:'require'},'staging')).toThrow();
  expect(()=>parseDatabaseConfig({...valid,tls:'verify-full',rejectUnauthorized:false},'staging')).toThrow();
 });
 it('rejects absent/duplicate/untrusted migration requirements and identity mismatches in config',()=>{
  for(const v of [{...valid,expectedMigrations:[]},{...valid,identityToken:'bad'},{...valid,systemId:''},
   {...valid,expectedMigrations:[valid.expectedMigrations[0],valid.expectedMigrations[0]]}])expect(()=>parseDatabaseConfig(v,'local')).toThrow();
 });
});
