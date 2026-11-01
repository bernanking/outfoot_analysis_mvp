import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const exec = promisify(execFile);
const entry = fileURLToPath(new URL('./check-work-queue-local.ts', import.meta.url));
// --status must be local-file-only, even when Docker and DB are unavailable.
test('file-only status works without target/DB configuration and reports DB as unchecked', async () => {
  const result = await exec(process.execPath, ['--experimental-transform-types', '--no-warnings', entry, '--status']).catch(e => ({ stdout: e.stdout, stderr: e.stderr, code: e.code }));
  assert.equal('code' in result ? result.code : 0, 0);
  assert.match(result.stdout, /"mode":"files"/);
  assert.match(result.stdout, /"database":"NOT_CHECKED"/);
  assert.match(result.stdout, /"records":\d+/);
});

test('unknown arguments and missing cleanup path are rejected before any target access', async () => {
  for (const args of [['--endpoint', 'private-value'], ['--cleanup']]) {
    const result = await exec(process.execPath, ['--experimental-transform-types', '--no-warnings', entry, ...args]).catch(e => ({ stdout: e.stdout, stderr: e.stderr, code: e.code }));
    assert.notEqual('code' in result ? result.code : 0, 0);
    assert.equal(result.stdout, ''); assert.equal(result.stderr.trim(), 'TARGET_MISMATCH');
  }
});

import { mkdtemp, realpath, rm, lstat, readFile, writeFile, chmod, symlink, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type postgres from 'postgres';
import { queueRecords, queueTargetIdentity, parseQueueCommand, recoverQueueRecord, type QueueRecord, type QueueRows } from './work-queue-state.ts';
const id = (n: number) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const target = { token: id(99), containerId: 'a'.repeat(64), imageId: 'sha256:' + 'b'.repeat(64), volume: 'outfoot-m02a-12345678', port: 55440, systemId: '1234567890' };
const fixture = (): QueueRecord => ({ version: 1, run: id(1), marker: 'UI16 SYNTHETIC ' + id(1), target: queueTargetIdentity(target), organizations: [id(2),id(3)], users:[id(4),id(5),id(6)], patients:[id(7),id(8)], consultations:[id(9)], links:[id(10)] });
async function temporary(t: TestContext) {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'ui16-recovery-unit-')));
  t.after(() => rm(root, { recursive: true, force: true }));
  return { root, records: queueRecords(root) };
}
const emptyRows = (): QueueRows => ({ organizations:[], users:[],patients:[],consultations:[],links:[] });
function populated(r: QueueRecord): QueueRows {
  return { organizations:r.organizations.map(id => ({id,name:r.marker})), ...Object.fromEntries(['users','patients','consultations','links'].map(key => [key,r[key as 'users'].map(id=>({id,organization_id:r.organizations[0]!}))])) } as QueueRows;
}
// SQL-wire double only: real recovery validates all rows/chooses deletes and owns record lifetime.
function memoryOwner(initial: QueueRows, options: { failDelete?: boolean; unknownCommit?: boolean } = {}) {
  let state = structuredClone(initial); const calls: string[] = [];
  const tableKey = (sql: string) => ({ organizations:'organizations', app_users:'users', patients:'patients', consultations:'consultations', questionnaire_links:'links' }[sql.match(/public\.(\w+)/)?.[1] ?? ''] as keyof QueueRows);
  const owner = { begin: async (run: (tx: unknown) => Promise<unknown>) => {
    const draft = structuredClone(state);
    const result = await run({ unsafe: async (sql: string, args?: unknown[]) => {
      calls.push(sql);
      if (sql === 'set transaction read only') return [];
      const key = tableKey(sql); assert.ok(key); assert.ok(Array.isArray(args?.[0]));
      if (sql.startsWith('select')) return structuredClone(draft[key]);
      assert.ok(sql.startsWith('delete')); assert.equal(args?.length,2);
      assert.match(sql, key==='organizations' ? /id=any\(\$1::uuid\[\]\) and name=\$2/ : /organization_id=any\(\$1::uuid\[\]\) and id=any\(\$2::uuid\[\]\)/);
      if (options.failDelete) throw Error('INJECTED_DELETE_FAILURE');
      draft[key]=[]; return [];
    } });
    state=draft;
    if (options.unknownCommit) { options.unknownCommit=false; throw Error('INJECTED_COMMIT_UNKNOWN'); }
    return result;
  } } as unknown as postgres.Sql;
  return { owner, calls, get state() { return state; } };
}

