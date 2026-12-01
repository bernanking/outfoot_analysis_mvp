// Explicit opt-in integration test. Owns only a fresh, loopback-published PG17 container.
import assert from 'node:assert/strict';
import test from 'node:test';
import { randomBytes, randomUUID } from 'node:crypto';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { hashPassword, verifyPassword } from 'better-auth/crypto';
import { root } from './mapping.ts';
import { createApiDatabase, type DatabaseConfig } from '../../../packages/server-adapters/src/postgres/pool.ts';
import { requiredMigrations } from '../../../packages/server-adapters/src/postgres/required-migrations.ts';
import { connectBootstrap, loginNames, parseBootstrapInput, type BootstrapInput } from './first-deploy-input.ts';

const exec = promisify(execFile);
const docker = async (...args: string[]) => (await exec('docker', args)).stdout.trim();
const secret = () => randomBytes(32).toString('hex');

async function cli(mode: 'apply'|'plan', config: BootstrapInput, killAt?: string) {
  const p = spawn(process.execPath, [join(root, 'db/postgres/tools/first-deploy-cli.ts'), mode], {stdio: ['pipe','pipe','pipe']});
  let output = '', error = '';
  p.stdout.setEncoding('utf8').on('data', chunk => {
    output += chunk;
    if (killAt && output.includes(JSON.stringify({stage: killAt}))) p.kill('SIGKILL');
  });
  p.stderr.setEncoding('utf8').on('data', chunk => { error += chunk; });
  const exit = new Promise<{code:number|null; signal:NodeJS.Signals|null}>((resolve, reject) => {
    p.once('error', reject);
    p.once('exit', (code, signal) => resolve({code, signal}));
  });
  p.stdin.end(JSON.stringify(config));
  const result = await exit;
  for (const value of [config.admin.password, config.password, ...Object.values(config.passwords)]) {
    assert.ok(!(output + error).includes(value), 'credential in CLI output');
  }
  return {...result, output: output.trim(), error: error.trim()};
}

