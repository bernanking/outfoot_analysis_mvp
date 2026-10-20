import {expect,it} from 'vitest';
import {readBoundedJson} from './boundedJson.ts';
it('Content-Length 없이도 스트림 상한을 적용하고 초과 스트림을 취소한다',async()=>{
 let cancelled=false;const body=new ReadableStream({pull(c){c.enqueue(new Uint8Array(100));},cancel(){cancelled=true;}});
 const r=new Request('http://localhost',{method:'POST',headers:{'content-type':'application/json'},body,duplex:'half'} as RequestInit);
 await expect(readBoundedJson(r,99)).rejects.toThrow();expect(cancelled).toBe(true);
});
it('UTF-8 바이트 상한과 JSON 형식을 검사한다',async()=>{
 const make=()=>new Request('http://localhost',{method:'POST',headers:{'content-type':'application/json'},body:'{"x":"합성"}'});
 expect(await readBoundedJson(make(),30)).toEqual({x:'합성'});await expect(readBoundedJson(make(),10)).rejects.toThrow();
});
