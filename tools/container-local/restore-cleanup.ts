import {join} from 'node:path';
import {unlink} from 'node:fs/promises';
import {createHmac} from 'node:crypto';
import assert from 'node:assert/strict';
import {sourceTarget as source,type ContainerTarget,type State} from './target.ts';
import {cleanup} from './fixture.ts';
import {privateWrite,stopped} from './restore-store.ts';
import {createRestoreSuite,type Control,type Manifest} from './restore-suite.ts';
export async function cleanOwned(target:ContainerTarget,s:State,orgs:string[],copied?:{control:Control;manifest:Manifest}){
 await target.attest(s);await stopped(target,s,['api','worker','worker2']);await target.waitServices(s);
 for(const org of orgs){
  const path=join(target.dir,'fixture-'+org+'.json');
  if(copied){const c=copied.control;if(c.targetToken!==s.token||copied.manifest.batch!==c.batch||!copied.manifest.orgs.includes(org))throw Error('M06C_CLEAN_TARGET');const body=JSON.stringify({target:s.token,org});await privateWrite(path,{body,signature:createHmac('sha256',s.authSecret).update(body).digest('hex')});}
  const e=JSON.parse(await target.privateRead(path));assert.equal(createHmac('sha256',s.authSecret).update(e.body).digest('hex'),e.signature);assert.deepEqual(JSON.parse(e.body),{target:s.token,org});
  const db=await target.connect(s);try{await db.begin(async tx=>{await tx`set constraints all immediate`;const fixtures=await tx`select distinct fixture_id from staff_auth_audit.archive_events where organization_id=${org}`;for(const f of fixtures){assert.equal((await tx`select count(*)::int n from staff_auth_audit.archive_events where fixture_id=${f.fixture_id} and organization_id is distinct from ${org}::uuid`)[0]!.n,0);for(const table of ['archive_events','archive_batches','archive_approvals']){await tx.unsafe(`alter table staff_auth_audit.${table} disable trigger immutable`);await tx.unsafe(`delete from staff_auth_audit.${table} where fixture_id=$1`,[f.fixture_id]);await tx.unsafe(`alter table staff_auth_audit.${table} enable trigger immutable`);}}});}finally{await db.end({timeout:2});}
  await cleanup(s,path,target);
 }
}
if(import.meta.url.endsWith(process.argv[1]?.split('/').at(-1)??'!')){
 try{
  const primary=createRestoreSuite('restore'),history=createRestoreSuite('history');
  const c=await primary.loadControl(),q=JSON.parse(await source.privateRead(join(primary.controlDir,'scenario.json')));assert.equal(q.batch,c.batch);
  for(const suite of [primary,history]){
   const control=await suite.loadControl(),manifest=await suite.validateBackup(control),s=await suite.restored.up();
   await suite.restored.compose(s,['stop','worker','worker2','api']);
   const db=await suite.restored.connect(s);let pending;
   try{pending=await db`select 'footprint' kind,status,dispatch_state,count(*)::int count from footprint_jobs group by status,dispatch_state union all select 'ai',status,dispatch_state,count(*)::int from ai_jobs group by status,dispatch_state`;}
   finally{await db.end({timeout:2});}
   await suite.privateWrite(join(suite.controlDir,'before-cleanup.json'),{pending});
   await cleanOwned(suite.restored,s,manifest.orgs,{control,manifest});await suite.restored.stop(s);
  }
  // The latest backup owns the source fence. Neither recovery target may be running.
  const hc=await history.loadControl();await history.releaseFence(hc);
  const s=await source.up();await source.compose(s,['stop','worker','worker2','api']);await cleanOwned(source,s,q.orgs);await source.stop(s);
  for(const suite of [primary,history]){
   const control=await suite.loadControl();await suite.removeBundle(control);
   for(const name of ['scenario.json','browser.png','catalog-proof.json']){try{await source.privateRead(join(suite.controlDir,name));await unlink(join(suite.controlDir,name));}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;}}
   const target=await suite.restored.load();await suite.privateWrite(join(suite.restored.dir,'execution.json'),{target:target.token,batch:control.batch,state:'CLEANED',workerAllowed:false});await suite.phase(control,'CLEANED');
  }
  console.log('CLEAN owned source/two recovery rows objects sessions backup artifacts; all targets stopped');
 }catch(e){console.error('M06C_CLEANUP_FAILED '+(e instanceof Error?e.name:'unknown'));const code=(e as {code?:string}).code;if(code&&/^[A-Z0-9_]+$/.test(code))console.error(code);if(e instanceof Error&&/^M06[A-C]_[A-Z_]+$/.test(e.message))console.error(e.message);console.error((e as Error).stack?.split('\n').filter(l=>l.includes('/tools/container-local/')).join('\n'));process.exitCode=1;}
}
