import {it} from 'node:test';
import assert from 'node:assert/strict';
import {bootstrapSql,configurationDocuments,storageBootstrapDocument} from './bootstrap.ts';
import {parseDatabaseConfig} from '../../packages/server-adapters/src/postgres/pool.ts';
import {parseAuthConfig} from '../../packages/server-adapters/src/auth/config.ts';
import {parseNodeStorageConfig} from '../../packages/server-adapters/src/storage/registry.ts';
import {type State,roles} from './safety.ts';
const token='11111111-1111-4111-8111-111111111111',secret='a'.repeat(64);
const s={version:1,token,project:'outfoot-ui23-11111111',ports:{api:52141,pg:52142,s3:52143},systemId:'123456',prepared:false,containers:{},images:{postgres:'sha256:'+'a'.repeat(64),s3:'sha256:'+'b'.repeat(64)},composeHash:'',files:{},passwords:Object.fromEntries(roles.map(r=>['outfoot_'+r,secret])),s3:{bootstrap:{accessKeyId:secret,secretAccessKey:secret},app:{accessKeyId:secret,secretAccessKey:secret}},phoneEncryption:Buffer.alloc(32,1).toString('base64'),phoneLookup:Buffer.alloc(32,2).toString('base64'),authSecret:secret,admin:{organizationId:token,userId:token,authId:token,loginId:'ui2311111111',password:secret}} satisfies State;
it('bootstrap validates secret interpolation and only creates owned empty-database scaffolding',()=>{
 const sql=bootstrapSql(s);assert.match(sql,/create schema outfoot_control/);assert.match(sql,/11111111-1111-4111-8111-111111111111/);
 assert.ok(!sql.includes('drop '));assert.ok(!sql.includes('delete '));
 assert.throws(()=>bootstrapSql({...s,passwords:{...s.passwords,outfoot_migrator:"'; drop schema public;--"}}),/UI23_SECRET/);
});
it('generated local TLS configs satisfy real API/auth/storage parsers and share exact identity',()=>{
 const docs=configurationDocuments(s,'-----BEGIN CERTIFICATE-----\ntest\n-----END CERTIFICATE-----',[{name:'0001_business_baseline.sql',sha256:'a'.repeat(64)},{name:'0002_owner_and_audit_boundary.sql',sha256:'b'.repeat(64)}]);
 const db=parseDatabaseConfig(docs.api,'local'),auth=parseAuthConfig(docs.auth,'local'),storage=parseNodeStorageConfig(docs.storage,db,'local');
 assert.equal(db.host,'127.0.0.1');assert.equal(db.port,52142);assert.equal(db.tls,'verify-full');assert.equal(auth.origin,'http://127.0.0.1:52141');assert.equal(storage.endpoint,'https://127.0.0.1:52143');assert.equal(storage.finalBucket,'outfoot-ui23-final');
 assert.deepEqual(Object.keys(docs),['api','auth','storage']);
});

it('S3 bootstrap maps SDK credentials to Seaweed accessKey/secretKey fields',()=>{
 const config=storageBootstrapDocument(s);
 assert.deepEqual(config.identities[0].credentials,[{accessKey:secret,secretKey:secret}]);
 assert.deepEqual(config.identities[1].actions,['Read:outfoot-ui23-quarantine','Write:outfoot-ui23-quarantine','Read:outfoot-ui23-final','Write:outfoot-ui23-final']);
});
