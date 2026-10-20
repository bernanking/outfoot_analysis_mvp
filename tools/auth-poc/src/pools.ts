import {Pool} from 'pg';
import {readPrivate,type State,validateIdentity} from './target.ts';

export async function makePool(state:State,role:'poc_auth'|'poc_api'|'poc_collector'|'poc_migrator'){
 const pool=new Pool({host:'127.0.0.1',port:state.port,database:'outfoot_m03a',user:role,password:(await readPrivate(role+'.secret')).trim(),ssl:false,max:2,connectionTimeoutMillis:2000,idleTimeoutMillis:3000,statement_timeout:2500,query_timeout:3000,lock_timeout:750,idle_in_transaction_session_timeout:3000,application_name:'outfoot-m03a-'+role,options:'-c search_path=poc_auth,pg_catalog'});
 pool.on('error',()=>{}); // Test harness records the operation failure; never serialize provider errors.
 try{const r=await pool.query('select token,system_id,current_database() as database,current_setting(\'server_version_num\')::int as version from poc_control.identity');validateIdentity(state,r.rows[0]);return pool;}
 catch(e){await pool.end();throw e;}
}
