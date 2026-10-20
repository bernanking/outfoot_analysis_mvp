import {createServer,connect,type Socket} from 'node:net';
import {loadTarget} from './target.ts';
/** Test-only PostgreSQL wire interruption, restricted to the attested target. No bytes are logged. */
export async function workerWireFault(operation:string){
 const target=await loadTarget(),sockets=new Set<Socket>();let dropped=false,offline=false;
 const server=createServer(client=>{
  if(offline){client.destroy();return;}
  const upstream=connect({host:'127.0.0.1',port:target.port});sockets.add(client);sockets.add(upstream);
  for(const s of [client,upstream]){s.on('error',()=>{});s.on('close',()=>{sockets.delete(s);(s===client?upstream:client).destroy();});}
  let front=Buffer.alloc(0),back=Buffer.alloc(0),startup=true,armed=false;
  client.on('data',chunk=>{
   upstream.write(chunk);front=Buffer.concat([front,chunk]);
   for(;;){if(startup){if(front.length<4)return;const n=front.readInt32BE(0);if(front.length<n)return;front=front.subarray(n);startup=false;continue;}
    if(front.length<5)return;const n=1+front.readInt32BE(1);if(front.length<n)return;
    if(front[0]===81||front[0]===80){const offset=front[0]===80?front.indexOf(0,5)+1:5;const query=front.subarray(offset,front.indexOf(0,offset)).toString();if(operation&&query.includes('public.'+operation+'('))armed=true;}
    front=front.subarray(n);
   }
  });
  upstream.on('data',chunk=>{
   back=Buffer.concat([back,chunk]);
   while(back.length>=5){const n=1+back.readInt32BE(1);if(back.length<n)return;const frame=back.subarray(0,n);back=back.subarray(n);
    if(!dropped&&armed&&frame[0]===67&&frame.subarray(5).toString()==='COMMIT\0'){dropped=true;client.destroy();upstream.destroy();return;}
    client.write(frame);
   }
  });
 });
 await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));
 return {port:(server.address() as {port:number}).port,systemId:target.systemId,dropped:()=>dropped,
  disconnect(){offline=true;for(const s of sockets)s.destroy();},reconnect(){offline=false;},
  close:async()=>{for(const s of sockets)s.destroy();await new Promise<void>(r=>server.close(()=>r()));}};
}
