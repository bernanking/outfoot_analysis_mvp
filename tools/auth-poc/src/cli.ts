import {up,loadTarget,connect,docker,safeError} from './target.ts';
try{
 const command=process.argv[2];
 if(process.argv.length!==3||!['up','prepare','stop','status'].includes(command??''))throw Error('INVALID_COMMAND');
 if(command==='up'){const s=await up();console.log(JSON.stringify({container:s.name,port:s.port,state:'READY',syntheticOnly:true}));}
 else{
  const s=await loadTarget();const sql=await connect(s);
  try{
   if(command==='prepare'){
    const {prepare}=await import('./schema.ts');await prepare(s);console.log('PoC schema prepared; production schema unchanged');
   }else if(command==='status'){
    const [r]=await sql`select (select count(*) from poc_auth.user)+(select count(*) from poc_auth.account)+(select count(*) from poc_auth.session)+(select count(*) from poc_auth.verification)+(select count(*) from poc_app.staff)+(select count(*) from poc_app.organizations)+(select count(*) from poc_audit.events) as fixture_rows,(select count(*) from poc_app.schema_history) as schema_files,(select count(*) from pg_stat_activity where datname=current_database() and pid<>pg_backend_pid() and backend_type='client backend') as other_connections,(select count(*) from pg_constraint where conname like 'poc_fail%') as failure_constraints,(select count(*) from pg_roles where rolname in ('poc_auth','poc_api','poc_collector') and (rolconnlimit<>-1 or rolsuper or rolbypassrls or rolcreaterole or rolcreatedb)) as unsafe_runtime_roles`;
    console.log(JSON.stringify(r));
   }else{const [r]=await sql`select count(*)::int n from pg_stat_activity where datname=current_database() and pid<>pg_backend_pid() and backend_type='client backend'`;if(r?.n!==0)throw Error('BUSY');}
  }finally{await sql.end({timeout:2});}
  if(command==='stop'){await docker(['stop','--time','10',s.containerId]);console.log('Owned PoC container stopped; volume/private restart settings retained');}
 }
}catch(e){console.error(safeError(e));process.exitCode=1;}
