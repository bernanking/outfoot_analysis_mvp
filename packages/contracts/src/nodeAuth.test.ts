import {describe,it,expect} from 'vitest';
import {nodeLoginSchema,nodeSessionSchema,nodeLogoutSchema} from './index.ts';
describe('Node authentication DTOs',()=>{
 it('normalizes P24 and rejects credential/body injection',()=>{
  expect(nodeLoginSchema.parse({loginId:' ＡＤＭＩＮ ',password:'synthetic'}).loginId).toBe('admin');
  for(const input of [{loginId:'a',password:'x'},{loginId:'admin',password:'x',role:'ADMIN'},{loginId:'admin',password:'x'.repeat(129)}])expect(nodeLoginSchema.safeParse(input).success).toBe(false);
 });
 it('does not accept raw authentication tokens or unbounded comparison IDs',()=>{
  const s={authUserId:'00000000-0000-4000-8000-000000000001',sessionId:'00000000-0000-4000-8000-000000000002',expiresAt:'2030-01-01T00:00:00.000Z',lastLoginAt:null,authenticationCoverage:'CONFIRMED_PASSWORD_MISMATCH'};
  expect(nodeSessionSchema.safeParse(s).success).toBe(true);expect(nodeSessionSchema.safeParse({...s,token:'secret'}).success).toBe(false);
  expect(nodeLogoutSchema.safeParse({sessionId:'untrusted'}).success).toBe(false);
 });
});
