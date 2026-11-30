import assert from 'node:assert/strict';
import test from 'node:test';
import { randomBytes, randomUUID } from 'node:crypto';
import { parseBootstrapInput, loginRoles } from './first-deploy-input.ts';
import { loadBootstrapMigrations } from './first-deploy.ts';

function input() {
  return {
    host: 'pg.example.internal', port: 5432, database: 'outfoot_m02a', systemId: '356', databaseOid: 16400,
    identityToken: randomUUID(), ca: '-----BEGIN CERTIFICATE-----\ntest\n-----END CERTIFICATE-----',
    username: 'postgres', password: 'synthetic-bootstrap-password',
    passwords: Object.fromEntries(Object.keys(loginRoles).map(role => [role, randomBytes(32).toString('hex')])),
    storage: { configurationId: 'primary-s3', finalBucket: 'outfoot-final' },
    admin: { loginId: 'first.admin', password: 'a-synthetic-temp-password', displayName: '관리자', organizationName: '테스트 기관' },
  };
}

test('requires an independent target identity, TLS and distinct credentials', () => {
  const valid = input();
  assert.deepEqual(parseBootstrapInput(valid), valid);
  for (const change of [{host: 'db.example,other'}, {database: 'postgres'}, {ca: ''}, {systemId: ''},
    {identityToken: 'unknown'}, {tls: false}, {passwords: {}}, {admin: {...valid.admin, loginId: 'bad id'}},
    {passwords: {...valid.passwords, outfoot_migrator: valid.passwords.outfoot_api_connection}},
    {storage: {...valid.storage, finalBucket: 'bad/bucket'}}]) {
    assert.throws(() => parseBootstrapInput({...valid, ...change}), /BOOTSTRAP_INPUT/);
  }
});

test('uses the pinned role and business SQL history', async () => {
  const migrations = await loadBootstrapMigrations();
  assert.equal(migrations.roles.length, 7);
  assert.equal(migrations.business.length, 20);
  assert.equal(migrations.business.at(-1)?.name, '0020_questionnaire_photo_revisions.sql');
});
