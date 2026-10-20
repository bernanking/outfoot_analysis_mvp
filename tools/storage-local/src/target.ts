import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdir,readFile,writeFile,lstat,realpath} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {randomUUID,randomBytes,createHash} from 'node:crypto';
import {S3Client,CreateBucketCommand,HeadBucketCommand,PutBucketPolicyCommand} from '@aws-sdk/client-s3';
export const root=fileURLToPath(new URL('../../../',import.meta.url));
export const dir=join(root,'.local/storage-m04a'),configDir=join(dir,'config');
export const image='chrislusf/seaweedfs:4.48@sha256:4e61d15fd35994cb1e43e1e553dff106794841fd9a99ade2fc8c8bfce4d7872d';
export const buckets={quarantine:'outfoot-m04a-quarantine',final:'outfoot-m04a-final',control:'outfoot-m04a-control'};
export type State={token:string;containerId:string;imageId:string;volume:string;port:number;configHash:string};
type Inspection={Id:string;Image:string;Config:{Labels:Record<string,string>};HostConfig:{NetworkMode:string;PortBindings:Record<string,unknown>};Mounts:{Type:string;Name?:string;Source?:string;Destination:string;RW?:boolean}[];NetworkSettings:{Ports:Record<string,{HostIp:string;HostPort:string}[]|null>};State?:{Running:boolean}};
const hash=(s:string)=>createHash('sha256').update(s).digest('hex');
const exec=promisify(execFile);
export async function docker(args:string[]){try{return (await exec('docker',args,{timeout:45000,maxBuffer:4*1024*1024})).stdout.trim();}catch{throw Error('LOCAL_S3_DOCKER_FAILED');}}
export function validateInspection(s:State,d:Inspection,configPath:string){
 const ports=d.NetworkSettings.Ports['8333/tcp'];
 if(d.Id!==s.containerId||d.Image!==s.imageId||d.Config.Labels['outfoot.task']!=='M04A'||d.Config.Labels['outfoot.token']!==s.token||d.HostConfig.NetworkMode!=='bridge'||
 !d.Mounts.some(m=>m.Type==='volume'&&m.Name===s.volume&&m.Destination==='/data')||!d.Mounts.some(m=>m.Type==='bind'&&m.Source===configPath&&m.Destination==='/run/outfoot'&&m.RW===false)||
 ports?.length!==1||ports[0]?.HostIp!=='127.0.0.1'||ports[0]?.HostPort!==String(s.port)||Object.entries(d.NetworkSettings.Ports).some(([p,v])=>p!=='8333/tcp'&&v?.length))throw Error('LOCAL_S3_TARGET_MISMATCH');
}
async function privateRead(path:string){const st=await lstat(path);if(!st.isFile()||st.isSymbolicLink()||(st.mode&0o077)!==0||st.uid!==process.getuid?.())throw Error('LOCAL_S3_PRIVATE_STATE');return readFile(path,'utf8');}
async function state(){if(await realpath(dir)!==dir||await realpath(configDir)!==configDir)throw Error('LOCAL_S3_PRIVATE_STATE');const s=JSON.parse(await privateRead(join(dir,'state.json'))) as State;if(!/^[a-f0-9-]{36}$/.test(s.token)||!/^outfoot-m04a-[a-f0-9]{8}$/.test(s.volume)||!/^[a-f0-9]{64}$/.test(s.containerId))throw Error('LOCAL_S3_PRIVATE_STATE');return s;}
async function identity(s:State,running=true){
 const [d]=JSON.parse(await docker(['inspect',s.containerId])) as Inspection[];
 if(!d)throw Error('LOCAL_S3_TARGET_MISMATCH');
 // Validate immutable ownership and bindings even while stopped; assigned ephemeral port is refreshed on resume.
 const currentPort=d.State?.Running?Number(d.NetworkSettings.Ports['8333/tcp']?.[0]?.HostPort):s.port;
 const normalized={...d,NetworkSettings:{Ports:{...d.NetworkSettings.Ports,'8333/tcp':d.State?.Running?d.NetworkSettings.Ports['8333/tcp']:[{HostIp:'127.0.0.1',HostPort:String(s.port)}]}}};
 validateInspection({...s,port:currentPort},normalized,configDir);
 const binding=d.HostConfig.PortBindings['8333/tcp'] as {HostIp:string}[]|undefined;
 if(binding?.length!==1||binding[0]?.HostIp!=='127.0.0.1'||Object.keys(d.HostConfig.PortBindings).some(k=>k!=='8333/tcp'))throw Error('LOCAL_S3_TARGET_MISMATCH');
 const [v]=JSON.parse(await docker(['volume','inspect',s.volume]));
 if(v?.Labels?.['outfoot.task']!=='M04A'||v.Labels['outfoot.token']!==s.token||hash(await privateRead(join(configDir,'s3.json')))!==s.configHash)throw Error('LOCAL_S3_TARGET_MISMATCH');
 if(running){if(!d.State?.Running)throw Error('LOCAL_S3_STOPPED');if(currentPort!==s.port)throw Error('LOCAL_S3_TARGET_MISMATCH');const marker=await docker(['exec',s.containerId,'cat','/data/outfoot-owner']);if(marker!==s.token)throw Error('LOCAL_S3_TARGET_MISMATCH');}
 return d;
}
export async function loadTarget(){const s=await state();await identity(s);return s;}
type Credentials={accessKeyId:string;secretAccessKey:string};
export async function options(s:State,who:'app'|'bootstrap'='app'){
 await identity(s);const secrets=JSON.parse(await privateRead(join(dir,'credentials.json'))) as Record<string,Credentials>;
 return {endpoint:'http://127.0.0.1:'+s.port,region:'us-east-1',credentials:secrets[who]!,forcePathStyle:true,allowLoopbackHttp:true,quarantineBucket:buckets.quarantine,finalBucket:buckets.final};
}
export async function client(s:State,who:'app'|'bootstrap'='app'){return new S3Client({...await options(s,who),maxAttempts:1,requestChecksumCalculation:'WHEN_REQUIRED',responseChecksumValidation:'WHEN_REQUIRED',requestHandler:{connectionTimeout:1500,requestTimeout:5000}});}
export async function up(){
 let s:State;
 try{s=await state();const d=await identity(s,false);if(!d.State?.Running)await docker(['start',s.containerId]);}
 catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;
  await mkdir(join(root,'.local'),{recursive:true,mode:0o700});await mkdir(dir,{mode:0o700});await mkdir(configDir,{mode:0o700});
  const token=randomUUID(),volume='outfoot-m04a-'+token.slice(0,8),imageId=await docker(['image','inspect','--format','{{.Id}}',image]);
  const cred=()=>({accessKeyId:randomBytes(12).toString('hex'),secretAccessKey:randomBytes(32).toString('hex')});const credentials={bootstrap:cred(),app:cred()};
  await writeFile(join(dir,'credentials.json'),JSON.stringify(credentials),{mode:0o600,flag:'wx'});
  const seaweed=(c:Credentials)=>({accessKey:c.accessKeyId,secretKey:c.secretAccessKey});
  const config=JSON.stringify({identities:[{name:'outfoot-bootstrap',credentials:[seaweed(credentials.bootstrap)],actions:['Admin','Read','Write','List','Tagging']},{name:'outfoot-app',credentials:[seaweed(credentials.app)],actions:['Read:'+buckets.quarantine,'Write:'+buckets.quarantine,'Read:'+buckets.final,'Write:'+buckets.final]}]});
  await writeFile(join(configDir,'s3.json'),config,{mode:0o600,flag:'wx'});
  await docker(['volume','create','--label','outfoot.task=M04A','--label','outfoot.token='+token,volume]);
  const containerId=await docker(['create','--name',volume,'--label','outfoot.task=M04A','--label','outfoot.token='+token,'--network','bridge','-p','127.0.0.1::8333','--mount','type=volume,src='+volume+',dst=/data','--mount','type=bind,src='+configDir+',dst=/run/outfoot,readonly','--log-driver','none',image,'server','-dir=/data','-ip=127.0.0.1','-ip.bind=0.0.0.0','-s3','-s3.config=/run/outfoot/s3.json','-s3.allowedOrigins=http://127.0.0.1:1','-filer','-filer.exposeDirectoryData=false','-master.volumeSizeLimitMB=32','-volume.max=16']);
  s={token,containerId,imageId,volume,port:0,configHash:hash(config)};await writeFile(join(dir,'state.json'),JSON.stringify(s),{mode:0o600,flag:'wx'});
  await docker(['start',s.containerId]);
  // First-use only: exact container just created, marker created without replacing an existing file.
  await docker(['exec',s.containerId,'sh','-c','test ! -e /data/outfoot-owner && printf %s "$1" > /data/outfoot-owner','sh',token]);
 }
 const [d]=JSON.parse(await docker(['inspect',s.containerId]));s.port=Number(d.NetworkSettings.Ports['8333/tcp'][0].HostPort);
 await writeFile(join(dir,'state.json'),JSON.stringify(s),{mode:0o600});await identity(s);
 const c=await client(s,'bootstrap');try{
  for(const bucket of Object.values(buckets)){
   let ready=false;for(let i=0;i<90;i++){try{await c.send(new HeadBucketCommand({Bucket:bucket}));ready=true;break;}catch{try{await c.send(new CreateBucketCommand({Bucket:bucket}));ready=true;break;}catch{await new Promise(r=>setTimeout(r,300));}}}
   if(!ready)throw Error('LOCAL_S3_NOT_READY');
  }
  // Coarse static actions are narrowed by explicit per-bucket denies. Bootstrap cleanup remains separate.
  for(const bucket of [buckets.quarantine,buckets.final])await c.send(new PutBucketPolicyCommand({Bucket:bucket,Policy:JSON.stringify({Version:'2012-10-17',Statement:[{Effect:'Deny',Principal:{AWS:['arn:aws:iam::000000000000:user/outfoot-app','arn:aws:iam::outfoot-app:user/outfoot-app']},Action:['s3:DeleteObject','s3:DeleteObjectVersion','s3:PutBucketPolicy','s3:DeleteBucket','s3:ListBucket'],Resource:['arn:aws:s3:::'+bucket,'arn:aws:s3:::'+bucket+'/*']}]})}));
 }finally{c.destroy();}
 return s;
}
export async function stop(){const s=await state();await identity(s,false);await docker(['stop','-t','10',s.containerId]);}
export function safeFailure(e:unknown){const message=(e as Error)?.message??'';return /^LOCAL_S3_[A-Z_]+$/.test(message)?message:'LOCAL_S3_CHECK_FAILED';}
