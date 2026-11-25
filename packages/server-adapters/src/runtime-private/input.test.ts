import {expect,it} from 'vitest';
import {validatePrivateBundle} from './input.ts';
import {encode,apiBundle,apiManifest,workerBundle,workerManifest} from './fixtures.test.data.ts';
import {parseDatabaseConfig} from '../postgres/pool.ts';
import {parseWorkerDatabaseConfig} from '../postgres/worker.ts';
import {parseAuthConfig} from '../auth/config.ts';
import {parseNodeStorageConfig} from '../storage/registry.ts';
import {parsePhoneKey} from '../../../api-core/src/modules/patients/phoneProtection.ts';
const validate=(b:unknown=apiBundle(),m:unknown=apiManifest(),s:'api'|'worker'='api')=>validatePrivateBundle(encode(b),encode(m),s);
const rejects=(b:unknown,m:unknown=apiManifest(),s:'api'|'worker'='api')=>expect(()=>validate(b,m,s)).toThrow(/^PRIVATE_INPUT_INVALID$/);
it('accepts independently supplied API input compatible with existing scalar contracts without creating clients',()=>{
 const b=apiBundle();expect(validate(b)).toEqual(b);
 const db=parseDatabaseConfig(b.database,'staging');
 expect(parseAuthConfig(b.auth,'staging')).toEqual(b.auth);
 expect(parseNodeStorageConfig(b.storage,db,'staging')).toEqual(b.storage);
 expect(parsePhoneKey(b.phoneKeys.encryptionKey)?.length).toBe(32);
});
it('accepts a worker bundle with only its DB role and no API secrets',()=>{
 const b=workerBundle();expect(validate(b,workerManifest(),'worker')).toEqual(b);expect(parseWorkerDatabaseConfig(b.database,'staging')).toEqual(b.database);
});
it('accepts separate quarantine credentials without treating them as public manifest fields',()=>{
 const b=apiBundle(),storage={...b.storage,quarantineCredentials:{accessKeyId:'quarantine-only',secretAccessKey:'quarantine-secret'}};
 const result=validate({...b,storage});expect(result).toEqual({...b,storage});
 expect(parseNodeStorageConfig(storage,parseDatabaseConfig(b.database,'staging'),'staging')).toEqual(storage);
});
it('accepts production only when both independently supplied inputs name production',()=>{
 const b={...apiBundle(),environment:'production'},m={...apiManifest(),environment:'production'};
 expect(validate(b,m)).toEqual(b);rejects(b,apiManifest());rejects(apiBundle(),m);
});
it.each(['local','STAGING',''])('rejects environment %s in either source',environment=>{
 rejects({...apiBundle(),environment});rejects(apiBundle(),{...apiManifest(),environment});
});
it.each(['version','service','deploymentId','database','auth','storage','phoneKeys'])('requires API %s',key=>{
 const b:Record<string,unknown>=apiBundle();delete b[key];rejects(b);
});
it.each(['auth','storage','phoneKeys'])('forbids API %s in a worker envelope',key=>{
 rejects({...workerBundle(),[key]:(apiBundle() as Record<string,unknown>)[key]},workerManifest(),'worker');
});
it.each(['OUTFOOT_DATABASE_CONFIG','file','manifest','unknown'])('forbids mixed/unknown envelope %s',key=>rejects({...apiBundle(),[key]:'synthetic-private-canary'}));
it('rejects missing/invalid provenance fields without interpreting them as actual authorization',()=>{
 for(const source of [undefined,{}, {id:'operator',revision:''},{id:'operator',revision:'v1',approved:true}])rejects(apiBundle(),{...apiManifest(),source});
 rejects(apiBundle(),{...apiManifest(),approved:true});
});
it('requires manifest service, deployment, target, CA and complete migration equality',()=>{
 const b=apiBundle(),m=apiManifest();
 for(const patch of [{deploymentId:'other'}, {service:'worker'}, {version:2}])rejects(b,{...m,...patch});
 for(const patch of [{host:'other.synthetic.invalid'},{port:5433},{database:'other'},{username:'outfoot_owner'},{identityToken:'00000000-0000-4000-8000-000000000002'},{systemId:'999'},{expectedMigrations:[...m.database.expectedMigrations,{name:'0003_other.sql',sha256:'c'.repeat(64)}]},{ca:'-----BEGIN CERTIFICATE-----\nsynthetic\n-----END CERTIFICATE-----'}])rejects(b,{...m,database:{...m.database,...patch}});
});
it.each(['127.0.0.1','127.1','2130706433','0x7f000001','0177.0.0.1','::1','[::1]','1.2.3.4','DB.synthetic.invalid','db','db.invalid.','db..invalid','db_1.invalid','*.invalid','-db.invalid','db-.invalid','https://db.invalid','db.invalid:5432','db.invalid\n','db.invalid/a','db.invalid@other','é.invalid','a'.repeat(64)+'.invalid'])('rejects noncanonical DNS %s even if manifest agrees',host=>{
 const b=apiBundle(),m=apiManifest();b.database.host=host;b.auth.host=host;m.database.host=host;rejects(b,m);
});
it('accepts a DNS boundary and refuses a hostname over 253 bytes',()=>{
 const host=['a'.repeat(63),'b'.repeat(63),'c'.repeat(63),'d'.repeat(61)].join('.');
 const b=apiBundle(),m=apiManifest();b.database.host=host;b.auth.host=host;m.database.host=host;expect(validate(b,m)).toEqual(b);
 b.database.host+='e';b.auth.host+='e';m.database.host+='e';rejects(b,m);
});
it.each(['host','port','database','identityToken','systemId'])('rejects an auth target mismatch: %s',key=>{
 const b=apiBundle();(b.auth as Record<string,unknown>)[key]=key==='port'?5433:key==='host'?'other.invalid':key==='identityToken'?'00000000-0000-4000-8000-000000000002':key==='systemId'?'999':'other';rejects(b);
});
it('requires a matching optional CA and forbids TLS bypass and privileged roles',()=>{
 const b=apiBundle(),m=apiManifest(),ca='-----BEGIN CERTIFICATE-----\nsynthetic\n-----END CERTIFICATE-----';
 const configured={...b,database:{...b.database,ca},auth:{...b.auth,ca}};expect(validate(configured,{...m,database:{...m.database,ca}})).toEqual(configured);
 rejects({...b,database:{...b.database,tls:'local-only'}});rejects({...b,database:{...b.database,rejectUnauthorized:false}});
 rejects({...b,database:{...b.database,username:'outfoot_owner'}});rejects({...b,auth:{...b.auth,servername:'other.invalid'}});
});
it('pins HTTPS origin, storage locations and every storage identity',()=>{
 const b=apiBundle(),m=apiManifest();
 rejects({...b,auth:{...b.auth,origin:'https://other.invalid'}});
 for(const endpoint of ['http://store.invalid','https://*.invalid','https://user:pass@store.invalid','https://store.invalid/path','https://store.invalid?','https://store.invalid#','https://127.0.0.1']){
  rejects({...b,storage:{...b.storage,endpoint}},{...m,storage:{...m.storage,endpoint}});
 }
 rejects({...b,storage:{...b.storage,finalBucket:'other-final'}});
 rejects({...b,storage:{...b.storage,identityToken:'00000000-0000-4000-8000-000000000002'}});
 rejects({...b,storage:{...b.storage,systemId:'999'}});
 rejects({...b,storage:{...b.storage,credentials:{...b.storage.credentials,extra:'x'}}});
 rejects({...b,storage:{...b.storage,publicEndpoint:'https://other.invalid'}});
});
it('requires different valid 32-byte phone keys including equivalent encodings',()=>{
 const b=apiBundle();
 for(const encryptionKey of ['',btoa('short'),'a'.repeat(100),b.phoneKeys.lookupKey,b.phoneKeys.lookupKey.replace(/=+$/,'')])rejects({...b,phoneKeys:{...b.phoneKeys,encryptionKey}});
});
it('bounds each future config section, rejects raw duplicates and uses fixed errors only',()=>{
 const b=apiBundle(),m=apiManifest();
 const many=Array.from({length:800},(_,i)=>({name:String(i+1).padStart(4,'0')+'_entry.sql',sha256:'a'.repeat(64)}));
 rejects({...b,database:{...b.database,expectedMigrations:many}},{...m,database:{...m.database,expectedMigrations:many}});
 const duplicate=JSON.stringify(b).replace('"version":1','"version":1,"version":1');
 expect(()=>validatePrivateBundle(new TextEncoder().encode(duplicate),encode(m),'api')).toThrow(/^PRIVATE_INPUT_INVALID$/);
 try{validate({...b,syntheticPrivateCanary:'never-log-this'});throw Error('expected rejection');}catch(e){expect((e as Error).message).toBe('PRIVATE_INPUT_INVALID');expect((e as Error).cause).toBeUndefined();}
});
it('does not infer a target from the bundle, caller service or untrusted extra fields',()=>{
 expect(()=>validatePrivateBundle(encode(apiBundle()),new Uint8Array(),'api')).toThrow(/^PRIVATE_INPUT_INVALID$/);
 rejects(apiBundle(),apiManifest(),'worker');rejects({...apiBundle(),manifest:apiManifest()});
});
