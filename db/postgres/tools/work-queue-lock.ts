import type postgres from 'postgres';

// UI16 only. The caller supplies a separate connectTarget-attested pool, never the
// fixture/API pool. postgres reserve() pins one backend and cancels its idle timer.
// No reconnect/reacquire recovery: loss requires a later, explicit recovery run.
export async function withQueueLock<T>(pool: postgres.Sql, run: (assertHeld: () => Promise<void>) => Promise<T>): Promise<T> {
  let session: postgres.ReservedSql | undefined;
  let acquired = false, lost = false, failed = false;
  let pid: number | undefined, failure: unknown, result!: T;
  try {
    session = await pool.reserve();
    const [lock] = await session`select pg_backend_pid() as pid, pg_try_advisory_lock(17016,1) as acquired`;
    if (!lock?.acquired) throw Error('TARGET_NOT_READY');
    acquired = true;
    pid = lock.pid;
    const assertHeld = async () => {
      if (!lost) {
        try {
          const [current] = await session!`select pg_backend_pid() as pid, exists (
            select 1 from pg_locks where locktype='advisory' and pid=pg_backend_pid()
              and database=(select oid from pg_database where datname=current_database())
              and classid=17016::oid and objid=1::oid and objsubid=2
              and mode='ExclusiveLock' and granted
          ) as held`;
          if (!Number.isInteger(pid) || current?.pid !== pid || current?.held !== true) lost = true;
        } catch { lost = true; }
      }
      if (lost) throw Error('TARGET_NOT_READY');
    };
    await assertHeld();
    result = await run(assertHeld);
  } catch (error) {
    failed = true; failure = acquired ? error : Error('TARGET_NOT_READY');
  } finally {
    try {
      if (acquired) {
        try {
          // Never unlock a different backend after loss/reconnection.
          const [unlock] = await session!`select pg_backend_pid() as pid,
            case when pg_backend_pid()=${pid!} then pg_advisory_unlock(17016,1) else false end as released`;
          if (unlock?.pid !== pid || unlock?.released !== true) lost = true;
        } catch { lost = true; }
        if (lost) {
          console.error('UI16_LOCK_GUARANTEE_LOST');
          failed = true; failure = Error('TARGET_NOT_READY');
        } else console.info('UI16_LOCK_RELEASED');
      }
    } finally {
      try { session?.release(); }
      finally { await pool.end({ timeout: 2 }); }
    }
  }
  if (failed) throw failure;
  return result;
}
