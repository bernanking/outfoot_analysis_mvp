import {z} from 'zod';
import {scopeIdentitySchema,receiptSchema,sameScopeIdentity,sameFileStamp,privateFileLimit} from './file-contract.ts';

const record=z.strictObject({
 identity:scopeIdentitySchema,ownerUid:z.number().int().nonnegative(),anchorUnchanged:z.literal(true),
 creation:receiptSchema.extend({phase:z.literal('UNPUBLISHED'),exclusive:z.literal(true)}),
 observed:receiptSchema,
});
export type PrivateCleanupDecision={decision:'MATCHED_UNPUBLISHED_RECORD'}|{decision:'PRESERVE'};

/**
 * Advisory comparison only. No path/delete operation or ownership authority.
 * A future writer must derive creation records from its own exclusive FD.
 */
export function evaluatePrivateCleanup(input:unknown):PrivateCleanupDecision {
 try {
  const {identity,ownerUid,creation,observed}=record.parse(input);
  if(!sameScopeIdentity(identity,creation.identity)||!sameScopeIdentity(identity,observed.identity)||
   creation.name!==observed.name||!sameFileStamp(creation.stamp,observed.stamp)||
   creation.stamp.uid!==ownerUid||creation.stamp.mode!==0o600||
   BigInt(creation.stamp.size)>BigInt(privateFileLimit(creation.name,identity.service)))throw Error();
  return {decision:'MATCHED_UNPUBLISHED_RECORD'};
 }catch{return {decision:'PRESERVE'};}
}
