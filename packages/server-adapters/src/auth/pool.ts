import {Pool} from 'pg';
import type {AuthConfig} from './config.ts';
export async function openAuthPool(c:AuthConfig,collector=false,readOnly=false){
 const role=collector?'outfoot_auth_collector':'outfoot_auth';
 const pool=new Pool({host:c.host,port:c.port,database:c.database,user:role+'_connection',password:collector?c.collectorPassword:c.password,
  ssl:c.tls==='verify-full'?{rejectUnauthorized:true,...(c.ca?{ca:c.ca}:{})}:false,
  max:collector?1:2,connectionTimeoutMillis:2000,idleTimeoutMillis:3000,statement_timeout:2500,query_timeout:3000,lock_timeout:750,idle_in_transaction_session_timeout:3000,
  application_name:'outfoot-node-'+role,options:'-c role='+role+' -c search_path=staff_auth,pg_catalog -c default_transaction_isolation=read\\ committed'+(readOnly?' -c default_transaction_read_only=on':'')});
 pool.on('error',()=>{});
 try{
  // Inspect using the login role; runtime role has no control-table access.
  const client=await pool.connect();
  try{
   await client.query('set role none');
   const r=await client.query('select token::text,system_id,current_database() as database,session_user as login from outfoot_control.target_identity');
   const v=r.rows[0];
   if(!v||v.token!==c.identityToken||v.system_id!==c.systemId||v.database!==c.database||v.login!==role+'_connection')throw Error();
   const flags=await client.query('select rolsuper or rolbypassrls or rolcreaterole or rolcreatedb or rolreplication or rolinherit as elevated from pg_roles where rolname=session_user');
   const members=await client.query('select p.rolname,m.admin_option,m.inherit_option from pg_auth_members m join pg_roles p on p.oid=m.roleid join pg_roles c on c.oid=m.member where c.rolname=session_user');
   if(flags.rows[0]?.elevated||members.rowCount!==1||members.rows[0].rolname!==role||members.rows[0].admin_option||members.rows[0].inherit_option)throw Error();
   await client.query('set role '+role);
   if(collector){const r=await client.query("select has_function_privilege(current_user,'staff_auth_audit.password_mismatch(uuid,timestamptz,uuid)','EXECUTE') as allowed");if(!r.rows[0].allowed)throw Error();}
   else await client.query('select "auditEventId" from staff_auth.session limit 0');
  }catch(e){client.release(true);throw e;}
  client.release();return pool;
 }catch(cause){await pool.end();throw Error('AUTH_DATABASE_UNAVAILABLE',{cause});}
}
