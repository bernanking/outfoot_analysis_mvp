import {describe,it,expect} from 'vitest';
import {parseAuthConfig} from './config.ts';
const valid={host:'127.0.0.1',port:54329,database:'outfoot_m02a',password:'a'.repeat(64),collectorPassword:'b'.repeat(64),secret:'c'.repeat(64),origin:'http://127.0.0.1:5182',tls:'local-only',identityToken:'00000000-0000-4000-8000-000000000001',systemId:'1234',expiresIn:3600,updateAge:60,loginWindowSeconds:60,loginMax:100};
describe('explicit Node auth configuration',()=>{
 it('accepts explicit local settings without implying an operational policy',()=>expect(parseAuthConfig(valid,'local').expiresIn).toBe(3600));
 it('rejects missing policy values, unknown fields and credentials embedded in origin',()=>{for(const v of [{...valid,expiresIn:undefined},{...valid,cache:true},{...valid,origin:'http://user:password@127.0.0.1:5182'}])expect(()=>parseAuthConfig(v,'local')).toThrow('AUTH_CONFIG_INVALID');});
 it('rejects remote plaintext and insecure production',()=>{expect(()=>parseAuthConfig({...valid,host:'example.test'},'local')).toThrow();expect(()=>parseAuthConfig(valid,'production')).toThrow();});
 it('does not accept owner names, paths, wildcard origins or zero limits',()=>{for(const v of [{...valid,username:'outfoot_owner'},{...valid,origin:'http://127.0.0.1:5182/path'},{...valid,origin:'*'},{...valid,loginMax:0}])expect(()=>parseAuthConfig(v,'local')).toThrow();});
});
