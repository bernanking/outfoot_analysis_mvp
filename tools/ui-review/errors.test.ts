import {command} from './target.ts';
import {it} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,realpath,readdir,lstat,rm,symlink,mkdir,chmod} from 'node:fs/promises';
import {join} from 'node:path';
import {diagnostic,commandFailure,failure,recordFailure,recoveryFailure} from './errors.ts';
import {privateRead} from './files.ts';
const secret='DO_NOT_RECORD_SECRET';
it('keeps preparation stage, safe command class and exit cause without raw output, argv or stack',()=>{
 const raw=Object.assign(Error(secret),{code:17,signal:'SIGTERM',stdout:secret,stderr:secret,cmd:secret,path:secret});
 const wrapped=failure('UI23_PREPARE_CERTIFICATES_FAILED',commandFailure('openssl',raw));
 assert.deepEqual(diagnostic(wrapped),{code:'UI23_PREPARE_CERTIFICATES_FAILED',cause:{code:'UI23_COMMAND_FAILED',program:'openssl',cause:{code:'UI23_TOOL_FAILED',exitCode:17,signal:'SIGTERM'}}});
 assert.ok(!JSON.stringify(wrapped).includes(secret));assert.ok(!JSON.stringify(diagnostic(wrapped)).includes(secret));
});
it('allows diagnostic errno/TLS/SQL codes but redacts unknown messages and unbounded cause chains',()=>{
 assert.equal(diagnostic(Object.assign(Error(secret),{code:'ENOENT'})).reason,'ENOENT');
 assert.equal(diagnostic(Object.assign(Error(secret),{code:'CERT_HAS_EXPIRED'})).reason,'CERT_HAS_EXPIRED');
 assert.equal(diagnostic(Object.assign(Error(secret),{code:'28P01'})).reason,'28P01');
 assert.deepEqual(diagnostic(Object.assign(Error('UI23_'+secret),{code:secret,signal:secret})),{code:'UI23_TOOL_FAILED'});
 const cyclic=Error(secret);cyclic.cause=cyclic;assert.ok(JSON.stringify(diagnostic(cyclic)).length<500);
});
it('writes unique private durable diagnostics outside the target, never replacing earlier evidence',async()=>{
 const base=await realpath(await mkdtemp('/tmp/ui23-E-'));try{const one=await recordFailure(base,'prepare',failure('UI23_PREPARE_CERTIFICATES_FAILED',Object.assign(Error(secret),{code:'EACCES'})));const two=await recordFailure(base,'serve',Error(secret));assert.notEqual(one,two);
  const dir=join(base,'ui-review-errors'),names=await readdir(dir);assert.equal(names.length,2);assert.equal((await lstat(dir)).mode&0o777,0o700);
  for(const name of names){const path=join(dir,name);assert.equal((await lstat(path)).mode&0o777,0o600);const raw=await privateRead(path);assert.ok(!raw.includes(secret));assert.equal(JSON.parse(raw).version,1);}
  assert.equal((await readdir(base)).includes('ui23-review'),false);
 }finally{await rm(base,{recursive:true,force:true});}
});
it('diagnostic persistence refuses symlink or non-private directories without writing elsewhere',async()=>{
 const base=await realpath(await mkdtemp('/tmp/ui23-E-')),other=await realpath(await mkdtemp('/tmp/ui23-E-'));try{await symlink(other,join(base,'ui-review-errors'));await assert.rejects(()=>recordFailure(base,'prepare',Error(secret)),/UI23_DIRECTORY/);assert.deepEqual(await readdir(other),[]);}finally{await rm(base,{recursive:true,force:true});await rm(other,{recursive:true,force:true});}
 const wide=await realpath(await mkdtemp('/tmp/ui23-E-'));try{await mkdir(join(wide,'ui-review-errors'),{mode:0o700});await chmod(join(wide,'ui-review-errors'),0o755);await assert.rejects(()=>recordFailure(wide,'prepare',Error(secret)),/UI23_DIRECTORY/);}finally{await rm(wide,{recursive:true,force:true});}
});
it('bounds repeated wrapped failures and classifies Docker failures without copying stderr',()=>{
 let e:unknown=Error(secret);for(let i=0;i<20;i++)e=failure('UI23_COMMAND_FAILED',e);assert.ok(JSON.stringify(diagnostic(e)).length<500);
 assert.equal(diagnostic(commandFailure('docker',Object.assign(Error(secret),{code:1,stderr:'Cannot connect to the Docker daemon '+secret}))).category,'DOCKER_UNAVAILABLE');
 assert.ok(!JSON.stringify(commandFailure('docker',Object.assign(Error(secret),{stderr:'No such image '+secret}))).includes(secret));
});

it('the real command wrapper retains sanitized nonzero exit evidence from a synthetic command',async()=>{
 await assert.rejects(()=>command(process.execPath,['-e',`process.stderr.write('${secret}');process.exit(17);`]),error=>{assert.deepEqual(diagnostic(error),{code:'UI23_COMMAND_FAILED',program:'other',cause:{code:'UI23_TOOL_FAILED',exitCode:17}});assert.ok(!JSON.stringify(error).includes(secret));return true;});
});

it('recovery failure records only a validated relative archive location and preserves its safe cause',()=>{
 const path='ui23-review-history/11111111-1111-4111-8111-111111111111/target';const report=diagnostic(recoveryFailure('UI23_RECOVERY_PREPARE_FAILED',path,failure('UI23_PREPARE_CERTIFICATES_FAILED',Error(secret))));assert.equal(report.archive,path);assert.equal(report.cause?.code,'UI23_PREPARE_CERTIFICATES_FAILED');assert.ok(!JSON.stringify(report).includes(secret));assert.equal(diagnostic(recoveryFailure('UI23_RECOVERY_ARCHIVE_FAILED','/foreign/'+secret,Error(secret))).archive,undefined);
});
