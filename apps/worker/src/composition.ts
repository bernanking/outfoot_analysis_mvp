import {open,constants} from 'node:fs/promises';
import {runFootprintJob,runAiJob,footprintWorkerProvider,aiWorkerProvider,type EnvReader,type FootprintJobConfig} from '@outfoot/api-core';
import {parseWorkerDatabaseConfig,createWorkerDatabase,createPostgresFootprintWorkerStore,createPostgresAiWorkerStore} from '../../../packages/server-adapters/src/postgres/worker.ts';
import {startPolling,type WorkerLog} from './runner.ts';
export async function composeWorker(readEnv:EnvReader,log:(event:WorkerLog)=>void){
 const appEnv=readEnv('APP_ENV');
 if(appEnv!=='local'&&appEnv!=='staging'&&appEnv!=='production')throw Error('WORKER_CONFIG_INVALID');
 const path=readEnv('OUTFOOT_WORKER_DATABASE_CONFIG');if(!path)throw Error('WORKER_CONFIG_INVALID');
 let raw:unknown;
 try{const f=await open(path,constants.O_RDONLY|constants.O_NOFOLLOW);try{
  const s=await f.stat();if(!s.isFile()||s.size>65536||(s.mode&0o077)!==0||s.uid!==process.getuid?.())throw Error();
  raw=JSON.parse(await f.readFile('utf8'));
 }finally{await f.close();}}catch{throw Error('WORKER_CONFIG_INVALID');}
 const db=createWorkerDatabase(parseWorkerDatabaseConfig(raw,appEnv));
 try{
  if(!await db.probe())throw Error('WORKER_DATABASE_UNAVAILABLE');
  const footprintConfig:FootprintJobConfig={appEnv,mockEnabled:readEnv('FOOTPRINT_MOCK_ENABLED')==='true'},aiConfig:FootprintJobConfig={appEnv,mockEnabled:readEnv('AI_MOCK_ENABLED')==='true'};
  const footprint=createPostgresFootprintWorkerStore(db.sql),ai=createPostgresAiWorkerStore(db.sql);
  const runner=startPolling({footprint:()=>runFootprintJob({store:footprint,provider:j=>footprintWorkerProvider(footprintConfig,j)}),
   ai:()=>runAiJob({store:ai,provider:j=>aiWorkerProvider(aiConfig,j)})},log);
  return {runner,close:db.close};
 }catch{await db.close();throw Error('WORKER_START_FAILED');}
}
