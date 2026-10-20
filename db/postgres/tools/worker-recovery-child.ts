// Test-only persistent mock call journal around the same core runner/polling used in production.
import {readFile,open} from 'node:fs/promises';
import {runFootprintJob,runAiJob,footprintWorkerProvider,aiWorkerProvider} from '@outfoot/api-core';
import {createWorkerDatabase,parseWorkerDatabaseConfig,createPostgresFootprintWorkerStore,createPostgresAiWorkerStore} from '../../../packages/server-adapters/src/postgres/worker.ts';
import {startPolling} from '../../../apps/worker/src/runner.ts';
import {workerConfigPath} from './worker-local.ts';
const journal=process.argv[2];if(!process.send||!journal)throw Error('TEST_CHILD_INVALID');
const db=createWorkerDatabase(parseWorkerDatabaseConfig(JSON.parse(await readFile(workerConfigPath,'utf8')),'local'));
const record=async(kind:string,id:string)=>{const f=await open(journal,'a',0o600);try{await f.write(JSON.stringify({kind,id})+'\n');await f.sync();}finally{await f.close();}};
try{
 if(!await db.probe())throw Error('TEST_TARGET_INVALID');
 const config={appEnv:'local' as const,mockEnabled:true};
 const runner=startPolling({footprint:()=>runFootprintJob({store:createPostgresFootprintWorkerStore(db.sql),provider:j=>{const p=footprintWorkerProvider(config,j)!;return {...p,analyze:async(...a)=>{await record('footprint',j.id);return p.analyze(...a);}};}}),
  ai:()=>runAiJob({store:createPostgresAiWorkerStore(db.sql),provider:j=>{const p=aiWorkerProvider(config,j)!;return {...p,generate:async(...a)=>{await record('ai',j.id);return p.generate(...a);}};}})},()=>{});
 process.send({ready:true});let stopped=false;
 const stop=async()=>{if(stopped)return;stopped=true;runner.stop();await runner.done;await db.close();process.disconnect?.();};
 process.once('SIGTERM',()=>{void stop();});process.once('SIGINT',()=>{void stop();});
}catch{await db.close();process.exitCode=1;process.disconnect?.();}
