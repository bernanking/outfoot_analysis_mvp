// Owned, disposable instrumentation image; the production Worker image remains unchanged.
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {randomUUID} from 'node:crypto';
import {build} from 'vite';
import {type State,sourceTarget,type ContainerTarget} from './target.ts';
export async function recoveryImage(s:State,target:ContainerTarget=sourceTarget){
 const {attest,docker,nodeImage}=target;
 await attest(s);const token=randomUUID(),tag='outfoot-m06b-test:'+token,temp=await mkdtemp(join(tmpdir(),'outfoot-m06b-image-'));
 const containers:string[]=[],volumes:string[]=[];
 const labels=['--label','outfoot.task=M06B','--label','outfoot.token='+s.token,'--label','outfoot.run='+token];
 async function verify(type:'container'|'volume',id:string){const [v]=JSON.parse(await docker([type,'inspect',id]));assert.equal((type==='volume'?v.Labels:v.Config.Labels)['outfoot.run'],token);}
 try{
  await build({configFile:false,envDir:false,publicDir:false,logLevel:'error',ssr:{noExternal:['@outfoot/api-core','@outfoot/server-adapters','postgres','@outfoot/contracts','@outfoot/questionnaire-definitions']},build:{ssr:'tools/container-local/recovery-entry.ts',outDir:temp,emptyOutDir:false,target:'node22',sourcemap:false,minify:false,rollupOptions:{output:{entryFileNames:'test.mjs'}}}});
  const [base]=JSON.parse(await docker(['image','inspect','outfoot-m06a-worker:local']));assert.equal(base.Id,s.images.worker);
  await writeFile(join(temp,'Dockerfile'),`FROM outfoot-m06a-worker:local\nCOPY --chown=1000:1000 test.mjs /app/test.mjs\nENTRYPOINT ["node","/app/test.mjs"]\n`);
  await docker(['build','--network','none','--label','outfoot.run='+token,'-t',tag,temp]);
 }finally{await rm(temp,{recursive:true,force:true});}
 async function launch(kind:string,phase:string){
  await attest(s);const name=s.project+'-m06b-'+randomUUID().slice(0,8),volume=name+'-journal';
  await docker(['volume','create',...labels,volume]);volumes.push(volume);await verify('volume',volume);
  await docker(['run','--rm','--network','none',...labels,'--mount','type=volume,src='+volume+',dst=/journal',nodeImage,'node','--input-type=module','-e',"import{chmod,chown}from'node:fs/promises';await chmod('/journal',0o700);await chown('/journal',1000,1000)"]);
  const id=await docker(['run','-d','--name',name,...labels,'--network',s.project+'_local','--read-only','--user','1000:1000','--cap-drop','ALL','--security-opt','no-new-privileges:true','--memory','512m','--cpus','1','--mount','type=volume,src='+s.project+'_workersecrets,dst=/run/outfoot,readonly','--mount','type=volume,src='+volume+',dst=/journal',tag,kind,phase]);containers.push(id);await verify('container',id);
  return {id,volume,async read(file:'point.json'|'calls'|'ready'){await verify('volume',volume);return docker(['run','--rm','--network','none','--read-only','--user','1000:1000',...labels,'--mount','type=volume,src='+volume+',dst=/journal,readonly',nodeImage,'node','--input-type=module','-e',`import{readFile}from'node:fs/promises';process.stdout.write(await readFile('/journal/${file}','utf8').catch(()=>''))`]);},async release(){await verify('container',id);await docker(['exec',id,'node','--input-type=module','-e',"import{writeFile}from'node:fs/promises';await writeFile('/journal/release','release',{mode:0o600})"]);},async stop(signal='SIGTERM'){await verify('container',id);await docker(['kill','--signal',signal,id]);await docker(['wait',id]);const [v]=JSON.parse(await docker(['inspect',id]));return v.State.ExitCode as number;}};
 }
 return {launch,async close(){for(const id of containers){await verify('container',id);await docker(['rm','-f',id]);}for(const id of volumes){await verify('volume',id);await docker(['volume','rm',id]);}const [i]=JSON.parse(await docker(['image','inspect',tag]));assert.equal(i.Config.Labels['outfoot.run'],token);await docker(['image','rm',tag]);}};
}
