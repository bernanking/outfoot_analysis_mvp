import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readFile, writeFile, mkdir, lstat, realpath } from 'node:fs/promises';
import { randomBytes, randomUUID } from 'node:crypto';
import { join } from 'node:path';
import postgres from 'postgres';
import { root } from './mapping.ts';

const exec = promisify(execFile);
export const localDir = join(root, '.local/postgres-m02a');
export const statePath = join(localDir, 'state.json');
export const image = 'postgres:17.11-bookworm';
export type Target = {
  token: string; containerId: string; imageId: string; volume: string; port: number; systemId: string;
  name?: string; phase?: string;
};
type Inspection = {
  Id: string; Image: string; Config: { Labels: Record<string, string> };
  HostConfig: { NetworkMode: string };
  NetworkSettings: { Ports: Record<string, { HostIp: string; HostPort: string }[] | null> };
  Mounts: { Type: string; Name?: string; Destination: string }[];
};
export function validateContainer(s: Target, d: Inspection) {
  const bindings = d.NetworkSettings.Ports['5432/tcp'];
  if (!/^[a-f0-9]{64}$/.test(s.containerId) || d.Id !== s.containerId || d.Image !== s.imageId ||
      d.Config.Labels['outfoot.task'] !== 'M02A' || d.Config.Labels['outfoot.token'] !== s.token ||
      d.HostConfig.NetworkMode !== 'bridge' || bindings?.length !== 1 ||
      bindings[0]?.HostIp !== '127.0.0.1' || bindings[0]?.HostPort !== String(s.port) ||
      !d.Mounts.some(m => m.Type === 'volume' && m.Name === s.volume && m.Destination === '/var/lib/postgresql/data')) throw new Error('TARGET_MISMATCH');
}
export function validateIdentity(s: Target, row: { token: string; system_id: string; database: string; version: number }) {
  if (row.token !== s.token || row.system_id !== s.systemId || row.database !== 'outfoot_m02a' ||
      Math.floor(Number(row.version) / 10000) !== 17) throw new Error('TARGET_MISMATCH');
}
const allowedMessages = new Set(['TARGET_MISMATCH','TARGET_NOT_READY','TARGET_NOT_EMPTY','LOCAL_STATE_EXISTS','LOCAL_STATE_UNSAFE','MAPPING_MISMATCH',
  'STATEMENT_MAPPING_MISMATCH','MIGRATION_DRIFT','MIGRATION_ORDER','MIGRATION_BUSY','MIGRATION_INVALID','SQL_INCOMPLETE']);
