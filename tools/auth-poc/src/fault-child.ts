import {startServer} from './server.ts';
import {loadTarget,readPrivate,safeError} from './target.ts';
import type {Stage} from './experiment.ts';
// Only the parent test controls this IPC channel. No request/header/env fault switch.
process.once('message',async(message:{stage:Stage;auditMode?:'separate'|'atomic'})=>{
 try{
  const child=await startServer(await loadTarget(),{secret:await readPrivate('auth.secret'),auditMode:message.auditMode,onStage:async(stage)=>{
   if(stage===message.stage){process.send?.({stage});await new Promise<void>(()=>{});}
  }});
  process.send?.({ready:child.origin});
  for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>{void child.close().then(()=>process.exit(0));});
 }catch(e){process.send?.({error:safeError(e)});process.exitCode=1;}
});
