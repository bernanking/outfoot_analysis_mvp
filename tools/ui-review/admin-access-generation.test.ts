import {it} from 'node:test';
import assert from 'node:assert/strict';
import {assertGenerationReservations} from './admin-access-generation.ts';
const protectedTarget={token:'5991dbcf-1111-4111-8111-111111111111',project:'outfoot-ui23-5991dbcf',systemId:'123',ports:{api:62550,pg:62551,s3:62552}};
const old={token:'11111111-1111-4111-8111-111111111111',project:'outfoot-ui23-11111111',systemId:'456',ports:{api:52141,pg:52142,s3:52143}};
const fresh={token:'22222222-2222-4222-8222-222222222222',project:'outfoot-ui23-22222222',systemId:'789',ports:{api:52151,pg:52152,s3:52153}};
it('requires independently validated protected identity before any generation',()=>{
 assert.throws(()=>assertGenerationReservations(fresh,undefined),/ADMIN_ACCESS_GENERATION/);
 assert.throws(()=>assertGenerationReservations(fresh,[old]),/ADMIN_ACCESS/);
 assertGenerationReservations({...fresh,systemId:''},[protectedTarget,old]);
 assertGenerationReservations(fresh,[protectedTarget,old],true);
 assert.throws(()=>assertGenerationReservations({...fresh,systemId:''},[protectedTarget,old],true),/ADMIN_ACCESS_GENERATION/);
});
it('rejects protected and previous identities and cross-port collisions',()=>{
 for(const prior of [protectedTarget,old]){
  for(const key of ['token','project','systemId'] as const)assert.throws(()=>assertGenerationReservations({...fresh,[key]:prior[key]},[protectedTarget,old],true),/ADMIN_ACCESS_GENERATION/);
  for(const port of Object.values(prior.ports))assert.throws(()=>assertGenerationReservations({...fresh,ports:{...fresh.ports,api:port}},[protectedTarget,old]),/ADMIN_ACCESS_GENERATION/);
 }
});
