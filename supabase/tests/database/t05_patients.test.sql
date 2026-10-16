-- T05 검사(pgTAP): 환자 값 제약, 전화번호 암호문·조회 해시 형식, 감사 대상 확장, 서버 역할(outfoot_api)의 환자·상담 회차 권한.
-- 실행: npm run db:test (로컬 Supabase 필요). 모든 변경은 트랜잭션 안에서 하고 마지막에 되돌립니다. 합성 값만 씁니다(암호문·해시도 합성 바이트).
begin;
create extension if not exists pgtap with schema extensions;
select plan(40);

-- 기존 seed 보존: 이 마이그레이션의 제약을 모두 만족
select is((select count(*)::int from public.patients where organization_id = '00000000-0000-4000-8000-000000000001' and deleted_at is null), 5, 'seed 환자 5명 보존');

-- 1) 값 제약(소유자 역할로 확인)
insert into public.organizations (id, name) values ('00000000-0000-4000-8000-0000000005f1', 'T05 합성 기관');
insert into public.organizations (id, name) values ('00000000-0000-4000-8000-0000000005f2', 'T05 합성 타기관');
insert into public.app_users (id, organization_id, login_id, display_name, role, status) values
  ('00000000-0000-4000-8000-0000000005a1', '00000000-0000-4000-8000-0000000005f1', 't05.probe.staff', 'T05 합성 시술자', 'PRACTITIONER', 'ACTIVE'),
  ('00000000-0000-4000-8000-0000000005a2', '00000000-0000-4000-8000-0000000005f2', 't05.probe.other', 'T05 합성 타기관 시술자', 'PRACTITIONER', 'ACTIVE');

select lives_ok($$insert into public.patients (organization_id, name, sex) values ('00000000-0000-4000-8000-0000000005f1', '합성 성별 미응답', 'UNDISCLOSED')$$, '성별 응답 안 함(UNDISCLOSED) 저장');
select lives_ok($$insert into public.patients (organization_id, name, sex) values ('00000000-0000-4000-8000-0000000005f1', '합성 성별 미입력', null)$$, '성별 미입력(NULL) 저장');
select throws_ok($$insert into public.patients (organization_id, name, sex) values ('00000000-0000-4000-8000-0000000005f1', '합성', 'F')$$, '23514', null, '허용하지 않은 성별 값 거부');
select throws_ok($$insert into public.patients (organization_id, name, birth_year, age_at_registration) values ('00000000-0000-4000-8000-0000000005f1', '합성', 1980, 45)$$,
  '23514', null, '출생연도와 등록 시 나이를 함께 저장하지 않음');
select throws_ok($$insert into public.patients (organization_id, name) values ('00000000-0000-4000-8000-0000000005f1', repeat('가', 51))$$, '23514', null, '이름 51자 거부');
select throws_ok($$insert into public.patients (organization_id, name, phone_lookup_hash) values ('00000000-0000-4000-8000-0000000005f1', '합성', repeat('a', 64))$$,
  '23514', null, '조회 해시만 있고 암호문이 없으면 거부');
select throws_ok($$insert into public.patients (organization_id, name, phone_encrypted, phone_lookup_hash) values ('00000000-0000-4000-8000-0000000005f1', '합성', convert_to('01012345678', 'UTF8'), repeat('a', 64))$$,
  '23514', null, '평문 번호 바이트는 암호문 형식 제약으로 거부');
select throws_ok($$insert into public.patients (organization_id, name, phone_encrypted, phone_lookup_hash) values ('00000000-0000-4000-8000-0000000005f1', '합성', '\x02' || decode(repeat('00', 38), 'hex'), repeat('a', 64))$$,
  '23514', null, '형식 버전이 1이 아닌 암호문 거부');
select throws_ok($$insert into public.patients (organization_id, name, phone_encrypted, phone_lookup_hash) values ('00000000-0000-4000-8000-0000000005f1', '합성', '\x01' || decode(repeat('00', 38), 'hex'), '01012345678')$$,
  '23514', null, '해시 형식이 아닌 조회 값(평문 번호 등) 거부');
select lives_ok($$insert into public.patients (id, organization_id, name, phone_encrypted, phone_lookup_hash) values ('00000000-0000-4000-8000-0000000005b9', '00000000-0000-4000-8000-0000000005f1', '합성 형식 확인', '\x01' || decode(repeat('ab', 38), 'hex'), repeat('c', 64))$$,
  '형식에 맞는 합성 암호문·해시 저장');

-- 2) 감사 대상 확장과 개인정보 키 거부
select lives_ok($$insert into public.audit_logs (organization_id, actor_user_id, action, entity_type, entity_id, metadata) values ('00000000-0000-4000-8000-0000000005f1', '00000000-0000-4000-8000-0000000005a1', 'PATIENT_UPDATED', 'PATIENT', gen_random_uuid(), '{"fields":"name,phone"}')$$,
  '환자 수정 감사(바뀐 항목 이름만) 저장');
