import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdir,readFile,writeFile,lstat,realpath} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {randomBytes,randomUUID} from 'node:crypto';
import postgres from 'postgres';

const exec=promisify(execFile);
export const root=fileURLToPath(new URL('../../../',import.meta.url));
export const dir=join(root,'.local/auth-poc-m03a');
export const image='postgres:17.11-bookworm';
export type State={token:string;name:string;containerId:string;imageId:string;volume:string;port:number;systemId:string};
type Inspection={Id:string;Image:string;Config:{Labels:Record<string,string>};HostConfig:{NetworkMode:string};NetworkSettings:{Ports:Record<string,{HostIp:string;HostPort:string}[]|null>};Mounts:{Type:string;Name?:string;Destination:string}[]};
export function validateTarget(s:State,d:Inspection){
 const bindings=d.NetworkSettings.Ports['5432/tcp'];
 if(!/^outfoot-m03a-[a-f0-9]{8}$/.test(s.name)||s.volume!==s.name||!/^\w{8}-[\w-]{27}$/.test(s.token)||
  d.Id!==s.containerId||!/^\w{64}$/.test(s.containerId)||d.Image!==s.imageId||d.Config.Labels['outfoot.task']!=='M03A'||d.Config.Labels['outfoot.token']!==s.token||d.HostConfig.NetworkMode!=='bridge'||
  bindings?.length!==1||bindings[0]?.HostIp!=='127.0.0.1'||bindings[0]?.HostPort!==String(s.port)||!Number.isInteger(s.port)||s.port<1024||s.port>65535||
  !d.Mounts.some(x=>x.Type==='volume'&&x.Name===s.volume&&x.Destination==='/var/lib/postgresql/data'))throw Error('TARGET_MISMATCH');
}
export function validateIdentity(s:State,r:{token:string;system_id:string;database:string;version:number}){
 if(r.token!==s.token||r.system_id!==s.systemId||r.database!=='outfoot_m03a'||Math.floor(r.version/10000)!==17)throw Error('TARGET_MISMATCH');
}
export function safeError(e:unknown){const x=e as {code?:string;message?:string};return ['TARGET_MISMATCH','STATE_UNSAFE','SCHEMA_DRIFT','BUSY','NOT_READY'].includes(x?.message??'')?x.message!:'POC_FAILED'+(/^[A-Z0-9]{5}$/.test(x?.code??'')?':'+x.code:'');}
export async function docker(args:string[]){return (await exec('docker',args,{timeout:120000,maxBuffer:2**20})).stdout.trim();}
export async function readPrivate(name:string){
 const p=join(dir,name),s=await lstat(p);
 if(!s.isFile()||s.isSymbolicLink()||(s.mode&0o077)!==0||s.uid!==process.getuid?.())throw Error('STATE_UNSAFE');
 return readFile(p,'utf8');
}
async function attest(s:State){
 const [d]=JSON.parse(await docker(['inspect',s.containerId]));validateTarget(s,d);
 const [v]=JSON.parse(await docker(['volume','inspect',s.volume]));
 if(v.Labels['outfoot.task']!=='M03A'||v.Labels['outfoot.token']!==s.token)throw Error('TARGET_MISMATCH');
}
export async function loadTarget(){
 if(await realpath(dir)!==dir)throw Error('STATE_UNSAFE');
 const s=JSON.parse(await readPrivate('state.json')) as State;await attest(s);return s;
}
export async function connect(s:State){
 await attest(s);
 const sql=postgres({host:'127.0.0.1',port:s.port,database:'outfoot_m03a',user:'poc_bootstrap',password:(await readPrivate('poc_bootstrap.secret')).trim(),max:1,prepare:false,connect_timeout:3,idle_timeout:3,onnotice:()=>{},connection:{application_name:'outfoot-m03a-control',statement_timeout:5000,lock_timeout:1500}});
 try{const [r]=await sql`select token,system_id,current_database() as database,current_setting('server_version_num')::int as version,(select system_identifier::text from pg_control_system()) as actual_system_id from poc_control.identity`;validateIdentity(s,r as Parameters<typeof validateIdentity>[1]);if(r.actual_system_id!==s.systemId)throw Error('TARGET_MISMATCH');return sql;}
 catch(e){await sql.end({timeout:1});throw e;}
}
export async function up(){
 const imageId=await docker(['image','inspect','--format','{{.Id}}',image]);
 try{
  const s=JSON.parse(await readPrivate('state.json')) as State;
  const [d]=JSON.parse(await docker(['inspect',s.containerId]));
  if(!/^outfoot-m03a-[a-f0-9]{8}$/.test(s.name)||s.volume!==s.name||d.Id!==s.containerId||d.Image!==s.imageId||d.Config.Labels['outfoot.task']!=='M03A'||d.Config.Labels['outfoot.token']!==s.token||d.HostConfig.NetworkMode!=='bridge'||d.HostConfig.PortBindings['5432/tcp']?.length!==1||d.HostConfig.PortBindings['5432/tcp']?.[0]?.HostIp!=='127.0.0.1'||!d.Mounts.some((m:{Type:string;Name:string;Destination:string})=>m.Type==='volume'&&m.Name===s.volume&&m.Destination==='/var/lib/postgresql/data'))throw Error('TARGET_MISMATCH');
  const [v]=JSON.parse(await docker(['volume','inspect',s.volume]));
  if(v.Labels['outfoot.task']!=='M03A'||v.Labels['outfoot.token']!==s.token)throw Error('TARGET_MISMATCH');
  if(!d.State.Running)await docker(['start',s.containerId]);
  const [r]=JSON.parse(await docker(['inspect',s.containerId]));s.port=Number(r.NetworkSettings.Ports['5432/tcp'][0].HostPort);
  await attest(s);await writeFile(join(dir,'state.json'),JSON.stringify(s),{mode:0o600});
  for(let i=0;i<40;i++){try{const sql=await connect(s);await sql.end();return s;}catch{await new Promise(r=>setTimeout(r,250));}}
  throw Error('NOT_READY');
 }catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;}
 await mkdir(join(root,'.local'),{recursive:true,mode:0o700});await mkdir(dir,{mode:0o700});
 const token=randomUUID(),name='outfoot-m03a-'+token.slice(0,8);
 const roles=['poc_bootstrap','poc_migrator','poc_auth','poc_api','poc_collector'];
 const passwords=Object.fromEntries(roles.map(r=>[r,randomBytes(32).toString('hex')]));
 for(const role of roles)await writeFile(join(dir,role+'.secret'),passwords[role]!,{mode:0o600,flag:'wx'});
 await writeFile(join(dir,'auth.secret'),randomBytes(48).toString('hex'),{mode:0o600,flag:'wx'});
 const bootstrap=[
  'create role poc_owner nologin noinherit;',
  ...roles.slice(1).map(r=>`create role ${r} login noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls password '${passwords[r]}';`),
  'grant poc_owner to poc_migrator;',
  'revoke all on database outfoot_m03a from public;',
  'grant connect on database outfoot_m03a to poc_migrator,poc_auth,poc_api,poc_collector;',
  'revoke all on schema public from public;',
  'create schema poc_control;revoke all on schema poc_control from public;',
  'create table poc_control.identity(token uuid primary key,system_id text not null);',
  `insert into poc_control.identity select '${token}',system_identifier::text from pg_control_system();`,
  'grant usage on schema poc_control to poc_migrator,poc_auth,poc_api,poc_collector;',
  'grant select on poc_control.identity to poc_migrator,poc_auth,poc_api,poc_collector;',
  'create schema poc_auth authorization poc_owner;create schema poc_app authorization poc_owner;create schema poc_audit authorization poc_owner;',
  'set role poc_owner;alter default privileges revoke execute on functions from public;alter default privileges revoke all on tables from public;',
 ].join('\n');
 await writeFile(join(dir,'bootstrap.sql'),bootstrap,{mode:0o600,flag:'wx'});
 const s:State={token,name,volume:name,containerId:'',imageId,port:0,systemId:''};
 await writeFile(join(dir,'state.json'),JSON.stringify(s),{mode:0o600,flag:'wx'});
 await docker(['volume','create','--label','outfoot.task=M03A','--label','outfoot.token='+token,name]);
 s.containerId=await docker(['run','-d','--name',name,'--label','outfoot.task=M03A','--label','outfoot.token='+token,'--network','bridge','-p','127.0.0.1::5432','--mount',`type=volume,src=${name},dst=/var/lib/postgresql/data`,'--mount',`type=bind,src=${dir},dst=/run/outfoot,readonly`,'--mount',`type=bind,src=${join(dir,'bootstrap.sql')},dst=/docker-entrypoint-initdb.d/001.sql,readonly`,'-e','POSTGRES_USER=poc_bootstrap','-e','POSTGRES_DB=outfoot_m03a','-e','POSTGRES_PASSWORD_FILE=/run/outfoot/poc_bootstrap.secret',imageId,'-c','log_statement=none','-c','log_min_error_statement=panic','-c','log_min_messages=panic','-c','log_parameter_max_length=0','-c','log_parameter_max_length_on_error=0']);
 const [d]=JSON.parse(await docker(['inspect',s.containerId]));s.port=Number(d.NetworkSettings.Ports['5432/tcp'][0].HostPort);
 await writeFile(join(dir,'state.json'),JSON.stringify(s),{mode:0o600});
 for(let i=0;i<60;i++){
  try{s.systemId=await docker(['exec',s.containerId,'psql','-XAt','-U','poc_bootstrap','-d','outfoot_m03a','-c','select system_id from poc_control.identity']);const sql=await connect(s);await sql.end();await writeFile(join(dir,'state.json'),JSON.stringify(s),{mode:0o600});return s;}
  catch{await new Promise(r=>setTimeout(r,250));}
 }
 throw Error('NOT_READY');
}
