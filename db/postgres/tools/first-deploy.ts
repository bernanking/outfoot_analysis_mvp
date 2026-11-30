import { randomUUID } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import type postgres from 'postgres';
import { hashPassword } from 'better-auth/crypto';
import { requiredMigrationsMatch } from '../../../packages/server-adapters/src/postgres/required-migrations.ts';
import { dbRoot, digest } from './mapping.ts';
import { migrationFiles, validateHistory, type Migration } from './migrate.ts';
import { connectBootstrap, loginNames, loginRoles, type BootstrapInput } from './first-deploy-input.ts';

const foundationHash = '421eaa87ff7b27eb1b5ab2ab09263617181afa714def82bca00c5dc6e9cd93d6';
const roleManifest = [
  { name: '0001_api_connection.sql', sha256: 'b69cafe24111c3fd42bfce8db62eb8ead04cad7e54076b8a6ca1044e934f5142' },
  { name: '0002_auth_connections.sql', sha256: '41745eafe9d806265dbd3d4743350eee8ee85c5b5ded3f3c221de0b22aba2ce0' },
  { name: '0003_auth_schemas.sql', sha256: 'da25eb8a6567fd49e302f0fcdd8ec7700a27ae512dfb01cff6ae8ef40fcf6044' },
  { name: '0004_archive_importer.sql', sha256: 'd30c64e9df4bceb9f479c9c34b60e011e5494ceb673349cd7a3e9b44489cc646' },
  { name: '0005_storage_verifier.sql', sha256: 'cfa25261fc7b1e689d1e93de10fd0b5f46070f767c7062062cbaa4973e545b6c' },
  { name: '0006_storage_schema.sql', sha256: '10316bb2562787946472703690ae082cbc2343cd84f257bd9c0d2ef38ad974b6' },
  { name: '0007_worker_connection.sql', sha256: 'bc9f772a76045bd50b15383796aefe4b55826ff508b1e8c4041882df76031b45' },
];
export async function loadBootstrapMigrations() {
  const dir = join(dbRoot, 'role-migrations');
  const names = (await readdir(dir)).sort();
  const roles = await Promise.all(names.map(async (name, i) => {
    const sql = await readFile(join(dir, name), 'utf8');
    const sha256 = digest(sql);
    if (name !== roleManifest[i]?.name || sha256 !== roleManifest[i].sha256) throw Error('BOOTSTRAP_SOURCE');
    return { name, sql, sha256 };
  }));
  const foundation = await readFile(join(dbRoot, 'first-deploy/0001_foundation.sql'), 'utf8');
  const business = await migrationFiles();
  if (roles.length !== roleManifest.length || digest(foundation) !== foundationHash || !requiredMigrationsMatch(business)) {
    throw Error('BOOTSTRAP_SOURCE');
  }
  return { foundation, roles, business };
}
type History = Awaited<ReturnType<typeof loadBootstrapMigrations>>;
type Tx = postgres.TransactionSql;
type Mode = 'plan' | 'apply';

function verifyLedger(expected: Migration[], actual: {name:string; sha256:string}[]) {
  if (actual.length !== expected.length) throw Error('BOOTSTRAP_DRIFT');
  try { validateHistory(expected, actual); } catch { throw Error('BOOTSTRAP_DRIFT'); }
}