test('persistent record is private, token-free, strict and atomically replaceable without losing old IDs', async t => {
  const {root,records}=await temporary(t), r=fixture();
  assert.deepEqual(await records.status(),{mode:'files',records:0,incomplete:0,database:'NOT_CHECKED'});
  const path=await records.save(r);
  assert.equal(path,join(root,'.local/ui16-queue',r.run+'.json'));
  assert.equal((await lstat(records.directory)).mode & 0o777,0o700);
  assert.equal((await lstat(path)).mode & 0o777,0o600);
  assert.ok(!(await readFile(path,'utf8')).includes(target.token));
  r.links.push(id(11)); await records.save(r); assert.deepEqual(await records.read(path),r);
  assert.deepEqual(await readdir(records.directory),[r.run+'.json']);
  await assert.rejects(records.save({...r, links:[]}),/TARGET_MISMATCH/);
  await assert.rejects(records.save({...r, password:'sensitive'} as QueueRecord),/LOCAL_STATE_UNSAFE/);
  assert.deepEqual((await records.read(path)).links,[id(10),id(11)]);
});

test('record path, symlink, permissions, mismatched filename/content and parent symlink are rejected', async t => {
  const {root,records}=await temporary(t), r=fixture(), path=await records.save(r);
  for (const bad of [join(root,'outside.json'),'.local/ui16-queue/../ui16-queue/'+r.run+'.json','.local/ui16-queue/other.json']) await assert.rejects(records.read(bad),/LOCAL_STATE_UNSAFE/);
  await chmod(path,0o644); await assert.rejects(records.read(path),/LOCAL_STATE_UNSAFE/); await chmod(path,0o600);
  const raw=await readFile(path); await writeFile(path,'{bad json'); await assert.rejects(records.read(path),/LOCAL_STATE_UNSAFE/);
  await writeFile(path,JSON.stringify({...r,run:id(90)})); await assert.rejects(records.read(path),/LOCAL_STATE_UNSAFE/);
  await writeFile(path,raw); await rm(path); const outside=join(root,'outside.json'); await writeFile(outside,raw,{mode:0o600}); await symlink(outside,path);
  await assert.rejects(records.read(path)); await assert.rejects(records.save(r)); assert.deepEqual(await readFile(outside),raw);
  await rm(records.directory,{recursive:true}); await symlink(root,records.directory);
  await assert.rejects(records.status(),/LOCAL_STATE_UNSAFE/); await assert.rejects(records.save(r),/LOCAL_STATE_UNSAFE/);
});

test('CLI parser accepts only run/file-status/db-status/cleanup; no target or endpoint override', () => {
  assert.deepEqual(parseQueueCommand([]),{mode:'run'}); assert.deepEqual(parseQueueCommand(['--status']),{mode:'files'});
  assert.deepEqual(parseQueueCommand(['--status','p']),{mode:'database',path:'p'}); assert.deepEqual(parseQueueCommand(['--cleanup','p']),{mode:'cleanup',path:'p'});
  for(const args of [['--cleanup'],['--status','p','extra'],['--cleanup','p','--force'],['--status','--endpoint'],['run']]) assert.throws(()=>parseQueueCommand(args),/TARGET_MISMATCH/);
});

for(const field of ['containerId','imageId','volume','systemId','port'] as const) test('target '+field+' mismatch causes no SQL or record removal',async t=>{
  const {records}=await temporary(t), r=fixture(),path=await records.save(r), db=memoryOwner(populated(r));
  const changed={...target,[field]:field==='port'?55441:field==='systemId'?'999':field==='volume'?'outfoot-m02a-87654321':field==='imageId'?'sha256:'+'c'.repeat(64):'c'.repeat(64)};
  await assert.rejects(recoverQueueRecord(records,path,{target:changed,owner:db.owner,attest:async()=>{}},true),/TARGET_MISMATCH/);
  assert.deepEqual(db.calls,[]); assert.deepEqual(await records.read(path),r);
});