select throws_ok($$insert into public.audit_logs (organization_id, actor_user_id, action, entity_type, entity_id, metadata) values ('00000000-0000-4000-8000-0000000005f1', '00000000-0000-4000-8000-0000000005a1', 'PATIENT_CREATED', 'PATIENT', gen_random_uuid(), '{"phone":"x"}')$$,
  '23514', null, '감사 metadata에 phone 키 거부');
select throws_ok($$insert into public.audit_logs (organization_id, actor_user_id, action, entity_type, entity_id, metadata) values ('00000000-0000-4000-8000-0000000005f1', '00000000-0000-4000-8000-0000000005a1', 'PATIENT_CREATED', 'PATIENT', gen_random_uuid(), '{"name":"x"}')$$,
  '23514', null, '감사 metadata에 name 키 거부');
select throws_ok($$insert into public.audit_logs (organization_id, actor_user_id, action, entity_type, entity_id) values ('00000000-0000-4000-8000-0000000005f1', '00000000-0000-4000-8000-0000000005a1', 'PATIENT_DELETED', 'PATIENT', gen_random_uuid())$$,
  '23514', null, '정의하지 않은 환자 작업 거부');
select throws_ok($$insert into public.audit_logs (organization_id, actor_user_id, action, entity_type, entity_id, metadata) values ('00000000-0000-4000-8000-0000000005f1', '00000000-0000-4000-8000-0000000005a1', 'USER_PASSWORD_RESET', 'APP_USER', gen_random_uuid(), '{"temporaryPassword":"x"}')$$,
  '23514', null, '기존 비밀값 키 거부 유지');

-- 3) 서버 역할 권한(열·정책)
select is(
  (select array_agg(a.attname::text order by a.attname) from pg_attribute a
   where a.attrelid = 'public.patients'::regclass and a.attnum > 0 and not a.attisdropped
     and has_column_privilege('outfoot_api', 'public.patients'::regclass, a.attnum, 'INSERT')),
  array['age_at_registration', 'birth_year', 'id', 'name', 'organization_id', 'phone_encrypted', 'phone_lookup_hash', 'sex'],
  'patients 추가 열: ID(서버 생성)·기관·기본정보·전화번호 암호문·해시(버전·삭제·시각 제외)');
select is(
  (select array_agg(a.attname::text order by a.attname) from pg_attribute a
   where a.attrelid = 'public.patients'::regclass and a.attnum > 0 and not a.attisdropped
     and has_column_privilege('outfoot_api', 'public.patients'::regclass, a.attnum, 'UPDATE')),
  array['age_at_registration', 'birth_year', 'name', 'phone_encrypted', 'phone_lookup_hash', 'sex', 'version'],
  'patients 수정 열: 기본정보·전화번호·버전(기관·삭제 상태·ID 제외)');
select is(
  (select array_agg(a.attname::text order by a.attname) from pg_attribute a
   where a.attrelid = 'public.consultations'::regclass and a.attnum > 0 and not a.attisdropped
     and has_column_privilege('outfoot_api', 'public.consultations'::regclass, a.attnum, 'SELECT')),
  array['analysis_input_version', 'create_request_key', 'created_at', 'deleted_at', 'final_decision', 'id', 'initial_practitioner_id', 'organization_id', 'patient_id', 'practitioner_id', 'sequence', 'status', 'updated_at', 'version'],
  'consultations 조회 열: 회차 표시용 + T06 버전·수정 시각·접수 요청 키·최초 담당자(삭제 사유·삭제자 제외)');
select is(
  (select array_agg(a.attname::text order by a.attname) from pg_attribute a
   where a.attrelid = 'public.consultation_concern_types'::regclass and a.attnum > 0 and not a.attisdropped
     and has_column_privilege('outfoot_api', 'public.consultation_concern_types'::regclass, a.attnum, 'SELECT')),
  array['concern_type', 'consultation_id', 'organization_id', 'source'], 'consultation_concern_types 조회 열: 유형 표시용(기록자 제외)');
select ok(not has_table_privilege('outfoot_api', 'public.patients', 'DELETE'), 'patients 삭제 권한 없음');
select ok(has_any_column_privilege('outfoot_api', 'public.consultations', 'INSERT') and has_any_column_privilege('outfoot_api', 'public.consultations', 'UPDATE'),
  'consultations 추가·수정 권한은 T06에서 엶(열·정책 세부는 t06_consultations 검사)');
select ok(has_function_privilege('outfoot_api', 'pg_advisory_xact_lock(bigint)', 'execute') and has_function_privilege('outfoot_api', 'hashtextextended(text,bigint)', 'execute'),
  '같은 전화번호 직렬화에 쓰는 트랜잭션 잠금 함수 실행 가능');
select is((select array_agg(policyname::text order by policyname) from pg_policies where schemaname = 'public' and tablename in ('patients', 'consultations', 'consultation_concern_types')),
  array['consultation_concern_types_insert_for_api', 'consultation_concern_types_select_for_api', 'consultations_insert_for_api', 'consultations_select_for_api', 'consultations_update_for_api', 'patients_insert_for_api', 'patients_select_for_api', 'patients_update_for_api'],
  '환자·상담·유형 정책은 outfoot_api 조회·환자 추가·수정과 T06 상담 접수·수정, T07 환자 선택 유형 추가뿐');
