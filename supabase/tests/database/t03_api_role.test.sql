-- T03 1단계 검사(pgTAP): 서버 전용 DB 역할 outfoot_api와 직원 인증 조회 권한, 로그인 아이디 형식.
-- 실행: npm run db:test (로컬 Supabase 필요). 모든 변경은 트랜잭션 안에서 하고 마지막에 되돌립니다. 합성 값만 씁니다.
begin;
create extension if not exists pgtap with schema extensions;
select plan(31);

-- 역할 속성: 로그인 불가, 특권 없음
select has_role('outfoot_api', '서버 전용 역할 outfoot_api 있음');
select ok(not (select rolcanlogin from pg_roles where rolname = 'outfoot_api'), 'outfoot_api 직접 로그인 불가');
select ok(not (select rolsuper or rolcreatedb or rolcreaterole or rolreplication or rolbypassrls from pg_roles where rolname = 'outfoot_api'),
  'outfoot_api 특권 속성 없음(superuser·createdb·createrole·replication·bypassrls)');

-- 역할 전환 경로: 연결 계정(postgres)만 전환 가능, Data API·PostgREST 역할은 구성원이 아님(위조 JWT의 role 클레임으로도 전환 불가)
select ok(pg_has_role('postgres', 'outfoot_api', 'SET'), 'postgres는 outfoot_api로 전환 가능');
select is((select count(*)::int from (values ('anon'), ('authenticated'), ('service_role'), ('authenticator')) as r(rolname)
    where pg_has_role(r.rolname, 'outfoot_api', 'MEMBER')),
  0, 'anon·authenticated·service_role·authenticator는 outfoot_api 구성원 아님');
-- 생성자에게 자동으로 붙는 관리 권한 행(PostgreSQL 16+)과 명시적 GRANT 행이 따로 있을 수 있어 구성원 역할 이름으로 셉니다.
select is((select array_agg(distinct r.rolname::text) from pg_auth_members m join pg_roles r on r.oid = m.member where m.roleid = 'outfoot_api'::regrole),
  array['postgres'], 'outfoot_api 구성원은 postgres뿐');
select is((select count(*)::int from pg_auth_members m where m.member = 'outfoot_api'::regrole),
  0, 'outfoot_api는 다른 역할의 권한을 받지 않음');

