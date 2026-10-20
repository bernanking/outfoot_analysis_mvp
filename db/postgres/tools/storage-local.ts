import {readFile,writeFile,lstat} from 'node:fs/promises';
import {randomBytes} from 'node:crypto';
import {join} from 'node:path';
import {loadTarget,connectTarget,localDir} from './target.ts';
import {loadTarget as storageTarget,options} from '../../../tools/storage-local/src/target.ts';
export const storageConfigPath=join(localDir,'storage-config.json');
/** Explicit, attested local preparation, never imported into production. */
export async function prepareStorage(){
 const db=await loadTarget(),s3=await storageTarget(),s3Options=await options(s3);
 let verifierPassword=randomBytes(32).toString('hex');
 try{const s=await lstat(storageConfigPath);if(!s.isFile()||s.isSymbolicLink()||(s.mode&0o077)||s.uid!==process.getuid?.())throw Error('LOCAL_STATE_UNSAFE');
  const old=JSON.parse(await readFile(storageConfigPath,'utf8'));if(old.identityToken!==db.token||old.systemId!==db.systemId||!/^[a-f0-9]{64}$/.test(old.verifierPassword))throw Error('TARGET_MISMATCH');verifierPassword=old.verifierPassword;
 }catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;}
 const sql=await connectTarget(db,'outfoot_bootstrap');
 try{await sql.begin(async tx=>{
  const [role]=await tx`select rolsuper or rolbypassrls or rolcreaterole or rolcreatedb or rolinherit or rolreplication as elevated from pg_roles where rolname='outfoot_storage_connection'`;
  if(!role||role.elevated)throw Error('TARGET_MISMATCH');
  await tx.unsafe("alter role outfoot_storage_connection login password '"+verifierPassword+"'");
  const [c]=await tx`select * from file_storage.configurations where id='primary-s3'`;
  if(c&&(c.provider!=='S3'||c.final_bucket!==s3Options.finalBucket))throw Error('TARGET_MISMATCH');
  if(!c)await tx`insert into file_storage.configurations(id,provider,final_bucket) values('primary-s3','S3',${s3Options.finalBucket})`;
 });
 await writeFile(storageConfigPath,JSON.stringify({...s3Options,configurationId:'primary-s3',verifierPassword,identityToken:db.token,systemId:db.systemId}),{mode:0o600});
 }finally{await sql.end({timeout:2});}
 return {prepared:true,credentials:'private local configuration; not printed'};
}
