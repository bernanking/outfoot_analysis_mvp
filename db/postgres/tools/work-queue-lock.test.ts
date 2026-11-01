import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import type postgres from 'postgres';
import { withQueueLock } from './work-queue-lock.ts';
import { mkdtemp, realpath, rm, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { queueRecords, queueTargetIdentity, recoverQueueRecord, type QueueRecord } from './work-queue-state.ts';

// Protocol double, no sockets/DB. idle() models the unreserved pool's idle timeout;
// postgres 3.4.9 reserve()/move(..., reserved) cancels that timer in the real driver.
function lockPool(t: TestContext, options: { acquired?: boolean; acquireError?: boolean; unlock?: boolean; unlockError?: boolean; reserveError?: boolean } = {}) {
  const calls: string[] = [], messages: string[] = [];
  t.mock.method(console, 'info', (s: string) => messages.push(s));
  t.mock.method(console, 'error', (s: string) => messages.push(s));
  let pinned = false, held = false, pid = 101, failProbe = false;
  const query = async (strings: TemplateStringsArray) => {
    const sql = strings.join('?'); calls.push(sql);
    if (sql.includes('pg_try_advisory_lock')) {
      if (options.acquireError) throw Error('private SQL/connection details');
      held = options.acquired !== false; return [{ acquired: held, pid }];
    }
    if (sql.includes('pg_locks')) {
      if (failProbe) throw Error('private SQL/connection details');
      return [{ held, pid }];
    }
    assert.ok(sql.includes('pg_advisory_unlock'));
    if (options.unlockError) throw Error('private SQL/connection details');
    const released = options.unlock ?? held; held = false; return [{ released, pid }];
  };
  const reserved = Object.assign(query, { release: () => { calls.push('release'); pinned = false; } });
  const pool = Object.assign(query, {
    reserve: async () => { calls.push('reserve'); if (options.reserveError) throw Error('RESERVATION_FAILED'); pinned = true; return reserved; },
    end: async () => { calls.push('end'); },
  }) as unknown as postgres.Sql;
  return { pool, calls, messages, idle: () => { if (!pinned) { held = false; pid++; } },
    lose: () => { held = false; }, reconnect: () => { pid++; held = true; },
    probeFailure: () => { failProbe = true; }, restore: () => { held = true; } };
}

test('dedicated reserved session retains lock through API-only idle time and releases before closing', async t => {
  const db = lockPool(t);
  const value = await withQueueLock(db.pool, async assertHeld => { db.idle(); await assertHeld(); return 7; });
  assert.equal(value, 7);
  assert.equal(db.calls[0], 'reserve');
  assert.ok(db.calls.some(sql => sql.includes('pg_locks')));
  assert.deepEqual(db.calls.slice(-2), ['release', 'end']);
  assert.deepEqual(db.messages, ['UI16_LOCK_RELEASED']);
});

test('failed acquisition never enters work or unlocks another session and closes its reservation', async t => {
  const db = lockPool(t, { acquired: false }); let work = 0;
  await assert.rejects(withQueueLock(db.pool, async () => { work++; }), /TARGET_NOT_READY/);
  assert.equal(work, 0); assert.ok(!db.calls.some(sql => sql.includes('pg_advisory_unlock')));
  assert.deepEqual(db.calls.slice(-2), ['release', 'end']);
});

for (const failure of ['lose', 'reconnect', 'probeFailure'] as const) test(failure + ' stops mutations, stays failed and never reacquires', async t => {
  const db = lockPool(t); let writes = 0;
  await assert.rejects(withQueueLock(db.pool, async assertHeld => {
    db[failure]();
    await assert.rejects(assertHeld(), /TARGET_NOT_READY/);
    db.restore(); // A later positive pg_locks response cannot silently resume a lost run.
    await assertHeld(); writes++;
  }), /TARGET_NOT_READY/);
  assert.equal(writes, 0);
  assert.equal(db.calls.filter(sql => sql.includes('pg_try_advisory_lock')).length, 1);
  assert.ok(db.messages.includes('UI16_LOCK_GUARANTEE_LOST'));
  assert.ok(!db.messages.includes('UI16_LOCK_RELEASED'));
  assert.ok(!db.messages.join('').includes('private'));
  assert.deepEqual(db.calls.slice(-2), ['release', 'end']);
});

test('false final unlock is failure even after successful work, never a normal release', async t => {
  const db = lockPool(t, { unlock: false });
  await assert.rejects(withQueueLock(db.pool, async assertHeld => { await assertHeld(); return 'success'; }), /TARGET_NOT_READY/);
  assert.deepEqual(db.messages, ['UI16_LOCK_GUARANTEE_LOST']);
  assert.deepEqual(db.calls.slice(-2), ['release', 'end']);
});

test('work failure still releases a held lock normally, preserving the work error', async t => {
  const db = lockPool(t), failure = Error('SYNTHETIC_WORK_FAILURE');
  await assert.rejects(withQueueLock(db.pool, async () => { throw failure; }), error => error === failure);
  assert.deepEqual(db.messages, ['UI16_LOCK_RELEASED']);
  assert.deepEqual(db.calls.slice(-2), ['release', 'end']);
});

test('unlock connection error is recorded as lost guarantee without raw details', async t => {
  const db = lockPool(t, { unlockError: true });
  await assert.rejects(withQueueLock(db.pool, async () => {}), /TARGET_NOT_READY/);
  assert.deepEqual(db.messages, ['UI16_LOCK_GUARANTEE_LOST']);
  assert.deepEqual(db.calls.slice(-2), ['release', 'end']);
});

test('reservation failure closes its pool without running work or querying/unlocking', async t => {
  const db = lockPool(t, { reserveError: true }); let work = 0;
  await assert.rejects(withQueueLock(db.pool, async () => { work++; }), /TARGET_NOT_READY/);
  assert.equal(work, 0); assert.deepEqual(db.calls, ['reserve', 'end']);
});

test('ambiguous acquisition error never enters work and closes the session without raw details', async t => {
  const db = lockPool(t, { acquireError: true }); let work = 0;
  await assert.rejects(withQueueLock(db.pool, async () => { work++; }), /^Error: TARGET_NOT_READY$/);
  assert.equal(work, 0); assert.ok(!db.calls.some(sql => sql.includes('pg_advisory_unlock')));
  assert.deepEqual(db.calls.slice(-2), ['release', 'end']);
  assert.ok(!db.messages.join('').includes('private'));
});

const id = (n: number) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const target = { token: id(99), containerId: 'a'.repeat(64), imageId: 'sha256:' + 'b'.repeat(64), volume: 'outfoot-m02a-12345678', port: 55440, systemId: '1234567890' };
async function temporary(t: TestContext) {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'ui16-lock-unit-')));
  t.after(() => rm(root, { recursive: true, force: true }));
  return queueRecords(root);
}

