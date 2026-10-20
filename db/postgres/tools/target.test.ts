import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateContainer, validateIdentity, safeFailure } from './target.ts';

const state = { token: '12345678-1234-4234-8234-123456789abc', containerId: 'a'.repeat(64),
  imageId: 'sha256:' + 'b'.repeat(64), volume: 'outfoot-m02a-12345678', port: 55440, systemId: '1234567890' };
const inspected = { Id: state.containerId, Image: state.imageId,
  Config: { Labels: { 'outfoot.task': 'M02A', 'outfoot.token': state.token } },
  HostConfig: { NetworkMode: 'bridge' },
  NetworkSettings: { Ports: { '5432/tcp': [{ HostIp: '127.0.0.1', HostPort: '55440' }] } },
  Mounts: [{ Type: 'volume', Name: state.volume, Destination: '/var/lib/postgresql/data' }] };
test('target guard requires exact container, label, image, volume and loopback port', () => {
  assert.doesNotThrow(() => validateContainer(state, inspected));
  for (const change of [
    { Id: 'c'.repeat(64) }, { Image: 'different' }, { Config: { Labels: {} } }, { Mounts: [] },
    { HostConfig: { NetworkMode: 'host' } }, { NetworkSettings: { Ports: { '5432/tcp': [{ HostIp: '0.0.0.0', HostPort: '55440' }] } } },
  ]) assert.throws(() => validateContainer(state, { ...inspected, ...change }), /TARGET_MISMATCH/);
});
test('database identity requires bootstrap nonce, PostgreSQL major and cluster identity', () => {
  const row = { token: state.token, system_id: state.systemId, database: 'outfoot_m02a', version: 170011 };
  assert.doesNotThrow(() => validateIdentity(state, row));
  for (const change of [{ token: 'wrong' }, { system_id: 'other' }, { database: 'postgres' }, { version: 160000 }]) {
    assert.throws(() => validateIdentity(state, { ...row, ...change }), /TARGET_MISMATCH/);
  }
});
test('failure reporting never copies provider messages, credentials or SQL parameters', () => {
  const report = safeFailure({ message: 'postgres://user:private@localhost', code: '23514', query: 'secret', parameters: ['private'] });
  assert.equal(report, 'POSTGRES_CHECK_FAILED (23514)');
  assert.equal(safeFailure(new Error('password=value')), 'POSTGRES_CHECK_FAILED');
});
