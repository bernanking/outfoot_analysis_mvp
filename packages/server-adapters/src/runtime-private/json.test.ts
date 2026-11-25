import {expect,it} from 'vitest';
import {parsePrivateJson} from './json.ts';
const bytes=(s:string)=>new TextEncoder().encode(s);
it('preserves JSON values including Unicode, escaped punctuation and nested collections',()=>{
 expect(parsePrivateJson(bytes('{"text":"한글 \\uD83D\\uDE00 \\" \\\\","a":[true,false,null,-1.25e2,{"b":0}]}'))).toEqual({text:'한글 😀 " \\',a:[true,false,null,-125,{b:0}]});
});
it.each(['{"a":1,"a":2}','{"a":1,"\\u0061":2}','{"child":{"x":1,"x":2}}','[{"x":1,"x":2}]'])('rejects duplicate decoded keys: %s',s=>{
 expect(()=>parsePrivateJson(bytes(s))).toThrow(/^PRIVATE_JSON_INVALID$/);
});
it.each(['',' ','{','{"a":}','{"a":1,}','[1,]','[01]','[+1]','[.1]','[1.]','[1e]','true false','undefined','NaN','Infinity','1e400','"\\uD800"','"\\uDC00"','"x\n"','{"__proto__":{}}','{"constructor":1}','{"prototype":1}','\uFEFF{}'])('rejects malformed or unsafe input %s',s=>{
 expect(()=>parsePrivateJson(bytes(s))).toThrow(/^PRIVATE_JSON_INVALID$/);
});
it.each([new Uint8Array([0xc3,0x28]),new Uint8Array([0xed,0xa0,0x80]),new Uint8Array([0xff])])('rejects malformed UTF-8',raw=>{
 expect(()=>parsePrivateJson(raw)).toThrow(/^PRIVATE_JSON_INVALID$/);
});
it('counts the raw byte limit, accepts the boundary and blocks one more byte',()=>{
 const boundary=' '.repeat(262142)+'{}';expect(parsePrivateJson(bytes(boundary))).toEqual({});
 expect(()=>parsePrivateJson(bytes(' '+boundary))).toThrow(/^PRIVATE_JSON_INVALID$/);
 expect(()=>parsePrivateJson(bytes('"'+ '한'.repeat(87382)+'"'))).toThrow(/^PRIVATE_JSON_INVALID$/);
});
it('bounds nesting at 32 containers',()=>{
 expect(parsePrivateJson(bytes('['.repeat(32)+'0'+']'.repeat(32)))).toBeDefined();
 expect(()=>parsePrivateJson(bytes('['.repeat(33)+'0'+']'.repeat(33)))).toThrow(/^PRIVATE_JSON_INVALID$/);
});
it('copies decoded values, keeps duplicate keys in separate objects valid, and exposes no raw error',()=>{
 expect(parsePrivateJson(bytes('[{"a":1},{"a":2}]'))).toEqual([{a:1},{a:2}]);
 try{parsePrivateJson(bytes('{"synthetic-private-canary":'));throw Error('expected rejection');}
 catch(e){expect(e).toBeInstanceOf(Error);expect((e as Error).message).toBe('PRIVATE_JSON_INVALID');expect((e as Error).cause).toBeUndefined();expect(String(e)).not.toContain('canary');}
});
