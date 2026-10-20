// Test-only child process. It never changes an already-applied migration.
import { loadTarget, connectTarget, safeFailure } from './target.ts';
import { migrationFiles, applyMigrations } from './migrate.ts';
import { digest } from './mapping.ts';
try {
  if (!process.send) throw new Error('MIGRATION_INVALID');
  const sql = await connectTarget(await loadTarget());
  await sql.unsafe('set statement_timeout=1500');
  const [r] = await sql.unsafe('select pg_backend_pid() as pid');
  process.send({pid:r!.pid});
  const text = 'create table public.m02a_interrupted_probe(id int); select pg_sleep(30);';
  await applyMigrations(sql,[...await migrationFiles(),{name:'9999_interrupted_probe.sql',sql:text,sha256:digest(text)}]);
  await sql.end({timeout:1});
} catch(e) { console.error(safeFailure(e)); process.exitCode=1; }
