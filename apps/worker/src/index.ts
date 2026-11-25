import {composeWorker} from './composition.ts';
import {startupFailureCode} from '../../../packages/server-adapters/src/startup.ts';
const log=(event:object)=>{process.stdout.write(JSON.stringify({...event,at:new Date().toISOString()})+'\n');};
try{
 const worker=await composeWorker(name=>process.env[name],log);log({event:'worker_started',databaseChecked:true,realProviderConfigured:false,
  footprintProvider:process.env.APP_ENV!=='production'&&process.env.FOOTPRINT_MOCK_ENABLED==='true'?'MOCK_SYNTHETIC_ONLY':'NOT_CONFIGURED',
  aiProvider:process.env.APP_ENV!=='production'&&process.env.AI_MOCK_ENABLED==='true'?'MOCK_SYNTHETIC_ONLY':'NOT_CONFIGURED'});
 let stopping=false;
 const stop=async()=>{
  if(stopping)return;stopping=true;worker.runner.stop();log({event:'worker_stopping'});
  let timer:ReturnType<typeof setTimeout>|undefined;
  const drained=await Promise.race([worker.runner.done.then(()=>true),new Promise<boolean>(r=>{timer=setTimeout(()=>r(false),10000);})]);
  clearTimeout(timer);
  try{await worker.close();}catch{log({event:'worker_close_failed',code:'PRIVATE_RUNTIME_PRESERVED'});process.exit(1);}
  log({event:drained?'worker_stopped':'worker_drain_expired'});
  // A provider promise cannot keep an unbounded socket alive after the deadline.
  // Never rewrite dispatch/lease state to make shutdown look successful.
  process.exit(drained?0:1);
 };
 process.once('SIGINT',()=>{void stop();});process.once('SIGTERM',()=>{void stop();});
}catch(error){const code=startupFailureCode(error);log({event:'worker_start_failed',code,...(code==='WORKER_CLOSE_FAILED'?{runtimeFiles:'PRESERVED'}:{})});process.exitCode=1;}
