import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splitSql, translate, verifyFiles } from './mapping.ts';

test('SQL splitter preserves quoted bodies and comments, rejects truncated input', () => {
  assert.equal(splitSql("-- x;\ncreate function x() returns void as $body$ begin perform ';'; end $body$ language plpgsql; select 'a'';b';").length, 2);
  assert.equal(splitSql('select 1 /* nested /* ; */ ; */;').length, 1);
  for (const sql of ["select 'x", 'select $$x;', 'select 1 /* x', 'select 1']) assert.throws(() => splitSql(sql));
});
test('platform dependencies are deferred, never replaced by fake schemas', () => {
  assert.equal(translate('20261013120000_t09_media.sql', 'do $$ begin perform 1 from storage.buckets; end $$;').disposition, 'DEFER');
  assert.equal(translate('20261014121000_t10a_scheduler.sql', 'create extension if not exists pg_cron;').task, 'M05');
  assert.equal(translate('x.sql', 'revoke all on public.patients from anon, authenticated, service_role;').sql, 'revoke all on public.patients from public;');
});
test('auth-dependent admin operations fail explicitly; deletion body stays intact', () => {
  const input = "create function public.admin_records() returns jsonb as $$ begin if operation='records' then return '{}'::jsonb; elsif operation='audit' then select 1; elsif operation='logins' then select 2; elsif operation not in ('history','delete') then raise exception 'x'; end if; perform pg_advisory_xact_lock(16); end $$ language plpgsql;";
  const output = translate('x.sql', input).sql!;
  assert.match(output, /AUTH_NOT_CONNECTED/);
  assert.doesNotMatch(output, /select [12]/);
  assert.match(output, /pg_advisory_xact_lock\(16\)/);
});
test('original migration coverage is exact, ordered, with checksums', () => {
  const expected = [{ file: '1.sql', sha256: 'a' }, { file: '2.sql', sha256: 'b' }];
  assert.doesNotThrow(() => verifyFiles(expected, expected));
  for (const bad of [expected.slice(1), [...expected].reverse(), [...expected, { file: '3.sql', sha256: 'c' }], [{ file: '1.sql', sha256: 'changed' }, expected[1]!]]) {
    assert.throws(() => verifyFiles(expected, bad), /MAPPING_MISMATCH/);
  }
});
