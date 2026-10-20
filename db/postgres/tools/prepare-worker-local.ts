import {prepareWorker} from './worker-local.ts';
try{console.log(JSON.stringify(await prepareWorker()));}catch{console.error('WORKER_PREPARE_FAILED');process.exitCode=1;}
