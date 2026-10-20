import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtemp,writeFile,copyFile,chmod,rm,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createServer} from 'node:net';
import {fixture,until} from './fixture.ts';
import {dir,privateRead,attest,docker,command,nodeImage} from './target.ts';
import {sha} from '../storage-local/src/fixture.ts';
import {fail} from './e2e-support.ts';
let stage='setup';
try{
 const x=await fixture(),token=randomUUID(),name=x.s.project+'-fault-'+token.slice(0,8),temp=await mkdtemp(join(tmpdir(),'outfoot-m06b-tls-')),containers:string[]=[],volumes:string[]=[];
 const label=['--label','outfoot.task=M06B','--label','outfoot.token='+x.s.token,'--label','outfoot.run='+token];
 const verify=async(kind:'container'|'volume',id:string)=>{const [v]=JSON.parse(await docker([kind,'inspect',id]));assert.equal((kind==='volume'?v.Labels:v.Config.Labels)['outfoot.run'],token);};
 try{
  const c=await x.consultation(),base='/consultations/'+c.id+'/media',r=await x.call(base+'/upload-request','POST',{requestKey:randomUUID(),mediaType:'FOOT_PHOTO',laterality:'LEFT',mimeType:'image/png',sizeBytes:x.png.length,checksum:sha(x.png)},x.staff.cookie);assert.equal(r.status,200);const id=r.json.data.asset.id;assert.equal((await x.call(base+'/transfer','POST',{mediaId:id,base64:x.png.toString('base64')},x.staff.cookie)).status,200);
  await attest(x.s);const portServer=createServer();await new Promise<void>(r=>portServer.listen(0,'127.0.0.1',r));const port=(portServer.address() as {port:number}).port;await new Promise<void>(r=>portServer.close(()=>r()));const origin='http://127.0.0.1:'+port;
  const proxyName=name+'-pg',ca=join(dir,'certs/ca.crt');
  await command('openssl',['req','-newkey','rsa:2048','-nodes','-subj','/CN='+proxyName,'-keyout',join(temp,'server.key'),'-out',join(temp,'server.csr')]);
  await writeFile(join(temp,'server.ext'),'subjectAltName=DNS:'+proxyName+'\nextendedKeyUsage=serverAuth\n',{mode:0o600});
  await command('openssl',['x509','-req','-in',join(temp,'server.csr'),'-CA',ca,'-CAkey',join(dir,'certs/ca.key'),'-CAserial',join(temp,'ca.srl'),'-CAcreateserial','-days','1','-extfile',join(temp,'server.ext'),'-out',join(temp,'server.crt')]);
  const proxyDir=join(temp,'proxy'),apiDir=join(temp,'api');await mkdir(proxyDir,{mode:0o700});await mkdir(apiDir,{mode:0o700});
  for(const f of ['server.key','server.crt']){await chmod(join(temp,f),0o600);await copyFile(join(temp,f),join(proxyDir,f));}await copyFile(ca,join(proxyDir,'ca.crt'));await copyFile('tools/container-local/commit-proxy-entry.mjs',join(proxyDir,'entry.mjs'));
  for(const f of ['api.json','auth.json','storage.json','ca.crt']){const source=await privateRead(join(dir,'prepared-api',f));if(f==='ca.crt')await writeFile(join(apiDir,f),source,{mode:0o600});else{const v=JSON.parse(source);if(f==='api.json'||f==='auth.json'){v.host=proxyName;v.port=5543;}if(f==='auth.json')v.origin=origin;await writeFile(join(apiDir,f),JSON.stringify(v),{mode:0o600});}}
  async function volume(kind:string,input:string){const v=name+'-'+kind;await docker(['volume','create',...label,v]);volumes.push(v);await verify('volume',v);await docker(['run','--rm','--network','none',...label,'--mount','type=bind,src='+input+',dst=/in,readonly','--mount','type=volume,src='+v+',dst=/out',nodeImage,'node','--input-type=module','-e',"import{readdir,copyFile,chmod,chown}from'node:fs/promises';for(const f of await readdir('/in')){await copyFile('/in/'+f,'/out/'+f);await chmod('/out/'+f,0o600);await chown('/out/'+f,1000,1000)}await chmod('/out',0o700);await chown('/out',1000,1000)"]);return v;}
  const pv=await volume('proxy',proxyDir),av=await volume('api',apiDir),common=['--read-only','--user','1000:1000','--cap-drop','ALL','--security-opt','no-new-privileges:true','--network',x.s.project+'_local',...label];
  const proxy=await docker(['run','-d','--name',proxyName,...common,'--mount','type=volume,src='+pv+',dst=/test,readonly',nodeImage,'node','/test/entry.mjs']);containers.push(proxy);await verify('container',proxy);await until(async()=>(await docker(['logs',proxy])).includes('PROXY_READY'),Boolean);
  const env=JSON.parse(await privateRead(join(dir,'compose.json'))).services.api.environment;env.ALLOWED_ORIGINS=origin;
  const envFile=join(temp,'api.env');await writeFile(envFile,Object.entries(env).map(([k,v])=>k+'='+String(v)).join('\n'),{mode:0o600});
  // Exact production API image, no source/fault modules in its filesystem.
  const api=await docker(['run','-d','--name',name+'-api',...common,'--tmpfs','/tmp:rw,noexec,nosuid,size=33554432,uid=1000,gid=1000','--mount','type=volume,src='+av+',dst=/run/outfoot,readonly','--env-file',envFile,'-p','127.0.0.1:'+port+':8080',x.s.images.api!]);containers.push(api);await verify('container',api);
  stage='TLS proxy startup';await until(async()=>{try{return(await fetch(origin+'/api/v1/health')).status;}catch{return 0;}},s=>s===200,45000);
  stage='real COMMIT acknowledgement disconnect';const result=await fetch(origin+'/api/v1'+base+'/complete',{method:'POST',headers:{origin,cookie:x.staff.cookie,'content-type':'application/json'},body:JSON.stringify({mediaId:id}),signal:AbortSignal.timeout(20000)});assert.equal(result.status,500);assert.ok((await docker(['logs',proxy])).includes('COMMIT_ACK_DROPPED'));
  const [row]=await x.owner`select state,(select count(*)::int from audit_logs where entity_id=m.id and action='MEDIA_COMPLETED') audits from media_assets m where id=${id}`;assert.equal(row!.state,'READY');assert.equal(row!.audits,1);
  assert.equal((await x.call(base+'/complete','POST',{mediaId:id},x.staff.cookie)).status,200);assert.equal(Number((await x.owner`select count(*) from audit_logs where entity_id=${id} and action='MEDIA_COMPLETED'`)[0]!.count),1);console.log('PASS container actual PostgreSQL TLS COMMIT acknowledgement loss and idempotent recovery');
 }finally{
  for(const id of containers.reverse()){await verify('container',id);await docker(['stop','--timeout','15',id]);await docker(['rm',id]);}
  for(const id of volumes){await verify('volume',id);await docker(['volume','rm',id]);}await rm(temp,{recursive:true,force:true});await x.close();console.log('CLEAN M06B TLS fault proxy/API/certs/serial/volumes');
 }
}catch(e){fail(e,stage);}
