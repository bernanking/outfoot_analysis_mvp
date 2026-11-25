import test from 'node:test';
import assert from 'node:assert/strict';
import * as preflight from './admin-access-preflight.ts';

const containers={postgres:'a'.repeat(64),s3:'b'.repeat(64)};
const certificates=()=>Object.fromEntries(['ca','postgres','s3'].map(name=>[name,{validFrom:'2026-11-10T00:00:00.000Z',validTo:'2026-11-17T00:00:00.000Z',valid:true}]));
const inspect=(id:string)=>({Id:id,State:{Status:'running',Running:true,Paused:false,Restarting:false},Config:{Env:['SECRET_SENTINEL']}});
const now=Date.parse('2026-11-11T00:00:00Z');
test('stopped target is recorded but cannot reach the connection callback',async()=>{
 const evidence:preflight.PreflightEvidence={services:[],certificates:{}};let connections=0;
 await assert.rejects(()=>preflight.withAdminPreflight(containers,{inspect:async id=>({...inspect(id),State:{Status:'exited',Running:false,Paused:false,Restarting:false}}),certificates:async()=>certificates()},evidence,async()=>{connections++;},now),{message:'ADMIN_ACCESS_TARGET_NOT_RUNNING'});
 assert.equal(connections,0);assert.equal(evidence.services.length,2);assert.equal(evidence.services[0]?.running,false);
 assert.ok(!JSON.stringify(evidence).includes('SECRET_SENTINEL'));
});
test('running services and valid certificates permit the callback and record safe facts',async()=>{
 const evidence:preflight.PreflightEvidence={services:[],certificates:{}};let connections=0;
 await preflight.withAdminPreflight?.(containers,{inspect:async id=>inspect(id),certificates:async()=>certificates()},evidence,async()=>{connections++;},now);
 assert.equal(connections,1);assert.equal(evidence.services.length,2);assert.equal(evidence.certificates.postgres?.valid,true);
 assert.equal(evidence.certificates.postgres?.validTo,'2026-11-17T00:00:00.000Z');
 assert.ok(!JSON.stringify(evidence).includes('Config'));assert.ok(!JSON.stringify(evidence).includes('SECRET_SENTINEL'));
});
test('expired certificates, wrong container ID and paused/restarting states cannot connect',async()=>{
 for(const mode of ['expired','wrongId','paused','restarting'] as const){
  let connections=0;const evidence:preflight.PreflightEvidence={services:[],certificates:{}};
  await assert.rejects(()=>preflight.withAdminPreflight(containers,{inspect:async id=>mode==='wrongId'?{...inspect(id),Id:'c'.repeat(64)}:mode==='paused'?{...inspect(id),State:{Status:'paused',Running:true,Paused:true,Restarting:false}}:mode==='restarting'?{...inspect(id),State:{Status:'restarting',Running:true,Paused:false,Restarting:true}}:inspect(id),certificates:async()=>certificates()},evidence,async()=>{connections++;},mode==='expired'?Date.parse('2026-11-18T00:00:00Z'):now));
  assert.equal(connections,0);
  if(mode==='expired')assert.equal(evidence.certificates.postgres?.valid,false);
 }
});
test('postgres running and S3 stopped proceeds and preserves the S3 observation',async()=>{
 const evidence:preflight.PreflightEvidence={services:[],certificates:{}};let connections=0;
 await preflight.withAdminPreflight(containers,{inspect:async id=>id===containers.s3?{...inspect(id),State:{Status:'exited',Running:false,Paused:false,Restarting:false}}:inspect(id),certificates:async()=>certificates()},evidence,async()=>{connections++;},now);
 assert.equal(connections,1);assert.equal(evidence.services.find(s=>s.service==='s3')?.running,false);
});
test('only an expired S3 certificate proceeds, retaining valid=false in evidence',async()=>{
 const values=certificates();values.s3!.validTo='2026-11-10T12:00:00.000Z';values.s3!.valid=false;
 const evidence:preflight.PreflightEvidence={services:[],certificates:{}};let connections=0;
 await preflight.withAdminPreflight(containers,{inspect:async id=>inspect(id),certificates:async()=>values},evidence,async()=>{connections++;},now);
 assert.equal(connections,1);assert.equal(evidence.certificates.s3?.valid,false);
});
test('postgres stopped or a required certificate expired cannot connect even with healthy S3',async()=>{
 for(const failed of ['postgres_service','ca','postgres'] as const){
  const values=certificates();if(failed!=='postgres_service'){values[failed]!.validTo='2026-11-10T12:00:00.000Z';values[failed]!.valid=false;}
  let connections=0;
  await assert.rejects(()=>preflight.withAdminPreflight(containers,{inspect:async id=>failed==='postgres_service'&&id===containers.postgres?{...inspect(id),State:{Status:'exited',Running:false,Paused:false,Restarting:false}}:inspect(id),certificates:async()=>values},{services:[],certificates:{}},async()=>{connections++;},now));
  assert.equal(connections,0);
 }
});
test('S3 lookup failures still stop without entering the connection callback',async()=>{
 for(const failed of ['inspect','certificate'] as const){
  let connections=0;
  await assert.rejects(()=>preflight.withAdminPreflight(containers,{inspect:async id=>{if(failed==='inspect'&&id===containers.s3)throw Error('CHECK_INSPECT_FAILED');return inspect(id);},certificates:async()=>{if(failed==='certificate')throw Error('CHECK_CERTIFICATE_FAILED');return certificates();}},{services:[],certificates:{}},async()=>{connections++;},now));
  assert.equal(connections,0);
 }
});
test('owner connection repeats the admin PG-only certificate policy and preserves ui23 all-certificate policy',async()=>{
 const values=certificates();values.s3!.validTo='2026-11-10T12:00:00.000Z';values.s3!.valid=false;
 const requested:boolean[]=[];
 const read=async(requireValid:boolean)=>{requested.push(requireValid);if(requireValid)throw Error('UI23_TLS_EXPIRED');return values;};
 await preflight.checkConnectionCertificates?.('admin-access',read,now);assert.deepEqual(requested,[false]);
 await assert.rejects(()=>preflight.checkConnectionCertificates('ui23',read,now),{message:'UI23_TLS_EXPIRED'});assert.deepEqual(requested,[false,true]);
 values.ca!.valid=false;await assert.rejects(()=>preflight.checkConnectionCertificates('admin-access',read,now),{message:'ADMIN_ACCESS_CERTIFICATE_INVALID'});
});
