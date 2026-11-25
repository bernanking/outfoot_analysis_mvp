/** Pure UI23 contracts. Importing this module never accesses an environment. */
import {diagnostic} from './errors.ts';
import {join} from 'node:path';
export type Service='postgres'|'s3';
export type State={
 version:1;token:string;project:string;ports:{api:number;pg:number;s3:number};systemId:string;prepared:boolean;
 containers:Partial<Record<Service,string>>;images:Record<Service,string>;composeHash:string;files:Record<string,string>;
 passwords:Record<string,string>;s3:{bootstrap:{accessKeyId:string;secretAccessKey:string};app:{accessKeyId:string;secretAccessKey:string}};
 phoneEncryption:string;phoneLookup:string;authSecret:string;
 admin:{organizationId:string;userId:string;authId:string;loginId:string;password:string};
};
export const roles=['bootstrap','migrator','api_connection','auth_connection','auth_collector_connection','storage_connection','worker_connection'] as const;
export const services:Service[]=['postgres','s3'];
export const volumes=['pgdata','s3data','pgsecrets','s3secrets'];
export const buckets={quarantine:'outfoot-ui23-quarantine',final:'outfoot-ui23-final'};
export const images={
 node:'node:24.22.0-bookworm-slim@sha256:a5f4366e834695d5f363b920c104953a535d3a9864d1bdf74566a0ebe01daee5',
 postgres:'postgres:17.11-bookworm@sha256:3645570cccdfa447589da9f57dd740faa29b30938e861289a5574b6ca6b03826',
 s3:'chrislusf/seaweedfs:4.48@sha256:4e61d15fd35994cb1e43e1e553dff106794841fd9a99ade2fc8c8bfce4d7872d',
};
const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
export function validateState(s:State):void{
 if(!s||s.version!==1||!uuid.test(s.token)||s.project!=='outfoot-ui23-'+s.token.slice(0,8)||typeof s.prepared!=='boolean'||!/^\d*$/.test(s.systemId)||!s.ports||!s.containers||!s.images||!s.files)throw Error('UI23_STATE');
 const ports=Object.values(s.ports);
 if(Object.keys(s.ports).sort().join(',')!=='api,pg,s3'||ports.length!==3||new Set(ports).size!==3||ports.some(p=>!Number.isInteger(p)||p<1024||p>65535)||Object.keys(s.containers).some(n=>!services.includes(n as Service)))throw Error('UI23_STATE');
 if(services.some(n=>!/^sha256:[a-f0-9]{64}$/.test(s.images[n]))||!(/^[a-f0-9]{64}$/.test(s.composeHash)||!s.prepared&&s.composeHash===''))throw Error('UI23_STATE');
 if(Object.values(s.containers).some(id=>typeof id!=='string'||! /^[a-f0-9]{64}$/.test(id)))throw Error('UI23_STATE');
 if(s.prepared&&(!s.systemId||services.some(n=>typeof s.containers[n]!=='string'||!s.containers[n])))throw Error('UI23_STATE');
}
export function validateSecrets(s:State):void{
 const hex=(x:unknown)=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
 if(!s.passwords||Object.keys(s.passwords).sort().join(',')!==roles.map(r=>'outfoot_'+r).sort().join(',')||Object.values(s.passwords).some(v=>!hex(v))||!hex(s.authSecret)||!s.s3||[s.s3.bootstrap,s.s3.app].some(c=>!c||!hex(c.accessKeyId)||!hex(c.secretAccessKey))||[s.phoneEncryption,s.phoneLookup].some(v=>typeof v!=='string'||! /^[A-Za-z0-9+/]{43}=$/.test(v))||s.phoneEncryption===s.phoneLookup)throw Error('UI23_SECRET');
 if(!s.admin||[s.admin.organizationId,s.admin.userId,s.admin.authId].some(v=>!uuid.test(v))||s.admin.loginId!=='ui23'+s.token.slice(0,8)||!hex(s.admin.password))throw Error('UI23_SECRET');
}
// postgres wraps an IP socket without servername; Node then verifies localhost.
// Keep the transport pinned to 127.0.0.1 and certificate/CA validation enabled.
export function certificateExtensions(service:Service):string{return 'subjectAltName=DNS:'+service+(service==='postgres'?',DNS:localhost':'')+',IP:127.0.0.1\nextendedKeyUsage=serverAuth\n';}
export function tag(s:State,service:Service){return `outfoot-ui23-${service}:${s.token.slice(0,8)}`;}
export function composeDefinition(s:State){
 const labels={'outfoot.task':'UI23','outfoot.token':s.token};
 const common={labels,networks:['local'],restart:'no',logging:{driver:'none'}};
 return {name:s.project,services:{
  postgres:{...common,image:tag(s,'postgres'),ports:[`127.0.0.1:${s.ports.pg}:5432`],volumes:['pgdata:/var/lib/postgresql/data','pgsecrets:/run/outfoot:ro'],environment:{POSTGRES_USER:'outfoot_bootstrap',POSTGRES_DB:'outfoot_m02a',POSTGRES_PASSWORD_FILE:'/run/outfoot/password'},command:['postgres','-c','ssl=on','-c','ssl_cert_file=/run/outfoot/server.crt','-c','ssl_key_file=/run/outfoot/server.key','-c','hba_file=/run/outfoot/pg_hba.conf','-c','log_statement=none','-c','log_min_error_statement=panic','-c','log_min_messages=panic','-c','log_parameter_max_length=0','-c','log_parameter_max_length_on_error=0']},
  s3:{...common,image:tag(s,'s3'),ports:[`127.0.0.1:${s.ports.s3}:8334`],volumes:['s3data:/data','s3secrets:/run/outfoot:ro'],command:['server','-dir=/data','-ip=127.0.0.1','-ip.bind=0.0.0.0','-s3','-s3.config=/run/outfoot/s3.json','-s3.port.https=8334','-s3.cert.file=/run/outfoot/server.crt','-s3.key.file=/run/outfoot/server.key','-s3.allowedOrigins=http://127.0.0.1:'+s.ports.api,'-filer','-filer.exposeDirectoryData=false','-master.volumeSizeLimitMB=32','-volume.max=16','-master.telemetry=false']},
 },networks:{local:{internal:false,labels}},volumes:Object.fromEntries(volumes.map(v=>[v,{external:true,name:s.project+'_'+v}]))};
}
export type NetworkInspection={Name:string;Driver:string;Internal:boolean;Labels?:Record<string,string>};
export function validateNetwork(s:State,n:NetworkInspection):void{
 if(n.Name!==s.project+'_local'||n.Labels?.['outfoot.task']!=='UI23'||n.Labels?.['outfoot.token']!==s.token||n.Driver!=='bridge'||n.Internal!==false)throw Error('UI23_NETWORK');
}
export type Inspection={Id:string;Image:string;Config:{Labels:Record<string,string>};HostConfig:{Privileged:boolean;NetworkMode:string;PortBindings:Record<string,{HostIp:string;HostPort:string}[]>};NetworkSettings:{Networks:Record<string,unknown>};Mounts:{Type:string;Name?:string;Destination?:string;RW?:boolean}[]};
export function validateContainer(s:State,service:Service,d:Inspection):void{
 const port=service==='postgres'?'5432/tcp':'8334/tcp',hostPort=String(service==='postgres'?s.ports.pg:s.ports.s3),prefix=service==='postgres'?'pg':'s3';
 const mounts=d.Mounts;
 if(d.Id!==s.containers[service]||d.Image!==s.images[service]||d.Config?.Labels?.['outfoot.task']!=='UI23'||d.Config.Labels['outfoot.token']!==s.token||d.Config.Labels['com.docker.compose.project']!==s.project||d.Config.Labels['com.docker.compose.service']!==service||d.HostConfig?.Privileged||d.HostConfig?.NetworkMode!==s.project+'_local'||Object.keys(d.NetworkSettings?.Networks??{}).join(',')!==s.project+'_local'||JSON.stringify(d.HostConfig.PortBindings)!==JSON.stringify({[port]:[{HostIp:'127.0.0.1',HostPort:hostPort}]})||mounts?.length!==2||!mounts.some(m=>m.Type==='volume'&&m.Name===s.project+'_'+prefix+'data'&&m.Destination===(service==='postgres'?'/var/lib/postgresql/data':'/data')&&m.RW===true)||!mounts.some(m=>m.Type==='volume'&&m.Name===s.project+'_'+prefix+'secrets'&&m.Destination==='/run/outfoot'&&m.RW===false))throw Error('UI23_CONTAINER');
}
export function apiEnvironment(s:State,dir:string,webRoot:string):NodeJS.ProcessEnv{
 return {APP_ENV:'local',PORT:String(s.ports.api),OUTFOOT_BIND_HOST:'127.0.0.1',AI_MODE:'disabled',AI_MOCK_ENABLED:'false',FOOTPRINT_MOCK_ENABLED:'false',ALLOWED_ORIGINS:'http://127.0.0.1:'+s.ports.api,OUTFOOT_DATABASE_CONFIG:join(dir,'api.json'),OUTFOOT_AUTH_CONFIG:join(dir,'auth.json'),OUTFOOT_STORAGE_CONFIG:join(dir,'storage.json'),NODE_EXTRA_CA_CERTS:join(dir,'certs/ca.crt'),OUTFOOT_PHONE_ENCRYPTION_KEY:s.phoneEncryption,OUTFOOT_PHONE_LOOKUP_KEY:s.phoneLookup,OUTFOOT_WEB_ROOT:webRoot};
}
export type Action='prepare'|'up'|'serve'|'status'|'stop';
export type Command=Action|'diagnose'|'recover-stop'|'recreate'|'prepare-second-org';
export function parseAction(args:string[]):Command{
 if(args.length!==1||!['prepare','up','serve','status','stop','diagnose','recover-stop','recreate','prepare-second-org'].includes(args[0]))throw Error('UI23_COMMAND');return args[0] as Command;
}
export function publicState(s:State){return {project:s.project,ports:s.ports,prepared:s.prepared,systemId:s.systemId};}
export function safeError(error:unknown){return diagnostic(error).code;}

export function localDockerEndpoint(value:string):string{
 if(!/^unix:\/\/\/[A-Za-z0-9_./-]+\.sock$/.test(value)||value.includes('..')||value.includes('\n'))throw Error('UI23_DOCKER_ENDPOINT');return value;
}
