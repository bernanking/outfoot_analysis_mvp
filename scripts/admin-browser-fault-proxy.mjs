// Local browser fault injection only. No production entry point or persisted request data.
import http from 'node:http';
import readline from 'node:readline';
if(!process.argv.includes('--test-only'))throw new Error('explicit --test-only required');
let fault=null;const held=new Set();
const origin='http://localhost:5173',prefix='/functions/v1/api/v1';
const server=http.createServer(async(req,res)=>{
 if(!req.url?.startsWith(`${prefix}/`)||(req.headers.origin&&req.headers.origin!==origin)){res.writeHead(403);res.end();return;}
 const chunks=[];let size=0;
 try{
  for await(const chunk of req){size+=chunk.length;if(size>262144){res.writeHead(413);res.end();return;}chunks.push(chunk);}
  const isSearch=req.method==='POST'&&req.url===`${prefix}/admin/records/consultations/search`;
  const current=isSearch&&['fail-search','delay-search'].includes(fault)?fault:req.method==='DELETE'&&fault==='lose-delete-response'?fault:null;
  if(current)fault=null;
  if(current==='fail-search'){res.writeHead(503,{'access-control-allow-origin':origin,'content-type':'application/json'});res.end(JSON.stringify({error:{code:'INTERNAL_ERROR',message:'합성 장애 주입',requestId:'t16-browser-fault'}}));console.log('injected search failure');return;}
  const headers={...req.headers};delete headers.host;delete headers.connection;delete headers['content-length'];
  const upstream=await fetch(`http://127.0.0.1:54321${req.url}`,{method:req.method,headers,body:['GET','HEAD'].includes(req.method)?undefined:Buffer.concat(chunks)});
  const bytes=Buffer.from(await upstream.arrayBuffer());
  const responseHeaders=Object.fromEntries([...upstream.headers].filter(([key])=>!['content-encoding','content-length','transfer-encoding','connection'].includes(key)));
  const send=()=>{if(!res.destroyed){res.writeHead(upstream.status,responseHeaders);res.end(bytes);}};
  if(current==='lose-delete-response'&&upstream.ok){res.writeHead(502,{'access-control-allow-origin':origin,'content-type':'application/json'});res.end(JSON.stringify({error:{code:'INTERNAL_ERROR',message:'합성 응답 전달 실패',requestId:'t16-browser-lost-response'}}));console.log('committed delete response replaced by gateway failure');return;}
  if(current==='delay-search'){held.add(send);console.log('search response held');return;}
  send();
 }catch{if(!res.destroyed){res.writeHead(502,{'access-control-allow-origin':origin});res.end();}console.log('local proxy upstream unavailable');}
});
const input=readline.createInterface({input:process.stdin});
input.on('line',line=>{
 const command=line.trim();
 if(['fail-search','delay-search','lose-delete-response'].includes(command)){fault=command;console.log(`armed ${command}`);}
 else if(command==='release'){for(const send of held)send();held.clear();console.log('released held responses');}
 else if(command==='quit'){held.clear();server.closeAllConnections();server.close();input.close();}
});
server.listen(54400,'127.0.0.1',()=>console.log('T16 local fault proxy ready; no request bodies or credentials logged'));