test('failed attestation does not query/delete and preserves the complete record',async t=>{
  const {records}=await temporary(t),r=fixture(),path=await records.save(r),db=memoryOwner(populated(r));
  await assert.rejects(recoverQueueRecord(records,path,{target,owner:db.owner,attest:async()=>{throw Error('TARGET_NOT_READY');}},true),/TARGET_NOT_READY/);
  assert.deepEqual(db.calls,[]); assert.deepEqual(await records.read(path),r);
});

for(const mutation of ['marker','unknownChild','movedId'] as const) test('foreign '+mutation+' rejects every delete and retains the record',async t=>{
  const {records}=await temporary(t),r=fixture(),path=await records.save(r),rows=populated(r);
  if(mutation==='marker') rows.organizations[0]!.name='foreign';
  if(mutation==='unknownChild') rows.users.push({id:id(80),organization_id:r.organizations[0]!});
  if(mutation==='movedId') rows.links[0]!.organization_id=id(81);
  const db=memoryOwner(rows);
  await assert.rejects(recoverQueueRecord(records,path,{target,owner:db.owner,attest:async()=>{}},true),/TARGET_MISMATCH/);
  assert.ok(!db.calls.some(q=>q.startsWith('delete'))); assert.deepEqual(await records.read(path),r);
});

test('DB status is read-only; successful cleanup deletes owned rows then removes the record',async t=>{
  const {records}=await temporary(t),r=fixture(),path=await records.save(r),db=memoryOwner(populated(r));
  const context={target,owner:db.owner,attest:async()=>{}};
  assert.equal((await recoverQueueRecord(records,path,context,false)).rowsRemain,true);
  assert.ok(db.calls.includes('set transaction read only')); assert.ok(!db.calls.some(q=>q.startsWith('delete')));
  assert.deepEqual(await records.read(path),r);
  assert.equal((await recoverQueueRecord(records,path,context,true)).rowsRemain,false);
  assert.deepEqual(db.state,emptyRows()); assert.equal((await records.status()).records,0);
});

test('already-absent rows only remove the record, with no DELETE or INSERT',async t=>{
  const {records}=await temporary(t),r=fixture(),path=await records.save(r),db=memoryOwner(emptyRows());
  await recoverQueueRecord(records,path,{target,owner:db.owner,attest:async()=>{}},true);
  assert.ok(db.calls.every(q=>q.startsWith('select'))); assert.equal((await records.status()).records,0);
});

for(const option of ['failDelete','unknownCommit'] as const) test(option+' retains record; retry resolves without recreating fixtures',async t=>{
  const {records}=await temporary(t),r=fixture(),path=await records.save(r),options={[option]:true},db=memoryOwner(populated(r),options);
  const context={target,owner:db.owner,attest:async()=>{}};
  await assert.rejects(recoverQueueRecord(records,path,context,true),/INJECTED/); assert.deepEqual(await records.read(path),r);
  if(option==='failDelete') { assert.deepEqual(db.state,populated(r)); options.failDelete=false; }
  const before=db.calls.length; await recoverQueueRecord(records,path,context,true);
  assert.equal((await records.status()).records,0); assert.ok(!db.calls.some(q=>q.startsWith('insert')));
  if(option==='unknownCommit') assert.ok(!db.calls.slice(before).some(q=>q.startsWith('delete')));
});

