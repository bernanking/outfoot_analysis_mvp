import {readFile,readdir} from 'node:fs/promises';
import {join} from 'node:path';
import {createHmac} from 'node:crypto';
import {loadTarget,connectTarget} from './target.ts';
import {dir,loadTarget as storageTarget,options} from '../../../tools/storage-local/src/target.ts';
import {cleanup} from '../../../tools/storage-local/src/fixture.ts';
import {cleanupMediaDatabase} from './media-fixture.ts';
import {cleanupAccountFixture} from './account-fixture-cleanup.ts';
/** Recovery for an interrupted owned synthetic run. HMAC manifest and newly allocated DB organization must agree. */
export async function recoverMedia(){
 const t=await storageTarget(),o=await options(t,'bootstrap'),sql=await connectTarget(await loadTarget(),'outfoot_bootstrap');
 try{
  for(const name of await readdir(dir)){
   if(!/^fixture-[a-f0-9-]{36}\.json$/.test(name))continue;
   const path=join(dir,name),e=JSON.parse(await readFile(path,'utf8'));
   if(createHmac('sha256',o.credentials.secretAccessKey).update(e.body).digest('hex')!==e.signature)throw Error('RECOVERY_OWNERSHIP');
   const m=JSON.parse(e.body);if(m.target!==t.token||name!==`fixture-${m.run}.json`)throw Error('RECOVERY_OWNERSHIP');
   const [org]=await sql`select id,created_at from public.organizations where id=${m.run} and name='M03B 합성 기관'`;
   if(!org)throw Error('RECOVERY_OWNERSHIP');
   const peers=await sql`select id from public.organizations where created_at=(select created_at from public.organizations where id=${m.run}) and name='M03B 합성 다른 기관'`;
   if(peers.length!==1)throw Error('RECOVERY_OWNERSHIP');
   if((await sql`select id from public.app_users where organization_id=any(${[m.run,peers[0]!.id]}::uuid[]) and login_id !~ '^m0[34]b[0-9a-f]+$'`).length)throw Error('RECOVERY_OWNERSHIP');
   await cleanup(path);await cleanupMediaDatabase({owner:sql,org:m.run});
   await cleanupAccountFixture({owner:sql,org:m.run,otherOrg:peers[0]!.id,staff:[],cleanup:async()=>{}});
   await sql`delete from public.organizations where id=any(${[m.run,peers[0]!.id]}::uuid[])`;
   console.log('CLEANUP interrupted owned M04B fixture');
  }
 }finally{await sql.end({timeout:2});}
}