test('first deployment to a fresh TLS PostgreSQL 17, crash rollback and retry', {timeout: 120000}, async t => {
  const dir = await mkdtemp(join(tmpdir(), 'outfoot-first-pg-'));
  const name = 'outfoot-first-pg-' + randomUUID().slice(0, 12);
  let container: string | undefined;
  try {
    const password = secret();
    await writeFile(join(dir, 'db-password'), password, {mode: 0o600});
    // A self-signed TLS leaf is the only trusted certificate for this disposable target.
    await writeFile(join(dir,'cert.cnf'), [
      '[req]','distinguished_name=dn','prompt=no','x509_extensions=v3','[dn]','CN=localhost',
      '[v3]','subjectAltName=DNS:localhost','basicConstraints=CA:TRUE','extendedKeyUsage=serverAuth',
    ].join('\n'));
    await exec('openssl', ['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-config',join(dir,'cert.cnf'),
      '-keyout',join(dir,'tls.key'),'-out',join(dir,'tls.crt')]);
    container = await docker('run','-d','--rm','--name',name,'--publish','127.0.0.1::5432',
      '--tmpfs','/var/lib/postgresql/data','--mount','type=bind,src='+dir+',dst=/run/fixture,readonly',
      '-e','POSTGRES_DB=outfoot_m02a','-e','POSTGRES_PASSWORD_FILE=/tmp/db-password',
      '--entrypoint','sh','postgres:17.11-bookworm','-ec',
      'cp /run/fixture/db-password /run/fixture/tls.key /tmp/ && chown postgres /tmp/db-password /tmp/tls.key && chmod 600 /tmp/db-password /tmp/tls.key && cp /run/fixture/tls.crt /tmp/tls.crt && exec docker-entrypoint.sh postgres -c ssl=on -c ssl_cert_file=/tmp/tls.crt -c ssl_key_file=/tmp/tls.key');
    const port = Number((await docker('port',container,'5432/tcp')).split(':').at(-1));
    const ca = await readFile(join(dir,'tls.crt'),'utf8');
    const psql = (query: string) => docker('exec',container!, 'psql','-U','postgres','-d','outfoot_m02a','-XAtqc',query);
    let ids = '';
    for (let i=0; i<100 && !ids; i++) {
      // TCP availability excludes the temporary Unix-socket-only initdb server.
      try {
        await docker('exec',container,'pg_isready','-h','127.0.0.1','-U','postgres');
        ids = await psql("select system_identifier::text||'/'||oid::text from pg_control_system(),pg_database where datname=current_database()");
      } catch { await sleep(120); }
    }
    assert.ok(ids, 'fresh PG17 did not become ready');
    const [systemId, oid] = ids.split('/');
    const c = parseBootstrapInput({host:'localhost', port, database:'outfoot_m02a', databaseOid:Number(oid), systemId, ca,
      identityToken:randomUUID(), username:'postgres', password,
      passwords:Object.fromEntries(loginNames.map(role => [role,secret()])),
      storage:{configurationId:'primary-s3',finalBucket:'synthetic-final'},
      admin:{loginId:'synthetic.admin',password:secret(),displayName:'합성 관리자',organizationName:'합성 기관'}});
    const sql = connectBootstrap(c);
    const plan = () => cli('plan', c);
    try {
      await t.test('plan is read-only, rejects wrong TLS host and different cluster/database', async () => {
        assert.match((await plan()).output, /"status":"EMPTY"/);
        assert.equal((await cli('apply',{...c,host:'127.0.0.1'})).code, 1);
        assert.equal((await cli('apply',{...c,systemId:'1'})).error,'BOOTSTRAP_TARGET');
        assert.equal((await cli('apply',{...c,databaseOid:1})).error,'BOOTSTRAP_TARGET');
        await sql`create function public.unrelated() returns int language sql as 'select 1'`;
        assert.equal((await cli('apply',c)).error,'BOOTSTRAP_NOT_EMPTY');
        await sql`drop function public.unrelated()`;
        await sql`create role unrelated_grantee nologin`;
        await sql`grant create on schema public to unrelated_grantee`;
        assert.equal((await cli('apply',c)).error,'BOOTSTRAP_NOT_EMPTY');
        await sql`revoke create on schema public from unrelated_grantee`;
        await sql`drop role unrelated_grantee`;
        await sql.begin(async tx => {
          await tx`select pg_advisory_xact_lock(17002,1)`;
          assert.equal((await cli('apply',c)).error, 'BOOTSTRAP_BUSY');
        });
      });
      await t.test('abrupt client death after role DDL and again after all business migrations rolls everything back', async () => {
        for (const stage of ['BUSINESS_MIGRATIONS','STORAGE_AND_ADMIN']) {
          const stopped = await cli('apply',c,stage);
          assert.equal(stopped.signal, 'SIGKILL', stopped.error);
          let result = await plan();
          for (let i=0; result.error==='BOOTSTRAP_BUSY' && i<40; i++) { await sleep(50); result = await plan(); }
          assert.match(result.output, /"status":"EMPTY"/, result.error);
          assert.equal(await psql("select count(*) from pg_roles where starts_with(rolname,'outfoot_')"), '0');
        }
      });
      await t.test('normal CLI provisions both ledgers, storage, temporary administrator and six restricted logins', async () => {
        const r = await cli('apply',c);
        assert.equal(r.code, 0, r.error + ' ' + r.output);
        assert.match(r.output, /"status":"CREATED","roleMigrations":7,"businessMigrations":21,"verifiedLogins":6/);
        const [a] = await sql`select u.role,u.password_change_required,p.password from public.app_users u
          join staff_auth.account p on p."userId"=u.auth_user_id and p."providerId"='credential'`;
        assert.equal(a.role,'ADMIN');
        assert.equal(a.password_change_required,true);
        assert.ok(await verifyPassword({password:c.admin.password,hash:a.password}));
        assert.equal(await psql("select count(*) from file_storage.configurations where id='primary-s3' and final_bucket='synthetic-final'"),'1');
      });
      await t.test('care analysis uses restricted roles and preserves each generated result', async () => {
        const [table] = await sql`select to_regclass('public.care_analysis_runs') is not null as present`;
        assert.equal(table.present, true, 'care analysis migration must create the table');
        const { checkCareAnalysisStore } = await import('./care-analysis-scenario.ts');
        const api = connectBootstrap(c, 'outfoot_api_connection');
        try { await checkCareAnalysisStore(sql, api); }
        finally { await api.end({timeout: 2}); }
      });
      await t.test('public questionnaire prefills the latest earlier submission for this customer and preserves its source', async () => {
        const { checkQuestionnairePrefill } = await import('./questionnaire-prefill-scenario.ts');
        const api = connectBootstrap(c, 'outfoot_api_connection');
        try { await checkQuestionnairePrefill(sql, api); }
        finally { await api.end({timeout: 2}); }
      });
      await t.test('readiness probes the care analysis table only for migrated configurations', async () => {
        const config: DatabaseConfig = {host:c.host,port:c.port,database:c.database,username:'outfoot_api_connection',
          password:c.passwords.outfoot_api_connection,tls:'verify-full',ca:c.ca,identityToken:c.identityToken,
          systemId:c.systemId,expectedMigrations:[...requiredMigrations]};
        const current = createApiDatabase(config);
        const legacy = createApiDatabase({...config, expectedMigrations:config.expectedMigrations.slice(0,-1)});
        try {
          assert.equal((await current.probe()).state,'CONNECTED');
          await sql`revoke select(result) on public.care_analysis_runs from outfoot_api`;
          assert.equal((await current.probe()).state,'PERMISSION_DENIED');
          assert.equal((await legacy.probe()).state,'CONNECTED');
        } finally {
          await sql`grant select(result) on public.care_analysis_runs to outfoot_api`;
          await Promise.all([current.close(),legacy.close()]);
        }
      });
      await t.test('a lost success response or retry preserves changed credentials, customer data and migration timestamps', async () => {
        await sql`update staff_auth.account set password=${await hashPassword('a-new-synthetic-password')}`;
        await sql`update public.app_users set password_change_required=false`;
        const [org] = await sql`insert into public.organizations(name) values('합성 두 번째 기관') returning id`;
        await sql`insert into public.patients(organization_id,name) values(${org.id},'재실행 검증 고객')`;
        const inventory = () => psql(`select md5(row_to_json(s)::text) from (select
          (select jsonb_agg(t order by name) from outfoot_migrations.applied t) as b,
          (select jsonb_agg(t order by name) from outfoot_control.role_migrations t) as r,
          (select jsonb_agg(t order by rolname) from pg_authid t where starts_with(rolname,'outfoot_')) as roles,
          (select jsonb_agg(t order by id) from public.organizations t) as orgs,
          (select jsonb_agg(t order by id) from public.patients t) as customers,
          (select jsonb_agg(t order by id) from public.app_users t) as users,
          (select jsonb_agg(t order by id) from staff_auth.account t) as auth,
          (select jsonb_agg(t order by id) from file_storage.configurations t) as storage) s`);
        const before = await inventory();
        assert.equal((await cli('apply',c,'LOGIN_PROBES')).signal,'SIGKILL');
        assert.match((await cli('apply',c)).output, /"status":"INITIALIZED"/);
        assert.equal((await cli('apply',{...c,identityToken:randomUUID()})).error,'BOOTSTRAP_TARGET');
        assert.equal((await cli('apply',{...c,storage:{...c.storage, finalBucket:'another-bucket'}})).error,'BOOTSTRAP_DRIFT');
        assert.equal((await cli('apply',{...c,passwords:{...c.passwords,outfoot_worker_connection:secret()}})).error,'BOOTSTRAP_LOGIN_PROBE');
        assert.equal(await inventory(), before);
        await sql`delete from outfoot_control.role_migrations where name='0007_worker_connection.sql'`;
        assert.equal((await cli('apply',c)).error,'BOOTSTRAP_DRIFT');
        assert.equal(await psql('select count(*) from outfoot_control.role_migrations'),'6');
      });
    } finally { await sql.end({timeout:2}); }
  } finally {
    if (container) await docker('stop','-t','1',container);
    await rm(dir, {recursive:true, force:true});
  }
});
