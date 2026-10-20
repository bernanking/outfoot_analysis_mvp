import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {connect as socketConnect} from 'node:net';
import {once} from 'node:events';
import {GetObjectCommand} from '@aws-sdk/client-s3';
import {load,attest,compose,docker,connect,s3Client,buckets} from './target.ts';
import {fixture,until} from './fixture.ts';
let stage='setup',count=0;
const check=async(name:string,fn:()=>Promise<void>)=>{stage=name;await fn();count++;console.log('PASS lifecycle '+name);};
try{
 const s=await load();await attest(s);
 await check('final API image excludes development/fixture/secret material',async()=>{
 const result=await docker(['exec',s.containers.api!,'node','--input-type=module','-e',"import{existsSync}from'node:fs';for(const n of ['wrangler','miniflare','sharp','source-map-js','undici','typescript','vite'])if(existsSync('/app/node_modules/'+n))throw Error('DEV_DEPENDENCY');for(const p of ['/app/.local','/app/.env','/app/tools','/app/supabase','/app/db','/app/.git'])if(existsSync(p))throw Error('EXTRA_SOURCE');console.log('CLEAN')"]);assert.equal(result,'CLEAN');
 });
 await check('SIGINT API with unfinished headers exits zero and releases socket',async()=>{
 const socket=socketConnect(s.ports.api,'127.0.0.1');await once(socket,'connect');socket.on('error',()=>{});socket.write('GET /api/v1/live HTTP/1.1\r\nHost:');
 await docker(['kill','--signal=SIGINT',s.containers.api!]);await until(async()=>JSON.parse(await docker(['inspect',s.containers.api!]))[0].State.Running,v=>!v,15000);assert.equal(await docker(['inspect',s.containers.api!,'--format','{{.State.ExitCode}}']),'0');socket.destroy();await compose(s,['start','api']);
 });
 await check('Worker SIGINT/SIGTERM stop polling without resetting leases',async()=>{
 for(const [service,signal] of [['worker','SIGINT'],['worker2','SIGTERM']]){await docker(['kill','--signal='+signal,s.containers[service!]!]);await until(async()=>JSON.parse(await docker(['inspect',s.containers[service!]!]))[0].State.Running,v=>!v);assert.equal(await docker(['inspect',s.containers[service!]!,'--format','{{.State.ExitCode}}']),'0');}
 });
 const x=await fixture();let prod:string|undefined;
 try{
 await check('production Worker refuses a persisted approved mock job',async()=>{
 const c=await x.prepare(),r=await x.call('/consultations/'+c.id+'/footprint-jobs','POST',{version:await x.version(c.id),idempotencyKey:randomUUID()},x.staff.cookie);assert.equal(r.status,202);
 prod=await docker(['create','--name',s.project+'-production-check','--label','outfoot.task=M06A','--label','outfoot.token='+s.token,'--network',s.project+'_local','--user','1000:1000','--read-only','--cap-drop','ALL','--security-opt','no-new-privileges:true','--mount','type=volume,src='+s.project+'_workersecrets,dst=/run/outfoot,readonly','-e','APP_ENV=production','-e','FOOTPRINT_MOCK_ENABLED=true','-e','AI_MOCK_ENABLED=true','-e','OUTFOOT_WORKER_DATABASE_CONFIG=/run/outfoot/worker.json',s.images.worker!]);await docker(['start',prod]);
 const row=await until(async()=>(await x.owner`select status,error_code,dispatch_state from footprint_jobs where id=${r.json.data.job.id}`)[0]!,v=>!['QUEUED','RUNNING'].includes(v.status));assert.equal(row.error_code,'CONFIG_BLOCKED');assert.equal(row.dispatch_state,'NOT_SENT');await docker(['stop','-t','20',prod]);
 });
 await check('SIGTERM drains a real in-flight result transaction',async()=>{
 const c=await x.prepare();await x.owner.unsafe(`create function public.m06a_finish_delay() returns trigger language plpgsql as $$ begin if new.consultation_id='${c.id}'::uuid and new.status='SUCCEEDED' then perform pg_sleep(3); end if; return new; end $$`);await x.owner`create trigger m06a_finish_delay before update on public.footprint_jobs for each row execute function public.m06a_finish_delay()`;
 try{
 await compose(s,['start','worker']);const r=await x.call('/consultations/'+c.id+'/footprint-jobs','POST',{version:await x.version(c.id),idempotencyKey:randomUUID()},x.staff.cookie);assert.equal(r.status,202);
 await until(async()=>(await x.owner`select status,dispatch_state from footprint_jobs where id=${r.json.data.job.id}`)[0]!,v=>v.dispatch_state==='SENDING');await docker(['stop','-t','20',s.containers.worker!]);assert.equal(await docker(['inspect',s.containers.worker!,'--format','{{.State.ExitCode}}']),'0');const [row]=await x.owner`select status,attempt from footprint_jobs where id=${r.json.data.job.id}`;assert.equal(row!.status,'SUCCEEDED');assert.equal(row!.attempt,1);
 }finally{await x.owner`drop trigger m06a_finish_delay on public.footprint_jobs`;await x.owner`drop function public.m06a_finish_delay()`;}
 });
 }finally{if(prod){const [d]=JSON.parse(await docker(['inspect',prod]));assert.equal(d.Config.Labels?.['outfoot.token'],s.token,'M06A_TARGET');await docker(['stop','-t','20',prod]);await docker(['rm',prod]);}await x.close();await compose(s,['start','worker','worker2']);}
 await check('API and Worker start failure has safe error and no lingering process',async()=>{
 for(const service of ['api','worker']){const name=s.project+'-'+service+'-invalid';const id=await docker(['create','--name',name,'--label','outfoot.task=M06A','--label','outfoot.token='+s.token,'--network','none','--user','1000:1000','--read-only','--cap-drop','ALL','-e','APP_ENV=local','-e','OUTFOOT_WEB_ROOT=/missing','-e','AI_MODE=disabled','-e','ALLOWED_ORIGINS=http://127.0.0.1:1',s.images[service]!]);
 try{await docker(['start',id]);await until(async()=>JSON.parse(await docker(['inspect',id]))[0].State.Running,v=>!v);assert.equal(await docker(['inspect',id,'--format','{{.State.ExitCode}}']),'1');const logs=await docker(['logs',id]);assert.ok(logs.includes(service==='api'?'startup_failed':'worker_start_failed'));assert.ok(!logs.includes('password'));}finally{await docker(['rm',id]);}}
 });
 await check('S3 native PID1 and normal stop, same-volume restart (not restore)',async()=>{
 const y=await fixture();try{const c=await y.prepare();const [f]=await y.owner`select object_path from media_assets where id=${c.mediaId!}`;
 const pid=await docker(['exec',s.containers.s3!,'cat','/proc/1/comm']);assert.equal(pid,'weed');const start=Date.now();await compose(s,['stop','s3']);const elapsed=Date.now()-start;assert.equal(await docker(['inspect',s.containers.s3!,'--format','{{.State.ExitCode}}']),'0');console.log('S3_STOP_MS '+elapsed);assert.equal((await y.call('/health')).json.data.runtimeChecks.storage,'NOT_CONNECTED');await compose(s,['start','s3']);await until(async()=>{try{return(await y.call('/health')).json.data.runtimeChecks.storage;}catch{return'ERROR';}},v=>v==='CONFIGURED',45000);
 const client=await s3Client(s,'app');try{let unavailable=0;const bytes=await until(async()=>{try{const object=await client.send(new GetObjectCommand({Bucket:buckets.final,Key:f!.object_path}));return Buffer.from(await object.Body!.transformToByteArray());}catch{unavailable++;return null;}},v=>v!==null,45000);assert.deepEqual(bytes,y.png);console.log('S3_RESTART_READ_RETRIES '+unavailable);}finally{client.destroy();}
 }finally{await compose(s,['start','s3']);await y.close();}
 });
 await check('no fixture/jobs/faults or disabled triggers remain',async()=>{const db=await connect(s);try{const [r]=await db`select (select count(*) from public.organizations)::int organizations,(select count(*) from footprint_jobs where status in('QUEUED','RUNNING'))::int footprint,(select count(*) from ai_jobs where status in('QUEUED','RUNNING'))::int ai,(select count(*) from pg_trigger where tgenabled='D')::int disabled`;assert.deepEqual({...r},{organizations:0,footprint:0,ai:0,disabled:0});}finally{await db.end({timeout:2});}});
 console.log('M06A lifecycle scenarios: '+count);
}catch(e){const a=e as {actual?:unknown;expected?:unknown;name?:string;$metadata?:{httpStatusCode?:number}};if(typeof a.actual==='number'&&typeof a.expected==='number')console.error('ASSERT_NUMERIC '+a.actual+'/'+a.expected);if(/^[A-Za-z_]{1,40}$/.test(a.name??''))console.error('CLASS '+a.name);if(a.$metadata?.httpStatusCode)console.error('HTTP_STATUS '+a.$metadata.httpStatusCode);console.error((e as Error)?.stack?.split('\n').filter(l=>l.includes('/tools/container-local/')).join('\n'));console.error('M06A_LIFECYCLE_FAILED '+stage);process.exitCode=1;}