select is((select count(*)::int from pg_policies where schemaname = 'public' and tablename in ('patients', 'consultations', 'consultation_concern_types') and roles <> array['outfoot_api']::name[]),
  0, '환자·상담·유형 정책 대상은 outfoot_api뿐(Data API 역할 없음)');

-- 서버 역할로 바꿔 실제 동작 확인. 검사용 합성 행(되돌림)
insert into public.patients (id, organization_id, name, sex, birth_year) values
  ('00000000-0000-4000-8000-0000000005b1', '00000000-0000-4000-8000-0000000005f1', 'T05 합성 환자', 'FEMALE', 1980),
  ('00000000-0000-4000-8000-0000000005b2', '00000000-0000-4000-8000-0000000005f2', 'T05 합성 타기관 환자', 'MALE', 1970);
insert into public.patients (id, organization_id, name, deleted_at) values ('00000000-0000-4000-8000-0000000005b3', '00000000-0000-4000-8000-0000000005f1', 'T05 합성 삭제 환자', now());
insert into public.consultations (id, organization_id, patient_id, practitioner_id, sequence) values
  ('00000000-0000-4000-8000-0000000005c1', '00000000-0000-4000-8000-0000000005f1', '00000000-0000-4000-8000-0000000005b1', '00000000-0000-4000-8000-0000000005a1', 1);
grant usage on schema extensions to outfoot_api;
set local role outfoot_api;
select is((select name from public.patients where id = '00000000-0000-4000-8000-0000000005b1'), 'T05 합성 환자'::text, '서버 역할: 환자 조회');
select is((select count(*)::int from public.consultation_concern_types where consultation_id = '00000000-0000-4000-8000-0000000005c1'), 0, '서버 역할: 상담 유형 조회(유형 없는 회차)');
select is((select sequence from public.consultations where patient_id = '00000000-0000-4000-8000-0000000005b1'), 1, '서버 역할: 회차 조회');
select throws_ok($$select deletion_reason from public.consultations limit 1$$, '42501', null, '서버 역할: 상담 삭제 사유 열 조회 거부');
select lives_ok($$insert into public.patients (id, organization_id, name, phone_encrypted, phone_lookup_hash, sex, age_at_registration) values ('00000000-0000-4000-8000-0000000005b4', '00000000-0000-4000-8000-0000000005f1', 'T05 서버 등록', '\x01' || decode(repeat('cd', 38), 'hex'), repeat('d', 64), null, 44)$$,
  '서버 역할: 환자 등록(서버가 정한 ID·암호문·해시)');
select throws_ok($$insert into public.patients (organization_id, name, deleted_at) values ('00000000-0000-4000-8000-0000000005f1', 'T05 삭제 상태 등록', now())$$, '42501', null, '서버 역할: 삭제 상태 지정 등록 거부');
with changed as (update public.patients set name = 'T05 수정', version = version + 1 where id = '00000000-0000-4000-8000-0000000005b1' and version = 1 returning 1)
select is((select count(*)::int from changed), 1, '서버 역할: 버전 일치 수정 1행');
with changed as (update public.patients set name = 'T05 늦은 수정', version = version + 1 where id = '00000000-0000-4000-8000-0000000005b1' and version = 1 returning 1)
select is((select count(*)::int from changed), 0, '서버 역할: 오래된 버전 수정 0행(충돌로 판단)');
with changed as (update public.patients set name = 'T05 삭제 환자 수정' where id = '00000000-0000-4000-8000-0000000005b3' returning 1)
select is((select count(*)::int from changed), 0, '서버 역할: 논리삭제된 환자 수정 0행(정책)');
select throws_ok($$update public.patients set organization_id = '00000000-0000-4000-8000-0000000005f2' where id = '00000000-0000-4000-8000-0000000005b1'$$, '42501', null, '서버 역할: 환자 기관 변경 거부');
select throws_ok($$update public.patients set deleted_at = now() where id = '00000000-0000-4000-8000-0000000005b1'$$, '42501', null, '서버 역할: 환자 삭제 상태 변경 거부');
select throws_ok($$delete from public.patients where id = '00000000-0000-4000-8000-0000000005b1'$$, '42501', null, '서버 역할: 환자 삭제 거부');
select throws_ok($$update public.consultations set status = 'FINALIZED'$$, '23514', null, '서버 역할: 상담 단계 건너뛰기 거부(T06부터 단계 열은 수정 가능하지만 전이 트리거가 막음)');
select lives_ok($$select pg_advisory_xact_lock(hashtextextended('patient-phone:t05-probe', 0))$$, '서버 역할: 전화번호 직렬화 잠금 실행');
reset role;

select is((select version from public.patients where id = '00000000-0000-4000-8000-0000000005b1'), 2, '되돌리기 전 확인: 수정 후 버전 2');

select * from finish();
rollback;
