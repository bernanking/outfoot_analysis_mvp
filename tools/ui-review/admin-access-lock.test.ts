import {it} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {withWorkspaceLock,workspaceBusy} from './workspace.ts';
import {withAdminRunLock} from './admin-access-lifecycle.ts';
import {withLock} from './files.ts';
it('audit, extraction, archive and launcher start serialize on the surviving external lock',async()=>{
 const root=await mkdtemp('/private/tmp/a-lock-'),dir=join(root,'.local/admin-access-integration');await mkdir(dir,{recursive:true,mode:0o700});
 try{
  await withWorkspaceLock(root,()=>withAdminRunLock(dir,async()=>{
   for(const work of [()=>withLock(dir,async()=>{}),async()=>{},async()=>{}])await assert.rejects(()=>withWorkspaceLock(root,work),/UI23_BUSY/);
  },()=>false));
  assert.equal(await workspaceBusy(root),false);
  await withWorkspaceLock(root,()=>withAdminRunLock(dir,async()=>{},()=>true),()=>true);
  assert.equal(await workspaceBusy(root),true);
  await assert.rejects(()=>withWorkspaceLock(root,async()=>{}),/UI23_BUSY/);
 }finally{await rm(root,{recursive:true,force:true});}
});