test('scenario persists ownership before preparation, before COMMIT and before additional injection',async t=>{
  if (!process.execArgv.includes('--experimental-transform-types')) {
    // Existing root node:test command uses strip-only mode; isolate this import's API-core parameter properties.
    const result = await exec(process.execPath, ['--experimental-transform-types', '--no-warnings', '--test', '--test-reporter=tap', '--test-name-pattern=^scenario persists ownership', fileURLToPath(import.meta.url)], {
      env: Object.fromEntries(Object.entries(process.env).filter(([key]) => key !== 'NODE_TEST_CONTEXT')),
    });
    assert.match(result.stdout, /pass 1\b/); return;
  }
  const { workQueueScenarios } = await import('./work-queue-scenarios.ts');
  const {records}=await temporary(t), snapshots:number[][]=[]; let prepared=false, injected=false;
  const latest=async()=>records.read(join(records.directory,(await readdir(records.directory))[0]!));
  const query=async(strings:TemplateStringsArray)=>{
    const sql=strings.join('?');
    if(sql.startsWith('insert into public.organizations')) { const r=await latest(); snapshots.push([r.consultations.length,r.links.length]); }
    if(prepared && sql.startsWith('insert into public.questionnaire_links')) { const r=await latest(); snapshots.push([r.consultations.length,r.links.length]); injected=true; throw Error('STOP_AFTER_INJECTION'); }
    return [{issued:new Date('2026-01-01')}];
  };
  const owner=Object.assign(query,{begin:async(run:(tx:unknown)=>Promise<unknown>)=>{ await run(query); const r=await latest();snapshots.push([r.consultations.length,r.links.length]);prepared=true; }} ) as unknown as postgres.Sql;
  const messages:string[]=[]; const previous=console.error; console.error=(message: string)=>{messages.push(message);}; t.after(()=>{console.error=previous;});
  await assert.rejects(workQueueScenarios({} as postgres.Sql,owner,async(name,run)=>{if(name.startsWith('created_at'))await run();},async()=>{if(injected)throw Error('TARGET_NOT_READY');},records,target),/TARGET_NOT_READY/);
  assert.deepEqual(snapshots,[[0,0],[12,6],[12,7]]);
  assert.equal((await records.status()).records,1); assert.equal(messages.length,2);
  assert.equal(messages[0],'FAIL created_at outranks link id; revoked/expired latest link never falls back to older active/submitted OTHER');
  assert.match(messages[1]!,/^CLEANUP FAILED: retain ownership record /);
});

test('interrupted atomic-write artifact stays distinguishable from the last complete ownership record',async t=>{
  const {records}=await temporary(t),r=fixture(),path=await records.save(r),pending=path+'.'+id(90)+'.pending';
  await writeFile(pending,'{"version":',{mode:0o600});
  assert.deepEqual(await records.status(),{mode:'files',records:1,incomplete:1,database:'NOT_CHECKED'});
  assert.deepEqual(await records.read(path),r); await assert.rejects(records.read(pending),/LOCAL_STATE_UNSAFE/);
  await chmod(pending,0o644); await assert.rejects(records.status(),/LOCAL_STATE_UNSAFE/);
});

test('unknown nested record keys, duplicate IDs and changed ownership never replace the valid record',async t=>{
  const {records}=await temporary(t),r=fixture(),path=await records.save(r);
  for(const bad of [{...r,target:{...r.target,token:target.token}},{...r,users:[r.users[0],r.users[0],r.users[2]]},{...r,marker:'foreign'}]) {
    await assert.rejects(records.save(bad as QueueRecord),/LOCAL_STATE_UNSAFE/);
  }
  await assert.rejects(records.save({...r,patients:[id(77),id(78)]}),/TARGET_MISMATCH/);
  assert.deepEqual(await records.read(path),r);
});

test('CLI refuses record paths outside its fixed directory before Docker/DB access',async()=>{
  for(const path of ['/tmp/foreign.json','.local/ui16-queue/../foreign.json']) {
    const result=await exec(process.execPath,['--experimental-transform-types','--no-warnings',entry,'--cleanup',path]).catch(e=>({stdout:e.stdout,stderr:e.stderr,code:e.code}));
    assert.notEqual('code' in result?result.code:0,0); assert.equal(result.stdout,''); assert.equal(result.stderr.trim(),'LOCAL_STATE_UNSAFE');
  }
});

test('insecure directory permissions and a different UID refuse access without repairing existing files',async t=>{
  const {records}=await temporary(t),r=fixture(),path=await records.save(r);
  await chmod(records.directory,0o755); await assert.rejects(records.read(path),/LOCAL_STATE_UNSAFE/); await assert.rejects(records.save(r),/LOCAL_STATE_UNSAFE/);
  assert.equal((await lstat(records.directory)).mode&0o777,0o755); await chmod(records.directory,0o700);
  const uid=process.getuid!(), stub=t.mock.method(process as typeof process & {getuid:()=>number},'getuid',()=>uid+1);
  try { await assert.rejects(records.read(path),/LOCAL_STATE_UNSAFE/); } finally {stub.mock.restore();}
  assert.deepEqual(await records.read(path),r);
});
