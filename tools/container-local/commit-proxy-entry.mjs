// Test-only PostgreSQL TLS wire interruption. Never bundled in production.
// The proxy forwards all requests and drops one server COMMIT acknowledgement
// after a READY write. It retains no packets, query parameters or credentials.
import net from 'node:net';
import tls from 'node:tls';
import {Buffer} from 'node:buffer';
import process from 'node:process';
import console from 'node:console';
import {readFile} from 'node:fs/promises';
const context=tls.createSecureContext({key:await readFile('/test/server.key'),cert:await readFile('/test/server.crt')});
const ca=await readFile('/test/ca.crt'),sockets=new Set();let dropped=false;
const server=net.createServer(raw=>{
 sockets.add(raw);raw.on('error',()=>{});raw.on('close',()=>sockets.delete(raw));
 raw.once('data',hello=>{
  if(hello.length!==8||hello.readUInt32BE(4)!==80877103){raw.destroy();return;}
  raw.write('S');const client=new tls.TLSSocket(raw,{isServer:true,secureContext:context});sockets.add(client);client.on('error',()=>{});
  const tcp=net.connect(5432,'postgres');sockets.add(tcp);tcp.on('error',()=>client.destroy());tcp.once('connect',()=>tcp.write(hello));client.pause();
  tcp.once('data',answer=>{
   if(answer.toString()!=='S'){client.destroy();tcp.destroy();return;}
   const upstream=tls.connect({socket:tcp,servername:'postgres',ca,rejectUnauthorized:true});sockets.add(upstream);
   const close=()=>{client.destroy();upstream.destroy();sockets.delete(client);sockets.delete(upstream);sockets.delete(tcp);};client.on('close',close);upstream.on('close',close);upstream.on('error',close);
   let front=Buffer.alloc(0),back=Buffer.alloc(0),startup=true,readyWrite=false;
   client.on('data',chunk=>{
    upstream.write(chunk);front=Buffer.concat([front,chunk]);if(front.length>2*1024*1024){close();return;}
    for(;;){if(startup){if(front.length<4)return;const n=front.readInt32BE(0);if(n<4){close();return;}if(front.length<n)return;front=front.subarray(n);startup=false;continue;}
     if(front.length<5)return;const n=1+front.readInt32BE(1);if(n<5){close();return;}if(front.length<n)return;
     const type=String.fromCharCode(front[0]);if(type==='Q'||type==='P'){const offset=type==='P'?front.indexOf(0,5)+1:5;const query=front.subarray(offset,front.indexOf(0,offset)).toString();if(/update\s+public\.media_assets\s+set\s+state\s*=\s*'READY'/i.test(query))readyWrite=true;}
     front=front.subarray(n);
    }
   });
   upstream.on('data',chunk=>{back=Buffer.concat([back,chunk]);if(back.length>2*1024*1024){close();return;}while(back.length>=5){const n=1+back.readInt32BE(1);if(n<5){close();return;}if(back.length<n)return;const frame=back.subarray(0,n);back=back.subarray(n);if(!dropped&&readyWrite&&frame[0]===67&&frame.subarray(5).toString()==='COMMIT\0'){dropped=true;console.log('COMMIT_ACK_DROPPED');close();return;}client.write(frame);}});
   upstream.once('secureConnect',()=>client.resume());
  });
 });
});
server.listen(5543,'0.0.0.0',()=>console.log('PROXY_READY'));
for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>{for(const s of sockets)s.destroy();server.close();});
