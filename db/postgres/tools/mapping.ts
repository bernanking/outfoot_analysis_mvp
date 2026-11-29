import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

export const root = fileURLToPath(new URL('../../../', import.meta.url));
export const dbRoot = join(root, 'db/postgres');
export const digest = (value: string) => createHash('sha256').update(value).digest('hex');
type FileHash = { file: string; sha256: string };
export function verifyFiles(expected: FileHash[], actual: FileHash[]) {
  if (JSON.stringify(expected) !== JSON.stringify(actual)) throw new Error('MAPPING_MISMATCH');
}

// Purpose-built lexer for the checked-in SQL history, not a general SQL parser.
// Dollar bodies, escaped SQL strings, quoted identifiers and nested comments stay whole.
export function splitSql(input: string): string[] {
  const result: string[] = [];
  let start = 0, i = 0, depth = 0;
  let quote = '', dollar = '', line = false;
  while (i < input.length) {
    const c = input[i]!, next = input[i + 1];
    if (line) { if (c === '\n') line = false; i++; continue; }
    if (depth) {
      if (c === '/' && next === '*') { depth++; i += 2; }
      else if (c === '*' && next === '/') { depth--; i += 2; } else i++;
      continue;
    }
    if (dollar) {
      if (input.startsWith(dollar, i)) { i += dollar.length; dollar = ''; } else i++;
      continue;
    }
    if (quote) {
      if (c === quote) { if (next === quote) i += 2; else { quote = ''; i++; } }
      else if (c === '\\' && quote === "'") i += 2;
      else i++;
      continue;
    }
    if (c === '-' && next === '-') { line = true; i += 2; continue; }
    if (c === '/' && next === '*') { depth = 1; i += 2; continue; }
    if (c === "'" || c === '"') { quote = c; i++; continue; }
    const tag = c === '$' ? input.slice(i).match(/^\$(?:[a-zA-Z_][a-zA-Z_0-9]*)?\$/)?.[0] : null;
    if (tag) { dollar = tag; i += tag.length; continue; }
    if (c === ';') { result.push(input.slice(start, i + 1).trim()); start = i + 1; }
    i++;
  }
  if (depth || quote || dollar || stripComments(input.slice(start)).trim()) throw new Error('SQL_INCOMPLETE');
  return result;
}
export const stripComments = (sql: string) => sql.replace(/--[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '').trim();
type Translation = { disposition: 'KEEP' | 'REPLACE' | 'DEFER'; task: string; reason: string; sql: string | null };
export function translate(file: string, original: string): Translation {
  const code = stripComments(original);
  const defer = (task: string, reason: string): Translation => ({ disposition: 'DEFER', task, reason, sql: null });
  if (/t10a_scheduler|t13_ai_scheduler/.test(file) && !/^revoke all on sequence/.test(code)) return defer('M05', 'Edge scheduler/nonce/cron/net/Vault; no Worker implementation in M02A');
  if (/\bstorage\./.test(code)) return defer('M04', 'Storage bucket provisioning requires the new object-store implementation');
  if (/hook_password_verification_attempt|outfoot_auth_audit_owner|supabase_auth_admin|^\s*reset role|^\s*do \$migration\$/.test(code)) {
    // Keep the table deny-all ACL, without inventing an Auth runtime.
    if (!/^revoke all on public\.auth_password_failures/.test(code)) return defer('M03', 'Auth collector/owner/ACL/projection requires selected Auth implementation');
  }
  if (/^(?:create|create or replace) function public\.admin_audit_rows/.test(code) ||
      /^revoke .*function public\.admin_audit_rows/.test(code)) return defer('M03', 'Combined business/Auth audit projection cannot report partial coverage as complete');
  if (/^do \$\$/.test(code) && /create role outfoot_(api|worker)/.test(code)) {
    return { disposition: 'REPLACE', task: 'M02A', reason: 'Roles are created once by the guarded bootstrap, separate from object owner', sql: null };
  }
  if (/^grant outfoot_(api|worker) to postgres;/.test(code)) {
    return { disposition: 'REPLACE', task: 'M02A', reason: 'No runtime membership in bootstrap or migration owner; test logins are temporary', sql: null };
  }
  let sql = original;
  if (/^(?:create|create or replace) function public\.admin_records/.test(code)) {
    const start = sql.indexOf(" elsif operation='audit' then");
    const end = sql.indexOf(" elsif operation not in ('history','delete') then");
    if (start < 0 || end < start) throw new Error('ADMIN_BRANCH_MAPPING_MISMATCH');
    sql = sql.slice(0, start) + "\n elsif operation in ('audit','logins') then\n  raise exception 'AUTH_NOT_CONNECTED' using errcode='0A000';\n" + sql.slice(end);
  }
  if (/^revoke\b/i.test(code)) {
    sql = sql.replace(/\bfrom\s+([a-z_,\s]+);$/i, (_all, list: string) => {
      const roles = list.split(',').map(s => s.trim()).filter(s => !['anon','authenticated','service_role','supabase_auth_admin'].includes(s));
      if (!roles.includes('public')) roles.unshift('public');
      return 'from ' + roles.join(', ') + ';';
    });
  }
  const changed = sql !== original;
  return { disposition: changed ? 'REPLACE' : 'KEEP', task: 'M02A',
    reason: changed ? (/admin_records/.test(code) ? 'Only Auth audit/logins raise 0A000; business delete/history body preserved' : 'Remove unavailable Supabase grantees; PUBLIC remains denied')
      : 'Preserve standard PostgreSQL business SQL, including inline constraints and existing lock order', sql };
}
// Object references include inline constraints/indexes/triggers/policies, not only top-level CREATE.
export function references(sql: string) {
  return [...new Set([
    ...(stripComments(sql).match(/\b(?:public|auth|storage|vault|net|cron|extensions|outfoot_private)\.[a-z_][a-z_0-9]*/g) ?? []),
    ...[...stripComments(sql).matchAll(/\b(?:constraint|index|trigger|policy|role|extension)\s+(?:if not exists\s+)?([a-z_][a-z_0-9]*)/gi)].map(m => m[0]),
  ])].sort();
}
export async function buildMapping() {
  const companions = new Map([
    ['20261127000000_questionnaire_revisions.sql', '0018_questionnaire_revisions.sql'],
    ['20261127230000_practitioner_consultation_deletion.sql', '0019_practitioner_consultation_deletion.sql'],
    ['20261129235100_questionnaire_photo_revisions.sql', '0020_questionnaire_photo_revisions.sql'],
  ]);
  const files = (await readdir(join(root, 'supabase/migrations'))).filter(f => f.endsWith('.sql') && !companions.has(f)).sort();
  for (const [legacy, node] of companions) {
    const [legacySql, nodeSql] = await Promise.all([
      readFile(join(root, 'supabase/migrations', legacy), 'utf8'),
      readFile(join(dbRoot, 'migrations', node), 'utf8'),
    ]);
    if (legacySql !== nodeSql) throw new Error(`COMPANION_MIGRATION_MISMATCH: ${node}`);
  }
  const sources = [];
  let baseline = '-- M02A derived baseline. Originals are NOT executed by this migration runner.\n' +
    '-- See legacy-map.json for every source file, statement checksum, object and disposition.\n';
  for (const file of files) {
    const original = await readFile(join(root, 'supabase/migrations', file), 'utf8');
    const statements = splitSql(original).map((sql, index) => {
      const translated = translate(file, sql);
      if (translated.sql) baseline += '\n-- source: ' + file + ' statement ' + (index + 1) + '\n' + translated.sql + '\n';
      return { index: index + 1, sha256: digest(sql), objects: references(sql),
        disposition: translated.disposition, task: translated.task, reason: translated.reason,
        target: translated.sql ? '0001_business_baseline.sql' : null,
        targetSha256: translated.sql ? digest(translated.sql) : null };
    });
    sources.push({ file, sha256: digest(original), statements });
  }
  return { sources, baseline };
}
export async function checkMapping() {
  const built = await buildMapping();
  const frozen = JSON.parse(await readFile(join(dbRoot, 'legacy-map.json'), 'utf8')) as { sources: typeof built.sources };
  verifyFiles(frozen.sources.map(({ file, sha256 }) => ({ file, sha256 })), built.sources.map(({ file, sha256 }) => ({ file, sha256 })));
  if (JSON.stringify(frozen.sources) !== JSON.stringify(built.sources) ||
      await readFile(join(dbRoot, 'migrations/0001_business_baseline.sql'), 'utf8') !== built.baseline) throw new Error('STATEMENT_MAPPING_MISMATCH');
  return { sourceFiles: built.sources.length, statements: built.sources.reduce((n, s) => n + s.statements.length, 0) };
}
