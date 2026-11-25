/** UI23 only. No imports of M06 target/fixture/cleanup helpers. */
import {createCommandRunner} from './commands.ts';
import {validateAdminAccessMarker} from './target-scope.ts';
import {assertGenerationReservations,type GenerationIdentity} from './admin-access-generation.ts';
import {waitForPostgres} from './postgres-readiness.ts';
import {checkConnectionCertificates} from './admin-access-preflight.ts';
import {mkdir,lstat,realpath,readdir,chmod} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {randomBytes,randomUUID,X509Certificate} from 'node:crypto';
import {createServer} from 'node:net';
import postgres from 'postgres';
import {Agent} from 'node:https';
import {S3Client} from '@aws-sdk/client-s3';
import {root as repositoryRoot,digest} from '../../db/postgres/tools/mapping.ts';
import {checkDirectory,privateRead,privateWrite} from './files.ts';
import {images,services,volumes,roles,tag,certificateExtensions,composeDefinition,validateState,validateSecrets,validateContainer,validateNetwork,type State,type Inspection} from './safety.ts';
export const root=resolve(repositoryRoot);
/** Fixed review scopes only. No arbitrary path, endpoint or existing-state migration. */
export function createReviewTarget(kind:'ui23'|'admin-access'){
 if(kind!=='ui23'&&kind!=='admin-access')throw Error('UI23_TARGET_KIND');
const dir=join(root,kind==='ui23'?'.local/ui23-review':'.local/admin-access-integration');
async function checkScope(s:State){
 const path=join(dir,'scope.json');
 if(kind==='ui23'){
  try{await lstat(path);}catch(error){if((error as NodeJS.ErrnoException).code==='ENOENT')return;throw error;}
  throw Error('UI23_TARGET_SCOPE');
 }
 validateAdminAccessMarker(JSON.parse(await privateRead(path)),{directory:dir,token:s.token,project:s.project});
}
const {command,docker}=createCommandRunner(root);
const sleep=(ms:number)=>new Promise<void>(r=>setTimeout(r,ms));
async function save(s:State,first=false){validateState(s);validateSecrets(s);await checkScope(s);await privateWrite(join(dir,'state.json'),JSON.stringify(s),!first);}
async function load():Promise<State>{
 await checkDirectory(join(root,'.local'));await checkDirectory(dir);
 const s=JSON.parse(await privateRead(join(dir,'state.json'))) as State;validateState(s);validateSecrets(s);await checkScope(s);return s;
}
async function ensureAbsent(){
 if(await realpath(root)!==root)throw Error('UI23_DIRECTORY');await checkDirectory(join(root,'.local'));
 try{await lstat(dir);}catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return;throw e;}throw Error('UI23_ALREADY_EXISTS');
}
async function freePort():Promise<number>{
 const server=createServer();await new Promise<void>((r,e)=>{server.once('error',e);server.listen(0,'127.0.0.1',r);});const p=(server.address() as {port:number}).port;await new Promise<void>((r,e)=>server.close(err=>err?e(err):r()));return p;
}
async function createState(reserved?:readonly GenerationIdentity[]):Promise<State>{
 if(kind==='admin-access'&&!reserved)throw Error('ADMIN_ACCESS_GENERATION_RESERVATIONS');
 const imageIds:Record<string,string>={};for(const [name,image] of Object.entries(images))imageIds[name]=await docker(['image','inspect','--format','{{.Id}}',image]);
 const token=randomUUID(),secret=()=>randomBytes(32).toString('hex');const ports={api:await freePort(),pg:await freePort(),s3:await freePort()};
 if(new Set(Object.values(ports)).size!==3)throw Error('UI23_PORT_COLLISION');
 const s:State={version:1,token,project:'outfoot-ui23-'+token.slice(0,8),ports,systemId:'',prepared:false,containers:{},images:{postgres:imageIds.postgres,s3:imageIds.s3},composeHash:'',files:{},passwords:Object.fromEntries(roles.map(r=>['outfoot_'+r,secret()])),s3:{bootstrap:{accessKeyId:secret(),secretAccessKey:secret()},app:{accessKeyId:secret(),secretAccessKey:secret()}},phoneEncryption:randomBytes(32).toString('base64'),phoneLookup:randomBytes(32).toString('base64'),authSecret:secret(),admin:{organizationId:randomUUID(),userId:randomUUID(),authId:randomUUID(),loginId:'ui23'+token.slice(0,8),password:secret()}};
 validateState(s);validateSecrets(s);if(kind==='admin-access')assertGenerationReservations(s,reserved);await ensureAbsent();await mkdir(dir,{mode:0o700});if(kind==='admin-access'){
  await privateWrite(join(dir,'scope.json'),JSON.stringify({schema:'OUTFOOT_ADMIN_ACCESS_FIXTURE_V1',directory:dir,token:s.token,project:s.project}));
  await privateWrite(join(dir,'generation-reservations.json'),JSON.stringify(reserved!.map(({token,project,systemId,ports})=>({token,project,systemId,ports}))));
 }await save(s,true);return s;
}
async function remember(s:State,path:string){s.files[path]=digest(await privateRead(join(dir,path)));await save(s);}
async function checkFiles(s:State){
 const allowed=/^(?:mvp04-ui-generation\.json|compose\.json|(?:api|auth|storage)\.json|certs\/(?:ca\.(?:crt|key|srl)|(?:postgres|s3)\.(?:key|csr|crt|ext)))$/;
 for(const [name,hash] of Object.entries(s.files)){if(!allowed.test(name)||! /^[a-f0-9]{64}$/.test(hash)||digest(await privateRead(join(dir,name)))!==hash)throw Error('UI23_FILE_DRIFT');}
 if(s.composeHash&&digest(await privateRead(join(dir,'compose.json')))!==s.composeHash)throw Error('UI23_COMPOSE_DRIFT');
 if(s.prepared&&['compose.json','api.json','auth.json','storage.json','certs/ca.crt','certs/postgres.crt','certs/s3.crt'].some(n=>!s.files[n]))throw Error('UI23_FILE_DRIFT');
}
async function certificates(requireValid=true){
 const result:Record<string,{validFrom:string;validTo:string;valid:boolean}>={};
 for(const name of ['ca','postgres','s3']){const c=new X509Certificate(await privateRead(join(dir,'certs',name+'.crt')));const valid=Date.parse(c.validFrom)<=Date.now()&&Date.parse(c.validTo)>Date.now();if(requireValid&&!valid)throw Error('UI23_TLS_EXPIRED');result[name]={validFrom:c.validFrom,validTo:c.validTo,valid};}return result;
}
async function createCertificates(s:State){
 await checkScope(s);
 const certDir=join(dir,'certs');await mkdir(certDir,{mode:0o700});
 await command('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','7','-subj','/CN=OUTFOOT UI23 synthetic CA','-keyout',join(certDir,'ca.key'),'-out',join(certDir,'ca.crt')]);
 for(const name of services){await command('openssl',['req','-newkey','rsa:2048','-nodes','-subj','/CN='+name,'-keyout',join(certDir,name+'.key'),'-out',join(certDir,name+'.csr')]);await privateWrite(join(certDir,name+'.ext'),certificateExtensions(name));await command('openssl',['x509','-req','-in',join(certDir,name+'.csr'),'-CA',join(certDir,'ca.crt'),'-CAkey',join(certDir,'ca.key'),'-CAserial',join(certDir,'ca.srl'),'-CAcreateserial','-days','7','-extfile',join(certDir,name+'.ext'),'-out',join(certDir,name+'.crt')]);}
 for(const name of await readdir(certDir)){await chmod(join(certDir,name),0o600);await remember(s,'certs/'+name);}await certificates();
}
async function attestVolumes(s:State){
 await checkScope(s);
 for(const name of volumes){const [v]=JSON.parse(await docker(['volume','inspect',s.project+'_'+name]));if(v.Name!==s.project+'_'+name||v.Driver!=='local'||v.Labels?.['outfoot.task']!=='UI23'||v.Labels?.['outfoot.token']!==s.token||Object.keys(v.Options??{}).length)throw Error('UI23_VOLUME');}
}
async function attest(s:State){
 validateState(s);await checkScope(s);await checkFiles(s);await attestVolumes(s);
 const [n]=JSON.parse(await docker(['network','inspect',s.project+'_local']));validateNetwork(s,n);
 for(const service of services){if(!s.containers[service])throw Error('UI23_INCOMPLETE');const [c]=JSON.parse(await docker(['inspect','--type','container',s.containers[service]!]));validateContainer(s,service,c);}
}
async function compose(s:State,args:string[]){await checkScope(s);return docker(['compose','--project-name',s.project,'--file',join(dir,'compose.json'),...args]);}
async function copySecrets(s:State,kind:'pg'|'s3',files:Record<string,string>,uid:number){
 await attestVolumes(s);const input=join(dir,'prepared-'+kind);await mkdir(input,{mode:0o700});for(const [name,value] of Object.entries(files))await privateWrite(join(input,name),value);
 await docker(['run','--rm','--pull=never','--network','none','--label','outfoot.task=UI23','--label','outfoot.token='+s.token,'--mount','type=bind,src='+input+',dst=/in,readonly','--mount','type=volume,src='+s.project+'_'+kind+'secrets,dst=/out',images.node,'node','--input-type=module','-e',`import{readdir,copyFile,chmod,chown}from'node:fs/promises';for(const n of await readdir('/in')){await copyFile('/in/'+n,'/out/'+n);await chmod('/out/'+n,0o600);await chown('/out/'+n,${uid},${uid});}await chmod('/out',0o700);await chown('/out',${uid},${uid});`]);
}
async function provisionContainers(s:State){
 await checkScope(s);
 for(const service of services){const tags=(await docker(['image','ls','--format','{{.Repository}}:{{.Tag}}'])).split('\n');if(tags.includes(tag(s,service)))throw Error('UI23_IMAGE_EXISTS');await docker(['image','tag',images[service],tag(s,service)]);}
 for(const name of volumes){const names=(await docker(['volume','ls','--format','{{.Name}}'])).split('\n');if(names.includes(s.project+'_'+name))throw Error('UI23_VOLUME_EXISTS');await docker(['volume','create','--label','outfoot.task=UI23','--label','outfoot.token='+s.token,s.project+'_'+name]);}
}
async function createContainers(s:State){
 const networks=(await docker(['network','ls','--format','{{.Name}}'])).split('\n');if(networks.includes(s.project+'_local'))throw Error('UI23_NETWORK_EXISTS');
 const existing=await docker(['ps','-aq','--filter','label=com.docker.compose.project='+s.project]);if(existing)throw Error('UI23_CONTAINER_EXISTS');
 const body=JSON.stringify(composeDefinition(s));s.composeHash=digest(body);await privateWrite(join(dir,'compose.json'),body);await remember(s,'compose.json');
 await compose(s,['create','--pull','never','postgres','s3']);
 for(const service of services){const id=await compose(s,['ps','-a','-q',service]);const [d]=JSON.parse(await docker(['inspect','--type','container',id])) as Inspection[];s.containers[service]=d.Id;validateContainer(s,service,d);await save(s);}
 await attest(s);
}
async function connect(s:State,user='outfoot_bootstrap',readOnly=false){
 await attest(s);await checkConnectionCertificates(kind,certificates);if(!roles.some(r=>'outfoot_'+r===user))throw Error('UI23_ROLE');
 const sql=postgres({host:'127.0.0.1',port:s.ports.pg,database:'outfoot_m02a',username:user,password:s.passwords[user],ssl:{rejectUnauthorized:true,ca:await privateRead(join(dir,'certs/ca.crt'))},max:1,prepare:false,connect_timeout:3,onnotice:()=>{},connection:{statement_timeout:15000,lock_timeout:5000,application_name:'outfoot-ui23-tool',...(readOnly?{default_transaction_read_only:true}:{})}});
 try{const [r]=await sql`select token::text,system_id from outfoot_control.target_identity`;if(r?.token!==s.token||s.systemId&&s.systemId!==r.system_id)throw Error('UI23_DATABASE_IDENTITY');if(user==='outfoot_bootstrap'){const [actual]=await sql`select system_identifier::text id from pg_control_system()`;if(actual?.id!==r.system_id)throw Error('UI23_DATABASE_IDENTITY');}s.systemId=r.system_id;return sql;}catch(e){await sql.end({timeout:1});throw e;}
}
async function resume(s:State){
 await attest(s);await certificates();await compose(s,['start','postgres','s3']);
 await waitForPostgres(s.containers.postgres!,docker,sleep);
 if(!s.systemId){const marker=await docker(['exec',s.containers.postgres!,'psql','-XAt','-U','outfoot_bootstrap','-d','outfoot_m02a','-c',"select to_regclass('outfoot_control.target_identity')"]);if(!marker){const count=await docker(['exec',s.containers.postgres!,'psql','-XAt','-U','outfoot_bootstrap','-d','outfoot_m02a','-c',"select count(*) from pg_tables where schemaname not in('pg_catalog','information_schema')"]);if(count!=='0')throw Error('UI23_NOT_EMPTY');await docker(['exec',s.containers.postgres!,'psql','-X','-v','ON_ERROR_STOP=1','-U','outfoot_bootstrap','-d','outfoot_m02a','-f','/run/outfoot/init.sql']);}}
 const sql=await connect(s);await sql.end({timeout:2});await save(s);
}
async function s3Client(s:State){await attest(s);await certificates();return new S3Client({endpoint:'https://127.0.0.1:'+s.ports.s3,region:'us-east-1',forcePathStyle:true,credentials:s.s3.bootstrap,maxAttempts:1,requestChecksumCalculation:'WHEN_REQUIRED',responseChecksumValidation:'WHEN_REQUIRED',requestHandler:{httpsAgent:new Agent({ca:await privateRead(join(dir,'certs/ca.crt')),rejectUnauthorized:true}),requestTimeout:5000,connectionTimeout:2000}});}

 return {kind,root,dir,command,docker,sleep,save,load,ensureAbsent,createState,remember,checkFiles,certificates,createCertificates,attestVolumes,attest,compose,copySecrets,provisionContainers,createContainers,connect,resume,s3Client};
}
export type ReviewTarget=ReturnType<typeof createReviewTarget>;
export const {dir,command,docker,sleep,save,load,ensureAbsent,createState,remember,checkFiles,certificates,createCertificates,attestVolumes,attest,compose,copySecrets,provisionContainers,createContainers,connect,resume,s3Client}=createReviewTarget('ui23');
