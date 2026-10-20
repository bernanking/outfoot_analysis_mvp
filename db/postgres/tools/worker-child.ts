// Test-only OS interruption entry point. Never imported by production.
import {readFile,open} from 'node:fs/promises';
import {runFootprintJob,runAiJob,footprintWorkerProvider,aiWorkerProvider} from '@outfoot/api-core';
import {createWorkerDatabase,parseWorkerDatabaseConfig,createPostgresFootprintWorkerStore,createPostgresAiWorkerStore} from '../../../packages/server-adapters/src/postgres/worker.ts';
import {workerConfigPath} from './worker-local.ts';
const [kind,phase,journal]=process.argv.slice(2);
if(!process.send||!['footprint','ai'].includes(kind??'')||!['A','B','C','WAIT'].includes(phase??'')||!journal)throw Error('TEST_CHILD_INVALID');
const db=createWorkerDatabase(parseWorkerDatabaseConfig(JSON.parse(await readFile(workerConfigPath,'utf8')),'local'));
const pause=async(point:string,job?:{id:string;lockToken:string})=>{
 if(point!==phase)return;
 process.send!({point,...job});
 await new Promise<void>(r=>process.once('message',()=>r()));
};
const record=async()=>{const f=await open(journal,'a',0o600);try{await f.write(kind+'\n');await f.sync();}finally{await f.close();}};
const config={appEnv:'local' as const,mockEnabled:true};
try{
 if(!await db.probe())throw Error('WORKER_TARGET_INVALID');
 if(kind==='footprint'){
  const store=createPostgresFootprintWorkerStore(db.sql);
  await runFootprintJob({store:{...store,claim:async()=>{const j=await store.claim();if(j)await pause('A',j);return j;},startDispatch:async(id,token)=>{const ok=await store.startDispatch(id,token);if(ok)await pause('B',{id,lockToken:token});return ok;},finish:async(...a)=>{await pause('C',{id:a[0],lockToken:a[1]});return store.finish(...a);}},
   provider:j=>{const p=footprintWorkerProvider(config,j)!;return {...p,analyze:async(...a)=>{await record();await pause('WAIT',j);return p.analyze(...a);}};}});
 }else{
  const store=createPostgresAiWorkerStore(db.sql);
  await runAiJob({store:{...store,claim:async()=>{const j=await store.claim();if(j)await pause('A',j);return j;},startDispatch:async(id,token)=>{const ok=await store.startDispatch(id,token);if(ok)await pause('B',{id,lockToken:token});return ok;},finish:async(...a)=>{await pause('C',{id:a[0],lockToken:a[1]});return store.finish(...a);}},
   provider:j=>{const p=aiWorkerProvider(config,j)!;return {...p,generate:async(...a)=>{await record();await pause('WAIT',j);return p.generate(...a);}};}});
 }
 process.send({done:true});
}catch{process.send({failed:true});process.exitCode=1;}
finally{await db.close();process.disconnect?.();}
