import {RouteError} from '../../errors.ts';
/** Streaming wire limit, including requests without an honest Content-Length. */
export async function readBoundedJson(request:Request,limit:number):Promise<unknown>{
 const invalid=(detail:string)=>new RouteError(400,'VALIDATION_ERROR',{detail:`body:${detail}`,fieldErrors:{_body:'요청 본문을 확인해 주세요.'}});
 if(!/^application\/json(\s*;|$)/i.test(request.headers.get('content-type')??''))throw invalid('content_type');
 if(Number(request.headers.get('content-length')??0)>limit)throw invalid('too_large');
 const reader=request.body?.getReader();if(!reader)throw invalid('invalid_json');
 let size=0,text='';const decoder=new TextDecoder('utf-8',{fatal:true});
 let timedOut=false;const timer=setTimeout(()=>{timedOut=true;void reader.cancel();},20_000);let ended=false;
 try{
  for(;;){const r=await reader.read();if(r.done){ended=true;break;}size+=r.value.byteLength;if(size>limit)throw invalid('too_large');text+=decoder.decode(r.value,{stream:true});}
  if(timedOut)throw invalid("timeout");text+=decoder.decode();return JSON.parse(text);
 }catch(e){if(e instanceof RouteError)throw e;throw invalid('invalid_json');}
 finally{clearTimeout(timer);if(!ended)void reader.cancel().catch(()=>{});reader.releaseLock();}
}
