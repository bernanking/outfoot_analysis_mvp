import {expect,it} from 'vitest';
import {composeNodeApplication} from './composition.ts';
const env:Record<string,string>={APP_ENV:'staging',AI_MODE:'disabled',ALLOWED_ORIGINS:'https://review.example.invalid'};
it.each(['fixed-https','unexpected',''])('fails closed instead of serving without auth for requested ingress %j',async mode=>{
 const attempted=composeNodeApplication(n=>({...env,OUTFOOT_INGRESS_MODE:mode})[n],()=>{}).then(async app=>{await app.close();return 'unexpected application start';});
 await expect(attempted).rejects.toThrow();
});
it('does not infer ingress from Railway or forwarded-origin environment hints',async()=>{
 const app=await composeNodeApplication(n=>({...env,RAILWAY_ENVIRONMENT_NAME:'staging',RAILWAY_PUBLIC_DOMAIN:'review.example.invalid'})[n],()=>{});
 try{expect(app.ingress).toBeUndefined();expect((await app.handler(new Request('http://localhost/api/v1/live'))).status).toBe(200);}finally{await app.close();}
});

import {createIngressPolicy,validateIngressPolicy,readIngressMode} from './ingress.ts';
const good={appEnv:'staging',authOrigin:'https://review.example.invalid',authConfigured:true,allowedOrigins:'https://review.example.invalid'};
it('defaults to direct and freezes the explicitly requested policy',()=>{
 expect(readIngressMode(undefined)).toBe('direct');expect(createIngressPolicy('direct',good)).toBeUndefined();
 expect(createIngressPolicy('fixed-https',good)).toEqual({mode:'fixed-https',origin:good.authOrigin});expect(Object.isFrozen(createIngressPolicy('fixed-https',good))).toBe(true);
});
it('uses the same fixed HTTPS boundary in production without pretending to be staging',()=>{
 expect(createIngressPolicy('fixed-https',{...good,appEnv:'production'})).toEqual({mode:'fixed-https',origin:good.authOrigin});
});
it.each([{appEnv:'local'},{appEnv:'unknown'},{authConfigured:false},{authOrigin:undefined},{allowedOrigins:undefined},{allowedOrigins:'*'},{allowedOrigins:'https://foreign.invalid'},{allowedOrigins:good.authOrigin+','+good.authOrigin}])('fails closed for incomplete or expanded configuration %j',patch=>{
 expect(()=>createIngressPolicy('fixed-https',{...good,...patch})).toThrow('INGRESS_CONFIG_INVALID');
});
it.each(['http://review.example.invalid','https://*.example.invalid','https://review.example.invalid/','https://review.example.invalid/path','https://user:pass@review.example.invalid','https://review.example.invalid?x=1','https://review.example.invalid#x','https://REVIEW.example.invalid','https://review.example.invalid:443','https://review.example.invalid.'])('rejects noncanonical configured authority %s',origin=>{
 expect(()=>validateIngressPolicy({mode:'fixed-https',origin})).toThrow('INGRESS_CONFIG_INVALID');
});
