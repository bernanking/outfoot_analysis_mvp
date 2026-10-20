import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {makePool} from './pools.ts';
import {connect,root,type State} from './target.ts';
export async function prepare(state:State){
 const proof=await connect(state);await proof.end({timeout:2});
 const pool=await makePool(state,'poc_migrator');
 try{
  const client=await pool.connect();
  try{
   await client.query('begin');await client.query('set local role poc_owner');
   if(!(await client.query('select pg_try_advisory_xact_lock(17003,1) held')).rows[0].held)throw Error('BUSY');
   await client.query('create table if not exists poc_app.schema_history(name text primary key,sha256 text not null,applied_at timestamptz not null default clock_timestamp())');
   for(const name of ['generated-auth.sql','experiment.sql','atomic-session-audit.sql']){
    const sql=await readFile(join(root,'tools/auth-poc/sql',name),'utf8');const sha=createHash('sha256').update(sql).digest('hex');
    const old=await client.query('select sha256 from poc_app.schema_history where name=$1',[name]);
    if(old.rows.length){if(old.rows[0].sha256!==sha)throw Error('SCHEMA_DRIFT');continue;}
    await client.query(sql);await client.query('insert into poc_app.schema_history(name,sha256) values($1,$2)',[name,sha]);
   }
   await client.query('commit');
  }catch(e){await client.query('rollback');throw e;}finally{client.release();}
 }finally{await pool.end();}
}
