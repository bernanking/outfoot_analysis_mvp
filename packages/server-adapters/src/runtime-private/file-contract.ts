import {z} from 'zod';
import {PRIVATE_JSON_MAX_BYTES} from './json.ts';
import {PRIVATE_SECTION_MAX_BYTES} from './input.ts';
const id=z.string().regex(/^[a-z][a-z0-9-]{0,63}$/);
export const scopeIdentitySchema=z.strictObject({
 generation:id,service:z.enum(['api','worker']),deploymentId:id,
 target:z.strictObject({host:z.string().min(1).max(253),port:z.number().int().min(1024).max(65535),
 database:z.string().regex(/^[a-z_][a-z0-9_]{0,62}$/),identityToken:z.string().regex(/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/),
 systemId:z.string().min(1).max(32).regex(/^\d+$/)}),
});
export type PrivateScopeIdentity=z.infer<typeof scopeIdentitySchema>;
const decimal=z.string().max(32).regex(/^\d+$/);
export const fileStampSchema=z.strictObject({dev:decimal,ino:decimal,size:decimal,mtimeNs:decimal,ctimeNs:decimal,
 uid:z.number().int().nonnegative(),mode:z.union([z.literal(0o400),z.literal(0o600)]),nlink:z.literal(1)});
export type PrivateFileStamp=z.infer<typeof fileStampSchema>;
export const privateFileNameSchema=z.enum(['bundle.json','manifest.json','database.json','auth.json','storage.json','phone-keys.json']);
export type PrivateFileName=z.infer<typeof privateFileNameSchema>;
export const receiptSchema=z.strictObject({identity:scopeIdentitySchema,name:privateFileNameSchema,stamp:fileStampSchema});
export type PrivateFileReceipt=z.infer<typeof receiptSchema>;
export function privateFileLimit(name:PrivateFileName,service:PrivateScopeIdentity['service']):number {
 if(service==='worker'&&['auth.json','storage.json','phone-keys.json'].includes(name))throw Error('PRIVATE_FILE_INVALID');
 return name==='bundle.json'||name==='manifest.json'?PRIVATE_JSON_MAX_BYTES:PRIVATE_SECTION_MAX_BYTES;
}
export function sameScopeIdentity(a:PrivateScopeIdentity,b:PrivateScopeIdentity):boolean {
 return a.generation===b.generation&&a.service===b.service&&a.deploymentId===b.deploymentId&&
  (['host','port','database','identityToken','systemId'] as const).every(key=>a.target[key]===b.target[key]);
}
export function sameFileStamp(a:PrivateFileStamp,b:PrivateFileStamp):boolean {
 return (['dev','ino','size','mtimeNs','ctimeNs','uid','mode','nlink'] as const).every(key=>a[key]===b[key]);
}
