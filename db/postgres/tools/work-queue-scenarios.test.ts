import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type postgres from 'postgres';
import { queueRecords } from './work-queue-state.ts';

type Fragment = { strings: readonly string[]; values: unknown[] };
type Statement = { sql: string; parameters: unknown[] };
// SQL boundary double: postgres.js fragment() expands nested templates without
// adding parentheses. Scalars remain bound parameters; this does not parse/run SQL.
function render(fragment: Fragment, parameters: unknown[]): string {
  return fragment.strings.reduce((sql, text, i) => {
    if (!i) return text;
    const value = fragment.values[i - 1];
    const nested = value && typeof value === 'object' && 'strings' in value && 'values' in value;
    return sql + (nested ? render(value as Fragment, parameters) : '$' + parameters.push(value)) + text;
  }, '');
}

async function capturePreparation(t: TestContext, failure?: { error: unknown }) {
  const { workQueueScenarios } = await import('./work-queue-scenarios.ts');
  const root = await realpath(await mkdtemp(join(tmpdir(), 'ui16-sql-unit-')));
  t.after(() => rm(root, { recursive: true, force: true }));
  const statements: Statement[] = [];
  const issued = new Date('2026-01-01T00:00:00Z');
  const tag = Object.assign((strings: TemplateStringsArray, ...values: unknown[]) => {
    const fragment = { strings, values }, parameters: unknown[] = [];
    const sql = render(fragment, parameters).replace(/\s+/g, ' ').trim();
    if (/^(select|insert)\b/i.test(sql)) statements.push({ sql, parameters });
    return Object.assign(Promise.resolve([{ issued }]), fragment);
  }, { unsafe: async (sql: string) => {
    // Only the existing finally-cleanup's no-rows SELECT path is simulated.
    assert.ok(sql.startsWith('select')); return [];
  } });
  const owner = Object.assign(tag, { begin: async (run: (tx: unknown) => Promise<unknown>) => run(tag) }) as unknown as postgres.Sql;
  const target = { token: '00000000-0000-4000-8000-000000000099', containerId: 'a'.repeat(64), imageId: 'sha256:' + 'b'.repeat(64), volume: 'outfoot-m02a-12345678', port: 55440, systemId: '1234567890' };
  const stop = failure ? failure.error : Error('STOP_BEFORE_PRODUCT_SQL');
  const logs: string[] = [], errors: string[] = [], checks: string[] = [];
  t.mock.method(console, 'log', (line: string) => { logs.push(line); });
  t.mock.method(console, 'error', (line: string) => { errors.push(line); });
  // Fail the first real scenario's store call at the SQL boundary, before any socket.
  const sql = { begin: async () => { throw stop; } } as unknown as postgres.Sql;
  const records = queueRecords(root);
  await assert.rejects(workQueueScenarios(sql, owner, async (name, run) => {
    checks.push(name);
    if (!failure) throw stop;
    await run(); logs.push('PASS ' + name);
  }, async () => {}, records, target), error => error === stop);
  return { links: statements.filter(s => s.sql.startsWith('insert into public.questionnaire_links')), logs, errors, checks, status: await records.status() };
}

const columns = ['id', 'organization_id', 'consultation_id', 'issued_by', 'token_hash', 'created_at', 'expires_at', 'submitted_at', 'revoked_at', 'revoked_by', 'revoke_reason'];
// Literal fixture order, independent of queueCases/workQueueOf.
const states = ['ACTIVE', 'SUBMITTED', 'EXPIRED', 'REVOKED', 'SUBMITTED', 'ACTIVE'];
function boundValue(expression: string, parameters: unknown[]) {
  const match = /^\(?\$(\d+)\)?(?:::(?:timestamptz|uuid))?$/.exec(expression);
  assert.ok(match, 'expected a scalar parameter, optionally cast');
  const index = Number(match[1]) - 1;
  assert.ok(index >= 0 && index < parameters.length);
  return parameters[index];
}