async function inspect(tx: Tx, c: BootstrapInput, files: History, seedFingerprint: string) {
  const [target] = await tx`select session_user, current_database(), d.oid::text as oid,
    current_setting('server_version_num')::int / 10000 as major,
    (select system_identifier::text from pg_control_system()) as system_id,
    (select ssl from pg_stat_ssl where pid = pg_backend_pid()) as tls,
    pg_has_role(session_user, d.datdba, 'USAGE') as owns_database
    from pg_database d where datname=current_database()`;
  if (!target?.tls || target.major !== 17 || target.system_id !== c.systemId || target.oid !== String(c.databaseOid) ||
      target.current_database !== c.database || target.session_user !== c.username || !target.owns_database) throw Error('BOOTSTRAP_TARGET');

  const [control] = await tx`select to_regnamespace('outfoot_control') is not null as exists`;
  if (control.exists) {
    const [receipt] = await tx`select count(*)::int as count from pg_class c join pg_namespace n on c.relnamespace=n.oid
      where n.nspname='outfoot_control' and c.relname in ('first_deploy','target_identity','role_migrations')
      and c.relkind='r' and pg_get_userbyid(c.relowner)=session_user and c.relowner=n.nspowner`;
    if (receipt.count !== 3) throw Error('BOOTSTRAP_FOREIGN');
    const ids = await tx`select token::text, system_id from outfoot_control.target_identity`;
    if (ids.length !== 1 || ids[0].token !== c.identityToken || ids[0].system_id !== c.systemId) throw Error('BOOTSTRAP_TARGET');
    const completed = await tx`select r.foundation_sha256, r.seed_plan_sha256,
      exists(select 1 from public.app_users u join staff_auth."user" a on a.id=u.auth_user_id
        join staff_auth.account p on p."userId"=a.id and p."providerId"='credential'
        where u.organization_id=r.organization_id and u.id=r.administrator_id and a.id=r.auth_id) as linked,
      file_storage.configuration_matches(${c.storage.configurationId}, ${c.storage.finalBucket}) as storage_ok
      from outfoot_control.first_deploy r where singleton`;
    if (completed.length !== 1 || completed[0].foundation_sha256 !== foundationHash ||
        completed[0].seed_plan_sha256 !== seedFingerprint || !completed[0].linked || !completed[0].storage_ok) throw Error('BOOTSTRAP_DRIFT');
    verifyLedger(files.roles, await tx`select name,sha256 from outfoot_control.role_migrations order by name`);
    verifyLedger(files.business, await tx`select name,sha256 from outfoot_migrations.applied order by name`);
    return 'INITIALIZED';
  }

  const [inventory] = await tx`select
    exists(select from pg_namespace where nspname not in ('pg_catalog','pg_toast','information_schema','public')
      and nspname !~ '^pg_(toast_)?temp_[0-9]+$')
    or exists(select from pg_depend where refclassid='pg_namespace'::regclass and refobjid='public'::regnamespace)
    or exists(select from pg_roles where starts_with(rolname,'outfoot_') and rolname<>session_user)
    or exists(select from pg_default_acl)
    or exists(select from pg_database d cross join lateral aclexplode(d.datacl) a
      where d.datname=current_database() and (a.grantee not in (0,d.datdba) or (a.grantee=0 and a.privilege_type='CREATE')))
    or exists(select from pg_namespace n cross join lateral aclexplode(n.nspacl) a
      where n.nspname='public' and (a.grantee not in (0,n.nspowner) or (a.grantee=0 and a.privilege_type='CREATE')))
    or not exists(select from pg_namespace n where n.nspname='public' and n.nspowner='pg_database_owner'::regrole)
    or exists(select from pg_extension where extname <> 'plpgsql')
    or exists(select from pg_largeobject_metadata) or exists(select from pg_event_trigger)
    or exists(select from pg_publication) or exists(select from pg_subscription where subdbid=(select oid from pg_database where datname=current_database()))
    or exists(select from pg_foreign_server) or exists(select from pg_foreign_data_wrapper)
    as occupied`;
  if (inventory.occupied) throw Error('BOOTSTRAP_NOT_EMPTY');
  return 'EMPTY';
}

async function seed(tx: Tx, c: BootstrapInput, fingerprint: string) {
  const organization = randomUUID(), user = randomUUID(), auth = randomUUID();
  const a = c.admin;
  const encoded = await hashPassword(a.password);
  await tx`insert into file_storage.configurations(id,provider,final_bucket) values(${c.storage.configurationId},'S3',${c.storage.finalBucket})`;
  await tx`insert into public.organizations(id,name) values(${organization},${a.organizationName})`;
  await tx`insert into public.app_users(id,organization_id,auth_user_id,login_id,display_name,role,status,password_change_required)
    values(${user},${organization},${auth},${a.loginId},${a.displayName},'ADMIN','ACTIVE',true)`;
  await tx`insert into staff_auth."user"(id,name,email,"emailVerified",username)
    values(${auth},${a.displayName},${a.loginId + '@staff.outfoot.test'},true,${a.loginId})`;
  await tx`insert into staff_auth.account("accountId","providerId","userId",password,"updatedAt")
    values(${auth},'credential',${auth},${encoded},now())`;
  await tx`insert into outfoot_control.first_deploy(singleton,foundation_sha256,seed_plan_sha256,organization_id,administrator_id,auth_id)
    values(true,${foundationHash},${fingerprint},${organization},${user},${auth})`;
}

