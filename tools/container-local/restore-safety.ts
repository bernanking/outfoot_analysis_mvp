import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {mkdir,writeFile,rm,symlink,unlink} from 'node:fs/promises';
import {join} from 'node:path';
import {DeleteObjectCommand,PutObjectCommand} from '@aws-sdk/client-s3';
import {sourceTarget as source} from './target.ts';
import {createRestoreSuite,type Control,type Manifest} from './restore-suite.ts';
import {readArtifact,artifact,seal} from './restore-manifest.ts';
import {fail} from './e2e-support.ts';
const suite=createRestoreSuite('history');
const {loadControl,controlDir,bundle,validateBackup,restored,applyRestore,verifyKeys,verifyObjects,privateWrite,stopped,inventory,phase}=suite;
let stage='setup',count=0;const check=async(name:string,fn:()=>Promise<void>)=>{stage=name;await fn();count++;console.log('PASS restore safety '+name);};
try{
 const c=await loadControl(),m=await validateBackup(c),s=await restored.load();await stopped(source,await source.load());await restored.compose(s,['stop','api','worker','worker2']);
 const gate=JSON.parse(await restored.privateRead(join(restored.dir,'execution.json')));assert.equal(gate.target,s.token);await privateWrite(join(restored.dir,'execution.json'),{...gate,state:'CHECKING',workerAllowed:false});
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

 await check('real cluster version owner ACL ledger and replay retain exact current DB contents',async()=>{
  const before=await inventory(restored,s);assert.equal(before.catalog,m.inventory.catalog);assert.deepEqual(before.roles,m.inventory.roles);await applyRestore(c,s);assert.deepEqual(await inventory(restored,s),before);
  assert.match(await restored.docker(['exec',s.containers.postgres!,'pg_dump','--version']),/17\.11/);assert.match(await restored.docker(['exec',s.containers.postgres!,'pg_restore','--version']),/17\.11/);
 });
 await check('wrong target identity original target and implicit all-service startup are rejected',async()=>{
  await assert.rejects(restored.attest({...s,token:randomUUID()}));await assert.rejects(applyRestore(c,await source.load()));
  for(const args of [['start'],['up','-d'],['restart'],['start','api','worker2']])await assert.rejects(restored.compose(s,args));
  await assert.rejects(source.compose(await source.load(),['start']));await stopped(restored,s,['api','worker','worker2']);
 });
 await check('missing and corrupt actual objects block verification without generic overwrite fallback',async()=>{
  const client=await restored.s3Client(s),f=m.files[0]!,bytes=await readArtifact(bundle(c),m.artifacts.find(a=>a.path===f.path)!);
  try{await client.send(new DeleteObjectCommand({Bucket:f.bucket,Key:f.key}));await assert.rejects(verifyObjects(c,s));await client.send(new PutObjectCommand({Bucket:f.bucket,Key:f.key,Body:Buffer.from('M06C owned fault'),IfNoneMatch:'*'}));await assert.rejects(verifyObjects(c,s));await assert.rejects(restored.compose(s,['start','api']));
  }finally{await client.send(new DeleteObjectCommand({Bucket:f.bucket,Key:f.key}));await client.send(new PutObjectCommand({Bucket:f.bucket,Key:f.key,Body:bytes,IfNoneMatch:'*',ContentType:'image/png'}));client.destroy();}
  await verifyObjects(c,s);
 });
 await check('missing encryption wrong encryption and lookup-only wrong key fail distinctly',async()=>{
  assert.ok(await verifyKeys(s)>0);await assert.rejects(verifyKeys(s,{phoneEncryption:'',phoneLookup:s.phoneLookup}));await assert.rejects(verifyKeys(s,{phoneEncryption:randomBytes(32).toString('base64'),phoneLookup:s.phoneLookup}));await assert.rejects(verifyKeys(s,{phoneEncryption:s.phoneEncryption,phoneLookup:randomBytes(32).toString('base64')}));
 });
 await privateWrite(join(restored.dir,'execution.json'),{...gate,state:'VERIFIED',workerAllowed:false});await phase(c,'VERIFIED');await privateWrite(join(controlDir,'safety-results.json'),{checks:count,at:new Date().toISOString()});console.log('M06C safety checks: '+count);
}catch(e){if(e instanceof Error&&/^M06[A-C]_[A-Z_]+$/.test(e.message))console.error(e.message);fail(e,stage);}