for (const kind of ['SUBMITTED', 'REVOKED'] as const) test('preparation ' + kind + ' timestamp casts the whole expression and preserves link columns/nulls', async t => {
  if (!process.execArgv.includes('--experimental-transform-types')) {
    // Like the existing lifecycle tests, isolate API-core parameter properties in a
    // transform-types child. No DB/Docker/server; count this child only once.
    const result = await promisify(execFile)(process.execPath, ['--experimental-transform-types', '--no-warnings', '--test', '--test-reporter=tap', '--test-name-pattern=^preparation ' + kind + ' timestamp', fileURLToPath(import.meta.url)], {
      env: Object.fromEntries(Object.entries(process.env).filter(([key]) => key !== 'NODE_TEST_CONTEXT')),
    });
    assert.match(result.stdout, /pass 1\b/); return;
  }
  const { links } = await capturePreparation(t);
  assert.equal(links.length, 6);
  for (const [i, statement] of links.entries()) {
    const match = /^insert into public.questionnaire_links\(([^)]+)\) values\((.*)\)$/.exec(statement.sql);
    assert.ok(match);
    assert.deepEqual(match[1]!.split(',').map(s => s.trim()), columns);
    // These fixture expressions contain no comma-bearing functions/literals.
    const values = match[2]!.split(',').map(s => s.trim());
    assert.equal(values.length, columns.length);
    assert.equal(values[6], states[i] === 'ACTIVE' ? "clock_timestamp()+interval '1 day'" : "clock_timestamp()-interval '1 day'");
    const issued = boundValue(values[5]!, statement.parameters);
    assert.ok(issued instanceof Date && issued.toISOString() === '2026-01-01T00:00:00.000Z');
    const at = values[kind === 'SUBMITTED' ? 7 : 8]!;
    assert.doesNotMatch(at, /interval\s+'[^']+'\s*::\s*timestamptz/i, 'cast must not bind to the interval literal');
    if (states[i] === kind) assert.equal(at, "(clock_timestamp()-interval '36 hours')::timestamptz");
    else assert.ok(boundValue(at, statement.parameters) === null, 'other link states must keep a bound NULL timestamp');
    if (states[i] === 'REVOKED') {
      assert.ok(boundValue(values[9]!, statement.parameters) === boundValue(values[3]!, statement.parameters));
      assert.ok(boundValue(values[10]!, statement.parameters) === 'REVOKED_BY_STAFF');
    } else {
      assert.ok(boundValue(values[9]!, statement.parameters) === null);
      assert.ok(boundValue(values[10]!, statement.parameters) === null);
    }
  }
});

for (const kind of ['AssertionError', 'Error', 'unknown'] as const) test('scenario failure ' + kind + ' reports only its fixed name and safe class, then cleans up and rethrows', async t => {
  if (!process.execArgv.includes('--experimental-transform-types')) {
    const result = await promisify(execFile)(process.execPath, ['--experimental-transform-types', '--no-warnings', '--test', '--test-reporter=tap', '--test-name-pattern=^scenario failure ' + kind + ' ', fileURLToPath(import.meta.url)], {
      env: Object.fromEntries(Object.entries(process.env).filter(([key]) => key !== 'NODE_TEST_CONTEXT')),
    });
    assert.match(result.stdout, /pass 1\b/); return;
  }
  const secret = 'private SQL/ID/value/stack must not be logged';
  const error = kind === 'AssertionError' ? new assert.AssertionError({ actual: secret, expected: 'other private value', operator: 'deepStrictEqual', message: secret })
    : kind === 'Error' ? Object.assign(new Error(secret), { code: '08006', detail: secret })
    : { name: 'AssertionError', message: secret, stack: secret };
  const result = await capturePreparation(t, { error });
  const name = 'MINE/organization counts exclude finalized, deleted and the other organization';
  assert.deepEqual(result.checks, [name]);
  assert.deepEqual(result.errors, ['FAIL ' + name + ' ' + (kind === 'AssertionError' ? 'AssertionError' : 'OTHER')]);
  assert.deepEqual(result.logs, ['CLEANUP UI16 owned synthetic rows absent; record removed; no roles/triggers/configuration changed']);
  assert.equal(result.status.records, 0);
  assert.equal(result.status.incomplete, 0);
});
