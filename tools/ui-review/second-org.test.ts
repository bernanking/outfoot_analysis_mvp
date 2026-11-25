import {it} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,readFile,writeFile,stat,access,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {verifyPassword} from 'better-auth/crypto';
import type {ReviewTarget} from './target.ts';
import {roles,type State} from './safety.ts';
import {recordUiBusinessGeneration,prepareSecondOrganization} from './second-org.ts';
import {withWorkspaceLock,workspaceBusy} from './workspace.ts';
import {withLock} from './files.ts';
import {diagnostic} from './errors.ts';
import {createSyntheticAdministrator} from './synthetic-administrator.ts';
function state():State{
 const token='11111111-1111-4111-8111-111111111111',secret='a'.repeat(64);
 return {version:1,token,project:'outfoot-ui23-11111111',ports:{api:52141,pg:52142,s3:52143},systemId:'123456',prepared:true,containers:{postgres:'d'.repeat(64),s3:'e'.repeat(64)},images:{postgres:'sha256:'+secret,s3:'sha256:'+secret},composeHash:secret,files:{},passwords:Object.fromEntries(roles.map(r=>['outfoot_'+r,secret])),s3:{bootstrap:{accessKeyId:secret,secretAccessKey:secret},app:{accessKeyId:secret,secretAccessKey:secret}},phoneEncryption:Buffer.alloc(32,1).toString('base64'),phoneLookup:Buffer.alloc(32,2).toString('base64'),authSecret:secret,admin:{organizationId:'22222222-2222-4222-8222-222222222222',userId:'33333333-3333-4333-8333-333333333333',authId:'44444444-4444-4444-8444-444444444444',loginId:'ui2311111111',password:secret}};
}

