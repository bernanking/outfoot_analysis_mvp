import assert from 'node:assert/strict';
import {fork} from 'node:child_process';
import {once} from 'node:events';
import {startServer} from './server.ts';
import {readPrivate} from './target.ts';
import {cookies,type Context} from './scenarios.ts';
import {createExperiment,type Stage} from './experiment.ts';

export async function transportScenarios(c:Context){
 const {check,control,uid,password}=c;
 await check('actual loopback HTTP login, cookie, /me and logout use real library and PG',async()=>{
  const server=await startServer(c.state,{secret:await readPrivate('auth.secret')});
  try{
   const r=await fetch(server.origin+'/poc/auth/sign-in/username',{method:'POST',headers:{origin:server.origin,'content-type':'application/json'},body:JSON.stringify({username:'synthetic-admin',password})});
   assert.equal(r.status,200);assert.deepEqual(await r.json(),{ok:true,synthetic:true});const cookie=cookies(r);
   const me=await fetch(server.origin+'/poc/me',{headers:{cookie}});assert.equal(me.status,200);assert.equal((await me.json()).role,'ADMIN');
   const wrong=await fetch(server.origin+'/poc/me',{headers:{cookie,'x-forwarded-host':'foreign.invalid'}});assert.equal(wrong.status,403);
   const out=await fetch(server.origin+'/poc/auth/sign-out',{method:'POST',headers:{cookie,origin:server.origin,'content-type':'application/json'},body:'{}'});assert.equal(out.status,200);
   assert.equal((await fetch(server.origin+'/poc/me',{headers:{cookie}})).status,401);
  }finally{await server.close();}
 });
 for(const auditMode of ['separate','atomic'] as const) for(const stage of ['MISMATCH_STORED','SESSION_CREATED','SUCCESS_STORED'] as const){
  await check(auditMode+' process kill at '+stage+' preserves committed evidence without inventing completion',async()=>{
   const before=(await control`select (select count(*)::int from poc_audit.events where auth_id=${uid}) as events,(select count(*)::int from poc_auth.session where "userId"=${uid}) as sessions`)[0];
   const child=fork(new URL('./fault-child.ts',import.meta.url),[],{execArgv:['--experimental-transform-types','--no-warnings'],stdio:['ignore','pipe','pipe','ipc']});
   let diagnostics='';child.stdout?.on('data',b=>{diagnostics+=String(b);});child.stderr?.on('data',b=>{diagnostics+=String(b);});
   const waitFor=(predicate:(m:{ready?:string;stage?:Stage;error?:string})=>boolean)=>new Promise<{ready?:string;stage?:Stage}>((resolve,reject)=>{
    const timer=setTimeout(()=>{child.off('message',onMessage);reject(Error('CHILD_TIMEOUT'));},10000);
    function onMessage(m:unknown){const msg=m as {ready?:string;stage?:Stage;error?:string};if(msg.error){clearTimeout(timer);child.off('message',onMessage);reject(Error('CHILD_FAILED'));}else if(predicate(msg)){clearTimeout(timer);child.off('message',onMessage);resolve(msg);}}
    child.on('message',onMessage);
   });
   try{
    const ready=waitFor(m=>!!m.ready);child.send({stage,auditMode});const origin=(await ready).ready!;
    const reached=waitFor(m=>m.stage===stage);
    const pending=fetch(origin+'/poc/auth/sign-in/username',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({username:'synthetic-admin',password:stage==='MISMATCH_STORED'?password+'bad':password}),signal:AbortSignal.timeout(12000)}).then(()=>false,()=>true);
    await reached;const exit=once(child,'exit');child.kill('SIGKILL');await exit;assert.equal(await pending,true);
    const after=(await control`select (select count(*)::int from poc_audit.events where auth_id=${uid}) as events,(select count(*)::int from poc_auth.session where "userId"=${uid}) as sessions`)[0];
    assert.equal(after.events-before.events,stage==='SESSION_CREATED'&&auditMode==='separate'?0:1);
    assert.equal(after.sessions-before.sessions,stage==='MISMATCH_STORED'?0:1);
    assert.equal(diagnostics,'');
   }finally{if(child.exitCode===null&&child.signalCode===null){const exit=once(child,'exit');child.kill('SIGTERM');await exit;}}
  });
 }
 await check('atomic session/audit alternative rolls back both on collection failure',async()=>{
  const atomic=await createExperiment(c.state,{origin:'http://127.0.0.1:5183',secret:await readPrivate('auth.secret'),auditMode:'atomic'});
  try{
   const before=(await control`select (select count(*)::int from poc_auth.session) as sessions,(select count(*)::int from poc_audit.events) as events`)[0];
   await control`alter table poc_audit.events add constraint poc_fail_atomic check(false) not valid`;
   try{assert.equal((await atomic.request('/poc/auth/sign-in/username',{username:'synthetic-admin',password})).status,503);}finally{await control`alter table poc_audit.events drop constraint poc_fail_atomic`;}
   const after=(await control`select (select count(*)::int from poc_auth.session) as sessions,(select count(*)::int from poc_audit.events) as events`)[0];assert.deepEqual(after,before);
   assert.equal((await atomic.request('/poc/auth/sign-in/username',{username:'synthetic-admin',password})).status,200);
  }finally{await atomic.close();}
 });
 await check('candidate browser response loss does not duplicate an already stored auth event on replay',async()=>{
  const rows=await control`select * from poc_audit.events where auth_id=${uid} and kind='LOGIN_SUCCEEDED' order by occurred_at desc limit 1`;const e=rows[0];
  const before=Number((await control`select count(*) n from poc_audit.events`)[0].n);
  await c.app.collector.query('select poc_audit.append_event($1,$2,$3,$4,$5)',[e.source,e.event_id,e.occurred_at,e.kind,e.auth_id]);
  assert.equal(Number((await control`select count(*) n from poc_audit.events`)[0].n),before);
 });
}
