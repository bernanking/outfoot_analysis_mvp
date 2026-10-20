import {readFile,writeFile,lstat} from 'node:fs/promises';
import {randomBytes} from 'node:crypto';
import {join} from 'node:path';
import {connectTarget,localDir,type Target} from './target.ts';
import {prepareApi} from './api-local.ts';
import {migrate} from './migrate.ts';
import {parseAuthConfig,type AuthConfig} from '../../../packages/server-adapters/src/auth/config.ts';
export const authConfigPath=join(localDir,'auth-config.json');
export async function readLocalAuth():Promise<AuthConfig>{
 const s=await lstat(authConfigPath);
 if(!s.isFile()||s.isSymbolicLink()||(s.mode&0o077)!==0||s.uid!==process.getuid?.())throw Error('LOCAL_STATE_UNSAFE');
 return parseAuthConfig(JSON.parse(await readFile(authConfigPath,'utf8')),'local');
}
export async function prepareAuth(s:Target){
 // Role history before business DDL; schema application remains an explicit tool command.
 await prepareApi(s);await migrate(s);await prepareApi(s);
 let c:AuthConfig;
 try{c=await readLocalAuth();if(c.identityToken!==s.token||c.systemId!==s.systemId)throw Error('TARGET_MISMATCH');c.port=s.port;}
 catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;
  c={host:'127.0.0.1',port:s.port,database:'outfoot_m02a',password:randomBytes(32).toString('hex'),collectorPassword:randomBytes(32).toString('hex'),secret:randomBytes(32).toString('hex'),
   origin:'http://127.0.0.1:5182',tls:'local-only',identityToken:s.token,systemId:s.systemId,expiresIn:3600,updateAge:60,loginWindowSeconds:60,loginMax:100};
 }
 const sql=await connectTarget(s,'outfoot_bootstrap');
 try{await sql.begin(async tx=>{
  for(const [role,password] of [['outfoot_auth_connection',c.password],['outfoot_auth_collector_connection',c.collectorPassword]]){
   if(!/^[a-f0-9]{64}$/.test(password!))throw Error('LOCAL_STATE_UNSAFE');
   const [r]=await tx`select rolsuper or rolbypassrls or rolcreaterole or rolcreatedb or rolinherit or rolreplication as elevated from pg_roles where rolname=${role!}`;
   if(!r||r.elevated)throw Error('TARGET_MISMATCH');
   await tx.unsafe("alter role "+role+" login password '"+password+"'");
  }
  await writeFile(authConfigPath,JSON.stringify(c,null,2)+'\n',{mode:0o600});
 });}finally{await sql.end({timeout:2});}
 return {prepared:true,auth:'Better Auth 1.7.10',sessionPolicy:'explicit local verification values only'};
}
