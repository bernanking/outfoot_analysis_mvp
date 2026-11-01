import { constants } from 'node:fs';
import { lstat, mkdir, open, readdir, realpath, rename, unlink } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { basename, dirname, isAbsolute, join, resolve } from 'node:path';
import { z } from 'zod';
import type postgres from 'postgres';
import type { Target } from './target.ts';

const uuid = z.string().regex(/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/);
const targetSchema = z.strictObject({
  containerId: z.string().regex(/^[a-f0-9]{64}$/), imageId: z.string().regex(/^sha256:[a-f0-9]{64}$/),
  volume: z.string().regex(/^outfoot-m02a-[a-f0-9]{8}$/), systemId: z.string().regex(/^\d+$/),
  port: z.int().min(1024).max(65535), database: z.literal('outfoot_m02a'),
});
const recordSchema = z.strictObject({
  version: z.literal(1), run: uuid, marker: z.string(), target: targetSchema,
  organizations: z.array(uuid).length(2), users: z.array(uuid).length(3), patients: z.array(uuid).length(2),
  consultations: z.array(uuid).max(12), links: z.array(uuid).max(7),
}).refine(r => r.marker === 'UI16 SYNTHETIC ' + r.run &&
  new Set([...r.organizations, ...r.users, ...r.patients, ...r.consultations, ...r.links]).size ===
  r.organizations.length + r.users.length + r.patients.length + r.consultations.length + r.links.length);
export type QueueRecord = z.infer<typeof recordSchema>;
export type QueueTarget = QueueRecord['target'];
export function queueTargetIdentity(t: Target): QueueTarget {
  // Explicit allowlist: never serialize Target.token or connection credentials.
  return targetSchema.parse({ containerId: t.containerId, imageId: t.imageId, volume: t.volume, systemId: t.systemId, port: t.port, database: 'outfoot_m02a' });
}
export function assertQueueTarget(record: QueueTarget, current: QueueTarget) {
  if (JSON.stringify(record) !== JSON.stringify(current)) throw Error('TARGET_MISMATCH');
}
function validateRecord(value: unknown): QueueRecord {
  const parsed = recordSchema.safeParse(value);
  if (!parsed.success) throw Error('LOCAL_STATE_UNSAFE');
  return parsed.data;
}
const filePattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\.json$/;
export function parseQueueCommand(args: string[]) {
  if (!args.length) return { mode: 'run' } as const;
  if (args[0] === '--status' && args.length === 1) return { mode: 'files' } as const;
  if (['--status', '--cleanup'].includes(args[0] ?? '') && args.length === 2 && !args[1]!.startsWith('--')) {
    return { mode: args[0] === '--cleanup' ? 'cleanup' : 'database', path: args[1]! } as const;
  }
  throw Error('TARGET_MISMATCH');
}

