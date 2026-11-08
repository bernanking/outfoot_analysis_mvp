import {attest,docker,certificates} from './target.ts';
import {runtimeStatus} from './launcher.ts';
import {publicState,services,type State} from './safety.ts';
export async function health(s:State){
 const get=async(path:string)=>{try{const r=await fetch('http://127.0.0.1:'+s.ports.api+'/api/v1/'+path,{redirect:'error',signal:AbortSignal.timeout(5000)});const value=await r.json();const data=value?.data;return path==='live'?{status:r.status,alive:data?.alive===true}:{status:r.status,businessReady:data?.businessReady===true,database:typeof data?.database?.state==='string'?data.database.state:'UNKNOWN',auth:typeof data?.auth==='string'?data.auth:'UNKNOWN',storage:typeof data?.storage==='string'?data.storage:'UNKNOWN'};}catch{return {status:null,unavailable:true};}};
 return {live:await get('live'),ready:await get('ready')};
}
export async function status(s:State){
 await attest(s);const running:Record<string,boolean>={};for(const name of services){const [d]=JSON.parse(await docker(['inspect','--type','container',s.containers[name]!]));running[name]=d.State?.Running===true;}
 const runtime=await runtimeStatus(s);
 return {...publicState(s),containers:running,certificates:await certificates(false),runtime,health:runtime?.listening?await health(s):null,worker:false};
}
