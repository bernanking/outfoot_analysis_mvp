/** M06A-only owned local Compose target. Never imported by application images. */
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdir,readFile,writeFile,open,realpath,readdir,chmod} from 'node:fs/promises';
import {constants} from 'node:fs';
import {randomUUID,randomBytes} from 'node:crypto';
import {createServer} from 'node:net';
import {join} from 'node:path';
import postgres from 'postgres';
import {Agent} from 'node:https';
import {S3Client,CreateBucketCommand,HeadBucketCommand,PutBucketPolicyCommand,PutBucketCorsCommand,GetObjectCommand} from '@aws-sdk/client-s3';
import {migrationFiles,applyMigrations} from '../../db/postgres/tools/migrate.ts';
import {root,dbRoot,digest} from '../../db/postgres/tools/mapping.ts';
import {requestedApplications} from './restore-execution.ts';

export type State={token:string;project:string;ports:{api:number;pg:number;s3:number};systemId:string;containers:Record<string,string>;images:Record<string,string>;composeHash:string;prepared:boolean;passwords:Record<string,string>;s3:{bootstrap:{accessKeyId:string;secretAccessKey:string};app:{accessKeyId:string;secretAccessKey:string}};phoneEncryption:string;phoneLookup:string;authSecret:string};
/** Fixed synthetic targets only; no caller-supplied path, endpoint or project. */
export function createContainerTarget(kind:'source'|'restore'|'history'){
const task=kind==='source'?'M06A':'M06C';
const dir=join(root,kind==='source'?'.local/container-m06a':kind==='restore'?'.local/restore-m06c':'.local/restore-m06c-history');
const nodeImage='node:24.22.0-bookworm-slim@sha256:a5f4366e834695d5f363b920c104953a535d3a9864d1bdf74566a0ebe01daee5';
const pgImage='postgres:17.11-bookworm@sha256:3645570cccdfa447589da9f57dd740faa29b30938e861289a5574b6ca6b03826';
const s3Image='chrislusf/seaweedfs:4.48@sha256:4e61d15fd35994cb1e43e1e553dff106794841fd9a99ade2fc8c8bfce4d7872d';
const buckets={quarantine:'outfoot-m06a-quarantine',final:'outfoot-m06a-final'};
const exec=promisify(execFile),secret=()=>randomBytes(32).toString('hex');
const sleep=(n:number)=>new Promise<void>(r=>setTimeout(r,n));
async function command(bin:string,args:string[],timeout=120000){try{return(await exec(bin,args,{timeout,maxBuffer:8*1024*1024})).stdout.trim();}catch{throw Error('M06A_'+bin.toUpperCase().replace(/[^A-Z]/g,'')+'_FAILED');}}
const docker=(args:string[],timeout?:number)=>command('docker',args,timeout);
async function privateRead(path:string){const f=await open(path,constants.O_RDONLY|constants.O_NOFOLLOW);try{const st=await f.stat();if(!st.isFile()||(st.mode&0o077)||st.uid!==process.getuid?.())throw Error('M06A_PRIVATE_FILE');return await f.readFile('utf8');}finally{await f.close();}}
async function save(s:State){await writeFile(join(dir,'state.json'),JSON.stringify(s),{mode:0o600});}
async function load(){if(await realpath(dir)!==dir)throw Error('M06A_TARGET');const s=JSON.parse(await privateRead(join(dir,'state.json'))) as State;
 if(!/^[a-f0-9-]{36}$/.test(s.token)||s.project!=='outfoot-'+task.toLowerCase()+'-'+s.token.slice(0,8)||!s.passwords||!s.containers)throw Error('M06A_TARGET');return s;}
type Mount={Type:string;Name?:string;RW?:boolean};
type Inspection={Id:string;Image:string;Config:{Labels:Record<string,string>;User:string};HostConfig:{Privileged:boolean;NetworkMode:string;ReadonlyRootfs:boolean;PortBindings:Record<string,{HostIp:string}[]>};NetworkSettings:{Networks:Record<string,unknown>};Mounts:Mount[]};
function validateContainer(s:State,service:string,d:Inspection){
 if(d.Id!==s.containers[service]||d.Image!==s.images[service]||d.Config.Labels?.['outfoot.token']!==s.token||d.Config.Labels?.['com.docker.compose.project']!==s.project||d.Config.Labels?.['com.docker.compose.service']!==service||d.HostConfig.Privileged||d.HostConfig.NetworkMode==='host'||!d.NetworkSettings.Networks?.[s.project+'_local'])throw Error('M06A_TARGET');
 for(const binding of Object.values(d.HostConfig.PortBindings??{}) as {HostIp:string}[][])if(binding.some(b=>b.HostIp!=='127.0.0.1'))throw Error('M06A_TARGET');
 const expected:Record<string,string[]>={postgres:['pgdata','pgsecrets'],s3:['s3data','s3secrets'],api:['apisecrets'],worker:['workersecrets'],worker2:['workersecrets']};
 const mounts=d.Mounts.filter((m:Mount)=>m.Type!=='tmpfs');
 if(mounts.length!==expected[service]?.length||mounts.some((m:Mount)=>m.Type!=='volume'||!expected[service]?.some(v=>m.Name===s.project+'_'+v)))throw Error('M06A_TARGET');
 if(['api','worker','worker2'].includes(service)&&(!d.HostConfig.ReadonlyRootfs||d.Config.User!=='1000:1000'||d.Mounts.some((m:Mount)=>m.Type==='volume'&&m.RW)))throw Error('M06A_TARGET');
}
async function attestResources(s:State,network=true){
 if(digest(await privateRead(join(dir,'compose.json')))!==s.composeHash)throw Error('M06A_COMPOSE_DRIFT');
 for(const volume of ['pgdata','s3data','pgsecrets','s3secrets','apisecrets','workersecrets']){const [v]=JSON.parse(await docker(['volume','inspect',s.project+'_'+volume]));if(v.Labels?.['outfoot.token']!==s.token||v.Labels?.['outfoot.task']!==task)throw Error('M06A_VOLUME');}
 if(network){const [n]=JSON.parse(await docker(['network','inspect',s.project+'_local']));if(n.Labels?.['outfoot.token']!==s.token||n.Driver!=='bridge')throw Error('M06A_NETWORK');}
}
async function attest(s:State,services=Object.keys(s.containers)){
 await attestResources(s);
 for(const service of services){const [d]=JSON.parse(await docker(['inspect',s.containers[service]!]));validateContainer(s,service,d);}
}
async function compose(s:State,args:string[]){
 const applications=requestedApplications(args);
 if(applications.length){
  if(kind!=='source'){const gate=JSON.parse(await privateRead(join(dir,'execution.json')));if(gate.target!==s.token||gate.state!=='VERIFIED'||(applications.some(a=>a.startsWith('worker'))&&!gate.workerAllowed))throw Error('M06C_EXECUTION_BLOCKED');}
  else{try{const fence=JSON.parse(await privateRead(join(dir,'restore-fence.json')));if(fence.mode!=='HISTORY_API_ONLY'||args.filter(a=>['api','worker','worker2'].includes(a)).join(',')!=='api')throw Error('M06C_SOURCE_FENCED');for(const slot of ['restore','history'] as const){const target=createContainerTarget(slot);try{const state=await target.load();await target.attest(state);for(const id of Object.values(state.containers)){const [d]=JSON.parse(await docker(['inspect',id]));if(d.State.Running)throw Error('M06C_SOURCE_FENCED');}}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;}}}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;}}
 }
 return docker(['compose','--project-name',s.project,'--file',join(dir,'compose.json'),...args]);}
