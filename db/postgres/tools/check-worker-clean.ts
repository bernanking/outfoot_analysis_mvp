import './check-media-clean.ts';
import {readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {loadTarget,connectTarget} from './target.ts';
try{
 const sql=await connectTarget(await loadTarget(),'outfoot_bootstrap');
 try{
  const [r]=await sql`select
   (select count(*)::int from pg_stat_activity where usename='outfoot_worker_connection') as worker_connections,
   (select count(*)::int from pg_constraint where conname like 'm05_%') as injected_constraints,
   (select count(*)::int from pg_proc where proname like 'm05_%') as injected_functions,
   (select count(*)::int from pg_trigger where tgname like 'm05_%') as injected_triggers`;
  console.log(JSON.stringify(r));if(Object.values(r!).some(n=>n!==0))throw Error('CLEANUP_REMAINS');
 }finally{await sql.end({timeout:2});}
 const dirs=(await readdir(tmpdir())).filter(n=>/^outfoot-m05-(crash|browser|wire)-/.test(n));
 console.log(JSON.stringify({temporaryWorkerDirectories:dirs.length}));if(dirs.length)throw Error('CLEANUP_REMAINS');
 if(!process.exitCode)console.log('M05 owned cleanup verified; persistent private restart configuration retained');
}catch{console.error('M05_CLEANUP_CHECK_FAILED');process.exitCode=1;}
