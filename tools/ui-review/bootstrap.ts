import {failure} from './errors.ts';
import {readdir,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {hashPassword} from 'better-auth/crypto';
import {HeadBucketCommand,CreateBucketCommand,PutBucketPolicyCommand,PutBucketCorsCommand} from '@aws-sdk/client-s3';
import {migrationFiles,applyMigrations} from '../../db/postgres/tools/migrate.ts';
import {dbRoot,digest} from '../../db/postgres/tools/mapping.ts';
import {buckets,validateSecrets,type State} from './safety.ts';
import {dir,createState,createCertificates,provisionContainers,copySecrets,createContainers,resume,connect,s3Client,save,remember,sleep} from './target.ts';
import {privateRead,privateWrite,withLock} from './files.ts';
export function bootstrapSql(s:State):string{
 validateSecrets(s);
 return [`create role outfoot_owner nologin noinherit;`,`create role outfoot_migrator login noinherit password '${s.passwords.outfoot_migrator}';`,...['api','auth','worker'].map(r=>`create role outfoot_${r} nologin noinherit;`),`grant outfoot_owner to outfoot_migrator;`,`revoke all on database outfoot_m02a from public;`,`grant connect on database outfoot_m02a to outfoot_migrator;`,`alter schema public owner to outfoot_owner;`,`revoke all on schema public from public;`,`create schema outfoot_control;`,`revoke all on schema outfoot_control from public;`,`create table outfoot_control.target_identity(token uuid primary key,system_id text not null);`,`insert into outfoot_control.target_identity select '${s.token}',system_identifier::text from pg_control_system();`,`grant usage on schema outfoot_control to outfoot_migrator;`,`grant select on outfoot_control.target_identity to outfoot_migrator;`,`create schema outfoot_migrations authorization outfoot_owner;`,`set role outfoot_owner;`,`revoke all on schema outfoot_migrations from public;`,`alter default privileges revoke execute on functions from public;`,`alter default privileges revoke all on tables from public;`,`alter default privileges revoke all on sequences from public;`,`create table outfoot_migrations.applied(name text primary key,sha256 text not null check(length(sha256)=64),applied_at timestamptz not null default clock_timestamp());`].join('\n');
}
export function configurationDocuments(s:State,ca:string,expectedMigrations:{name:string;sha256:string}[]){
 const base={host:'127.0.0.1',port:s.ports.pg,database:'outfoot_m02a',tls:'verify-full',ca,identityToken:s.token,systemId:s.systemId};
 return {
  api:{...base,username:'outfoot_api_connection',password:s.passwords.outfoot_api_connection,expectedMigrations},
  auth:{...base,password:s.passwords.outfoot_auth_connection,collectorPassword:s.passwords.outfoot_auth_collector_connection,secret:s.authSecret,origin:'http://127.0.0.1:'+s.ports.api,expiresIn:3600,updateAge:60,loginWindowSeconds:60,loginMax:100},
  storage:{configurationId:'primary-s3',endpoint:'https://127.0.0.1:'+s.ports.s3,publicEndpoint:'https://127.0.0.1:'+s.ports.s3,region:'us-east-1',credentials:s.s3.app,quarantineBucket:buckets.quarantine,finalBucket:buckets.final,forcePathStyle:true,allowLoopbackHttp:false,verifierPassword:s.passwords.outfoot_storage_connection,identityToken:s.token,systemId:s.systemId},
 };
}
export function storageBootstrapDocument(s:State){
 const credentials=(c:{accessKeyId:string;secretAccessKey:string})=>({accessKey:c.accessKeyId,secretKey:c.secretAccessKey});
 return {identities:[{name:'outfoot-bootstrap',credentials:[credentials(s.s3.bootstrap)],actions:['Admin','Read','Write','List','Tagging']},{name:'outfoot-app',credentials:[credentials(s.s3.app)],actions:Object.values(buckets).flatMap(b=>['Read:'+b,'Write:'+b])}]};
}
async function migrate(s:State){
 const owner=await connect(s);
 try{
  const files=await Promise.all((await readdir(join(dbRoot,'role-migrations'))).filter(n=>/^\d{4}_[a-z_]+\.sql$/.test(n)).sort().map(async name=>{const source=await readFile(join(dbRoot,'role-migrations',name),'utf8');return {name,source,sha:digest(source)};}));
  await owner.begin(async tx=>{await tx`select pg_advisory_xact_lock(17002,1)`;await tx`create table outfoot_control.role_migrations(name text primary key,sha256 text not null,applied_at timestamptz not null default now())`;await tx`revoke all on outfoot_control.role_migrations from public`;for(const f of files){await tx.unsafe(f.source);await tx`insert into outfoot_control.role_migrations(name,sha256) values(${f.name},${f.sha})`;}});
  validateSecrets(s);
  for(const [role,password] of Object.entries(s.passwords)){if(['outfoot_bootstrap','outfoot_migrator'].includes(role))continue;
   // The legacy role migration is unchanged, but no Worker credential is activated.
   if(role==='outfoot_worker_connection')continue;
   await owner.unsafe(`alter role ${role} login password '${password}'`);
  }
 }finally{await owner.end({timeout:2});}
 const migrator=await connect(s,'outfoot_migrator');try{await applyMigrations(migrator,await migrationFiles());}finally{await migrator.end({timeout:2});}
}
async function prepareStorage(s:State){
 const c=await s3Client(s);
 try{for(const bucket of Object.values(buckets)){
  let ready=false;for(let i=0;i<60;i++){try{await c.send(new HeadBucketCommand({Bucket:bucket}));ready=true;break;}catch{try{await c.send(new CreateBucketCommand({Bucket:bucket}));ready=true;break;}catch{await sleep(500);}}}if(!ready)throw Error('UI23_S3_START');
  await c.send(new PutBucketPolicyCommand({Bucket:bucket,Policy:JSON.stringify({Version:'2012-10-17',Statement:[{Effect:'Deny',Principal:{AWS:['arn:aws:iam::000000000000:user/outfoot-app','arn:aws:iam::outfoot-app:user/outfoot-app']},Action:['s3:DeleteObject','s3:DeleteObjectVersion','s3:PutBucketPolicy','s3:DeleteBucket','s3:ListBucket'],Resource:['arn:aws:s3:::'+bucket,'arn:aws:s3:::'+bucket+'/*']}]})}));
  await c.send(new PutBucketCorsCommand({Bucket:bucket,CORSConfiguration:{CORSRules:[{AllowedOrigins:['http://127.0.0.1:'+s.ports.api],AllowedMethods:['GET','HEAD'],AllowedHeaders:['*'],MaxAgeSeconds:60}]}}));
 }}finally{c.destroy();}
 const sql=await connect(s);try{await sql`insert into file_storage.configurations(id,provider,final_bucket) values('primary-s3','S3',${buckets.final})`;}finally{await sql.end({timeout:2});}
}
async function bootstrapAdministrator(s:State){
 const sql=await connect(s),a=s.admin,hash=await hashPassword(a.password);
 try{await sql.begin(async tx=>{
  const [row]=await tx`select count(*)::int as count from public.organizations`;if(row.count!==0)throw Error('UI23_BOOTSTRAP_NOT_EMPTY');
  await tx`insert into public.organizations(id,name) values(${a.organizationId},'UI23 합성 검수 기관')`;
  await tx`insert into public.app_users(id,organization_id,auth_user_id,login_id,display_name,role,status) values(${a.userId},${a.organizationId},${a.authId},${a.loginId},'UI23 합성 관리자','ADMIN','ACTIVE')`;
  await tx`insert into staff_auth."user"(id,name,email,"emailVerified",username) values(${a.authId},'UI23 synthetic',${a.loginId+'@staff.outfoot.test'},true,${a.loginId})`;
  await tx`insert into staff_auth.account("accountId","providerId","userId",password,"updatedAt") values(${a.authId},'credential',${a.authId},${hash},now())`;
 });}finally{await sql.end({timeout:2});}
}
export async function prepare():Promise<State>{
 let stage='PREFLIGHT';
 try{
  const s=await createState();return await withLock(dir,async()=>{stage='CERTIFICATES';await createCertificates(s);stage='VOLUMES';await provisionContainers(s);
  const tls=(name:string)=>privateRead(join(dir,'certs',name));stage='SECRETS';
  await copySecrets(s,'pg',{password:s.passwords.outfoot_bootstrap,'init.sql':bootstrapSql(s),'server.crt':await tls('postgres.crt'),'server.key':await tls('postgres.key'),'pg_hba.conf':'local all all trust\nhostssl all all all scram-sha-256\nhostnossl all all all reject\n'},999);
  await copySecrets(s,'s3',{'s3.json':JSON.stringify(storageBootstrapDocument(s)),'server.crt':await tls('s3.crt'),'server.key':await tls('s3.key')},1000);
  stage='CONTAINERS';await createContainers(s);stage='DATABASE';await resume(s);stage='MIGRATIONS';await migrate(s);stage='STORAGE';await prepareStorage(s);stage='BOOTSTRAP';await bootstrapAdministrator(s);
  stage='CONFIGURATION';const configs=configurationDocuments(s,await tls('ca.crt'),(await migrationFiles()).map(({name,sha256})=>({name,sha256})));
  for(const [name,config] of Object.entries(configs)){await privateWrite(join(dir,name+'.json'),JSON.stringify(config));await remember(s,name+'.json');}
  s.prepared=true;await save(s);return s;});
 }catch(error){throw failure('UI23_PREPARE_'+stage+'_FAILED',error);}
}