-- 실효 권한: 조회 대상 열만, 변경 권한 없음
create temporary table t03_api_probe on commit drop as
  select c.oid as relid, c.relname
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm', 'f');
select is((select count(*)::int from t03_api_probe
    where has_table_privilege('outfoot_api', relid, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN')),
  0, 'outfoot_api 테이블 단위 권한 없음(열 단위 조회만)');
select is((select count(*)::int from t03_api_probe
    where has_any_column_privilege('outfoot_api', relid, 'INSERT, UPDATE, REFERENCES')),
  0, 'outfoot_api 열 추가·수정·참조 권한 없음');
select is((select array_agg(relname::text order by relname) from t03_api_probe where has_any_column_privilege('outfoot_api', relid, 'SELECT')),
  array['app_users', 'organizations'], '조회 가능한 테이블은 app_users·organizations뿐');
select is(
  (select array_agg(a.attname::text order by a.attname) from pg_attribute a
   where a.attrelid = 'public.app_users'::regclass and a.attnum > 0 and not a.attisdropped
     and has_column_privilege('outfoot_api', 'public.app_users'::regclass, a.attnum, 'SELECT')),
  array['auth_user_id', 'display_name', 'id', 'login_id', 'organization_id', 'password_change_required', 'role', 'status'],
  'app_users 조회 열은 인증에 필요한 8개뿐');
select is(
  (select array_agg(a.attname::text order by a.attname) from pg_attribute a
   where a.attrelid = 'public.organizations'::regclass and a.attnum > 0 and not a.attisdropped
     and has_column_privilege('outfoot_api', 'public.organizations'::regclass, a.attnum, 'SELECT')),
  array['id', 'name', 'status'], 'organizations 조회 열은 id·name·status뿐');
select is((select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and has_function_privilege('outfoot_api', p.oid, 'execute')),
  0, 'outfoot_api는 public 함수 실행 불가');

-- 정책: outfoot_api 대상 조회 정책 두 개만
select is((select count(*)::int from pg_policies where schemaname = 'public'), 2, 'public 정책 2개');
select is((select count(*)::int from pg_policies where schemaname = 'public' and roles = array['outfoot_api']::name[] and cmd = 'SELECT'
    and tablename in ('app_users', 'organizations')),
  2, '정책은 outfoot_api의 app_users·organizations 조회뿐');

-- 검사용 합성 데이터(되돌림): 다른 기관과 직원, 인증 사용자 ID 연결
insert into public.organizations (id, name, status) values ('00000000-0000-4000-8000-0000000003f1', 'T03 합성 기관 2', 'INACTIVE');
insert into public.app_users (id, organization_id, auth_user_id, login_id, display_name, role, status) values
  ('00000000-0000-4000-8000-0000000003a1', '00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-0000000003b1', 't03.probe.active', 'T03 합성 활성', 'PRACTITIONER', 'ACTIVE'),
  ('00000000-0000-4000-8000-0000000003a2', '00000000-0000-4000-8000-0000000003f1', '00000000-0000-4000-8000-0000000003b2', 't03.probe.other', 'T03 합성 타기관', 'ADMIN', 'ACTIVE');

-- 서버 역할로 바꿔 실제 조회·거부 확인(함수의 직원 조회와 같은 형태).
-- pgTAP 함수는 extensions 스키마에 있어 검사 중에만 그 스키마 사용 권한을 줍니다(트랜잭션과 함께 되돌림, public 테이블 권한과 무관).
grant usage on schema extensions to outfoot_api;
set local role outfoot_api;
select is(
  (select u.role || '/' || u.status || '/' || o.status from public.app_users u join public.organizations o on o.id = u.organization_id
   where u.auth_user_id = '00000000-0000-4000-8000-0000000003b1'),
  'PRACTITIONER/ACTIVE/ACTIVE'::text, 'outfoot_api가 auth_user_id로 업무 사용자·기관 현재 값 조회');
select is(
  (select o.status from public.app_users u join public.organizations o on o.id = u.organization_id
   where u.auth_user_id = '00000000-0000-4000-8000-0000000003b2'),
  'INACTIVE'::text, '기관 비활성 상태도 조회(판단은 서버 코드)');
select throws_ok('select version from public.app_users limit 1', '42501', null, '허용하지 않은 열(version) 조회 거부');
select throws_ok('select count(*) from public.patients', '42501', null, '환자 테이블 조회 거부');
select throws_ok('select count(*) from public.consultations', '42501', null, '상담 테이블 조회 거부');
select throws_ok($$update public.app_users set role = 'ADMIN' where id = '00000000-0000-4000-8000-0000000003a1'$$, '42501', null, '역할 변경 거부');
select throws_ok($$update public.app_users set status = 'ACTIVE'$$, '42501', null, '상태 변경 거부');
select throws_ok($$insert into public.app_users (organization_id, login_id, display_name, role) values ('00000000-0000-4000-8000-000000000001', 't03.probe.new', '합성', 'ADMIN')$$,
  '42501', null, '직원 추가 거부');
select throws_ok($$delete from public.organizations$$, '42501', null, '기관 삭제 거부');
reset role;

-- 로그인 아이디 형식(P20 제안, O13 전): contracts의 loginIdSchema와 같은 규칙
select lives_ok(
  $$insert into public.app_users (organization_id, login_id, display_name, role) values ('00000000-0000-4000-8000-000000000001', 'new.staff_1-a', '합성', 'PRACTITIONER')$$,
  '허용 형식 아이디 저장');
select throws_ok(
  $$insert into public.app_users (organization_id, login_id, display_name, role) values ('00000000-0000-4000-8000-000000000001', 'admin park', '합성', 'PRACTITIONER')$$,
  '23514', null, '공백 포함 아이디 거부');
select throws_ok(
  $$insert into public.app_users (organization_id, login_id, display_name, role) values ('00000000-0000-4000-8000-000000000001', 'admin..park', '합성', 'PRACTITIONER')$$,
  '23514', null, '연속 구분자 아이디 거부');
select throws_ok(
  $$insert into public.app_users (organization_id, login_id, display_name, role) values ('00000000-0000-4000-8000-000000000001', 'ké.lee', '합성', 'PRACTITIONER')$$,
  '23514', null, '영문·숫자 외 글자 아이디 거부');
select throws_ok(
  $$insert into public.app_users (organization_id, login_id, display_name, role) values ('00000000-0000-4000-8000-000000000001', 'ab', '합성', 'PRACTITIONER')$$,
  '23514', null, '3자 미만 아이디 거부');
select throws_ok(
  $$insert into public.app_users (organization_id, login_id, display_name, role) values ('00000000-0000-4000-8000-000000000001', repeat('a', 33), '합성', 'PRACTITIONER')$$,
  '23514', null, '32자 초과 아이디 거부');
select throws_ok(
  $$insert into public.app_users (organization_id, login_id, display_name, role) values ('00000000-0000-4000-8000-000000000001', 'admin@park', '합성', 'PRACTITIONER')$$,
  '23514', null, '@ 포함 아이디 거부');

select * from finish();
rollback;
