import assert from 'node:assert/strict';
import { loadTarget, connectTarget } from './target.ts';
import { apiConfigPath } from './api-local.ts';
import { migrationFiles } from './migrate.ts';
import { readDatabaseFile } from '../../../apps/api/src/composition.ts';
import { createApiDatabase } from '../../../packages/server-adapters/src/postgres/pool.ts';
import { assertQueueTarget, queueTargetIdentity, type QueueTarget } from './work-queue-state.ts';
import { withQueueLock } from './work-queue-lock.ts';

// UI16 only: existing attestation calls unchanged. No endpoint/target override or startup/preparation.
export async function withQueueTarget<T>(expected: QueueTarget | undefined, run: (context: {
  target: Awaited<ReturnType<typeof loadTarget>>; owner: Awaited<ReturnType<typeof connectTarget>>;
  db: ReturnType<typeof createApiDatabase>; attest: () => Promise<void>;
}) => Promise<T>): Promise<T> {
  const target = await loadTarget();
  if (expected) assertQueueTarget(expected, queueTargetIdentity(target));
  // Dedicated attested connection: the owner/API pools may idle without releasing this lock.
  const lockPool = await connectTarget(target, 'outfoot_bootstrap');
  return withQueueLock(lockPool, async assertHeld => {
    const owner = await connectTarget(target, 'outfoot_bootstrap');
    try {
      const config = await readDatabaseFile(apiConfigPath, 'local');
      if (config.host !== '127.0.0.1' || config.port !== target.port || config.systemId !== target.systemId || config.identityToken !== target.token || config.database !== 'outfoot_m02a') throw Error('TARGET_MISMATCH');
      const applied = await owner`select name,sha256 from outfoot_migrations.applied order by name`;
      assert.deepEqual(applied.map(r => ({ name: r.name, sha256: r.sha256 })), (await migrationFiles()).map(f => ({ name: f.name, sha256: f.sha256 })));
      const db = createApiDatabase(config);
      try {
        if ((await db.probe()).state !== 'CONNECTED') throw Error('TARGET_NOT_READY');
        const attest = async () => {
          const current = await loadTarget();
          assertQueueTarget(queueTargetIdentity(target), queueTargetIdentity(current));
          if (current.token !== target.token) throw Error('TARGET_MISMATCH');
          if ((await db.probe()).state !== 'CONNECTED') throw Error('TARGET_NOT_READY');
          // Existing preparation/injection/cleanup boundaries all call this attestation.
          await assertHeld();
        };
        return await run({ target, owner, db, attest });
      } finally { await db.close(); }
    } finally { await owner.end({ timeout: 2 }); }
  });
}
