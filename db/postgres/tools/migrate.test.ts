import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateHistory, applyMigrations } from './migrate.ts';
import { digest } from './mapping.ts';
import type postgres from 'postgres';

test('ledger forbids drift, missing files, reordered history and transaction escapes before connecting', async () => {
  const files = [{ name:'0001_one.sql', sha256:'a' },{ name:'0002_two.sql',sha256:'b' }];
  assert.doesNotThrow(() => validateHistory(files, files.slice(0,1)));
  assert.doesNotThrow(() => validateHistory(files, files));
  assert.throws(() => validateHistory(files,[{name:'0001_one.sql',sha256:'changed'}]), /MIGRATION_DRIFT/);
  assert.throws(() => validateHistory(files.slice(1),files), /MIGRATION_DRIFT/);
  assert.throws(() => validateHistory(files,[files[1]!]), /MIGRATION_ORDER/);
  for(const command of ['BEGIN','END','ABORT','START TRANSACTION','COMMIT','PREPARE TRANSACTION','SET SESSION ROLE outfoot_api','RESET ROLE']) {
    const sql=command+';';
    await assert.rejects(applyMigrations({} as postgres.Sql,[{name:'0001_test.sql',sql,sha256:digest(sql)}]),/MIGRATION_INVALID/);
  }
});