async function freePort(){const server=createServer();await new Promise<void>((r,e)=>{server.once('error',e);server.listen(0,'127.0.0.1',r);});const p=(server.address() as {port:number}).port;await new Promise<void>(r=>server.close(()=>r()));return p;}
async function certs(){await mkdir(join(dir,'certs'),{mode:0o700});const cwd=join(dir,'certs');
 await command('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','7','-subj','/CN=OUTFOOT M06A synthetic CA','-keyout',join(cwd,'ca.key'),'-out',join(cwd,'ca.crt')]);
 for(const name of ['postgres','s3']){
  await command('openssl',['req','-newkey','rsa:2048','-nodes','-subj','/CN='+name,'-keyout',join(cwd,name+'.key'),'-out',join(cwd,name+'.csr')]);
  await writeFile(join(cwd,name+'.ext'),'subjectAltName=DNS:'+name+',IP:127.0.0.1\nextendedKeyUsage=serverAuth\n');
  await command('openssl',['x509','-req','-in',join(cwd,name+'.csr'),'-CA',join(cwd,'ca.crt'),'-CAkey',join(cwd,'ca.key'),'-CAserial',join(cwd,'ca.srl'),'-CAcreateserial','-days','7','-extfile',join(cwd,name+'.ext'),'-out',join(cwd,name+'.crt')]);
 }
 for(const f of await readdir(cwd))await chmod(join(cwd,f),0o600);
}
async function connect(s:State,user='outfoot_bootstrap'){
 await attest(s,['postgres']);
 const sql=postgres({host:'127.0.0.1',port:s.ports.pg,database:'outfoot_m02a',username:user,password:s.passwords[user],ssl:{rejectUnauthorized:true,servername:'postgres',ca:await readFile(join(dir,'certs/ca.crt'),'utf8')},max:1,prepare:false,connect_timeout:3,onnotice:()=>{},connection:{statement_timeout:15000,lock_timeout:5000,application_name:'outfoot-m06a-tool'}});
 try{const [r]=await sql`select token::text,system_id from outfoot_control.target_identity`;if(r?.token!==s.token||s.systemId&&s.systemId!==r.system_id)throw Error('M06A_CLUSTER');s.systemId=r.system_id;if(user==='outfoot_bootstrap'){const [actual]=await sql`select system_identifier::text id from pg_control_system()`;if(actual?.id!==s.systemId)throw Error('M06A_CLUSTER');}return sql;}catch(e){await sql.end({timeout:1});throw e;}
}
async function s3Client(s:State,who:'bootstrap'|'app'='bootstrap'){
 await attest(s,['s3']);return new S3Client({endpoint:'https://127.0.0.1:'+s.ports.s3,region:'us-east-1',forcePathStyle:true,credentials:s.s3[who],maxAttempts:1,requestChecksumCalculation:'WHEN_REQUIRED',responseChecksumValidation:'WHEN_REQUIRED',requestHandler:{httpsAgent:new Agent({ca:await readFile(join(dir,'certs/ca.crt'),'utf8'),rejectUnauthorized:true}),requestTimeout:5000,connectionTimeout:2000}});
}
async function copySecrets(s:State,kind:string,files:Record<string,string>,uid:number){
 const name=s.project+'_'+kind+'secrets';const [v]=JSON.parse(await docker(['volume','inspect',name]));if(v.Labels?.['outfoot.token']!==s.token)throw Error('M06A_VOLUME');
 const input=join(dir,'prepared-'+kind);await mkdir(input,{recursive:true,mode:0o700});for(const [name,value] of Object.entries(files))await writeFile(join(input,name),value,{mode:0o600});
 // Explicit preparation only. Runtime is always UID1000, read-only, without bootstrap material.
 await docker(['run','--rm','--network','none','--label','outfoot.task='+task,'--label','outfoot.token='+s.token,'--mount','type=bind,src='+input+',dst=/in,readonly','--mount','type=volume,src='+name+',dst=/out',nodeImage,'node','--input-type=module','-e',`import{readdir,copyFile,chmod,chown}from'node:fs/promises';for(const n of await readdir('/in')){await copyFile('/in/'+n,'/out/'+n);await chmod('/out/'+n,0o600);await chown('/out/'+n,${uid},${uid});}await chmod('/out',0o700);await chown('/out',${uid},${uid});`]);
}
async function recordContainers(s:State){for(const service of ['postgres','s3','api','worker','worker2']){const id=await compose(s,['ps','-a','-q',service]);const [d]=JSON.parse(await docker(['inspect',id]));if(d.Config.Labels?.['outfoot.token']!==s.token)throw Error('M06A_TARGET');s.containers[service]=d.Id;s.images[service]=d.Image;}await save(s);}
async function up(){
 try{const s=await load();if(Object.keys(s.containers).length===0){await attestResources(s,false);await compose(s,['create']);await recordContainers(s);}await resume(s);return s;}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;}
 for(const img of [nodeImage,pgImage,s3Image,'outfoot-m06a-api:local','outfoot-m06a-worker:local'])await docker(['image','inspect','--format','{{.Id}}',img]);
 await mkdir(dir,{mode:0o700});const token=randomUUID();const s:State={token,project:'outfoot-'+task.toLowerCase()+'-'+token.slice(0,8),ports:{api:await freePort(),pg:await freePort(),s3:await freePort()},systemId:'',containers:{},images:{},composeHash:'',prepared:false,passwords:{},s3:{bootstrap:{accessKeyId:secret().slice(0,24),secretAccessKey:secret()},app:{accessKeyId:secret().slice(0,24),secretAccessKey:secret()}},phoneEncryption:randomBytes(32).toString('base64'),phoneLookup:randomBytes(32).toString('base64'),authSecret:secret()};
 for(const r of ['bootstrap','migrator','api_connection','auth_connection','auth_collector_connection','storage_connection','worker_connection'])s.passwords['outfoot_'+r]=secret();
 await save(s);await certs();
 const labels={'outfoot.task':task,'outfoot.token':s.token};const volumeNames=['pgdata','s3data','pgsecrets','s3secrets','apisecrets','workersecrets'];
 for(const v of volumeNames)await docker(['volume','create','--label','outfoot.task='+task,'--label','outfoot.token='+s.token,s.project+'_'+v]);
 const tls=async(n:string)=>readFile(join(dir,'certs',n),'utf8');
 const bootstrap=[`create role outfoot_owner nologin noinherit;`,`create role outfoot_migrator login noinherit password '${s.passwords.outfoot_migrator}';`,...['api','auth','worker'].map(r=>`create role outfoot_${r} nologin noinherit;`),`grant outfoot_owner to outfoot_migrator;`,`revoke all on database outfoot_m02a from public;`,`grant connect on database outfoot_m02a to outfoot_migrator;`,`alter schema public owner to outfoot_owner;`,`revoke all on schema public from public;`,`create schema outfoot_control;`,`revoke all on schema outfoot_control from public;`,`create table outfoot_control.target_identity(token uuid primary key,system_id text not null);`,`insert into outfoot_control.target_identity select '${s.token}',system_identifier::text from pg_control_system();`,`grant usage on schema outfoot_control to outfoot_migrator;`,`grant select on outfoot_control.target_identity to outfoot_migrator;`,`create schema outfoot_migrations authorization outfoot_owner;`,`set role outfoot_owner;`,`revoke all on schema outfoot_migrations from public;`,`alter default privileges revoke execute on functions from public;`,`alter default privileges revoke all on tables from public;`,`alter default privileges revoke all on sequences from public;`,`create table outfoot_migrations.applied(name text primary key,sha256 text not null check(length(sha256)=64),applied_at timestamptz not null default clock_timestamp());`].join('\n');
 const init=kind==='source'?bootstrap:bootstrap.split('create schema outfoot_migrations')[0]!;
 await copySecrets(s,'pg',{'password':s.passwords.outfoot_bootstrap!,'init.sql':init,'server.crt':await tls('postgres.crt'),'server.key':await tls('postgres.key'),'pg_hba.conf':'local all all trust\nhostssl all all all scram-sha-256\nhostnossl all all all reject\n'},999);
 const c=(x:{accessKeyId:string;secretAccessKey:string})=>({accessKey:x.accessKeyId,secretKey:x.secretAccessKey});
 await copySecrets(s,'s3',{'s3.json':JSON.stringify({identities:[{name:'outfoot-bootstrap',credentials:[c(s.s3.bootstrap)],actions:['Admin','Read','Write','List','Tagging']},{name:'outfoot-app',credentials:[c(s.s3.app)],actions:Object.values(buckets).flatMap(b=>['Read:'+b,'Write:'+b])}]}),'server.crt':await tls('s3.crt'),'server.key':await tls('s3.key')},1000);
 const common={labels,networks:['local'],restart:'no',stop_grace_period:'30s'};
 const app={...common,read_only:true,user:'1000:1000',cap_drop:['ALL'],security_opt:['no-new-privileges:true'],tmpfs:['/tmp:rw,noexec,nosuid,size=33554432,uid=1000,gid=1000'],pids_limit:128,mem_limit:'512m',cpus:1};
 const environment={APP_ENV:'local',AI_MODE:'disabled',FOOTPRINT_MOCK_ENABLED:'true',AI_MOCK_ENABLED:'true'};
 const worker={...app,image:'outfoot-m06a-worker:local',volumes:['workersecrets:/run/outfoot:ro'],environment:{...environment,OUTFOOT_WORKER_DATABASE_CONFIG:'/run/outfoot/worker.json'}};
 const definition={name:s.project,services:{
  postgres:{...common,image:pgImage,ports:[`127.0.0.1:${s.ports.pg}:5432`],volumes:['pgdata:/var/lib/postgresql/data','pgsecrets:/run/outfoot:ro'],logging:{driver:'none'},environment:{POSTGRES_USER:'outfoot_bootstrap',POSTGRES_DB:'outfoot_m02a',POSTGRES_PASSWORD_FILE:'/run/outfoot/password'},command:['postgres','-c','ssl=on','-c','ssl_cert_file=/run/outfoot/server.crt','-c','ssl_key_file=/run/outfoot/server.key','-c','hba_file=/run/outfoot/pg_hba.conf','-c','log_statement=none','-c','log_min_error_statement=panic','-c','log_min_messages=panic','-c','log_parameter_max_length=0','-c','log_parameter_max_length_on_error=0']},
  s3:{...common,image:s3Image,ports:[`127.0.0.1:${s.ports.s3}:8334`],volumes:['s3data:/data','s3secrets:/run/outfoot:ro'],logging:{driver:'none'},command:['server','-dir=/data','-ip=127.0.0.1','-ip.bind=0.0.0.0','-s3','-s3.config=/run/outfoot/s3.json','-s3.port.https=8334','-s3.cert.file=/run/outfoot/server.crt','-s3.key.file=/run/outfoot/server.key','-s3.allowedOrigins=http://127.0.0.1:'+s.ports.api,'-filer','-filer.exposeDirectoryData=false','-master.volumeSizeLimitMB=32','-volume.max=16','-master.telemetry=false']},
  api:{...app,image:'outfoot-m06a-api:local',ports:[`127.0.0.1:${s.ports.api}:8080`],volumes:['apisecrets:/run/outfoot:ro'],environment:{...environment,ALLOWED_ORIGINS:'http://127.0.0.1:'+s.ports.api,OUTFOOT_DATABASE_CONFIG:'/run/outfoot/api.json',OUTFOOT_AUTH_CONFIG:'/run/outfoot/auth.json',OUTFOOT_STORAGE_CONFIG:'/run/outfoot/storage.json',NODE_EXTRA_CA_CERTS:'/run/outfoot/ca.crt',OUTFOOT_PHONE_ENCRYPTION_KEY:s.phoneEncryption,OUTFOOT_PHONE_LOOKUP_KEY:s.phoneLookup}},worker,worker2:worker},
  networks:{local:{internal:false,labels}},volumes:Object.fromEntries(volumeNames.map(v=>[v,{external:true,name:s.project+'_'+v}]))};
 const body=JSON.stringify(definition);s.composeHash=digest(body);await writeFile(join(dir,'compose.json'),body,{mode:0o600});await save(s);
 await compose(s,['create']);await recordContainers(s);await resume(s);return s;
}
async function resume(s:State){
 await attest(s);await compose(s,['start','postgres','s3']);
 let ready=false;for(let i=0;i<60;i++){try{await docker(['exec',s.containers.postgres!,'pg_isready','-U','outfoot_bootstrap','-d','outfoot_m02a']);ready=true;break;}catch{await sleep(500);}}
 if(!ready)throw Error('M06A_DATABASE_START');
 if(!s.systemId){
  await attest(s,['postgres']);
  const marker=await docker(['exec',s.containers.postgres!,'psql','-XAt','-U','outfoot_bootstrap','-d','outfoot_m02a','-c',"select to_regclass('outfoot_control.target_identity')"]);
  if(!marker){
   const count=await docker(['exec',s.containers.postgres!,'psql','-XAt','-U','outfoot_bootstrap','-d','outfoot_m02a','-c',"select count(*) from pg_tables where schemaname not in('pg_catalog','information_schema')"]);
   if(count!=='0')throw Error('M06A_NOT_EMPTY');
   await docker(['exec',s.containers.postgres!,'psql','-X','-v','ON_ERROR_STOP=1','-U','outfoot_bootstrap','-d','outfoot_m02a','-f','/run/outfoot/init.sql']);
  }
 }
 const sql=await connect(s);await sql.end();await save(s);
}
async function prepare(s:State){
 const owner=await connect(s);
 try{
 const files=await Promise.all((await readdir(join(dbRoot,'role-migrations'))).filter(n=>n.endsWith('.sql')).sort().map(async name=>{const source=await readFile(join(dbRoot,'role-migrations',name),'utf8');return{name,source,sha:digest(source)};}));
 await owner.begin(async tx=>{await tx`select pg_advisory_xact_lock(17002,1)`;await tx`create table if not exists outfoot_control.role_migrations(name text primary key,sha256 text not null,applied_at timestamptz not null default now())`;await tx`revoke all on outfoot_control.role_migrations from public`;
 const rows=await tx`select name,sha256 from outfoot_control.role_migrations order by name`;if(rows.some((r,i)=>r.name!==files[i]?.name||r.sha256!==files[i]?.sha))throw Error('M06A_MIGRATION_DRIFT');
 if(kind!=='source'&&rows.length!==files.length)throw Error('M06C_ROLES_NOT_RESTORED');
 for(const f of files.slice(rows.length)){await tx.unsafe(f.source);await tx`insert into outfoot_control.role_migrations(name,sha256) values(${f.name},${f.sha})`;}});
 for(const [role,password] of Object.entries(s.passwords)){if(role==='outfoot_bootstrap'||role==='outfoot_migrator')continue;if(!/^outfoot_[a-z_]+$/.test(role)||!/^[a-f0-9]{64}$/.test(password))throw Error('M06A_SECRET');await owner.unsafe(`alter role ${role} login password '${password}'`);}
 }finally{await owner.end({timeout:2});}
 if(kind==='source'){const migrator=await connect(s,'outfoot_migrator');try{await applyMigrations(migrator,await migrationFiles());}finally{await migrator.end({timeout:2});}}
 const c=await s3Client(s);try{for(const bucket of Object.values(buckets)){
 let ok=false;for(let i=0;i<60;i++){try{await c.send(new HeadBucketCommand({Bucket:bucket}));ok=true;break;}catch{try{await c.send(new CreateBucketCommand({Bucket:bucket}));ok=true;break;}catch{await sleep(500);}}}if(!ok)throw Error('M06A_S3_START');
 await c.send(new PutBucketPolicyCommand({Bucket:bucket,Policy:JSON.stringify({Version:'2012-10-17',Statement:[{Effect:'Deny',Principal:{AWS:['arn:aws:iam::000000000000:user/outfoot-app','arn:aws:iam::outfoot-app:user/outfoot-app']},Action:['s3:DeleteObject','s3:DeleteObjectVersion','s3:PutBucketPolicy','s3:DeleteBucket','s3:ListBucket'],Resource:['arn:aws:s3:::'+bucket,'arn:aws:s3:::'+bucket+'/*']}]})}));
 await c.send(new PutBucketCorsCommand({Bucket:bucket,CORSConfiguration:{CORSRules:[{AllowedOrigins:['http://127.0.0.1:'+s.ports.api],AllowedMethods:['GET','HEAD'],AllowedHeaders:['*'],MaxAgeSeconds:60}]}}));
 }}finally{c.destroy();}
 const bootstrap=await connect(s);try{const [r]=await bootstrap`select * from file_storage.configurations where id='primary-s3'`;if(r&&r.final_bucket!==buckets.final)throw Error('M06A_STORAGE_IDENTITY');if(!r)await bootstrap`insert into file_storage.configurations(id,provider,final_bucket) values('primary-s3','S3',${buckets.final})`;}finally{await bootstrap.end({timeout:2});}
 const ca=await readFile(join(dir,'certs/ca.crt'),'utf8');const base={host:'postgres',port:5432,database:'outfoot_m02a',tls:'verify-full',ca,identityToken:s.token,systemId:s.systemId};const expectedMigrations=(await migrationFiles()).map(({name,sha256})=>({name,sha256}));
 await copySecrets(s,'api',{'api.json':JSON.stringify({...base,username:'outfoot_api_connection',password:s.passwords.outfoot_api_connection,expectedMigrations}),'auth.json':JSON.stringify({...base,password:s.passwords.outfoot_auth_connection,collectorPassword:s.passwords.outfoot_auth_collector_connection,secret:s.authSecret,origin:'http://127.0.0.1:'+s.ports.api,expiresIn:3600,updateAge:60,loginWindowSeconds:60,loginMax:100}),'storage.json':JSON.stringify({configurationId:'primary-s3',endpoint:'https://s3:8334',publicEndpoint:'https://127.0.0.1:'+s.ports.s3,region:'us-east-1',credentials:s.s3.app,quarantineBucket:buckets.quarantine,finalBucket:buckets.final,forcePathStyle:true,allowLoopbackHttp:false,verifierPassword:s.passwords.outfoot_storage_connection,identityToken:s.token,systemId:s.systemId}),'ca.crt':ca},1000);
 await copySecrets(s,'worker',{'worker.json':JSON.stringify({...base,username:'outfoot_worker_connection',password:s.passwords.outfoot_worker_connection,expectedMigrations})},1000);
 s.prepared=true;await save(s);
}
async function stop(s:State){await attest(s);await compose(s,['stop','worker','worker2','api']);await compose(s,['stop','s3','postgres']);}

