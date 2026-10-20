import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {authScenarios} from './scenarios.ts';
import {transportScenarios} from './transport-scenarios.ts';
import {loadTarget,safeError,readPrivate} from './target.ts';
import {acquireFixture} from './fixture.ts';
import {createExperiment} from './experiment.ts';

let count=0;
let libraryDiagnostics=0;
const originalError=console.error;
console.error=()=>{libraryDiagnostics++;};
async function check(name:string,fn:()=>Promise<void>){console.log('CHECK '+name);await fn();count++;console.log('PASS '+name);}
try{
 const state=await loadTarget(),fixture=await acquireFixture(state),{control}=fixture;
 try{
 const app=await createExperiment(state,{origin:'http://127.0.0.1:5183',secret:await readPrivate('auth.secret')});
 const org=randomUUID(),staff=randomUUID();
 const password='Synthetic-'+randomUUID();
 let uid='',cookie='';
 try{
  await check('limited roles cannot mutate schema, business directory or audit facts',async()=>{
   const bad=await control`select rolname from pg_roles where rolname in ('poc_auth','poc_api','poc_collector') and (rolsuper or rolbypassrls or rolcreaterole or rolcreatedb or rolinherit)`;assert.equal(bad.length,0);
   assert.equal(Number((await control`select count(*) n from pg_auth_members m join pg_roles r on r.oid=m.member where r.rolname in ('poc_auth','poc_api','poc_collector')`)[0].n),0);
   assert.equal(Number((await control`select count(*) n from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='poc_auth' and c.relkind='r' and c.relrowsecurity`)[0].n),4);
   assert.equal(Number((await control`select count(*) n from pg_proc p join pg_namespace n on n.oid=p.pronamespace join pg_roles r on r.oid=p.proowner where n.nspname='poc_audit' and p.prosecdef and (r.rolname<>'poc_owner' or not ('search_path=pg_catalog'=any(p.proconfig)))`)[0].n),0);
   for(const sql of ['create table poc_auth.forbidden(id int)','select * from poc_app.staff','select * from poc_audit.events','set role poc_owner'])await assert.rejects(app.authPool.query(sql),{code:'42501'});
   await assert.rejects(app.apiPool.query("select poc_audit.append_event('M03A_AUTH',gen_random_uuid(),now(),'LOGIN_SUCCEEDED',gen_random_uuid())"),{code:'42501'});
  });
  await check('real library creates synthetic account without public signup',async()=>{
   const result=await app.auth.api.createUser({body:{email:'synthetic-admin@auth-poc.invalid',password,name:'합성 관리자',role:'admin',data:{username:'synthetic-admin'}}});uid=result.user.id;
   await control`insert into poc_app.organizations(id,status) values(${org},'ACTIVE')`;
   await control`insert into poc_app.staff(id,auth_id,organization_id,login_id,role,status) values(${staff},${uid},${org},'synthetic-admin','ADMIN','ACTIVE')`;
  });
  await check('real password mismatch survives failed request, target is not actor',async()=>{
   const r=await app.request('/poc/auth/sign-in/username',{username:'synthetic-admin',password:password+'wrong'});assert.equal(r.status,401);
   const rows=await control`select * from poc_audit.events where auth_id=${uid} and kind='PASSWORD_MISMATCH'`;assert.equal(rows.length,1);assert.equal(rows[0].target_user_id,staff);
   assert.equal(Number((await control`select count(*) n from poc_auth.session`)[0].n),0);
  });
  await check('real login issues cookie, records success and current business principal',async()=>{
   const r=await app.request('/poc/auth/sign-in/username',{username:'  ＳＹＮＴＨＥＴＩＣ-ＡＤＭＩＮ ',password});assert.equal(r.status,200);
   cookie=r.headers.getSetCookie().map(x=>x.split(';')[0]).join('; ');assert.ok(cookie);
   assert.ok(r.headers.get('set-cookie')?.includes('HttpOnly'));
   const me=await app.request('/poc/me',undefined,cookie);assert.equal(me.status,200);assert.equal((await me.json()).role,'ADMIN');
   assert.equal(Number((await control`select count(*) n from poc_audit.events where auth_id=${uid} and kind='LOGIN_SUCCEEDED'`)[0].n),1);
  });
  await authScenarios({state,control,app,org,staff,uid,password,cookie,check});
  await transportScenarios({state,control,app,org,staff,uid,password,cookie,check});
  await check('library exceptions never write raw provider errors to logs',async()=>assert.equal(libraryDiagnostics,0));
 }finally{
  await app.close();
 }
 }finally{await fixture.close();}
 console.log('M03A real auth scenarios passed: '+count);
}catch(e){originalError(safeError(e));process.exitCode=1;}finally{console.error=originalError;}