export function safeFailure(error: unknown) {
  const e = error as { message?: string; code?: string };
  if (e && allowedMessages.has(e.message ?? '')) return e.message!;
  return 'POSTGRES_CHECK_FAILED' + (e && /^[0-9A-Z]{5}$/.test(e.code ?? '') ? ' (' + e.code + ')' : '');
}
export async function docker(args: string[]) {
  const r = await exec('docker', args, { maxBuffer: 4 * 1024 * 1024, timeout: 120000 });
  return r.stdout.trim();
}
async function inspect(s: Target) {
  const [d] = JSON.parse(await docker(['inspect', '--type', 'container', s.containerId])) as Inspection[];
  validateContainer(s, d!);
  const [volume] = JSON.parse(await docker(['volume', 'inspect', s.volume])) as { Labels: Record<string, string> }[];
  if (volume?.Labels['outfoot.token'] !== s.token || volume.Labels['outfoot.task'] !== 'M02A') throw new Error('TARGET_MISMATCH');
}
async function privateFile(path: string) {
  const stat = await lstat(path);
  if (!stat.isFile() || stat.isSymbolicLink() || (stat.mode & 0o077) !== 0 || stat.uid !== process.getuid?.()) throw new Error('LOCAL_STATE_UNSAFE');
  return readFile(path, 'utf8');
}
export async function loadTarget(): Promise<Target> {
  if (await realpath(localDir) !== localDir) throw new Error('LOCAL_STATE_UNSAFE');
  const s = JSON.parse(await privateFile(statePath)) as Target;
  if (!/^[0-9a-f-]{36}$/.test(s.token) || !/^outfoot-m02a-[0-9a-f]{8}$/.test(s.volume) ||
      !Number.isInteger(s.port) || s.port < 1024 || s.port > 65535) throw new Error('LOCAL_STATE_UNSAFE');
  await inspect(s);
  return s;
}
export async function connectTarget(s: Target, user: 'outfoot_migrator' | 'outfoot_bootstrap' = 'outfoot_migrator') {
  await inspect(s);
  const systemId = await docker(['exec', s.containerId, 'psql', '-XAt', '-U', 'outfoot_bootstrap', '-d', 'outfoot_m02a',
    '-c', 'select system_identifier from pg_control_system()']);
  if (systemId !== s.systemId) throw new Error('TARGET_MISMATCH');
  const sql = postgres({ host: '127.0.0.1', port: s.port, database: 'outfoot_m02a', user,
    password: (await privateFile(join(localDir, user + '.secret'))).trim(), max: 1, prepare: false,
    connect_timeout: 5, idle_timeout: 5, onnotice: () => undefined,
    connection: { application_name: 'outfoot-m02a', statement_timeout: 15000, lock_timeout: 5000 } });
  try {
    const [row] = await sql.unsafe<Parameters<typeof validateIdentity>[1][]>("select token,system_id,current_database() as database,current_setting('server_version_num')::int as version from outfoot_control.target_identity");
    if (!row) throw new Error('TARGET_MISMATCH');
    validateIdentity(s, row);
    return sql;
  } catch (e) { await sql.end({ timeout: 1 }); throw e; }
}
export async function up() {
  // Verify Docker and the reviewed image BEFORE creating credentials or local state.
  const imageId = await docker(['image', 'inspect', '--format', '{{.Id}}', image]);
  try {
    await lstat(statePath);
    const s = JSON.parse(await privateFile(statePath)) as Target;
    const [d] = JSON.parse(await docker(['inspect', '--type', 'container', s.containerId]));
    if (d.Id !== s.containerId || d.Image !== s.imageId || d.Config.Labels['outfoot.token'] !== s.token ||
        d.Config.Labels['outfoot.task'] !== 'M02A' ||
        d.HostConfig.PortBindings['5432/tcp']?.[0]?.HostIp !== '127.0.0.1') throw new Error('TARGET_MISMATCH');
    if (!d.State.Running) await docker(['start', s.containerId]);
    const [running] = JSON.parse(await docker(['inspect', '--type', 'container', s.containerId]));
    s.port = Number(running.NetworkSettings.Ports['5432/tcp'][0].HostPort);
    await writeFile(statePath, JSON.stringify(s, null, 2) + '\n', { mode: 0o600 });
    await inspect(s);
    for (let i = 0; i < 40; i++) {
      try { const sql = await connectTarget(s); await sql.end(); return s; }
      catch { await new Promise(resolve => setTimeout(resolve, 250)); }
    }
    throw new Error('TARGET_NOT_READY');
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
  }
  await mkdir(join(root, '.local'), { recursive: true, mode: 0o700 });
  await mkdir(localDir, { mode: 0o700 });
  const token = randomUUID(), suffix = token.slice(0, 8), volume = 'outfoot-m02a-' + suffix;
  const bootstrap = randomBytes(32).toString('hex'), migration = randomBytes(32).toString('hex');
  await writeFile(join(localDir, 'outfoot_bootstrap.secret'), bootstrap, { mode: 0o600, flag: 'wx' });
  await writeFile(join(localDir, 'outfoot_migrator.secret'), migration, { mode: 0o600, flag: 'wx' });
  const init = [
    'create role outfoot_owner nologin noinherit;',
    "create role outfoot_migrator login noinherit password '" + migration + "';",
    'create role outfoot_api nologin noinherit;',
    'create role outfoot_worker nologin noinherit;',
    'create role outfoot_auth nologin noinherit;',
    'grant outfoot_owner to outfoot_migrator;',
    'revoke all on database outfoot_m02a from public;',
    'grant connect on database outfoot_m02a to outfoot_migrator;',
    'alter schema public owner to outfoot_owner;',
    'revoke all on schema public from public;',
    'create schema outfoot_control;',
    'revoke all on schema outfoot_control from public;',
    'create table outfoot_control.target_identity(token uuid primary key, system_id text not null);',
    "insert into outfoot_control.target_identity select '" + token + "',system_identifier::text from pg_control_system();",
    'grant usage on schema outfoot_control to outfoot_migrator;',
    'grant select on outfoot_control.target_identity to outfoot_migrator;',
    'create schema outfoot_migrations authorization outfoot_owner;',
    'set role outfoot_owner;',
    'revoke all on schema outfoot_migrations from public;',
    'alter default privileges revoke execute on functions from public;',
    'alter default privileges revoke all on tables from public;',
    'alter default privileges revoke all on sequences from public;',
    'create table outfoot_migrations.applied(name text primary key, sha256 text not null check(length(sha256)=64), applied_at timestamptz not null default clock_timestamp());',
  ].join('\n');
  await writeFile(join(localDir, 'bootstrap.sql'), init, { mode: 0o600, flag: 'wx' });
  const s: Target = { token, containerId: '', imageId, volume, port: 0, systemId: '', name: volume, phase: 'CREATING' };
  await writeFile(statePath, JSON.stringify(s), { mode: 0o600, flag: 'wx' });
  await docker(['volume','create','--label','outfoot.task=M02A','--label','outfoot.token=' + token,volume]);
  s.containerId = await docker(['run','-d','--name',volume,'--label','outfoot.task=M02A','--label','outfoot.token=' + token,
    '--network','bridge','-p','127.0.0.1::5432',
    '--mount','type=volume,src=' + volume + ',dst=/var/lib/postgresql/data',
    '--mount','type=bind,src=' + localDir + ',dst=/run/outfoot,readonly',
    '-e','POSTGRES_USER=outfoot_bootstrap','-e','POSTGRES_DB=outfoot_m02a',
    '-e','POSTGRES_PASSWORD_FILE=/run/outfoot/outfoot_bootstrap.secret',
    '--mount','type=bind,src=' + join(localDir,'bootstrap.sql') + ',dst=/docker-entrypoint-initdb.d/001.sql,readonly',
    imageId, '-c','log_statement=none','-c','log_min_error_statement=panic','-c','log_min_messages=panic',
    '-c','log_parameter_max_length=0','-c','log_parameter_max_length_on_error=0']);
  await writeFile(statePath, JSON.stringify(s, null, 2), { mode: 0o600 });
  const [d] = JSON.parse(await docker(['inspect', '--type', 'container', s.containerId]));
  s.port = Number(d.NetworkSettings.Ports['5432/tcp'][0].HostPort);
  validateContainer(s, d);
  for (let i = 0; i < 80; i++) {
    try {
      s.systemId = await docker(['exec',s.containerId,'psql','-XAt','-U','outfoot_bootstrap','-d','outfoot_m02a',
        '-c','select system_id from outfoot_control.target_identity']);
      const sql = await connectTarget(s); await sql.end();
      s.phase = 'READY';
      await writeFile(statePath, JSON.stringify(s, null, 2) + '\n', { mode: 0o600 });
      return s;
    } catch { await new Promise(resolve => setTimeout(resolve, 250)); }
  }
  throw new Error('TARGET_NOT_READY');
}
