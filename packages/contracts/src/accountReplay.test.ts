import {describe,it,expect} from 'vitest';
import {adminUserCredentialResponseSchema} from './index.ts';
import {auditRecordSchema,auditSearchSchema,recentLoginsSchema} from './adminRecords.ts';
const id='10000000-0000-4000-8000-000000000001';
const user={id,loginId:'synthetic',displayName:'합성',role:'PRACTITIONER',status:'ACTIVE',passwordChangeRequired:true,authSyncRequired:false,version:2,createdAt:'2026-10-17T00:00:00Z'};
describe('account response loss and authentication provenance',()=>{
 it('allows completion replay without storing or redelivering a password',()=>{
  expect(adminUserCredentialResponseSchema.safeParse({user,temporaryPassword:null,credentialDelivery:'NOT_REDELIVERABLE'}).success).toBe(true);
  expect(adminUserCredentialResponseSchema.safeParse({user,temporaryPassword:null}).success).toBe(false);
  expect(adminUserCredentialResponseSchema.safeParse({user,temporaryPassword:'temporary-pass',credentialDelivery:'NOT_REDELIVERABLE'}).success).toBe(false);
 });
 it('keeps the verified target separate from the unverified failure actor',()=>{
  const row={id,occurredAt:'2026-10-17T00:00:00Z',actorType:'UNVERIFIED',actorId:null,actorName:null,action:'LOGIN_FAILED',entityType:'APP_USER',entityId:id,consultationId:null,result:'FAILED',requestId:null,source:'NODE_BETTER_AUTH',summary:[]};
  expect(auditRecordSchema.safeParse(row).success).toBe(true);
  expect(auditRecordSchema.safeParse({...row,actorId:id}).success).toBe(false);
 });
 it('accepts a source-qualified cursor and identifies native success times',()=>{
  expect(auditSearchSchema.safeParse({cursor:{at:'2026-10-17T00:00:00Z',id,source:'NODE_BETTER_AUTH'}}).success).toBe(true);
  expect(recentLoginsSchema.safeParse({users:[{id,lastLoginAt:null}],source:'NODE_LOGIN_AUDIT'}).success).toBe(true);
 });
});
