// Fixed 30-minute synthetic observation. Never a production capacity/SLA benchmark.
import assert from 'node:assert/strict';
import {fixture,until} from './fixture.ts';
import {compose,docker,sleep,waitServices,connect} from './target.ts';
import {createStaff,job,fail} from './e2e-support.ts';
let stage='setup';
try{
 const x=await fixture(),reader=await createStaff(x),start=Date.now(),duration=30*60000;
 const samples:{at:number;cpu:string[];memory:string[];connections:number;queued:number;running:number}[]=[];
 const timings:number[]=[],faults=new Set<number>();let jobs=0,requests=0,nextWork=start+60000,nextSample=start;
 const healthy=()=>until(async()=>{try{return (await x.call('/health')).json.data.runtimeChecks.database.state;}catch{return 'ERROR';}},v=>v==='CONNECTED',60000);
 async function sample(){
  const stats=(await docker(['stats','--no-stream','--format','{{json .}}',x.s.containers.api!,x.s.containers.worker!,x.s.containers.worker2!])).split('\n').filter(Boolean).map(l=>JSON.parse(l));
  const db=await connect(x.s);try{
   const [r]=await db`select (select count(*)::int from pg_stat_activity where application_name like 'outfoot-%') connections,(select count(*)::int from (select status from footprint_jobs union all select status from ai_jobs) j where status='QUEUED') queued,(select count(*)::int from (select status from footprint_jobs union all select status from ai_jobs) j where status='RUNNING') running`;
   samples.push({at:Math.round((Date.now()-start)/1000),cpu:stats.map(s=>s.CPUPerc),memory:stats.map(s=>s.MemUsage),connections:r!.connections,queued:r!.queued,running:r!.running});assert.ok(r!.connections<=32);console.log('SAMPLE '+JSON.stringify(samples.at(-1)));
  }finally{await db.end({timeout:2});}
 }
 try{
  console.log('SOAK_START fixed=1800s API=1 Worker=2 userSessions=2 appLimit=512MiB/1CPU idleFirstLast=60s');
  while(Date.now()-start<duration){
   const elapsed=Date.now()-start,minute=Math.floor(elapsed/60000);
   if(Date.now()>=nextSample){stage='resource observation';await sample();nextSample=Date.now()+20000;}
   if(elapsed>=60000&&elapsed<duration-60000&&Date.now()>=nextWork){
    stage='two-session reads and periodic pipeline';const reads=await Promise.all([x.call('/patients/search','POST',{},x.staff.cookie),x.call('/patients/search','POST',{},reader.cookie)]);assert.ok(reads.every(r=>r.status===200));requests+=2;
    const t=Date.now(),c=await x.prepare();assert.equal((await job(x,c.id,'footprint')).status,'SUCCEEDED');assert.equal((await job(x,c.id,'ai')).status,'SUCCEEDED');jobs+=2;timings.push(Date.now()-t);nextWork=Date.now()+45000;
   }
   if([4,8,12,16,20].includes(minute)&&!faults.has(minute)){
    faults.add(minute);stage='fault minute '+minute;
    if(minute===4){await compose(x.s,['stop','postgres']);assert.equal((await x.call('/live')).status,200);assert.notEqual((await x.call('/health')).json.data.runtimeChecks.database.state,'CONNECTED');await sleep(10000);await compose(x.s,['start','postgres']);await healthy();}
    if(minute===8){const t=Date.now();await compose(x.s,['stop','s3']);const [state]=JSON.parse(await docker(['inspect',x.s.containers.s3!]));assert.equal(state.State.ExitCode,0);console.log('S3_STOP_SECONDS '+Math.round((Date.now()-t)/1000));await sleep(5000);await compose(x.s,['start','s3']);await waitServices(x.s);console.log('S3_SAME_VOLUME_READ_READY');}
    if(minute===12){await compose(x.s,['restart','api']);await healthy();assert.equal((await x.call('/me','GET',undefined,x.staff.cookie)).status,200);}
    if(minute===16){await compose(x.s,['restart','worker']);}
    if(minute===20){const c=await x.prepare();assert.equal((await job(x,c.id,'ai','REFUSED')).status,'FAILED');jobs++;}
    console.log('RECOVERED fault minute '+minute);
   }
   await sleep(500);
  }
  stage='idle drain and leak checks';await sample();const last=samples.at(-1)!;assert.equal(last.queued,0);assert.equal(last.running,0);assert.equal(faults.size,5);assert.ok(timings.length>=20);assert.ok(Date.now()-start>=duration);
  const executions=await x.owner`select event,count(*)::int n from (select event from footprint_job_events where organization_id=${x.org} union all select event from ai_job_events where organization_id=${x.org}) e group by event`;
  for(const name of ['worker','worker2']){const lines=(await docker(['logs','--since',new Date(start).toISOString(),x.s.containers[name]!])).split('\n').filter(Boolean);assert.ok(lines.length<6000);console.log('WORKER_LOG_LINES '+name+' '+lines.length);}
  console.log('M06B_SOAK '+JSON.stringify({seconds:Math.round((Date.now()-start)/1000),samples:samples.length,workflows:timings.length,jobs,readRequests:requests,maxConnections:Math.max(...samples.map(s=>s.connections)),pipelineMsMin:Math.min(...timings),pipelineMsMax:Math.max(...timings),events:executions}));
 }finally{await compose(x.s,['start','postgres','s3']);await waitServices(x.s);await compose(x.s,['start','api','worker','worker2']);await healthy();await x.close();console.log('CLEAN M06B soak fixture');}
}catch(e){fail(e,stage);}
