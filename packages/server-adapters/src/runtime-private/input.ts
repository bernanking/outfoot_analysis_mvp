import {z} from 'zod';
import {parsePhoneKey} from '../../../api-core/src/modules/patients/phoneProtection.ts';
import {parsePrivateJson} from './json.ts';

// Pure input validation. Manifest provenance and real probes remain runtime responsibilities.
export const PRIVATE_SECTION_MAX_BYTES = 65_536;
function dnsHost(host: string): boolean {
 if (host.length > 253) return false;
 const labels = host.split('.');
 return labels.length >= 2 && /^[a-z]/.test(labels.at(-1)!) &&
  labels.every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label));
}
function httpsOrigin(value: string): boolean {
 try { const url = new URL(value); return url.protocol === 'https:' && url.origin === value && dnsHost(url.hostname); }
 catch { return false; }
}
const id = z.string().regex(/^[a-z][a-z0-9-]{0,63}$/);
const secret = z.string().min(1).max(1024);
const authSecret = z.string().min(32).max(1024);
const identityShape = {
 host: z.string().refine(dnsHost), port: z.number().int().min(1024).max(65535),
 database: z.string().regex(/^[a-z_][a-z0-9_]{0,62}$/),
 tls: z.literal('verify-full'),
 ca: z.string().max(16_384).regex(/^-----BEGIN CERTIFICATE-----[\s\S]+-----END CERTIFICATE-----\n?$/).optional(),
 identityToken: z.string().regex(/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/),
 systemId: z.string().min(1).max(32).regex(/^\d+$/),
};
const migrations = z.array(z.strictObject({name:z.string().regex(/^\d{4}_[a-z_]+\.sql$/),sha256:z.string().regex(/^[a-f0-9]{64}$/)}))
 .min(2).max(1000).refine(rows=>rows.every((r,i)=>i===0||rows[i-1]!.name<r.name));
const apiTarget = z.strictObject({...identityShape,username:z.literal('outfoot_api_connection'),expectedMigrations:migrations});
const workerTarget = z.strictObject({...identityShape,username:z.literal('outfoot_worker_connection'),expectedMigrations:migrations});
const auth = z.strictObject({...identityShape,password:authSecret,collectorPassword:authSecret,secret:authSecret,
 origin:z.string().refine(httpsOrigin),expiresIn:z.number().int().min(60).max(2592000),updateAge:z.number().int().min(1),
 loginWindowSeconds:z.number().int().min(1).max(3600),loginMax:z.number().int().min(1).max(10000)})
 .refine(c=>c.updateAge<c.expiresIn);
const bucket = z.string().regex(/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/);
const storageShape = {configurationId:z.string().regex(/^[a-z][a-z0-9-]{0,39}$/),
 endpoint:z.string().refine(httpsOrigin),publicEndpoint:z.string().refine(httpsOrigin).optional(),
 region:z.string().regex(/^[a-z0-9-]{1,40}$/),quarantineBucket:bucket,finalBucket:bucket,
 forcePathStyle:z.boolean(),allowLoopbackHttp:z.literal(false)};
const storageTarget = z.strictObject(storageShape).refine(c=>c.quarantineBucket!==c.finalBucket);
const storage = z.strictObject({...storageShape,credentials:z.strictObject({accessKeyId:secret,secretAccessKey:secret}),
 quarantineCredentials:z.strictObject({accessKeyId:secret,secretAccessKey:secret}).optional(),
 verifierPassword:secret,identityToken:identityShape.identityToken,systemId:identityShape.systemId})
 .refine(c=>c.quarantineBucket!==c.finalBucket);
const phoneKeys = z.strictObject({encryptionKey:z.string().max(44),lookupKey:z.string().max(44)}).refine(c=>{
 const a=parsePhoneKey(c.encryptionKey),b=parsePhoneKey(c.lookupKey);
 return !!a&&!!b&&!a.every((v,i)=>v===b[i]) && c.encryptionKey===c.encryptionKey.trim() && c.lookupKey===c.lookupKey.trim();
});
const envelope = {version:z.literal(1),environment:z.enum(['staging','production']),deploymentId:id};
const apiBundle = z.strictObject({...envelope,service:z.literal('api'),database:apiTarget.extend({password:secret}),auth,storage,phoneKeys});
const workerBundle = z.strictObject({...envelope,service:z.literal('worker'),database:workerTarget.extend({password:secret})});
const bundleSchema = z.discriminatedUnion('service',[apiBundle,workerBundle]);
const provenance = {source:z.strictObject({id,revision:z.string().min(1).max(128).regex(/^[a-zA-Z0-9._-]+$/)})};
const apiManifest = z.strictObject({...envelope,...provenance,service:z.literal('api'),database:apiTarget,origin:z.string().refine(httpsOrigin),storage:storageTarget});
const workerManifest = z.strictObject({...envelope,...provenance,service:z.literal('worker'),database:workerTarget});
const manifestSchema = z.discriminatedUnion('service',[apiManifest,workerManifest]);
export type PrivateBundle = z.infer<typeof bundleSchema>;
export type PrivateService = PrivateBundle['service'];
const same = (a: unknown,b: unknown) => JSON.stringify(a)===JSON.stringify(b);
const boundedSection = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).byteLength<=PRIVATE_SECTION_MAX_BYTES;

/** Caller must establish manifest provenance independently; these bytes do not grant access. */
export function validatePrivateBundle(bundleBytes: Uint8Array, manifestBytes: Uint8Array, expectedService: PrivateService): PrivateBundle {
 try {
  const bundle=bundleSchema.parse(parsePrivateJson(bundleBytes));
  const manifest=manifestSchema.parse(parsePrivateJson(manifestBytes));
  if(bundle.service!==expectedService || manifest.service!==expectedService || bundle.deploymentId!==manifest.deploymentId||bundle.environment!==manifest.environment)throw Error();
  const {password,...target}=bundle.database; void password;
  if(!same(target,manifest.database)||!boundedSection(bundle.database))throw Error();
  if(bundle.service==='api') {
   if(manifest.service!=='api'||bundle.auth.origin!==manifest.origin)throw Error();
   for(const key of Object.keys(identityShape) as (keyof typeof identityShape)[])if(bundle.auth[key]!==bundle.database[key])throw Error();
   if(bundle.storage.identityToken!==bundle.database.identityToken || bundle.storage.systemId!==bundle.database.systemId)throw Error();
   const {credentials,quarantineCredentials,verifierPassword,identityToken,systemId,...location}=bundle.storage;
   void credentials;void quarantineCredentials;void verifierPassword;void identityToken;void systemId;
   if(!same(location,manifest.storage)||![bundle.auth,bundle.storage,bundle.phoneKeys].every(boundedSection))throw Error();
  }
  return bundle;
 } catch { throw Error('PRIVATE_INPUT_INVALID'); }
}
