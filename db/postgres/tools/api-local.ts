import { readFile, writeFile, lstat, readdir } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { connectTarget, localDir, type Target } from './target.ts';
import { dbRoot, digest } from './mapping.ts';
import { migrationFiles } from './migrate.ts';

export const apiConfigPath = join(localDir,'api-config.json');
/** Versioned cluster-role DDL is deliberately not run by the unprivileged business migrator. */
export async function prepareApi(s: Target) {
 const roleFiles=await Promise.all((await readdir(join(dbRoot,'role-migrations'))).filter(n=>/^\d{4}_[a-z_]+\.sql$/.test(n)).sort().map(async name=>{const source=await readFile(join(dbRoot,'role-migrations',name),'utf8');return {name,source,sha:digest(source)};}));
 const expectedMigrations=(await migrationFiles()).map(({name,sha256})=>({name,sha256}));
 const sql=await connectTarget(s,'outfoot_bootstrap');
 try {
  await sql.begin(async tx=>{
   if(!(await tx`select pg_try_advisory_xact_lock(17002,1) as ok`)[0]!.ok)throw Error('MIGRATION_BUSY');
   await tx`create table if not exists outfoot_control.role_migrations(name text primary key,sha256 text not null check(length(sha256)=64),applied_at timestamptz not null default clock_timestamp())`;
   await tx`revoke all on outfoot_control.role_migrations from public`;
   const applied=await tx`select name,sha256 from outfoot_control.role_migrations order by name`;
   if(applied.some((r,i)=>r.name!==roleFiles[i]?.name||r.sha256!==roleFiles[i]?.sha))throw Error('MIGRATION_DRIFT');
   for(const f of roleFiles.slice(applied.length)) {
    await tx.unsafe(f.source);
    await tx`insert into outfoot_control.role_migrations(name,sha256) values(${f.name},${f.sha})`;
   }
   const [r]=await tx`select rolsuper,rolbypassrls,rolcreatedb,rolcreaterole,rolreplication,rolinherit from pg_roles where rolname='outfoot_api_connection'`;
   if(!r||Object.values(r).some(Boolean))throw Error('TARGET_MISMATCH');
   const memberships=await tx`select parent.rolname,m.admin_option,m.inherit_option from pg_auth_members m join pg_roles parent on parent.oid=m.roleid join pg_roles child on child.oid=m.member where child.rolname='outfoot_api_connection'`;
   if(memberships.length!==1||memberships[0]!.rolname!=='outfoot_api'||memberships[0]!.admin_option||memberships[0]!.inherit_option)throw Error('TARGET_MISMATCH');
   let password= randomBytes(32).toString('hex');
   try {
    const stat=await lstat(apiConfigPath);
    if(!stat.isFile()||stat.isSymbolicLink()||(stat.mode&0o077)!==0||stat.uid!==process.getuid?.())throw Error('LOCAL_STATE_UNSAFE');
    const previous=JSON.parse(await readFile(apiConfigPath,'utf8'));
    if(previous.identityToken!==s.token||previous.systemId!==s.systemId||!/^\w{64}$/.test(previous.password))throw Error('TARGET_MISMATCH');
    password=previous.password;
   }catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;}
   // Fixed role + random hex only. PostgreSQL ALTER ROLE does not accept bind parameters.
   if(!/^[a-f0-9]{64}$/.test(password))throw Error('LOCAL_STATE_UNSAFE');
   await tx.unsafe("alter role outfoot_api_connection login password '"+password+"'");
   await writeFile(apiConfigPath,JSON.stringify({host:'127.0.0.1',port:s.port,database:'outfoot_m02a',username:'outfoot_api_connection',password,
     tls:'local-only',identityToken:s.token,systemId:s.systemId,expectedMigrations},null,2)+'\n',{mode:0o600});
  });
  return {prepared:true,role:'outfoot_api_connection',credentials:'private local file; not printed'};
 } finally {await sql.end({timeout:2});}
}
