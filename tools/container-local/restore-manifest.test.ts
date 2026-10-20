import {it} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,symlink,rm,mkdir,realpath} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import {seal,unseal,artifact,readArtifact} from './restore-manifest.ts';
it('manifest authenticates exact content and rejects mixed batch/key or incomplete state',()=>{
 const key=randomBytes(32).toString('hex'),m={batch:'one',state:'COMPLETE',artifacts:[]};
 const e=seal(m,key);assert.deepEqual(unseal(e,key),m);
 assert.throws(()=>unseal({...e,body:e.body.replace('one','two')},key));
 assert.throws(()=>unseal(e,randomBytes(32).toString('hex')));
 assert.throws(()=>unseal(seal({...m,state:'PARTIAL'},key),key));
});
it('artifact checks bytes, strict paths and symlinks without trusting filename',async()=>{
 const dir=await realpath(await mkdtemp(join(tmpdir(),'outfoot-m06c-unit-')));
 try{
  await writeFile(join(dir,'data.bin'),'synthetic',{mode:0o600});
  const a=await artifact(dir,'data.bin');assert.equal((await readArtifact(dir,a)).toString(),'synthetic');
  await writeFile(join(dir,'data.bin'),'different');await assert.rejects(readArtifact(dir,a));
  for(const p of ['../data.bin','/data.bin','a/../data.bin','a//data.bin'])await assert.rejects(artifact(dir,p));
  await symlink(join(dir,'data.bin'),join(dir,'link.bin'));await assert.rejects(artifact(dir,'link.bin'));
  await mkdir(join(dir,'inner'));await symlink(join(dir,'inner'),join(dir,'alias'));await assert.rejects(artifact(dir,'alias/x'));
 }finally{await rm(dir,{recursive:true,force:true});}
});