export function queueRecords(projectRoot: string) {
  const root = resolve(projectRoot), local = join(root, '.local'), directory = join(local, 'ui16-queue');
  async function directories(create = false) {
    if (await realpath(root) !== root) throw Error('LOCAL_STATE_UNSAFE');
    for (const path of [local, directory]) {
      if (create) await mkdir(path, { mode: 0o700 }).catch(e => { if (e.code !== 'EEXIST') throw e; });
      const stat = await lstat(path).catch(e => { if (e.code === 'ENOENT' && !create) return null; throw e; });
      if (!stat) return false;
      if (!stat.isDirectory() || stat.isSymbolicLink() || stat.uid !== process.getuid?.() || (stat.mode & 0o777) !== 0o700 || await realpath(path) !== path) throw Error('LOCAL_STATE_UNSAFE');
    }
    return true;
  }
  function recordPath(input: string) {
    if (input.split(/[\\/]/).some(s => s === '..' || s === '.') || input.includes('\\')) throw Error('LOCAL_STATE_UNSAFE');
    const path = isAbsolute(input) ? input : resolve(root, input);
    if (dirname(path) !== directory || !filePattern.test(basename(path))) throw Error('LOCAL_STATE_UNSAFE');
    return path;
  }
  async function read(input: string) {
    const path = recordPath(input);
    if (!await directories()) throw Error('LOCAL_STATE_UNSAFE');
    const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      const stat = await file.stat();
      if (!stat.isFile() || stat.nlink !== 1 || stat.uid !== process.getuid?.() || (stat.mode & 0o777) !== 0o600 || stat.size > 65536) throw Error('LOCAL_STATE_UNSAFE');
      const raw = await file.readFile('utf8');
      if (raw.length > 65536) throw Error('LOCAL_STATE_UNSAFE');
      let value: unknown; try { value = JSON.parse(raw); } catch { throw Error('LOCAL_STATE_UNSAFE'); }
      const record = validateRecord(value);
      if (basename(path) !== record.run + '.json') throw Error('LOCAL_STATE_UNSAFE');
      return record;
    } finally { await file.close(); }
  }
  async function syncDirectory() { const dir = await open(directory, constants.O_RDONLY | constants.O_NOFOLLOW); try { await dir.sync(); } finally { await dir.close(); } }
  return {
    directory, recordPath, read,
    async save(value: QueueRecord) {
      const record = validateRecord(value); await directories(true);
      const path = recordPath(join(directory, record.run + '.json'));
      const previous = await read(path).catch(e => { if (e.code === 'ENOENT') return null; throw e; });
      if (previous) {
        assertQueueTarget(previous.target, record.target);
        if ((['organizations', 'users', 'patients'] as const).some(k => JSON.stringify(previous[k]) !== JSON.stringify(record[k])) ||
            !previous.consultations.every(id => record.consultations.includes(id)) || !previous.links.every(id => record.links.includes(id))) throw Error('TARGET_MISMATCH');
      }
      const pending = path + '.' + randomUUID() + '.pending';
      const file = await open(pending, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
      try { await file.writeFile(JSON.stringify(record) + '\n'); await file.sync(); } finally { await file.close(); }
      // Interrupted write leaves the old complete record + a visibly incomplete file. Never truncate the old record.
      await rename(pending, path); await syncDirectory(); return path;
    },
    async remove(input: string, expected: QueueRecord) {
      const path = recordPath(input), current = await read(path);
      if (JSON.stringify(current) !== JSON.stringify(expected)) throw Error('TARGET_MISMATCH');
      await unlink(path); await syncDirectory();
    },
    async status() {
      if (!await directories()) return { mode: 'files', records: 0, incomplete: 0, database: 'NOT_CHECKED' } as const;
      let records = 0, incomplete = 0;
      for (const name of await readdir(directory)) {
        if (filePattern.test(name)) { await read(join(directory, name)); records++; }
        else if (/\.json\.[0-9a-f-]{36}\.pending$/.test(name)) {
          const stat = await lstat(join(directory, name));
          if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1 || stat.uid !== process.getuid?.() || (stat.mode & 0o777) !== 0o600) throw Error('LOCAL_STATE_UNSAFE');
          incomplete++;
        }
        else throw Error('LOCAL_STATE_UNSAFE');
      }
      return { mode: 'files', records, incomplete, database: 'NOT_CHECKED' } as const;
    },
  };
}
export type QueueRecords = ReturnType<typeof queueRecords>;
const tables = [
  ['links', 'questionnaire_links'], ['consultations', 'consultations'], ['patients', 'patients'], ['users', 'app_users'],
] as const;
export type QueueRows = { organizations: { id: string; name: string }[] } & Record<typeof tables[number][0], { id: string; organization_id: string }[]>;
export function validateQueueRows(record: QueueRecord, rows: QueueRows) {
  if (rows.organizations.some(r => !record.organizations.includes(r.id) || r.name !== record.marker)) throw Error('TARGET_MISMATCH');
  for (const [key] of tables) {
    if (rows[key].some(r => !record[key].includes(r.id) || !rows.organizations.some(o => o.id === r.organization_id))) throw Error('TARGET_MISMATCH');
  }
  return rows.organizations.length > 0 || tables.some(([key]) => rows[key].length > 0);
}
export async function queueResidue(owner: postgres.Sql, record: QueueRecord, remove: boolean) {
  return owner.begin(async tx => {
    if (!remove) await tx.unsafe('set transaction read only');
    const lock = remove ? ' for update' : '';
    const inspect = async () => {
      const organizations = await tx.unsafe<QueueRows['organizations']>('select id::text,name from public.organizations where id=any($1::uuid[])' + lock, [record.organizations]);
      const rows: QueueRows = { organizations, links: [], consultations: [], patients: [], users: [] };
      for (const [key, table] of tables) rows[key] = await tx.unsafe<QueueRows[typeof key]>(
        'select id::text,organization_id::text from public.' + table + ' where organization_id=any($1::uuid[]) or id=any($2::uuid[])' + lock, [record.organizations, record[key]]);
      return { rows, remains: validateQueueRows(record, rows) };
    };
    // Validate every table before the first delete. Unknown row anywhere means no delete at all.
    const before = await inspect();
    if (!remove || !before.remains) return before.remains;
    for (const [key, table] of tables) await tx.unsafe('delete from public.' + table + ' where organization_id=any($1::uuid[]) and id=any($2::uuid[])', [record.organizations, record[key]]);
    await tx.unsafe('delete from public.organizations where id=any($1::uuid[]) and name=$2', [record.organizations, record.marker]);
    if ((await inspect()).remains) throw Error('TARGET_MISMATCH');
    return false;
  });
}
export async function recoverQueueRecord(records: QueueRecords, path: string, context: { target: Target; owner: postgres.Sql; attest: () => Promise<void> }, remove: boolean) {
  const record = await records.read(path);
  assertQueueTarget(record.target, queueTargetIdentity(context.target));
  await context.attest();
  const remains = await queueResidue(context.owner, record, remove);
  // Only after successful COMMIT. An unknown COMMIT leaves the record for another attested check.
  if (remove) await records.remove(path, record);
  return { mode: remove ? 'cleanup' : 'database', recordsChecked: 1, recordRetained: !remove, rowsRemain: remains, database: 'CHECKED' };
}