test('lost pg_locks ownership blocks real recovery before SQL and retains its record', async t => {
  const records = await temporary(t), db = lockPool(t);
  const record: QueueRecord = { version: 1, run: id(1), marker: 'UI16 SYNTHETIC ' + id(1), target: queueTargetIdentity(target), organizations: [id(2), id(3)], users: [id(4), id(5), id(6)], patients: [id(7), id(8)], consultations: [], links: [] };
  const path = await records.save(record); let queries = 0;
  const owner = { begin: async () => { queries++; throw Error('UNEXPECTED_CLEANUP_SQL'); } } as unknown as postgres.Sql;
  await assert.rejects(withQueueLock(db.pool, async attest => {
    db.lose();
    await recoverQueueRecord(records, path, { target, owner, attest }, true);
  }), /TARGET_NOT_READY/);
  assert.equal(queries, 0); assert.deepEqual(await records.read(path), record);
});

test('held lock preserves already-absent recovery and removes only the verified record', async t => {
  const records = await temporary(t), db = lockPool(t);
  const record: QueueRecord = { version: 1, run: id(1), marker: 'UI16 SYNTHETIC ' + id(1), target: queueTargetIdentity(target), organizations: [id(2), id(3)], users: [id(4), id(5), id(6)], patients: [id(7), id(8)], consultations: [], links: [] };
  const path = await records.save(record); let queries = 0;
  const owner = { begin: async (run: (tx: unknown) => Promise<unknown>) => run({ unsafe: async (sql: string) => {
    assert.ok(sql.startsWith('select')); queries++; return [];
  } }) } as unknown as postgres.Sql;
  await withQueueLock(db.pool, attest => recoverQueueRecord(records, path, { target, owner, attest }, true));
  assert.ok(queries > 0); assert.equal((await records.status()).records, 0);
  assert.deepEqual(db.messages, ['UI16_LOCK_RELEASED']);
});

test('lost pg_locks ownership blocks scenario additional injection and finally cleanup, retaining committed IDs', async t => {
  if (!process.execArgv.includes('--experimental-transform-types')) {
    const result = await promisify(execFile)(process.execPath, ['--experimental-transform-types', '--no-warnings', '--test', '--test-reporter=tap', '--test-name-pattern=^lost pg_locks ownership blocks scenario', fileURLToPath(import.meta.url)], {
      env: Object.fromEntries(Object.entries(process.env).filter(([key]) => key !== 'NODE_TEST_CONTEXT')),
    });
    assert.match(result.stdout, /pass 1\b/); return;
  }
  const { workQueueScenarios } = await import('./work-queue-scenarios.ts');
  const records = await temporary(t), db = lockPool(t); let prepared = false, injections = 0, cleanupQueries = 0;
  const query = Object.assign(async (strings: TemplateStringsArray) => {
    if (prepared && strings.join('?').startsWith('insert')) { injections++; throw Error('UNEXPECTED_INJECTION'); }
    return [{ issued: new Date('2026-01-01') }];
  }, { unsafe: async () => { cleanupQueries++; return []; } });
  const owner = Object.assign(query, { begin: async (run: (tx: unknown) => Promise<unknown>) => { const result = await run(query); prepared = true; return result; } }) as unknown as postgres.Sql;
  await assert.rejects(withQueueLock(db.pool, attest => workQueueScenarios({} as postgres.Sql, owner, async (name, run) => {
    if (name.startsWith('created_at')) { db.lose(); await run(); }
  }, attest, records, target)), /TARGET_NOT_READY/);
  assert.equal(prepared, true); assert.equal(injections, 0); assert.equal(cleanupQueries, 0);
  assert.equal((await records.status()).records, 1);
  const record = await records.read(join(records.directory, (await readdir(records.directory))[0]!));
  assert.equal(record.consultations.length, 12); assert.equal(record.links.length, 6);
});
