import {expect,it} from 'vitest';
import {evaluatePrivateStartPolicy} from './policy.ts';
import {apiBundle,apiManifest,workerBundle,workerManifest,encode} from './fixtures.test.data.ts';
const target=()=>{const d=apiBundle().database;return {host:d.host,port:d.port,database:d.database,identityToken:d.identityToken,systemId:d.systemId};};
const config=(service:'api'|'worker'='api')=>({bundleBytes:encode(service==='api'?apiBundle():workerBundle()),manifestBytes:encode(service==='api'?apiManifest():workerManifest()),service,generation:'run-one'});
const observation=(service:'api'|'worker'='api',ingress='direct')=>({service,ingress,lifecycle:'starting',generation:'run-one',deploymentId:'review-one',target:target(),checks:service==='api'?{database:'PASSED',auth:'PASSED',storage:'PASSED',phoneKeys:'PASSED',services:'PASSED'}:{database:'PASSED'}});
const blocked={decision:'BLOCKED',code:'PRIVATE_START_BLOCKED'};
it.each(['direct','fixed-https'])('accepts only a complete pure API policy observation with %s ingress',ingress=>{
 expect(evaluatePrivateStartPolicy(config(),observation('api',ingress))).toEqual({decision:'POLICY_SATISFIED'});
});
const failures=['MISSING','FAILED','TIMEOUT','THREW','TARGET_MISMATCH','PENDING'];
for(const ingress of ['direct','fixed-https'])for(const dependency of ['database','auth','storage','phoneKeys','services']){
 it.each(failures)('blocks '+ingress+' '+dependency+' %s',state=>{
  const o=observation('api',ingress);expect(evaluatePrivateStartPolicy(config(),{...o,checks:{...o.checks,[dependency]:state}})).toEqual(blocked);
 });
 it('blocks missing '+ingress+' '+dependency,()=>{
  const o=observation('api',ingress);delete (o.checks as Record<string,unknown>)[dependency];expect(evaluatePrivateStartPolicy(config(),o)).toEqual(blocked);
 });
}
it.each(['direct','fixed-https'])('does not let worker policy depend on or accept API secrets: %s',ingress=>{
 expect(evaluatePrivateStartPolicy(config('worker'),observation('worker',ingress))).toEqual({decision:'POLICY_SATISFIED'});
 const o=observation('worker',ingress);
 expect(evaluatePrivateStartPolicy(config('worker'),{...o,checks:{...o.checks,auth:'PASSED'}})).toEqual(blocked);
});
it.each(failures)('worker blocks DB %s before any polling could be allowed',state=>{
 const o=observation('worker');expect(evaluatePrivateStartPolicy(config('worker'),{...o,checks:{database:state}})).toEqual(blocked);
});
it.each(['stopping','stopped','running',undefined])('blocks lifecycle %s',lifecycle=>{
 expect(evaluatePrivateStartPolicy(config(),{...observation(),lifecycle})).toEqual(blocked);
});
it('blocks different generations, deployment, service and every target field',()=>{
 const o=observation();
 for(const patch of [{generation:'old-run'},{deploymentId:'other'},{service:'worker'},{ingress:'DIRECT'},{generation:undefined},{unknown:'synthetic-private-canary'}])expect(evaluatePrivateStartPolicy(config(),{...o,...patch})).toEqual(blocked);
 for(const field of ['host','port','database','identityToken','systemId'])expect(evaluatePrivateStartPolicy(config(),{...o,target:{...o.target,[field]:field==='port'?5433:'other'}})).toEqual(blocked);
 expect(evaluatePrivateStartPolicy({...config(),generation:''},o)).toEqual(blocked);
});
it('cannot satisfy policy with invalid configuration, missing manifest, optional auth or a claimed READY result',()=>{
 const b=apiBundle(); const {auth,...withoutAuth}=b;void auth;
 for(const bundleBytes of [encode({...b,database:{...b.database,tls:'local-only'}}),encode(withoutAuth),encode({...b,ready:true})])expect(evaluatePrivateStartPolicy({...config(),bundleBytes},observation())).toEqual(blocked);
 expect(evaluatePrivateStartPolicy({...config(),manifestBytes:new Uint8Array()},observation())).toEqual(blocked);
 for(const checks of [{database:true,auth:true,storage:true,phoneKeys:true,services:true},{database:'CONNECTED',auth:'PASSED',storage:'PASSED',phoneKeys:'PASSED',services:'PASSED'}])expect(evaluatePrivateStartPolicy(config(),{...observation(),checks})).toEqual(blocked);
});
it('malformed observations return only a fixed result without caller causes',()=>{
 for(const value of [null,undefined,{},true,[],{cause:'synthetic-private-canary'}])expect(evaluatePrivateStartPolicy(config(),value)).toEqual(blocked);
 const result=evaluatePrivateStartPolicy(config(),{...observation(),checks:{database:'synthetic-private-canary'}});
 expect(JSON.stringify(result)).not.toContain('canary');expect(result).not.toHaveProperty('ready');expect(result).not.toHaveProperty('approved');expect(result).not.toHaveProperty('cause');
});
