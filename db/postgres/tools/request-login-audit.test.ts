import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {splitSql,stripComments} from './mapping.ts';

const read=(name:string)=>readFile(new URL('../migrations/'+name,import.meta.url),'utf8');
const sql=await read('0012_request_login_audit.sql').catch((e:NodeJS.ErrnoException)=>{if(e.code==='ENOENT')return '';throw e;});
const gateSql=await read('0013_request_login_insert_fence.sql').catch((e:NodeJS.ErrnoException)=>{if(e.code==='ENOENT')return '';throw e;});
const statements=splitSql(sql).map(stripComments);
function body(name:string,source=sql){return source.slice(source.indexOf('function staff_auth_audit.'+name+'(')).split('$$;')[0]!;}

// These are source/compatibility guards only. They deliberately do not claim to
// execute PostgreSQL, security-definer functions, locks or commit boundaries.
test('new migration adds an immutable RLS journal without rewriting prior events',()=>{
 assert.match(sql,/create table staff_auth_audit\.request_login_journal/);
 assert.match(sql,/primary key\(event_id,stage\)/);
 assert.match(sql,/enable row level security/);
 assert.match(sql,/before update or delete on staff_auth_audit\.request_login_journal/);
 assert.doesNotMatch(sql,/\b(?:update|delete from|truncate)\s+staff_auth_audit\.(?:events|request_login_journal)\b/i);
 assert.ok(statements.every(s=>! /^(begin|commit|rollback|set role)\b/i.test(s)));
});
test('only the two narrow collector entry points gain EXECUTE, never table access',()=>{
 const grants=statements.filter(s=>/^grant\b/i.test(s));
 assert.equal(grants.length,1);
 assert.match(grants[0]!,/^grant execute on function staff_auth_audit\.begin_request_login\(uuid,uuid\),staff_auth_audit\.finish_request_login\(uuid,text\) to outfoot_auth_collector;$/);
 assert.match(sql,/revoke all on staff_auth_audit\.request_login_journal from public,outfoot_api,outfoot_auth,outfoot_auth_collector,outfoot_archive_importer/);
 for(const name of ['begin_request_login','finish_request_login','request_login_result'])assert.match(body(name),/security definer set search_path=pg_catalog/);
});
test('registration validates target identity and prevents retroactive relabeling of legacy events',()=>{
 const begin=body('begin_request_login');
 assert.match(begin,/staff_auth\."user" where id=subject/);
 assert.match(begin,/from staff_auth_audit\.events where event_id=eid/);
 assert.match(begin,/EVENT_REUSED/);
 assert.match(begin,/old\.auth_id is distinct from subject/);
});
test('finalization serializes on the pending row, verifies issued target, and lets rejection dominate approval',()=>{
 const finish=body('finish_request_login'),result=body('request_login_result');
 assert.match(finish,/stage='PENDING' for update/);
 assert.match(finish,/e\.auth_id=pending\.auth_id/);
 assert.match(finish,/s\."userId"=pending\.auth_id/);
 assert.match(finish,/stage='REJECTED'/);
 assert.match(result,/when exists[\s\S]*stage='REJECTED'[\s\S]*then 'FAILED'/);
 assert.match(result,/then 'UNKNOWN'/);
});
test('session insertion holds the pending lock and rejects a late insert after final rejection',()=>{
 const gate=body('request_login_gate',gateSql);
 assert.match(gate,/stage='PENDING' for share/);
 assert.match(gate,/pending\.auth_id is distinct from new\."userId"/);
 assert.match(gate,/stage in \('APPROVED','REJECTED'\)/);
 assert.match(gate,/raise exception 'AUTH_REJECTED'/);
 assert.match(gateSql,/before insert on staff_auth\.session for each row execute function staff_auth_audit\.request_login_gate\(\)/);
 assert.match(gateSql,/revoke all on function staff_auth_audit\.request_login_gate\(\) from public,outfoot_api,outfoot_auth,outfoot_auth_collector,outfoot_archive_importer/);
 assert.doesNotMatch(gateSql,/\bgrant\b/i);
});
test('self last-login permissions are unchanged and success selection applies final outcomes',async()=>{
 const old=body('last_login',await read('0003_node_auth.sql')),next=body('last_login');
 assert.equal(next,old.replace("kind='LOGIN_SUCCEEDED';return result;","kind='LOGIN_SUCCEEDED' and staff_auth_audit.request_login_result(event_id)='SUCCEEDED';return result;"));
});
test('admin role, organization, filtering and pagination stay byte-identical except corrected last-login predicate',async()=>{
 const old=body('admin_records',await read('0007_admin_auth_records.sql')),next=body('admin_records');
 assert.equal(next,old.replace("e.kind='LOGIN_SUCCEEDED'))","e.kind='LOGIN_SUCCEEDED' and staff_auth_audit.request_login_result(e.event_id)='SUCCEEDED'))"));
});
test('business and archive projection remain identical while native login projection uses corrected results',async()=>{
 const old=body('admin_rows',await read('0008_auth_archive.sql')),next=body('admin_rows');
 assert.equal(next.split(' union all select e.event_id')[0],old.split(' union all select e.event_id')[0]);
 assert.equal(next.split(' union all select e.id')[1],old.split(' union all select e.id')[1]);
 assert.match(next,/request_login_result\(e.event_id\)/);
 assert.match(next,/when outcome.result='UNKNOWN' then 'UNKNOWN'/);
 assert.match(next,/when outcome.result='FAILED' then 'LOGIN_FAILED'/);
});


test('forward migration rejects non-RC before any journal lookup, with a non-auth SQLSTATE',async()=>{
 const guard=await read('0014_request_login_read_committed.sql');
 const f=body('request_login_gate',guard);
 assert.match(f,/current_setting\('transaction_isolation'\).*'read committed'/);
 assert.match(f,/raise exception 'AUTH_ISOLATION_UNSUPPORTED' using errcode='25000'/);
 assert.ok(f.indexOf('AUTH_ISOLATION_UNSUPPORTED')<f.indexOf('select * into pending'));
 assert.match(f,/stage='PENDING' for share/);assert.match(f,/stage in \('APPROVED','REJECTED'\)/);
 assert.match(guard,/create or replace function/);assert.doesNotMatch(guard,/drop trigger|create trigger|grant |update staff_auth|delete from/i);
});
