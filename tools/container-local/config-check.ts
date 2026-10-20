import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {load,attest,docker,dir,privateRead,nodeImage} from './target.ts';
import {until} from './fixture.ts';
let stage='setup',count=0;
try{
 const s=await load();await attest(s);const base=JSON.parse(await privateRead(join(dir,'prepared-api/api.json')));
 const cases=[
  {name:'wrong-role',value:{...base,username:'outfoot_owner'},mode:0o600,state:'CONFIG_INVALID'},
  {name:'readable-config',value:base,mode:0o644,state:'CONFIG_INVALID'},
  {name:'internal-plaintext',value:{...base,tls:'local-only',ca:undefined},mode:0o600,state:'CONFIG_INVALID'},
  {name:'untrusted-ca',value:{...base,ca:await privateRead(join(dir,'certs/s3.crt'))},mode:0o600,state:'UNAVAILABLE'},
 ];
 for(const test of cases){
  stage=test.name;const run=randomUUID(),volume=s.project+'-config-'+run,temp=await mkdtemp(join(tmpdir(),'outfoot-m06a-config-'));let container:string|undefined;
  await docker(['volume','create','--label','outfoot.token='+s.token,'--label','outfoot.fixture='+run,volume]);
  try{
   await writeFile(join(temp,'config.json'),JSON.stringify(test.value),{mode:0o600});
   await docker(['run','--rm','--network','none','--mount','type=bind,src='+temp+',dst=/in,readonly','--mount','type=volume,src='+volume+',dst=/out',nodeImage,'node','--input-type=module','-e',`import{copyFile,chmod,chown}from'node:fs/promises';await copyFile('/in/config.json','/out/config.json');await chmod('/out/config.json',${test.mode});await chown('/out/config.json',1000,1000);`]);
   container=await docker(['create','--name',s.project+'-config-'+run,'--label','outfoot.token='+s.token,'--label','outfoot.fixture='+run,'--network',s.project+'_local','--user','1000:1000','--read-only','--cap-drop','ALL','--mount','type=volume,src='+volume+',dst=/fault,readonly','-e','APP_ENV=local','-e','AI_MODE=disabled','-e','ALLOWED_ORIGINS=http://127.0.0.1:8080','-e','OUTFOOT_DATABASE_CONFIG=/fault/config.json',s.images.api!]);
   await docker(['start',container]);
   const code="try{const r=await fetch('http://127.0.0.1:8080/api/v1/health');const x=await r.json();const m=await fetch('http://127.0.0.1:8080/api/v1/me');console.log(JSON.stringify({state:x.data.runtimeChecks.database.state,auth:x.data.runtimeChecks.auth,me:m.status}))}catch{console.log('{}')}";
   const result=await until(async()=>JSON.parse(await docker(['exec',container!,'node','--input-type=module','-e',code])),r=>typeof r.state==='string');
   assert.equal(result.state,test.state);assert.equal(result.auth,'NOT_CONNECTED');assert.equal(result.me,500); // Existing CONFIG_INVALID: authentication was not assembled.
   const logs=await docker(['logs',container]);assert.ok(!logs.includes(base.password));assert.ok(!logs.includes('BEGIN CERTIFICATE'));
   await docker(['stop','-t','20',container]);assert.equal(await docker(['inspect',container,'--format','{{.State.ExitCode}}']),'0');
   count++;console.log('PASS container config '+test.name);
  }finally{
   if(container){const [c]=JSON.parse(await docker(['inspect',container]));assert.equal(c.Config.Labels['outfoot.fixture'],run);await docker(['stop','-t','20',container]);await docker(['rm',container]);}
   const [v]=JSON.parse(await docker(['volume','inspect',volume]));assert.equal(v.Labels['outfoot.fixture'],run);assert.equal(v.Labels['outfoot.token'],s.token);await docker(['volume','rm',volume]);await rm(temp,{recursive:true,force:true});
  }
 }
 console.log('M06A configuration rejection scenarios: '+count);
}catch(e){const a=e as {actual?:unknown;expected?:unknown};if(typeof a.actual==='number'&&typeof a.expected==='number')console.error('ASSERT_NUMERIC '+a.actual+'/'+a.expected);console.error('M06A_CONFIG_CHECK_FAILED '+stage);process.exitCode=1;}