// Check the real LOGIN, its sole membership and the permission exercised by its service.
async function probeLogins(c: BootstrapInput) {
  for (const name of loginNames) {
    const sql = connectBootstrap(c, name);
    try {
      await sql.begin('read only', async tx => {
        const memberships = await tx`select g.rolname from pg_roles u join pg_auth_members m on m.member=u.oid
          join pg_roles g on g.oid=m.roleid
          where u.rolname=session_user and u.rolname=${name} and u.rolcanlogin
          and not(u.rolsuper or u.rolcreatedb or u.rolcreaterole or u.rolreplication or u.rolbypassrls or u.rolinherit)
          and (select count(*) from pg_auth_members where member=u.oid)=1
          and not(m.admin_option or m.inherit_option or g.rolcanlogin or g.rolsuper or g.rolcreaterole or g.rolcreatedb or g.rolbypassrls or g.rolreplication)
          and m.set_option and not exists(select from pg_auth_members where member=g.oid)`;
        if (memberships.length !== 1 || memberships[0].rolname !== loginRoles[name]) throw Error();
        const ids = await tx`select token::text,system_id from outfoot_control.target_identity`;
        if (ids.length !== 1 || ids[0].token !== c.identityToken || ids[0].system_id !== c.systemId) throw Error();
        await tx.unsafe('set local role ' + loginRoles[name]);
        switch (name) {
          case 'outfoot_api_connection': await tx`select id from public.patients limit 0`; break;
          case 'outfoot_auth_connection': await tx`select id from staff_auth."user" limit 0`; break;
          case 'outfoot_migrator': await tx`select name from outfoot_migrations.applied limit 0`; break;
          case 'outfoot_storage_connection': {
            const [r] = await tx`select file_storage.configuration_matches(${c.storage.configurationId},${c.storage.finalBucket}) as ok`;
            if (!r.ok) throw Error();
            break;
          }
          default: {
            const signature = name === 'outfoot_worker_connection' ? 'public.claim_footprint_job()' : 'staff_auth_audit.password_mismatch(uuid,timestamptz,uuid)';
            const [r] = await tx`select has_function_privilege(current_user,${signature},'EXECUTE') as ok`;
            if (!r.ok) throw Error();
          }
        }
      });
    } catch { throw Error('BOOTSTRAP_LOGIN_PROBE'); }
    finally { await sql.end({timeout: 2}); }
  }
}

export async function firstDeploy(mode: Mode, c: BootstrapInput, progress?: (stage: string) => void) {
  const files = await loadBootstrapMigrations();
  const fingerprint = digest(JSON.stringify([c.storage.configurationId, c.storage.finalBucket,
    c.admin.organizationName, c.admin.loginId, c.admin.displayName]));
  const sql = connectBootstrap(c);
  try {
    const status = await sql.begin(mode === 'plan' ? 'read only' : 'read write', async tx => {
      if (!(await tx`select pg_try_advisory_xact_lock(17002,1) as locked`)[0].locked) throw Error('BOOTSTRAP_BUSY');
      const before = await inspect(tx, c, files, fingerprint);
      if (mode === 'plan' || before === 'INITIALIZED') return before;
      // Keep secrets out of server statement, bind, duration and error logs even on failure.
      await tx.unsafe(`set local log_statement='none'; set local log_min_error_statement='panic'; set local log_min_messages='panic';
        set local log_parameter_max_length=0; set local log_parameter_max_length_on_error=0; set local log_duration=off;
        set local log_min_duration_statement=-1; set local log_min_duration_sample=-1; set local log_transaction_sample_rate=0;
        set local password_encryption='scram-sha-256';`);
      progress?.('FOUNDATION');
      await tx.unsafe(files.foundation);
      await tx`insert into outfoot_control.target_identity(token,system_id) values(${c.identityToken},${c.systemId})`;
      for (const f of files.roles) {
        await tx.unsafe(f.sql);
        await tx`insert into outfoot_control.role_migrations(name,sha256) values(${f.name},${f.sha256})`;
      }
      progress?.('BUSINESS_MIGRATIONS');
      await tx`set local role outfoot_owner`;
      for (const f of files.business) {
        await tx.unsafe(f.sql);
        await tx`insert into outfoot_migrations.applied(name,sha256) values(${f.name},${f.sha256})`;
      }
      await tx`reset role`;
      progress?.('STORAGE_AND_ADMIN');
      await seed(tx, c, fingerprint);
      for (const role of loginNames) {
        // Utility DDL has no bind arguments. Only the allowlisted role enters statement text.
        await tx`select set_config('outfoot.initial_password', ${c.passwords[role]}, true) is not null`;
        await tx.unsafe("do $$ begin execute format('alter role " + role + " login password %L', current_setting('outfoot.initial_password')); end $$");
      }
      await inspect(tx, c, files, fingerprint);
      return 'CREATED' as const;
    });
    if (mode === 'apply') {
      progress?.('LOGIN_PROBES');
      await probeLogins(c);
    }
    return { status, roleMigrations: files.roles.length, businessMigrations: files.business.length, verifiedLogins: mode === 'apply' ? loginNames.length : 0 };
  } finally { await sql.end({timeout: 2}); }
}
