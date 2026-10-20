import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {mkdir,writeFile,rm,symlink,unlink} from 'node:fs/promises';
import {join} from 'node:path';
import {DeleteObjectCommand,PutObjectCommand} from '@aws-sdk/client-s3';
import {sourceTarget as source} from './target.ts';
import {loadControl,controlDir,bundle,validateBackup,restored,applyRestore,restoreObjects,allowApi,verifyKeys,verifyObjects,compareInventory,privateWrite,stopped,type Control,type Manifest} from './restore-store.ts';
import {readArtifact,artifact,seal} from './restore-manifest.ts';
import {fail} from './e2e-support.ts';
let stage='setup',count=0;const check=async(name:string,fn:()=>Promise<void>)=>{stage=name;await fn();count++;console.log('PASS restore '+name);};
try{
 const c=await loadControl(),m=await validateBackup(c);await stopped(source,await source.load());
 const results:{name:string;seconds:number}[]=[];
 async function faulty(change:(f:Control,m:Manifest)=>Promise<void>){
  const f={...c,batch:randomUUID()},path=bundle(f);await mkdir(path,{mode:0o700});const mm:Manifest=structuredClone(m);mm.batch=f.batch;
  try{for(const a of m.artifacts)await writeFile(join(path,a.path),await readArtifact(bundle(c),a),{mode:0o600,flag:'wx'});
   const keys=JSON.parse((await readArtifact(bundle(c),m.artifacts.find(a=>a.path==='synthetic-keys.json')!)).toString());keys.batch=f.batch;await privateWrite(join(path,'synthetic-keys.json'),keys);mm.artifacts=await Promise.all(mm.artifacts.map(a=>artifact(path,a.path)));await privateWrite(join(path,'manifest.json'),seal(mm,f.key));
   await change(f,mm);await assert.rejects(validateBackup(f));
  }finally{await rm(path,{recursive:true,force:true});}
 }
 await check('owned copies reject dump corruption missing and incomplete manifest',async()=>{
  await faulty(async f=>{await writeFile(join(bundle(f),'database.dump'),'broken');});
  await faulty(async f=>{await unlink(join(bundle(f),'database.dump'));});
  await faulty(async(f,mm)=>{await privateWrite(join(bundle(f),'manifest.json'),seal({...mm,state:'PARTIAL'},f.key));});
 });
 await check('batch key migration version and source mismatches fail before writes',async()=>{
  await faulty(async(f,mm)=>{await privateWrite(join(bundle(f),'manifest.json'),seal({...mm,toolVersion:'other'},f.key));});
  await faulty(async(f,mm)=>{mm.migrations[0]!.sha256='0'.repeat(64);await privateWrite(join(bundle(f),'manifest.json'),seal(mm,f.key));});
  await faulty(async(f,mm)=>{await writeFile(join(bundle(f),'synthetic-keys.json'),await readArtifact(bundle(c),m.artifacts.find(a=>a.path==='synthetic-keys.json')!));mm.artifacts=await Promise.all(mm.artifacts.map(a=>artifact(bundle(f),a.path)));await privateWrite(join(bundle(f),'manifest.json'),seal(mm,f.key));});
  await faulty(async(f,mm)=>{mm.source.token=randomUUID();await privateWrite(join(bundle(f),'manifest.json'),seal(mm,f.key));});
 });
 await check('symlink path traversal mixed object content and forged manifest denied',async()=>{
  await faulty(async(f,mm)=>{mm.artifacts[0]!.path='../database.dump';await privateWrite(join(bundle(f),'manifest.json'),seal(mm,f.key));});
  await faulty(async f=>{await unlink(join(bundle(f),'database.dump'));await symlink(join(bundle(c),'database.dump'),join(bundle(f),'database.dump'));});
  await faulty(async(f,mm)=>{mm.files[0]!.checksum='0'.repeat(64);await privateWrite(join(bundle(f),'manifest.json'),seal(mm,f.key));});
  await faulty(async(f,mm)=>{await privateWrite(join(bundle(f),'manifest.json'),seal(mm,randomBytes(32).toString('hex')));});
 });
 const s=await restored.up();
 await check('independent PG S3 volumes identity and stopped application defaults',async()=>{const src=await source.load();assert.notEqual(s.token,src.token);assert.notEqual(s.systemId,src.systemId);assert.notEqual(s.project,src.project);assert.notEqual(s.ports.pg,src.ports.pg);assert.notEqual(s.ports.s3,src.ports.s3);await stopped(restored,s,['api','worker','worker2']);await assert.rejects(restored.compose(s,['start','api']));await assert.rejects(applyRestore(c,src));});
 const probe=await restored.connect(s);const already=(await probe`select to_regclass('outfoot_control.restore_receipt') r`)[0]!.r;await probe.end();
 if(!already)await check('actual precommit restore failure rolls back all application schema and receipt',async()=>{
  await assert.rejects(applyRestore(c,s,'before-commit'));const db=await restored.connect(s);try{assert.equal((await db`select count(*)::int n from pg_tables where schemaname not in('pg_catalog','information_schema','outfoot_control')`)[0]!.n,0);assert.equal((await db`select to_regclass('outfoot_control.restore_receipt') r`)[0]!.r,null);}finally{await db.end();}await stopped(restored,s,['api','worker','worker2']);
 });
 stage='database restore';const begin=Date.now();await applyRestore(c,s);results.push({name:'databaseRestore',seconds:(Date.now()-begin)/1000});
 await check('single transaction schema data owner ACL migration and completed replay',async()=>{await compareInventory(c,s,m);await applyRestore(c,s);await compareInventory(c,s,m);});
 await check('interrupted object copy stays unexecutable and resumes conditional same content',async()=>{await assert.rejects(restoreObjects(c,s,1));await assert.rejects(restored.compose(s,['start','api']));const start=Date.now();await restoreObjects(c,s);results.push({name:'objectRestore',seconds:(Date.now()-start)/1000});await verifyObjects(c,s);});
 await check('actual missing and corrupted restored object detected and repaired only from backup',async()=>{
  const client=await restored.s3Client(s),f=m.files[0]!,bytes=await readArtifact(bundle(c),m.artifacts.find(a=>a.path===f.path)!);try{
   await client.send(new DeleteObjectCommand({Bucket:f.bucket,Key:f.key}));await assert.rejects(verifyObjects(c,s));
   await client.send(new PutObjectCommand({Bucket:f.bucket,Key:f.key,Body:Buffer.from('M06C corrupt owned copy'),IfNoneMatch:'*'}));await assert.rejects(verifyObjects(c,s));
   await client.send(new DeleteObjectCommand({Bucket:f.bucket,Key:f.key}));await client.send(new PutObjectCommand({Bucket:f.bucket,Key:f.key,Body:bytes,IfNoneMatch:'*'}));await verifyObjects(c,s);
  }finally{client.destroy();}
 });
 await check('restored ciphertext AAD encryption and lookup keys checked separately',async()=>{assert.ok(await verifyKeys(s)>0);await assert.rejects(verifyKeys(s,{phoneEncryption:'',phoneLookup:s.phoneLookup}));await assert.rejects(verifyKeys(s,{phoneEncryption:randomBytes(32).toString('base64'),phoneLookup:s.phoneLookup}));await assert.rejects(verifyKeys(s,{phoneEncryption:s.phoneEncryption,phoneLookup:randomBytes(32).toString('base64')}));});
 await check('exact restored original sessions audit jobs and registry before explicit revocation',async()=>{await compareInventory(c,s,m);await stopped(source,await source.load());await stopped(restored,s,['api','worker','worker2']);});
 const revoked=await allowApi(c,s);assert.ok(revoked>0);await privateWrite(join(controlDir,'results.json'),{checks:count,revoked,results,cutoff:m.cutoff,completedAt:new Date().toISOString()});console.log('M06C restore storage checks: '+count);
}catch(e){if(e instanceof Error&&/^M06[A-C]_[A-Z_]+$/.test(e.message))console.error(e.message);fail(e,stage);}