/** Read-only local preparation gate; never imported by production. */
async function waitServices(s:State){
 if(!s.prepared)throw Error('M06A_NOT_PREPARED');
 const sql=await connect(s);await sql.end({timeout:2});
 const client=await s3Client(s,'app'),deadline=Date.now()+60000;
 try{
  while(Date.now()<deadline){
   let ready=true;
   for(const [bucket,key] of [[buckets.quarantine,'00000000-0000-4000-8000-000000000000/00000000-0000-4000-8000-000000000000/00000000-0000-4000-8000-000000000000'],[buckets.final,'00000000-0000-4000-8000-000000000000/00000000-0000-4000-8000-000000000000/00000000-0000-4000-8000-000000000000/00000000-0000-4000-8000-000000000000']]){
    try{const r=await client.send(new GetObjectCommand({Bucket:bucket,Key:key}));if(r.Body&&'destroy' in r.Body)r.Body.destroy();ready=false;}catch(e){if((e as {name?:string}).name!=='NoSuchKey')ready=false;}
   }
   if(ready)return;await sleep(500);
  }
  throw Error('M06A_STORAGE_NOT_READY');
 }finally{client.destroy();}
}

async function status(s:State){
 await attest(s);const services:Record<string,unknown>={};
 for(const [service,id] of Object.entries(s.containers)){
  const [d]=JSON.parse(await docker(['inspect',id]));
  const lastPoll:Record<string,unknown>={};
  if(service.startsWith('worker'))for(const line of (await docker(['logs','--tail','100',id])).split('\n')){
   try{const e=JSON.parse(line);if(['poll','poll_failed'].includes(e.event)&&['footprint','ai'].includes(e.kind)&&typeof e.at==='string')lastPoll[e.kind]={at:e.at,event:e.event,processed:e.processed===true,stored:e.stored===true};}catch{ /* Only structured allowed fields, never raw logs. */ }
  }
  services[service]={running:d.State.Running,exitCode:d.State.ExitCode,liveness:d.State.Running?d.State.Health?.Status??null:null,...(service.startsWith('worker')?{lastPoll,historicalOnly:!d.State.Running}:{} )};
 }
 return{project:s.project,ports:s.ports,prepared:s.prepared,services};
}

async function recreateApps(s:State){
 await attest(s);await waitServices(s);await compose(s,['stop','api','worker','worker2']);
 await compose(s,['up','-d','--no-deps','--force-recreate','api','worker','worker2']);
 await recordContainers(s);await attest(s);
}

return {dir,nodeImage,pgImage,s3Image,buckets,sleep,command,docker,privateRead,save,load,validateContainer,attest,compose,connect,s3Client,up,prepare,stop,waitServices,status,recreateApps,kind,copySecrets,recordContainers};
}
export type ContainerTarget=ReturnType<typeof createContainerTarget>;
