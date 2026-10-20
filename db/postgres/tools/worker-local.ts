import {readFile,writeFile,lstat} from 'node:fs/promises';
import {randomBytes} from 'node:crypto';
import {join} from 'node:path';
import {connectTarget,loadTarget,localDir} from './target.ts';
import {prepareApi} from './api-local.ts';
import {migrate,migrationFiles} from './migrate.ts';
import {parseWorkerDatabaseConfig} from '../../../packages/server-adapters/src/postgres/worker.ts';
export const workerConfigPath=join(localDir,'worker-config.json');
export async function prepareWorker(){
 const s=await loadTarget();await prepareApi(s);await migrate(s);await prepareApi(s);
 let password=randomBytes(32).toString('hex');
 try{
  const stat=await lstat(workerConfigPath);
  if(!stat.isFile()||stat.isSymbolicLink()||(stat.mode&0o077)!==0||stat.uid!==process.getuid?.())throw Error('LOCAL_STATE_UNSAFE');
  const old=parseWorkerDatabaseConfig(JSON.parse(await readFile(workerConfigPath,'utf8')),'local');
  if(old.identityToken!==s.token||old.systemId!==s.systemId)throw Error('TARGET_MISMATCH');password=old.password;
 }catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;}
 if(!/^[a-f0-9]{64}$/.test(password))throw Error('LOCAL_STATE_UNSAFE');
 const sql=await connectTarget(s,'outfoot_bootstrap');
 try{
  const [r]=await sql`select rolsuper or rolbypassrls or rolcreatedb or rolcreaterole or rolinherit or rolreplication as elevated from pg_roles where rolname='outfoot_worker_connection'`;
  const members=await sql`select p.rolname,m.admin_option,m.inherit_option from pg_auth_members m join pg_roles p on p.oid=m.roleid join pg_roles u on u.oid=m.member where u.rolname='outfoot_worker_connection'`;
  if(!r||r.elevated||members.length!==1||members[0]!.rolname!=='outfoot_worker'||members[0]!.admin_option||members[0]!.inherit_option)throw Error('TARGET_MISMATCH');
  await sql.unsafe("alter role outfoot_worker_connection login password '"+password+"'");
  const c={host:'127.0.0.1',port:s.port,database:'outfoot_m02a',username:'outfoot_worker_connection',password,tls:'local-only',identityToken:s.token,systemId:s.systemId,
   expectedMigrations:(await migrationFiles()).map(({name,sha256})=>({name,sha256}))};
  await writeFile(workerConfigPath,JSON.stringify(c,null,2)+'\n',{mode:0o600});
  return {prepared:true,role:'outfoot_worker_connection',credentials:'private; not printed'};
 }finally{await sql.end({timeout:2});}
}
