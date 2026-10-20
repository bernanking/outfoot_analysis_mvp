import {connect,type State} from './target.ts';

/** No reset command: only an initially empty, exclusively owned experiment may clean up. */
export async function acquireFixture(state:State){
 const control=await connect(state);
 try{
  if(!(await control`select pg_try_advisory_lock(17003,2) as held`)[0].held)throw Error('BUSY');
  const [r]=await control`select (select count(*) from poc_auth.user)+(select count(*) from poc_auth.account)+(select count(*) from poc_auth.session)+(select count(*) from poc_auth.verification)+(select count(*) from poc_app.staff)+(select count(*) from poc_app.organizations)+(select count(*) from poc_audit.events) as n`;
  if(Number(r.n)!==0)throw Error('BUSY');
 }catch(e){await control.end({timeout:2});throw e;}
 let closed=false;
 return {control,close:async()=>{
  if(closed)return;closed=true;
  try{
   await control.begin(async tx=>{await tx`truncate poc_audit.events,poc_app.staff,poc_app.organizations,poc_auth.session,poc_auth.account,poc_auth.verification,poc_auth.user cascade`;});
  }finally{await control.end({timeout:2});}
 }};
}
