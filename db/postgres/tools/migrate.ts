import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type postgres from 'postgres';
import { checkMapping, dbRoot, digest, splitSql, stripComments } from './mapping.ts';
import { connectTarget, type Target } from './target.ts';

export type Migration = { name: string; sha256: string; sql: string };
export function validateHistory(files: Pick<Migration,'name'|'sha256'>[], applied: Pick<Migration,'name'|'sha256'>[]) {
  for (const old of applied) {
    if (files.find(f => f.name === old.name)?.sha256 !== old.sha256) throw new Error('MIGRATION_DRIFT');
  }
  if (applied.some((f,i) => files[i]?.name !== f.name)) throw new Error('MIGRATION_ORDER');
}
export async function migrationFiles(): Promise<Migration[]> {
  await checkMapping();
  const names = (await readdir(join(dbRoot,'migrations'))).filter(f => f.endsWith('.sql')).sort();
  return Promise.all(names.map(async name => {
    if (!/^\d{4}_[a-z_]+\.sql$/.test(name)) throw new Error('MIGRATION_INVALID');
    const sql = await readFile(join(dbRoot,'migrations',name),'utf8');
    return { name, sql, sha256: digest(sql) };
  }));
}
// The connection must already have been attested. One reserved connection and one
// session advisory lock span validation + all migrations; each file is atomic.
export async function applyMigrations(sql: postgres.Sql, files: Migration[]) {
  if (files.some((f,i) => !/^\d{4}_[a-z_]+\.sql$/.test(f.name) || digest(f.sql) !== f.sha256 ||
      (i > 0 && files[i-1]!.name >= f.name))) throw new Error('MIGRATION_INVALID');
  for (const f of files) for (const stmt of splitSql(f.sql)) {
    if (/^(begin|start\s+transaction|commit|end|rollback|abort|prepare\s+transaction|set\s+(?:(?:local|session)\s+)?(?:role|authorization)|reset\s+(?:role|session\s+authorization)|create\s+database|vacuum)\b/i.test(stripComments(stmt))) throw new Error('MIGRATION_INVALID');
  }
  const connection = await sql.reserve();
  let locked = false;
  try {
    const [row] = await connection.unsafe('select pg_try_advisory_lock(17002,1) as locked');
    if (!row?.locked) throw new Error('MIGRATION_BUSY');
    locked = true;
    await connection.unsafe('set role outfoot_owner');
    const applied = await connection.unsafe<{ name:string;sha256:string }[]>('select name,sha256 from outfoot_migrations.applied order by name');
    validateHistory(files, applied);
    let added = 0;
    for (const f of files.slice(applied.length)) {
      await connection.unsafe('begin');
      try {
        await connection.unsafe(f.sql);
        await connection.unsafe('insert into outfoot_migrations.applied(name,sha256) values($1,$2)',[f.name,f.sha256]);
        await connection.unsafe('commit');
        added++;
      } catch (e) { await connection.unsafe('rollback').catch(() => undefined); throw e; }
    }
    return { applied: added, unchanged: applied.length };
  } finally {
    await connection.unsafe('reset role').catch(() => undefined);
    if (locked) await connection.unsafe('select pg_advisory_unlock(17002,1)').catch(() => undefined);
    connection.release();
  }
}
export async function migrate(s: Target) {
  const files = await migrationFiles();
  const sql = await connectTarget(s);
  try { return await applyMigrations(sql, files); }
  finally { await sql.end({timeout:2}); }
}
