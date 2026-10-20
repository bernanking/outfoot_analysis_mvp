import {it,expect} from 'vitest';
import {createS3MediaStorage} from './s3.ts';
const config={endpoint:'https://s3:8333',publicEndpoint:'https://127.0.0.1:32123',region:'us-east-1',credentials:{accessKeyId:'synthetic',secretAccessKey:'synthetic-secret'},quarantineBucket:'test-quarantine',finalBucket:'test-final',forcePathStyle:true};
it('signs against configured browser endpoint without rewriting signatures or making requests',async()=>{
 const a=createS3MediaStorage(config);
 try{const r=await a.createReadUrl({provider:'S3',bucket:'test-final',objectPath:Array(4).fill('11111111-1111-4111-8111-111111111111').join('/')},60);
 expect(new URL(r.url).origin).toBe(config.publicEndpoint);expect(new URL(r.url).searchParams.has('X-Amz-Signature')).toBe(true);
 }finally{a.close();}
});
it('does not widen the existing HTTP exception for either endpoint',()=>{
 for(const publicEndpoint of ['http://s3:8333','https://user:secret@host','https://host/path','https://host/?key=value'])expect(()=>createS3MediaStorage({...config,publicEndpoint})).toThrow('media:storage_unavailable');
});
