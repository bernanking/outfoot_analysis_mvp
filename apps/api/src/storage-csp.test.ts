import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import postgres from 'postgres';
import { createRegistryStorage, type NodeStorageConfig } from '../../../packages/server-adapters/src/storage/registry.ts';
import { createS3MediaStorage } from '../../../packages/server-adapters/src/storage/s3.ts';
import * as s3Module from '../../../packages/server-adapters/src/storage/s3.ts';
import type { DatabaseConfig } from '../../../packages/server-adapters/src/postgres/pool.ts';
import { createStaticHandler } from './static.ts';

const db: DatabaseConfig = {
 host: '127.0.0.1', port: 1, database: 'synthetic', username: 'outfoot_api_connection', password: 'synthetic-only',
 tls: 'local-only', identityToken: '00000000-0000-4000-8000-000000000000', systemId: '1', expectedMigrations: [],
};
const config: NodeStorageConfig = {
 configurationId: 'synthetic', endpoint: 'https://storage.example.invalid', region: 'us-east-1',
 credentials: { accessKeyId: 'synthetic-access', secretAccessKey: 'synthetic-secret' },
 quarantineBucket: 'test-quarantine', finalBucket: 'test-final', forcePathStyle: false, allowLoopbackHttp: false,
 verifierPassword: 'synthetic-only', identityToken: db.identityToken, systemId: db.systemId,
};
const objectPath = Array(4).fill('11111111-1111-4111-8111-111111111111').join('/');
const cases = [
 { name: 'virtual hosted final bucket', patch: {}, origin: 'https://test-final.storage.example.invalid', path: '/'+objectPath },
 { name: 'virtual hosted public endpoint with port', patch: { endpoint: 'https://s3.internal:8333', publicEndpoint: 'https://cdn.example.invalid:9443' }, origin: 'https://test-final.cdn.example.invalid:9443', path: '/'+objectPath },
 { name: 'explicit path style', patch: { forcePathStyle: true }, origin: 'https://storage.example.invalid', path: '/test-final/'+objectPath },
 { name: 'separate local TLS public endpoint', patch: { endpoint: 'https://s3.internal:8333', publicEndpoint: 'https://127.0.0.1:62552', forcePathStyle: true }, origin: 'https://127.0.0.1:62552', path: '/test-final/'+objectPath },
 { name: 'SDK IP fallback without forcing path style', patch: { endpoint: 'https://127.0.0.1:62552' }, origin: 'https://127.0.0.1:62552', path: '/test-final/'+objectPath },
 { name: 'explicit local loopback HTTP', patch: { endpoint: 'http://127.0.0.1:32123', allowLoopbackHttp: true }, origin: 'http://127.0.0.1:32123', path: '/test-final/'+objectPath },
];
let directory: string;
beforeEach(async () => {
 directory = await mkdtemp(join(tmpdir(), 'outfoot-storage-csp-'));
 await writeFile(join(directory, 'index.html'), '<html><body>Synthetic build</body></html>');
 await writeFile(join(directory, 'outfoot-build.json'), JSON.stringify({ platform: 'node', version: 1 }));
});
afterEach(async () => { vi.restoreAllMocks(); await rm(directory, { recursive: true, force: true }); });

// These clients are lazy. No SQL/probe/transfer is called; signing does not send S3 requests.
it.each(cases)('CSP permits the signed download and only its exact origin: $name', async ({ patch, origin, path }) => {
 const options = { ...config, ...patch };
 const sql = postgres({ host: db.host, port: db.port, database: db.database, username: db.username, password: db.password });
 const signer = createS3MediaStorage(options);
 let registry: Awaited<ReturnType<typeof createRegistryStorage>> | undefined;
 try {
  registry = await createRegistryStorage(options, db, sql, 'https://app.example.invalid');
  const handler = await createStaticHandler(directory, async () => new Response(null, { status: 404 }), [registry.connectOrigin]);
  const response = await handler(new Request('https://app.example.invalid/login'));
  const csp = response.headers.get('content-security-policy')!;
  const connect = csp.split(';').map(v => v.trim()).find(v => v.startsWith('connect-src '));
  expect(response.status).toBe(200);
  expect(connect).toBe("connect-src 'self' " + origin);
  const read = new URL((await signer.createReadUrl({ provider: 'S3', bucket: config.finalBucket, objectPath }, 60)).url);
  expect(read.origin).toBe(origin);
  expect(read.pathname).toBe(path);
  expect(read.searchParams.get('X-Amz-Signature')).toMatch(/^[a-f0-9]{64}$/);
  expect(read.searchParams.get('X-Amz-Expires')).toBe('60');
  expect(read.searchParams.get('response-cache-control')).toBe('private, no-store');
  expect(csp).not.toMatch(/synthetic-access|synthetic-secret|X-Amz-|\?/);
  const upload = new URL((await signer.createUploadUrl({ provider: 'S3', bucket: config.quarantineBucket, objectPath: objectPath.split('/').slice(0,3).join('/') })).url);
  if (upload.origin !== read.origin) expect(connect!.split(' ')).not.toContain(upload.origin);
 } finally {
  signer.close();
  await registry?.close();
  await sql.end();
 }
});

it.each([
 { publicEndpoint: 'http://remote.example.invalid' },
 { publicEndpoint: 'http://127.0.0.1:32123' },
 { publicEndpoint: 'https://user:private@storage.example.invalid' },
 { publicEndpoint: 'https://storage.example.invalid/path' },
 { publicEndpoint: 'https://storage.example.invalid/?token=private' },
 { publicEndpoint: 'https://storage.example.invalid/#private' },
 { endpoint: 'http://remote.example.invalid', allowLoopbackHttp: true },
])('does not admit an unsafe endpoint into the generated CSP: %j', async patch => {
 const sql = postgres({ host: db.host, port: db.port, database: db.database, username: db.username, password: db.password });
 try {
  await expect((async () => createRegistryStorage({ ...config, ...patch }, db, sql, 'https://app.example.invalid'))()).rejects.toThrow(/^media:storage_unavailable$/);
 } finally { await sql.end(); }
});

// Fault injection is limited to the signing failure. Close still acts on real SDK clients.
it('closes the created adapter and hides a failed origin resolution cause', async () => {
 const adapter = createS3MediaStorage(config);
 const sql = postgres({ host: db.host, port: db.port, database: db.database, username: db.username, password: db.password });
 vi.spyOn(s3Module, 'createS3MediaStorage').mockReturnValueOnce({
  ...adapter, createReadUrl: async () => { throw Error('synthetic-private-signing-cause'); },
 });
 try {
  await expect(createRegistryStorage(config, db, sql, 'https://app.example.invalid')).rejects.toThrow(/^media:storage_unavailable$/);
  await expect(adapter.createReadUrl({ provider: 'S3', bucket: config.finalBucket, objectPath }, 60).then(() => 'unexpected signed grant')).rejects.toThrow(/^media:storage_unavailable$/);
 } finally { adapter.close(); await sql.end(); }
});
