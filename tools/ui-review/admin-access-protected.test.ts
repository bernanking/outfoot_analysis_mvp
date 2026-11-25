import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,chmod,symlink,stat,readdir,rm,realpath} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import * as manifest from './admin-access-protected.ts';

const input={token:'5991dbcf-0000-4000-8000-000000000001',systemId:'987654321',project:'outfoot-ui23-5991dbcf',ports:{api:62550,pg:62551,s3:62552},passwords:{secret:'PASSWORD_SENTINEL'},s3:{key:'S3_SENTINEL'},phoneEncryption:'ENCRYPTION_SENTINEL',phoneLookup:'LOOKUP_SENTINEL',authSecret:'AUTH_SENTINEL',admin:{password:'ADMIN_SENTINEL'}};
const expected={token:input.token,project:input.project,systemId:input.systemId,ports:input.ports};
async function fixture(){
 const dir=await realpath(await mkdtemp(join(tmpdir(),'outfoot-manifest-unit-')));await chmod(dir,0o700);
 const sourceDir=join(dir,'protected'),destinationDir=join(dir,'review');await mkdir(sourceDir,{mode:0o700});await mkdir(destinationDir,{mode:0o700});
 const source=join(sourceDir,'state.json'),destination=join(destinationDir,'protected-target.json');await writeFile(source,JSON.stringify(input),{mode:0o600});
 return {dir,sourceDir,destinationDir,source,destination};
}
test('extracts exactly four fields and displays only a fixed code and manifest hash',()=>{
 const value=manifest.parseProtectedState?.(JSON.stringify(input));assert.deepEqual(value,expected);
 const text=manifest.manifestOutput?.('ADMIN_ACCESS_MANIFEST_CREATED','a'.repeat(64));
 assert.deepEqual(text,{code:'ADMIN_ACCESS_MANIFEST_CREATED',manifestSha256:'a'.repeat(64)});
 for(const key of ['passwords','s3','phoneEncryption','phoneLookup','authSecret','admin'])assert.equal(Object.hasOwn(value!,key),false);
 for(const secret of [input.token,input.systemId,'PASSWORD_SENTINEL','S3_SENTINEL'])assert.ok(!JSON.stringify(text).includes(secret));
});
test('rejects wrong project, ports, UUID, numeric identity and prefix inconsistency',()=>{
 for(const patch of [{project:'other'},{ports:{...input.ports,pg:1}},{ports:{...input.ports,extra:1}},{token:'x'.repeat(36)},{token:'00000000-0000-4000-8000-000000000001'},{systemId:'not-numeric'}]){
  assert.throws(()=>manifest.parseProtectedState?.(JSON.stringify({...input,...patch})),{message:'ADMIN_ACCESS_MANIFEST_SOURCE_INVALID'});
 }
});
test('broken JSON never includes input fragments in the exception or failure output',()=>{
 let caught:unknown;try{manifest.parseProtectedState?.('{"password":"NEVER_PRINT_THIS" invalid');}catch(error){caught=error;}
 assert.equal((caught as Error)?.message,'ADMIN_ACCESS_MANIFEST_JSON_INVALID');
 const output=manifest.manifestFailure?.(caught);assert.equal(output?.code,'ADMIN_ACCESS_MANIFEST_JSON_INVALID');
 assert.ok(!JSON.stringify(output).includes('NEVER_PRINT_THIS'));
 assert.ok(!JSON.stringify(manifest.manifestFailure?.(Error('SECRET_OTHER'))).includes('SECRET_OTHER'));
});
test('manifest reader preserves the strict four-field contract and verifies the token prefix',()=>{
 assert.deepEqual(manifest.parseProtectedManifest?.(JSON.stringify(expected)),expected);
 assert.throws(()=>manifest.parseProtectedManifest?.(JSON.stringify(input)),{message:'ADMIN_ACCESS_MANIFEST_SOURCE_INVALID'});
 assert.throws(()=>manifest.parseProtectedManifest?.(JSON.stringify({...expected,token:'00000000-0000-4000-8000-000000000001'})),{message:'ADMIN_ACCESS_MANIFEST_SOURCE_INVALID'});
});
test('writes one exclusive 0600 manifest and never changes protected directory contents',async()=>{
 const f=await fixture();try{
  const before=await readFile(f.source);const result=await manifest.createProtectedManifest?.(f.source,f.destination);
  const text=await readFile(f.destination);assert.deepEqual(JSON.parse(text.toString()),expected);
  assert.equal((await stat(f.destination)).mode&0o777,0o600);
  assert.equal(result?.manifestSha256,createHash('sha256').update(text).digest('hex'));
  assert.deepEqual(await readdir(f.sourceDir),['state.json']);assert.deepEqual(await readFile(f.source),before);
  await assert.rejects(()=>manifest.createProtectedManifest(f.source,f.destination),{message:'ADMIN_ACCESS_MANIFEST_EXISTS'});
  assert.deepEqual(await readFile(f.destination),text);
 }finally{await rm(f.dir,{recursive:true,force:true});}
});
test('rejects source and destination symlinks and a source that is not exactly 0600',async()=>{
 const f=await fixture();try{
  const link=join(f.sourceDir,'link.json');await symlink(f.source,link);
  await assert.rejects(()=>manifest.createProtectedManifest(link,f.destination),{message:'ADMIN_ACCESS_MANIFEST_SOURCE_INVALID'});
  for(const mode of [0o644,0o400,0o700]){
   await chmod(f.source,mode);await assert.rejects(()=>manifest.createProtectedManifest(f.source,f.destination),{message:'ADMIN_ACCESS_MANIFEST_SOURCE_INVALID'});
  }
  await chmod(f.source,0o600);await symlink(f.source,f.destination);
  await assert.rejects(()=>manifest.createProtectedManifest(f.source,f.destination),{message:'ADMIN_ACCESS_MANIFEST_EXISTS'});
  assert.deepEqual(JSON.parse(await readFile(f.source,'utf8')),input);
 }finally{await rm(f.dir,{recursive:true,force:true});}
});
test('a new extraction must match the independently preserved generation reservation before writing',async()=>{
 const f=await fixture();try{
  await assert.rejects(()=>manifest.createProtectedManifest(f.source,f.destination,{...expected,systemId:'123'}),/ADMIN_ACCESS_MANIFEST_SOURCE_INVALID/);
  assert.deepEqual(await readdir(f.destinationDir),[]);
  await manifest.createProtectedManifest(f.source,f.destination,expected);
  assert.deepEqual(JSON.parse(await readFile(f.destination,'utf8')),expected);
 }finally{await rm(f.dir,{recursive:true,force:true});}
});
