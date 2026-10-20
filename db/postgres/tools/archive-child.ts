// Disposable synthetic crash-test process; no HTTP, file input or production import.
import postgres from 'postgres';
import {archiveBatchSchema} from '../../../packages/contracts/src/authArchive.ts';
import {loadTarget,connectTarget} from './target.ts';
if(!process.send)throw Error('SYNTHETIC_PARENT_REQUIRED');
process.once('message',async(value:unknown)=>{
 let sql:ReturnType<typeof postgres>|undefined;
 try{
  const v=value as {role:string;password:string;batch:unknown};
  if(!/^m03d_[a-f0-9]{20}$/.test(v.role)||!/^\w{64}$/.test(v.password))throw Error('INVALID_FIXTURE');
  const b=archiveBatchSchema.parse(v.batch),target=await loadTarget();const attestation=await connectTarget(target);await attestation.end();
  sql=postgres({host:'127.0.0.1',port:target.port,database:'outfoot_m02a',user:v.role,password:v.password,max:1,prepare:false,connect_timeout:5,onnotice:()=>undefined,connection:{application_name:'outfoot-m03d-child',statement_timeout:10000,lock_timeout:5000}});
  const result=await sql.begin(async tx=>{await tx.unsafe('set local role outfoot_archive_importer');return (await tx`select staff_auth_audit.import_archive(${tx.json(b)},true) as result`)[0]!.result;});
  process.send?.({ok:true,result});
 }catch{process.send?.({ok:false});process.exitCode=1;}finally{await sql?.end({timeout:1});process.disconnect();}
});