async function fixture(){
 const root=await mkdtemp('/private/tmp/second-org-'),dir=join(root,'.local/ui23-review');await mkdir(dir,{recursive:true,mode:0o700});
 const s=state();const queries:{text:string;values:unknown[]}[]=[];let organizations=1,failInsert=0,identityMismatch=false,closes=0,closeFailure=false,unlockFailure=false;
 const sql=Object.assign(async(parts:TemplateStringsArray,...values:unknown[])=>{
  const text=parts.join('?');queries.push({text,values});
  if(text.includes('count(*)'))return [{count:organizations}];
  if(text.includes('select')&&text.includes('public.app_users'))return [{id:s.admin.userId}];
  if(text.includes('insert')&&++inserts===failInsert)throw Error('SECRET_CANARY');
  return [];
 },{begin:async(f:(tx:unknown)=>Promise<unknown>)=>f(sql),end:async()=>{closes++;if(closeFailure)throw Error('SECRET_CANARY_CLOSE');if(unlockFailure)await writeFile(join(dir,'command.lock/obstruction'),'synthetic',{mode:0o600});}});
 let inserts=0;
 const target={kind:'ui23',root,dir,load:async()=>structuredClone(s),attest:async()=>{},connect:async(current:typeof s)=>{if(identityMismatch)current.systemId='999';return sql as unknown as Awaited<ReturnType<ReviewTarget['connect']>>;}} as const;
 await recordUiBusinessGeneration(target,s);
 return {root,dir,s,target,queries,setOrganizations:(n:number)=>{organizations=n;},failAt:(n:number)=>{failInsert=n;},mismatch:()=>{identityMismatch=true;},failClose:()=>{closeFailure=true;},failUnlock:()=>{unlockFailure=true;},closes:()=>closes,cleanup:()=>rm(root,{recursive:true,force:true})};
}
it('creates only B organization and administrator using real Better Auth hashing, and stores credentials privately once',async()=>{
 const f=await fixture();try{
  const result=await prepareSecondOrganization(f.target);
  assert.deepEqual(result,{prepared:true,organization:'B',evidence:'second-org-result.json'});
  const credential=JSON.parse(await readFile(join(f.dir,'second-org-admin.json'),'utf8'));
  assert.equal((await stat(join(f.dir,'second-org-admin.json'))).mode&0o777,0o600);
  const writes=f.queries.filter(q=>q.text.includes('insert'));assert.equal(writes.length,4);
  assert.ok(writes.every(q=>/insert into (public\.(organizations|app_users)|staff_auth\.("user"|account))/.test(q.text)));
  const passwordHash=writes.find(q=>q.text.includes('staff_auth.account'))!.values.find(v=>typeof v==='string'&&v.includes(':')) as string;
  assert.ok(await verifyPassword({password:credential.admin.password,hash:passwordHash}));
  assert.equal(f.closes(),1);assert.equal(await workspaceBusy(f.root),false);
  const publicResult=JSON.stringify(result)+await readFile(join(f.dir,'second-org-result.json'),'utf8');
  assert.ok(!publicResult.includes(credential.admin.password));assert.ok(!publicResult.includes(credential.admin.loginId));
  const count=f.queries.length;await assert.rejects(()=>prepareSecondOrganization(f.target),/UI23_SECOND_ORG_EXISTS/);assert.equal(f.queries.length,count);
 }finally{await f.cleanup();}
});
it('rejects A scope, legacy UI and mismatched generation before any database access',async()=>{
 for(const kind of ['admin','legacy','receipt','missing'] as const){const f=await fixture();try{
  if(kind==='admin')await assert.rejects(()=>prepareSecondOrganization({...f.target,kind:'admin-access'}),/UI23_SECOND_ORG_TARGET/);
  else{
   if(kind==='legacy'){f.s.token='5991dbcf-0000-4000-8000-000000000000';f.s.project='outfoot-ui23-5991dbcf';}
   if(kind==='receipt')await writeFile(join(f.dir,'mvp04-ui-generation.json'),JSON.stringify({token:'wrong'}),{mode:0o600});
   if(kind==='missing')await rm(join(f.dir,'mvp04-ui-generation.json'));
   await assert.rejects(()=>prepareSecondOrganization(f.target));
  }
  assert.equal(f.queries.length,0);await assert.rejects(()=>access(join(f.dir,'second-org-admin.json')));
 }finally{await f.cleanup();}}
});
it('rejects a database identity change before insertion and preserves the reserved attempt',async()=>{
 const f=await fixture();try{f.mismatch();await assert.rejects(()=>prepareSecondOrganization(f.target));assert.equal(f.queries.length,0);await access(join(f.dir,'second-org-admin.json'));assert.equal(await workspaceBusy(f.root),true);}finally{await f.cleanup();}
});
it('stops when another organization already exists without inserting or deleting rows',async()=>{
 const f=await fixture();try{f.setOrganizations(2);await assert.rejects(()=>prepareSecondOrganization(f.target));assert.ok(!f.queries.some(q=>/insert|delete|update/.test(q.text)));await access(join(f.dir,'second-org-admin.json'));}finally{await f.cleanup();}
});
it('preserves failed attempts and sanitized evidence, never retrying or deleting',async()=>{
 const f=await fixture();try{
  f.failAt(3);let error:unknown;try{await prepareSecondOrganization(f.target);}catch(e){error=e;}
  assert.ok(error);assert.ok(!JSON.stringify(diagnostic(error)).includes('SECRET_CANARY'));
  await access(join(f.dir,'second-org-admin.json'));const evidence=await readFile(join(f.dir,'second-org-result.json'),'utf8');
  assert.equal(JSON.parse(evidence).prepared,false);assert.ok(!evidence.includes('SECRET_CANARY'));assert.ok(!f.queries.some(q=>/delete|update/.test(q.text)));assert.equal(f.closes(),1);
  assert.equal(await workspaceBusy(f.root),true);await assert.rejects(()=>prepareSecondOrganization(f.target),/UI23_BUSY/);
 }finally{await f.cleanup();}
});
it('shares workspace then command locks, and rejects every runtime marker before writing',async()=>{
 const f=await fixture();try{
  await withWorkspaceLock(f.root,async()=>{await assert.rejects(()=>prepareSecondOrganization(f.target),/UI23_BUSY/);});
  await withLock(f.dir,async()=>{await assert.rejects(()=>prepareSecondOrganization(f.target),/UI23_BUSY/);});
  for(const marker of ['serve.lock','runtime.json','control.sock']){await writeFile(join(f.dir,marker),'synthetic');await assert.rejects(()=>prepareSecondOrganization(f.target),/UI23_SECOND_ORG_RUNTIME/);await rm(join(f.dir,marker));}
  assert.equal(f.queries.length,0);await assert.rejects(()=>access(join(f.dir,'second-org-admin.json')));
 }finally{await f.cleanup();}
});
it('retains an uncertain close without retry or success evidence',async()=>{
 const f=await fixture();try{f.failClose();await assert.rejects(()=>prepareSecondOrganization(f.target));assert.equal(f.closes(),1);const result=JSON.parse(await readFile(join(f.dir,'second-org-result.json'),'utf8'));assert.equal(result.prepared,false);assert.equal(result.closeFailed,true);assert.equal(await workspaceBusy(f.root),true);}finally{await f.cleanup();}
});
it('shared bootstrap keeps the original first-administrator empty-database guard',async()=>{
 const f=await fixture();try{
  const sql=await f.target.connect(f.s);await assert.rejects(()=>createSyntheticAdministrator(sql,f.s.admin),/UI23_BOOTSTRAP_NOT_EMPTY/);
  assert.ok(!f.queries.some(q=>q.text.includes('insert')));f.setOrganizations(0);await createSyntheticAdministrator(sql,f.s.admin);
  assert.equal(f.queries.filter(q=>q.text.includes('insert')).length,4);assert.ok(f.queries.some(q=>q.values.includes('UI23 합성 검수 기관')));
 }finally{await f.cleanup();}
});
it('never backfills a generation receipt on A or overwrites an existing UI receipt',async()=>{
 const f=await fixture();try{const before=await readFile(join(f.dir,'mvp04-ui-generation.json'));await assert.rejects(()=>recordUiBusinessGeneration({...f.target,kind:'admin-access'},f.s),/UI23_SECOND_ORG_TARGET/);await assert.rejects(()=>recordUiBusinessGeneration(f.target,f.s),{code:'EEXIST'});assert.deepEqual(await readFile(join(f.dir,'mvp04-ui-generation.json')),before);}finally{await f.cleanup();}
});
it('preserves workspace lock and database preparation evidence when command lock release fails',async()=>{
 const f=await fixture();try{
  f.failUnlock();await assert.rejects(()=>prepareSecondOrganization(f.target),{code:'ENOTEMPTY'});
  assert.equal(await workspaceBusy(f.root),true);await access(join(f.dir,'second-org-admin.json'));
  assert.equal(JSON.parse(await readFile(join(f.dir,'second-org-result.json'),'utf8')).prepared,true);
  const writes=f.queries.length;await assert.rejects(()=>prepareSecondOrganization(f.target),/UI23_BUSY/);assert.equal(f.queries.length,writes);
 }finally{await f.cleanup();}
});
