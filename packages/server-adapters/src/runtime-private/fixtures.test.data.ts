// Synthetic values only. These are not usable credentials or environment identifiers.
import {requiredMigrations} from '../postgres/required-migrations.ts';
export const encode=(value:unknown)=>new TextEncoder().encode(JSON.stringify(value));
const identity={host:'db.synthetic.invalid',port:5432,database:'outfoot_m02a',tls:'verify-full' as const,identityToken:'00000000-0000-4000-8000-000000000001',systemId:'123'};
const expectedMigrations=requiredMigrations;
const target={...identity,username:'outfoot_api_connection',expectedMigrations};
const location={configurationId:'synthetic-review',endpoint:'https://store.synthetic.invalid',region:'auto',quarantineBucket:'review-quarantine',finalBucket:'review-final',forcePathStyle:false,allowLoopbackHttp:false};
export const apiManifest=()=>({version:1,service:'api',environment:'staging',deploymentId:'review-one',source:{id:'operator-manifest',revision:'v1'},database:structuredClone(target),origin:'https://review.synthetic.invalid',storage:{...location}});
export const apiBundle=()=>({version:1,service:'api',environment:'staging',deploymentId:'review-one',database:{...structuredClone(target),password:'synthetic-not-secret'},
 auth:{...identity,password:'synthetic-auth-only'.repeat(2),collectorPassword:'synthetic-audit-only'.repeat(2),secret:'synthetic-session-only'.repeat(2),origin:'https://review.synthetic.invalid',expiresIn:3600,updateAge:60,loginWindowSeconds:60,loginMax:5},
 storage:{...location,credentials:{accessKeyId:'synthetic-key',secretAccessKey:'synthetic-only'},verifierPassword:'synthetic-verifier',identityToken:identity.identityToken,systemId:identity.systemId},
 phoneKeys:{encryptionKey:btoa('a'.repeat(32)),lookupKey:btoa('b'.repeat(32))}});
export const workerManifest=()=>{const a=apiManifest();return {version:a.version,service:'worker',environment:a.environment,deploymentId:a.deploymentId,source:a.source,database:{...a.database,username:'outfoot_worker_connection'}};};
export const workerBundle=()=>{const a=apiBundle();return {version:a.version,service:'worker',environment:a.environment,deploymentId:a.deploymentId,database:{...a.database,username:'outfoot_worker_connection'}};};
