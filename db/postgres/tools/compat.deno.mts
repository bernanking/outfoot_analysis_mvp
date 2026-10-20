// Read-only comparison against the target already attested by the Node harness.
import postgres from 'postgres';
import {projectionHash} from './sql-projection.ts';
try {
 const [path,org,id,authId]=Deno.args;
 const config=JSON.parse(await Deno.readTextFile(path));
 const sql=postgres({host:config.host,port:config.port,database:config.database,username:config.username,password:config.password,
  max:1,prepare:false,connect_timeout:3,onnotice:()=>undefined,connection:{application_name:'outfoot-m02b-deno',statement_timeout:5000}});
 try {
  const [target]=await sql`select token::text,system_id from outfoot_control.target_identity`;
  if(target.token!==config.identityToken||target.system_id!==config.systemId)throw Error();
  console.log(await projectionHash(sql,org,id,authId));
 }finally{await sql.end({timeout:2});}
}catch{console.error('DENO_ADAPTER_COMPARISON_FAILED');Deno.exit(1);}
