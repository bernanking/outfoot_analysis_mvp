import {z} from 'zod';
const schema=z.strictObject({
 host:z.string().min(1).max(253).regex(/^[a-zA-Z0-9.:-]+$/),port:z.number().int().min(1024).max(65535),
 database:z.string().regex(/^[a-z_][a-z0-9_]{0,62}$/),password:z.string().min(32).max(1024),collectorPassword:z.string().min(32).max(1024),secret:z.string().min(32).max(1024),
 origin:z.string().url(),tls:z.enum(['local-only','verify-full']),ca:z.string().optional(),identityToken:z.uuid(),systemId:z.string().regex(/^\d+$/),
 expiresIn:z.number().int().min(60).max(2592000),updateAge:z.number().int().min(1),
 loginWindowSeconds:z.number().int().min(1).max(3600),loginMax:z.number().int().min(1).max(10000),
});
export type AuthConfig=z.infer<typeof schema>;
export function parseAuthConfig(value:unknown,env:string):AuthConfig {
 try {
  const c=schema.parse(value),o=new URL(c.origin);
  if(!['local','staging','production'].includes(env)||o.origin!==c.origin||o.username||o.password||!['https:','http:'].includes(o.protocol)||c.updateAge>=c.expiresIn)throw Error();
  if(o.protocol==='http:'&&(env!=='local'||!['127.0.0.1','localhost','[::1]'].includes(o.hostname)))throw Error();
  if(c.tls==='local-only'&&(env!=='local'||!['127.0.0.1','::1'].includes(c.host)))throw Error();
  if(c.ca&&(c.tls!=='verify-full'||!c.ca.includes('BEGIN CERTIFICATE')))throw Error();
  return c;
 }catch{throw Error('AUTH_CONFIG_INVALID');}
}
