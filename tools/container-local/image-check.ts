import assert from 'node:assert/strict';
import {load,attest,docker} from './target.ts';
import {until} from './fixture.ts';
try{
 const s=await load();await attest(s);
 const images={...s.images};if(process.argv.includes('--built'))for(const service of ['api','worker'])images[service]=await docker(['image','inspect','--format','{{.Id}}','outfoot-m06a-'+service+':local']);
 for(const service of ['api','worker']){
  const [i]=JSON.parse(await docker(['image','inspect',images[service]!]));
  assert.equal(i.Config.User,'1000:1000');assert.deepEqual(i.Config.Entrypoint,['node','index.mjs']);
  assert.ok(!(i.Config.Env as string[]).some(v=>/password|secret|token|key=|database_url/i.test(v)));
  const history=await docker(['history','--no-trunc','--format','{{.CreatedBy}}',images[service]!]);assert.ok(!/synthetic-m06a-no-secret|OUTFOOT_PHONE_ENCRYPTION_KEY|POSTGRES_PASSWORD=/i.test(history));
  const scan=await docker(['run','--rm','--network','none','--read-only','--user','1000:1000','--cap-drop','ALL','--entrypoint','node',images[service]!,'--input-type=module','-e',`import{readdir,readFile,lstat}from'node:fs/promises';let files=0;async function scan(p){for(const n of await readdir(p)){const f=p+'/'+n,s=await lstat(f);if(s.isSymbolicLink())continue;if(s.isDirectory()){await scan(f);continue;}files++;if(n==='package.json'&&['miniflare','sharp','source-map-js','undici','wrangler'].includes(JSON.parse(await readFile(f,'utf8')).name))throw Error('BUILD_DEPENDENCY_IN_RUNTIME');if(n.endsWith('.map')||n.startsWith('.env')||n.endsWith('.key')||n.endsWith('.pem'))throw Error('IMAGE_EXTRA_FILE');if(s.size<20000000&&(await readFile(f)).includes(Buffer.from('synthetic-m06a-no-secret')))throw Error('CANARY_FOUND');}}await scan('/app');console.log(JSON.stringify({node:process.version,arch:process.arch,files}));`]);
  for(const container of service==='worker'?['worker','worker2']:['api']){
   const logs=await docker(['logs',s.containers[container]!]);assert.ok(!/Bearer |X-Amz-Signature|postgres(ql)?:\/\/|M06A 합성 고객|@staff\.outfoot\.test|"password"|"token"|"secret"/i.test(logs));
  }
  console.log('PASS image '+service+' '+scan);
 }
 const test=await docker(['create','--name',s.project+'-port-check','--label','outfoot.token='+s.token,'--network','none','--read-only','--user','1000:1000','--cap-drop','ALL','-e','PORT=8081','-e','APP_ENV=local','-e','AI_MODE=disabled','-e','ALLOWED_ORIGINS=http://127.0.0.1:8081',images.api!]);
 try{await docker(['start',test]);await until(async()=>JSON.parse(await docker(['inspect',test]))[0].State.Health?.Status,v=>v==='healthy');await docker(['stop','-t','20',test]);assert.equal(await docker(['inspect',test,'--format','{{.State.ExitCode}}']),'0');console.log('PASS image configurable PORT and actual Docker healthcheck');}
 finally{const [c]=JSON.parse(await docker(['inspect',test]));assert.equal(c.Config.Labels['outfoot.token'],s.token);await docker(['stop','-t','20',test]);await docker(['rm',test]);}
 console.log('M06A image/context/log checks: 3; build-stage canary exclusion is checked by Dockerfile');
}catch(e){console.error('M06A_IMAGE_CHECK_FAILED '+(e instanceof Error?e.name:'unknown'));if(e instanceof Error&&/^M06[A-C]_[A-Z_]+$/.test(e.message))console.error(e.message);console.error((e as Error).stack?.split('\n').filter(l=>l.includes('/tools/container-local/')).join('\n'));process.exitCode=1;}
