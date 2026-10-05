-- T03 후속 단계 검사(pgTAP): 계정관리 마이그레이션의 상태값·상태 전이·감사 기록·서버 역할(outfoot_api) 동작.
-- 실행: npm run db:test (로컬 Supabase 필요). 모든 변경은 트랜잭션 안에서 하고 마지막에 되돌립니다. 합성 값만 씁니다.
begin;
create extension if not exists pgtap with schema extensions;
select plan(33);

-- 구조
select has_table('public', 'audit_logs', '감사 기록 테이블');
select has_column('public', 'app_users', 'auth_sync_required', '인증 서버 차단 동기화 필요 표시 열');
select col_default_is('public', 'app_users', 'auth_sync_required', 'false', '동기화 표시 기본값 false');
select ok((select relrowsecurity from pg_class where oid = 'public.audit_logs'::regclass), 'audit_logs RLS 켜짐');
select is((select count(*)::int from (values ('anon'), ('authenticated'), ('service_role')) as r(rolname)
    where has_table_privilege(r.rolname, 'public.audit_logs', 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN')
       or has_any_column_privilege(r.rolname, 'public.audit_logs', 'SELECT, INSERT, UPDATE, REFERENCES')),
  0, 'Data API 역할은 audit_logs 권한 없음');
select ok(not has_function_privilege('anon', 'public.app_users_check_status_transition()', 'execute')
  and not has_function_privilege('authenticated', 'public.app_users_check_status_transition()', 'execute')
  and not has_function_privilege('service_role', 'public.app_users_check_status_transition()', 'execute')
  and not has_function_privilege('outfoot_api', 'public.app_users_check_status_transition()', 'execute'),
  '상태 전이 트리거 함수는 Data API 역할·서버 역할이 직접 실행할 수 없음');

-- 검사용 합성 데이터(되돌림): 기관 2개, 관리자·시술자
insert into public.organizations (id, name) values
  ('00000000-0000-4000-8000-0000000004f1', 'T03 계정관리 합성 기관'),
  ('00000000-0000-4000-8000-0000000004f2', 'T03 계정관리 합성 기관 2');
insert into public.app_users (id, organization_id, auth_user_id, login_id, display_name, role, status) values
  ('00000000-0000-4000-8000-0000000004a1', '00000000-0000-4000-8000-0000000004f1', '00000000-0000-4000-8000-0000000004b1', 't03.acct.admin', 'T03 합성 관리자', 'ADMIN', 'ACTIVE'),
  ('00000000-0000-4000-8000-0000000004a2', '00000000-0000-4000-8000-0000000004f1', '00000000-0000-4000-8000-0000000004b2', 't03.acct.staff', 'T03 합성 시술자', 'PRACTITIONER', 'ACTIVE'),
  ('00000000-0000-4000-8000-0000000004a3', '00000000-0000-4000-8000-0000000004f2', '00000000-0000-4000-8000-0000000004b3', 't03.acct.other', 'T03 합성 타기관', 'ADMIN', 'ACTIVE');

-- 상태값·제약(소유자 권한으로 확인)
select throws_ok($$insert into public.app_users (organization_id, login_id, display_name, role, status) values ('00000000-0000-4000-8000-0000000004f1', 't03.acct.noauth', '합성', 'PRACTITIONER', 'PENDING')$$,
  '23514', null, 'PENDING 행은 인증 사용자 ID 필수');
select throws_ok($$insert into public.app_users (organization_id, auth_user_id, login_id, display_name, role, status) values ('00000000-0000-4000-8000-0000000004f1', gen_random_uuid(), 't03.acct.bad', '합성', 'PRACTITIONER', 'DELETED')$$,
  '23514', null, '정의하지 않은 상태값 거부');
insert into public.app_users (id, organization_id, auth_user_id, login_id, display_name, role, status) values
  ('00000000-0000-4000-8000-0000000004a4', '00000000-0000-4000-8000-0000000004f1', '00000000-0000-4000-8000-0000000004b4', 't03.acct.pending', 'T03 합성 예약', 'PRACTITIONER', 'PENDING');
select throws_ok($$update public.app_users set status = 'INACTIVE' where id = '00000000-0000-4000-8000-0000000004a4'$$, '23514', null, '상태 전이: PENDING → INACTIVE 거부');
select throws_ok($$update public.app_users set status = 'PENDING' where id = '00000000-0000-4000-8000-0000000004a2'$$, '23514', null, '상태 전이: ACTIVE → PENDING 거부');
select lives_ok($$update public.app_users set status = 'INACTIVE' where id = '00000000-0000-4000-8000-0000000004a2'$$, '상태 전이: ACTIVE → INACTIVE 허용');
select lives_ok($$update public.app_users set status = 'ACTIVE' where id = '00000000-0000-4000-8000-0000000004a2'$$, '상태 전이: INACTIVE → ACTIVE 허용');
select throws_ok($$update public.app_users set status = 'PENDING' where id = '00000000-0000-4000-8000-0000000004a2'$$, '23514', null, '상태 전이: 다시 PENDING으로 되돌리기 거부');

-- 감사 기록 제약
select throws_ok($$insert into public.audit_logs (organization_id, actor_user_id, action, entity_type, entity_id) values ('00000000-0000-4000-8000-0000000004f1', '00000000-0000-4000-8000-0000000004a3', 'USER_CREATED', 'APP_USER', gen_random_uuid())$$,
  '23503', null, '다른 기관 직원을 행위자로 기록 거부(기관·행위자 복합 외래키)');
select throws_ok($$insert into public.audit_logs (organization_id, actor_user_id, action, entity_type, entity_id) values ('00000000-0000-4000-8000-0000000004f1', '00000000-0000-4000-8000-0000000004a1', 'USER_LOGGED_IN', 'APP_USER', gen_random_uuid())$$,
  '23514', null, '정의하지 않은 감사 작업 거부');
select throws_ok($$insert into public.audit_logs (organization_id, actor_user_id, action, entity_type, entity_id, metadata) values ('00000000-0000-4000-8000-0000000004f1', '00000000-0000-4000-8000-0000000004a1', 'USER_CREATED', 'APP_USER', gen_random_uuid(), '[]')$$,
  '23514', null, 'metadata는 객체만 허용');

-- 서버 역할로 바꿔 계정관리 쿼리 형태 확인
grant usage on schema extensions to outfoot_api;
set local role outfoot_api;
select lives_ok($$insert into public.app_users (organization_id, auth_user_id, login_id, display_name, role, status, password_change_required)
  values ('00000000-0000-4000-8000-0000000004f1', '00000000-0000-4000-8000-0000000004b5', 't03.acct.new', 'T03 합성 신규', 'PRACTITIONER', 'PENDING', true)$$,
  '서버 역할: PENDING 예약 추가');
with inserted as (insert into public.app_users (organization_id, auth_user_id, login_id, display_name, role, status, password_change_required)
    values ('00000000-0000-4000-8000-0000000004f1', gen_random_uuid(), 't03.acct.new', '중복', 'PRACTITIONER', 'PENDING', true)
    on conflict (login_id) do nothing returning id)
select is(count(*)::int, 0, '서버 역할: 같은 아이디 예약은 추가되지 않음(on conflict do nothing)') from inserted;
select throws_ok($$insert into public.app_users (organization_id, auth_user_id, login_id, display_name, role, status) values ('00000000-0000-4000-8000-0000000004f1', gen_random_uuid(), 't03.acct.direct', '합성', 'ADMIN', 'ACTIVE')$$,
  '42501', null, '서버 역할: 바로 ACTIVE 직원 추가 거부(정책)');
select lives_ok($$select id from public.app_users where id = '00000000-0000-4000-8000-0000000004a2' for update$$, '서버 역할: 대상 행 잠금(select for update)');
with updated as (update public.app_users set status = 'ACTIVE', version = version + 1 where login_id = 't03.acct.new' and status = 'PENDING' returning id)
select is(count(*)::int, 1, '서버 역할: 예약 → ACTIVE') from updated;
with updated as (update public.app_users set role = 'ADMIN', version = version + 1 where id = '00000000-0000-4000-8000-0000000004a2' and version = 999 returning id)
select is(count(*)::int, 0, '서버 역할: 버전이 다르면 수정되는 행 없음(낙관적 잠금)') from updated;
with deleted as (delete from public.app_users where id = '00000000-0000-4000-8000-0000000004a2' returning id)
select is(count(*)::int, 0, '서버 역할: 사용한 계정(ACTIVE) 삭제 안 됨(정책)') from deleted;
with deleted as (delete from public.app_users where id = '00000000-0000-4000-8000-0000000004a4' returning id)
select is(count(*)::int, 1, '서버 역할: PENDING 예약 행 삭제(생성 취소)') from deleted;
select lives_ok($$insert into public.audit_logs (organization_id, actor_user_id, action, entity_type, entity_id, metadata, request_id)
  values ('00000000-0000-4000-8000-0000000004f1', '00000000-0000-4000-8000-0000000004a1', 'USER_ROLE_CHANGED', 'APP_USER', '00000000-0000-4000-8000-0000000004a2', '{"from":"PRACTITIONER","to":"ADMIN"}', 'req-t03-synthetic')$$,
  '서버 역할: 감사 기록 추가');
select throws_ok($$insert into public.audit_logs (organization_id, actor_user_id, action, entity_type, entity_id, metadata) values ('00000000-0000-4000-8000-0000000004f1', '00000000-0000-4000-8000-0000000004a1', 'USER_PASSWORD_RESET', 'APP_USER', gen_random_uuid(), '{"temporaryPassword":"x"}')$$,
  '23514', null, '감사 metadata에 비밀번호 키 거부');
select throws_ok('select count(*) from public.audit_logs', '42501', null, '서버 역할: 감사 기록 조회 거부');
select throws_ok($$update public.audit_logs set action = 'USER_CREATED'$$, '42501', null, '서버 역할: 감사 기록 수정 거부');
select throws_ok('delete from public.audit_logs', '42501', null, '서버 역할: 감사 기록 삭제 거부');
select throws_ok($$update public.organizations set status = 'INACTIVE'$$, '42501', null, '서버 역할: 기관 상태 변경 거부');
select throws_ok('delete from public.patients', '42501', null, '서버 역할: 환자 삭제는 거부(T05도 조회·추가·수정만)');
reset role;

-- 되돌리기 전 결과 확인(소유자): 감사 기록 1건, 예약 삭제 반영
select is((select count(*)::int from public.audit_logs where organization_id = '00000000-0000-4000-8000-0000000004f1'), 1, '감사 기록 1건 저장');
select is((select count(*)::int from public.app_users where id = '00000000-0000-4000-8000-0000000004a4'), 0, '취소한 예약 행 없음');

select * from finish();
rollback;
