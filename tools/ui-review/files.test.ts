import {it} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,realpath,writeFile,chmod,symlink,readFile,rm,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {privateRead,privateWrite,checkDirectory,withLock} from './files.ts';
it('rejects symlink paths and insecure private files without modifying their targets',async()=>{
 const dir=await realpath(await mkdtemp(join(tmpdir(),'ui23-test-')));
 try{
  await checkDirectory(dir);await privateWrite(join(dir,'good'),'one');
  assert.equal(await privateRead(join(dir,'good')),'one');
  await privateWrite(join(dir,'good'),'two',true);assert.equal(await privateRead(join(dir,'good')),'two');
  await assert.rejects(()=>privateWrite(join(dir,'good'),'overwrite'),/EEXIST/);
  await symlink(join(dir,'good'),join(dir,'link'));await assert.rejects(()=>privateRead(join(dir,'link')));await assert.rejects(()=>privateWrite(join(dir,'link'),'bad',true));
  assert.equal(await readFile(join(dir,'good'),'utf8'),'two');
  await chmod(join(dir,'good'),0o644);await assert.rejects(()=>privateRead(join(dir,'good')),/UI23_PRIVATE_FILE/);
  await symlink(dir,join(dir,'alias'));await assert.rejects(()=>checkDirectory(join(dir,'alias')),/UI23_DIRECTORY/);
 }finally{await rm(dir,{recursive:true,force:true});}
});
it('exclusive operation locks reject overlap and preserve preexisting locks',async()=>{
 const dir=await realpath(await mkdtemp(join(tmpdir(),'ui23-test-')));
 try{
  await withLock(dir,async()=>{await assert.rejects(()=>withLock(dir,async()=>{}),/UI23_BUSY/);});
  await withLock(dir,async()=>{});
  await mkdir(join(dir,'command.lock'));await writeFile(join(dir,'command.lock','marker'),'existing');
  await assert.rejects(()=>withLock(dir,async()=>{}),/UI23_BUSY/);
  assert.equal(await readFile(join(dir,'command.lock','marker'),'utf8'),'existing');
 }finally{await rm(dir,{recursive:true,force:true});}
});
