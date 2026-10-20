import {randomBytes,randomUUID} from 'node:crypto';
import postgres from 'postgres';
import {archiveBatchSchema,type ArchiveBatch} from '../../../packages/contracts/src/authArchive.ts';
import {loadTarget} from './target.ts';
import type {createAuthFixture} from './auth-fixture.ts';
/** No file-input/real-data switch. Only batches constructed here can be approved. */
export async function createArchiveFixture(f:Awaited<ReturnType<typeof createAuthFixture>>){
 const target=await loadTarget(),fixtureId=randomUUID(),sourceInstance=randomUUID(),eventId=randomUUID();
 const role='m03d_'+randomBytes(10).toString('hex'),password=randomBytes(32).toString('hex');
 const generated=new WeakMap<object,string>();
 const make=(patch:Partial<ArchiveBatch>={})=>{const b=archiveBatchSchema.parse({schemaVersion:1,transformVersion:'synthetic-v1',batchId:randomUUID(),fixtureId,sourceSystem:'SUPABASE',sourceInstance,stream:'PASSWORD_HOOK',dataOrigin:'SYNTHETIC',events:[{eventId,occurredAt:'2025-01-01T00:00:00Z',kind:'PASSWORD_MISMATCH',coverage:'CONFIRMED_PASSWORD_MISMATCH',actorUserId:null,targetAuthId:f.staff[0]!.authId,targetUserId:f.staff[0]!.id,organizationId:f.org,affiliationEvidence:'AT_EVENT'}],...patch});generated.set(b,JSON.stringify(b));return b;};
 const first=make(),duplicate=make(),conflict=make({events:[{...first.events[0]!,occurredAt:'2025-01-02T00:00:00Z'}]}),otherInstance=make({sourceInstance:randomUUID()});
 const unknown=make({events:[{...first.events[0]!,eventId:randomUUID(),organizationId:null,targetUserId:null,affiliationEvidence:'UNKNOWN'}]});
 const foreign=make({events:[{...first.events[0]!,eventId:randomUUID(),organizationId:f.otherOrg}]});
 const success=make({stream:'AUTH_LOG',events:[{...first.events[0]!,kind:'LOGIN_SUCCEEDED',coverage:'SUCCESS_ONLY',actorUserId:f.staff[0]!.id}]});
 const unrecognized=make({stream:'AUTH_LOG',events:[{...first.events[0]!,eventId:randomUUID(),kind:'UNKNOWN',coverage:'UNKNOWN'}]});
 const many=make({events:Array.from({length:55},()=>({...first.events[0]!,eventId:randomUUID()}))});
 const interrupted=make({events:[{...first.events[0]!,eventId:randomUUID()}]});
 const racing=make({events:[{...first.events[0]!,eventId:randomUUID()}]}),racingDuplicate=make({events:racing.events});
 let sql:ReturnType<typeof postgres>|undefined;
 try{
  await f.owner.unsafe(`create role ${role} login noinherit nosuperuser nobypassrls nocreatedb nocreaterole noreplication password '${password}';grant outfoot_archive_importer to ${role};grant connect on database outfoot_m02a to ${role}`);
  sql=postgres({host:'127.0.0.1',port:target.port,database:'outfoot_m02a',user:role,password,max:2,prepare:false,connect_timeout:5,idle_timeout:3,onnotice:()=>undefined,connection:{application_name:'outfoot-m03d-import',statement_timeout:10000,lock_timeout:5000}});
  const connection=sql;
  const run=<T>(fn:(tx:postgres.TransactionSql)=>Promise<T>)=>connection.begin(async tx=>{await tx.unsafe('set local role outfoot_archive_importer');return fn(tx);});
  const cleanup=async()=>{
   await connection.end({timeout:2});
   await f.owner.begin(async tx=>{
    await tx.unsafe("set constraints all immediate");
    for(const table of ['archive_events','archive_batches','archive_approvals']){
     await tx.unsafe(`alter table staff_auth_audit.${table} disable trigger immutable`);
     await tx.unsafe(`delete from staff_auth_audit.${table} where fixture_id=$1`,[fixtureId]);
     await tx.unsafe(`alter table staff_auth_audit.${table} enable trigger immutable`);
    }
   });
   await f.owner.unsafe(`drop owned by ${role};drop role ${role}`);
  };
  return {fixtureId,eventId,role,childCredential:()=>({role,password}),first,duplicate,conflict,otherInstance,unknown,foreign,success,unrecognized,many,interrupted,racing,racingDuplicate,run,sql:connection,
   async approve(b:ArchiveBatch){if(generated.get(b)!==JSON.stringify(b))throw Error('NOT_OWNED_SYNTHETIC_FIXTURE');const parsed=archiveBatchSchema.parse(b);await f.owner`insert into staff_auth_audit.archive_approvals(batch_id,fixture_id,payload_hash) values(${b.batchId},${fixtureId},sha256(convert_to(${f.owner.json(parsed)}::jsonb::text,'UTF8'))) on conflict do nothing`;},
   async execute(b:ArchiveBatch,apply=false){const parsed=archiveBatchSchema.parse(b);return run(async tx=>(await tx`select staff_auth_audit.import_archive(${tx.json(parsed)},${apply}) as result`)[0]!.result);},
   async status(b:ArchiveBatch){return run(async tx=>(await tx`select staff_auth_audit.archive_status(${b.batchId}) as result`)[0]!.result);},cleanup};
 }catch(e){await sql?.end({timeout:1});await f.owner.unsafe(`drop owned by ${role};drop role ${role}`).catch(()=>undefined);throw e;}
}
