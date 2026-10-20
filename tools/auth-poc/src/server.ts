import {createAdaptorServer} from '@hono/node-server';
import type {AddressInfo,Socket} from 'node:net';
import {once} from 'node:events';
import {createExperiment,type ExperimentOptions} from './experiment.ts';
import type {State} from './target.ts';

export async function startServer(state:State,options:Omit<ExperimentOptions,'origin'>,extra?:(request:Request)=>Promise<Response|null>){
 let app:Awaited<ReturnType<typeof createExperiment>>|undefined;
 const sockets=new Set<Socket>();
 const server=createAdaptorServer({fetch:async request=>{
  // Do not accept forwarded authorities in this direct-loopback PoC.
  if(request.headers.has('forwarded')||[...request.headers.keys()].some(k=>k.startsWith('x-forwarded-')))return new Response(null,{status:403});
  const added=await extra?.(request);if(added)return added;
  return app?app.handler(request):new Response(null,{status:503});
 }});
 server.on('connection',socket=>{sockets.add(socket);socket.on('close',()=>sockets.delete(socket));});
 server.listen(0,'127.0.0.1');await once(server,'listening');
 const port=(server.address() as AddressInfo).port,origin='http://127.0.0.1:'+port;
 try{app=await createExperiment(state,{...options,origin});}
 catch(e){server.close();for(const s of sockets)s.destroy();throw e;}
 let closing:Promise<void>|undefined;
 return {app,origin,server,close:()=>closing??=(async()=>{
  const closed=new Promise<void>((resolve,reject)=>server.close(e=>e?reject(e):resolve()));
  const timer=setTimeout(()=>{for(const s of sockets)s.destroy();},3000);timer.unref();
  try{if('closeIdleConnections'in server)server.closeIdleConnections();await closed;}finally{clearTimeout(timer);await app!.close();}
 })()};
}
