-- T07 검사(pgTAP): 질문지 제출 테이블(원답 불변·제출 조건·상담당 1회), 링크 제출 상태, 환자 선택 상담 유형, 환자 제출 감사, 서버 역할 권한.
-- 실행: npm run db:test (로컬 Supabase 필요). 모든 변경은 트랜잭션 안에서 하고 마지막에 되돌립니다. 합성 값만 씁니다(토큰 해시도 합성 16진수).
begin;
create extension if not exists pgtap with schema extensions;
select plan(44);

-- 1) 테이블·RLS·Data API 역할 차단·트리거 함수
select has_table('public', 'questionnaire_submissions', '질문지 제출 테이블');
select ok((select relrowsecurity from pg_class where oid = 'public.questionnaire_submissions'::regclass), 'questionnaire_submissions RLS 켜짐');
select is((select count(*)::int from pg_roles r where r.rolname in ('anon', 'authenticated', 'service_role')
    and (has_table_privilege(r.rolname, 'public.questionnaire_submissions', 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN')
      or has_any_column_privilege(r.rolname, 'public.questionnaire_submissions', 'SELECT, INSERT, UPDATE, REFERENCES'))),
  0, 'Data API 역할은 questionnaire_submissions 권한 없음');
select is((select count(*)::int from pg_policies where schemaname = 'public' and tablename = 'questionnaire_submissions' and roles <> array['outfoot_api']::name[]),
  0, 'questionnaire_submissions 정책 대상은 outfoot_api뿐');
select is((select count(*)::int from pg_roles r cross join (values ('public.questionnaire_submissions_immutable()'), ('public.questionnaire_submissions_check_link()'), ('public.questionnaire_links_check_submission()')) f(name)
    where r.rolname in ('anon', 'authenticated', 'service_role', 'outfoot_api') and has_function_privilege(r.rolname, f.name, 'execute')),
  0, 'T07 트리거 함수는 Data API 역할·서버 역할이 직접 실행 불가');

-- 2) 서버 역할 열 권한
select is(
  (select array_agg(a.attname::text order by a.attname) from pg_attribute a
   where a.attrelid = 'public.questionnaire_submissions'::regclass and a.attnum > 0 and not a.attisdropped
     and has_column_privilege('outfoot_api', 'public.questionnaire_submissions'::regclass, a.attnum, 'INSERT')),
  array['answers', 'consultation_id', 'definition_version', 'id', 'link_id', 'organization_id', 'submission_key'],
  'questionnaire_submissions 추가 열: 제출 시각·생성 시각은 서버 기본값');
select is(
  (select array_agg(a.attname::text order by a.attname) from pg_attribute a
   where a.attrelid = 'public.questionnaire_submissions'::regclass and a.attnum > 0 and not a.attisdropped
     and has_column_privilege('outfoot_api', 'public.questionnaire_submissions'::regclass, a.attnum, 'SELECT')),
  array['answers', 'consultation_id', 'created_at', 'definition_version', 'id', 'link_id', 'organization_id', 'submission_key', 'submitted_at'],
  'questionnaire_submissions 조회 열: T08 직원 조회용 원답(answers) 포함');
select ok(not has_any_column_privilege('outfoot_api', 'public.questionnaire_submissions', 'UPDATE') and not has_table_privilege('outfoot_api', 'public.questionnaire_submissions', 'DELETE'),
  '서버 역할은 제출 수정·삭제 불가');
select is(
  (select array_agg(a.attname::text order by a.attname) from pg_attribute a
   where a.attrelid = 'public.consultation_concern_types'::regclass and a.attnum > 0 and not a.attisdropped
     and has_column_privilege('outfoot_api', 'public.consultation_concern_types'::regclass, a.attnum, 'INSERT')),
  array['concern_type', 'consultation_id', 'organization_id', 'source'], 'consultation_concern_types 추가 열: 기록자 제외(환자 선택만)');
select ok(has_column_privilege('outfoot_api', 'public.consultation_concern_types', 'organization_id', 'SELECT')
    and has_column_privilege('outfoot_api', 'public.consultation_concern_types', 'consultation_id', 'SELECT')
    and has_column_privilege('outfoot_api', 'public.consultation_concern_types', 'source', 'SELECT')
    and has_column_privilege('outfoot_api', 'public.consultation_concern_types', 'concern_type', 'SELECT'),
  '기존 권한으로 기관·상담·출처별 환자 유형 집합 조회 가능(호환 판정)');
select ok(not has_any_column_privilege('outfoot_api', 'public.consultation_concern_types', 'UPDATE')
    and not has_table_privilege('outfoot_api', 'public.consultation_concern_types', 'DELETE'),
  '서버 역할은 기존 환자 유형 수정·삭제 불가(정확 일치는 재사용, 불일치는 API에서 거부)');
select ok(has_column_privilege('outfoot_api', 'public.audit_logs', 'actor_type', 'INSERT'), '감사 행위자 종류 추가 가능');

-- 검사용 합성 행(되돌림)
insert into public.organizations (id, name) values ('00000000-0000-4000-8000-0000000007f1', 'T07 합성 기관');
insert into public.app_users (id, organization_id, login_id, display_name, role, status) values
  ('00000000-0000-4000-8000-0000000007a1', '00000000-0000-4000-8000-0000000007f1', 't07.probe.staff', 'T07 합성 시술자', 'PRACTITIONER', 'ACTIVE');
insert into public.patients (id, organization_id, name) values ('00000000-0000-4000-8000-0000000007b1', '00000000-0000-4000-8000-0000000007f1', 'T07 합성 환자');
insert into public.consultations (id, organization_id, patient_id, practitioner_id, sequence, status) values
  ('00000000-0000-4000-8000-0000000007c1', '00000000-0000-4000-8000-0000000007f1', '00000000-0000-4000-8000-0000000007b1', '00000000-0000-4000-8000-0000000007a1', 1, 'QUESTIONNAIRE'),
  ('00000000-0000-4000-8000-0000000007c2', '00000000-0000-4000-8000-0000000007f1', '00000000-0000-4000-8000-0000000007b1', '00000000-0000-4000-8000-0000000007a1', 2, 'QUESTIONNAIRE'),
  ('00000000-0000-4000-8000-0000000007c3', '00000000-0000-4000-8000-0000000007f1', '00000000-0000-4000-8000-0000000007b1', '00000000-0000-4000-8000-0000000007a1', 3, 'IN_VISIT'),
  ('00000000-0000-4000-8000-0000000007c4', '00000000-0000-4000-8000-0000000007f1', '00000000-0000-4000-8000-0000000007b1', '00000000-0000-4000-8000-0000000007a1', 4, 'QUESTIONNAIRE');
insert into public.questionnaire_links (id, organization_id, consultation_id, token_hash, issued_by, expires_at, created_at) values
  ('00000000-0000-4000-8000-0000000007d1', '00000000-0000-4000-8000-0000000007f1', '00000000-0000-4000-8000-0000000007c1', repeat('1', 64), '00000000-0000-4000-8000-0000000007a1', now() + interval '72 hours', now()),
  ('00000000-0000-4000-8000-0000000007d2', '00000000-0000-4000-8000-0000000007f1', '00000000-0000-4000-8000-0000000007c2', repeat('2', 64), '00000000-0000-4000-8000-0000000007a1', now() - interval '1 hour', now() - interval '73 hours'),
  ('00000000-0000-4000-8000-0000000007d3', '00000000-0000-4000-8000-0000000007f1', '00000000-0000-4000-8000-0000000007c3', repeat('3', 64), '00000000-0000-4000-8000-0000000007a1', now() + interval '72 hours', now()),
  ('00000000-0000-4000-8000-0000000007d4', '00000000-0000-4000-8000-0000000007f1', '00000000-0000-4000-8000-0000000007c4', repeat('4', 64), '00000000-0000-4000-8000-0000000007a1', now() + interval '72 hours', now());
update public.questionnaire_links set revoked_at = now(), revoked_by = '00000000-0000-4000-8000-0000000007a1', revoke_reason = 'REVOKED_BY_STAFF'
  where id = '00000000-0000-4000-8000-0000000007d4';

-- 3) 제출 조건(모든 역할, 트리거): 열린 링크·만료 전·사전질문 단계만
select throws_ok($$insert into public.questionnaire_submissions (organization_id, consultation_id, link_id, definition_version, submission_key, answers) values ('00000000-0000-4000-8000-0000000007f1', '00000000-0000-4000-8000-0000000007c2', '00000000-0000-4000-8000-0000000007d2', 'v1-draft-2026-10-07', gen_random_uuid(), '{}')$$,
  '23514', null, '만료된 링크로 제출 거부');
select throws_ok($$insert into public.questionnaire_submissions (organization_id, consultation_id, link_id, definition_version, submission_key, answers) values ('00000000-0000-4000-8000-0000000007f1', '00000000-0000-4000-8000-0000000007c3', '00000000-0000-4000-8000-0000000007d3', 'v1-draft-2026-10-07', gen_random_uuid(), '{}')$$,
  '23514', null, '사전질문 단계가 아닌 상담(방문 상담)의 제출 거부');
select throws_ok($$insert into public.questionnaire_submissions (organization_id, consultation_id, link_id, definition_version, submission_key, answers) values ('00000000-0000-4000-8000-0000000007f1', '00000000-0000-4000-8000-0000000007c4', '00000000-0000-4000-8000-0000000007d4', 'v1-draft-2026-10-07', gen_random_uuid(), '{}')$$,
  '23514', null, '폐기된 링크로 제출 거부');
select throws_ok($$insert into public.questionnaire_submissions (organization_id, consultation_id, link_id, definition_version, submission_key, answers) values ('00000000-0000-4000-8000-0000000007f1', '00000000-0000-4000-8000-0000000007c2', '00000000-0000-4000-8000-0000000007d1', 'v1-draft-2026-10-07', gen_random_uuid(), '{}')$$,
  '23514', null, '다른 상담의 링크로 제출 거부(제출 조건 트리거가 먼저 막음, 복합 외래키도 있음)');
select throws_ok($$insert into public.questionnaire_submissions (organization_id, consultation_id, link_id, definition_version, submission_key, answers) values ('00000000-0000-4000-8000-0000000007f1', '00000000-0000-4000-8000-0000000007c1', '00000000-0000-4000-8000-0000000007d1', 'v1 draft', gen_random_uuid(), '{}')$$,
  '23514', null, '버전 형식이 아닌 값 거부');
select throws_ok($$insert into public.questionnaire_submissions (organization_id, consultation_id, link_id, definition_version, submission_key, answers) values ('00000000-0000-4000-8000-0000000007f1', '00000000-0000-4000-8000-0000000007c1', '00000000-0000-4000-8000-0000000007d1', 'v1-draft-2026-10-07', gen_random_uuid(), '[]')$$,
  '23514', null, '원답은 JSON 객체만');
select throws_ok($$update public.questionnaire_links set submitted_at = now() where id = '00000000-0000-4000-8000-0000000007d1'$$, '23514', null, '제출 행 없이 링크 제출 시각 기록 거부');

-- 4) 서버 역할로 바꿔 실제 동작 확인
grant usage on schema extensions to outfoot_api;
set local role outfoot_api;
select is((select count(*)::int from public.questionnaire_links where token_hash = repeat('1', 64)), 1, '서버 역할: 토큰 해시로 링크 찾기');
select lives_ok($$insert into public.questionnaire_submissions (id, organization_id, consultation_id, link_id, definition_version, submission_key, answers) values ('00000000-0000-4000-8000-0000000007e1', '00000000-0000-4000-8000-0000000007f1', '00000000-0000-4000-8000-0000000007c1', '00000000-0000-4000-8000-0000000007d1', 'v1-draft-2026-10-07', '00000000-0000-4000-9000-000000000701', '{"C01":["NAIL"],"C02":"합성"}')$$,
  '서버 역할: 열린 링크로 제출 저장');
with changed as (update public.questionnaire_links set submitted_at = now() where id = '00000000-0000-4000-8000-0000000007d1' and submitted_at is null returning 1)
select is((select count(*)::int from changed), 1, '서버 역할: 제출 행이 있으면 링크 제출 시각 기록 1행');
select is((select answers ->> 'C02' from public.questionnaire_submissions where id = '00000000-0000-4000-8000-0000000007e1'), '합성', '서버 역할: T08 직원 조회용 원답 열 조회');
select is((select submission_key::text from public.questionnaire_submissions where id = '00000000-0000-4000-8000-0000000007e1'), '00000000-0000-4000-9000-000000000701', '서버 역할: 제출 키 조회(재전송 판정)');
select throws_ok($$update public.questionnaire_submissions set definition_version = 'v2' where id = '00000000-0000-4000-8000-0000000007e1'$$, '42501', null, '서버 역할: 제출 수정 거부(권한 없음)');
select throws_ok($$delete from public.questionnaire_submissions$$, '42501', null, '서버 역할: 제출 삭제 거부');
with changed as (update public.questionnaire_links set revoked_at = now(), revoked_by = '00000000-0000-4000-8000-0000000007a1', revoke_reason = 'REISSUED' where id = '00000000-0000-4000-8000-0000000007d1' returning 1)
select is((select count(*)::int from changed), 0, '서버 역할: 제출된 링크 폐기 0행(정책)');
with changed as (update public.questionnaire_links set submitted_at = now() where id = '00000000-0000-4000-8000-0000000007d1' returning 1)
select is((select count(*)::int from changed), 0, '서버 역할: 제출된 링크의 제출 시각 다시 기록 0행(정책)');
select throws_ok($$update public.questionnaire_links set submitted_at = now(), revoked_at = now(), revoked_by = '00000000-0000-4000-8000-0000000007a1', revoke_reason = 'REISSUED' where id = '00000000-0000-4000-8000-0000000007d3'$$,
  '23514', null, '서버 역할: 제출 행 없이 폐기와 제출을 함께 기록 거부(트리거·제약, 정책 with check도 있음)');
select lives_ok($$insert into public.consultation_concern_types (organization_id, consultation_id, source, concern_type) values ('00000000-0000-4000-8000-0000000007f1', '00000000-0000-4000-8000-0000000007c1', 'PATIENT_SELECTED', 'NAIL')$$,
  '서버 역할: 환자 선택 유형 기록');
select throws_ok($$insert into public.consultation_concern_types (organization_id, consultation_id, source, concern_type) values ('00000000-0000-4000-8000-0000000007f1', '00000000-0000-4000-8000-0000000007c1', 'PRACTITIONER_CONFIRMED', 'NAIL')$$,
  '42501', null, '서버 역할: 시술자 확인 유형은 T07 경로로 기록 불가(정책)');
select throws_ok($$insert into public.consultation_concern_types (organization_id, consultation_id, source, concern_type, recorded_by) values ('00000000-0000-4000-8000-0000000007f1', '00000000-0000-4000-8000-0000000007c1', 'PATIENT_SELECTED', 'PAIN_INSOLE', '00000000-0000-4000-8000-0000000007a1')$$,
  '42501', null, '서버 역할: 기록자 열 쓰기 거부(열 권한 없음)');
select lives_ok($$insert into public.audit_logs (organization_id, actor_type, action, entity_type, entity_id, metadata) values ('00000000-0000-4000-8000-0000000007f1', 'QUESTIONNAIRE_LINK', 'QUESTIONNAIRE_SUBMITTED', 'QUESTIONNAIRE_SUBMISSION', '00000000-0000-4000-8000-0000000007e1', '{"consultationId":"x","definitionVersion":"v1"}')$$,
  '서버 역할: 환자 제출 감사(행위자 질문지 링크)');
reset role;

-- 5) 원답 불변(모든 역할)·상담당 제출 1회
select throws_ok($$update public.questionnaire_submissions set answers = '{}' where id = '00000000-0000-4000-8000-0000000007e1'$$, '23514', null, '소유자도 원답 수정 불가(트리거)');
select throws_ok($$update public.questionnaire_links set submitted_at = now() + interval '1 minute' where id = '00000000-0000-4000-8000-0000000007d1'$$, '23514', null, '기록한 제출 시각 변경 거부');
insert into public.questionnaire_links (id, organization_id, consultation_id, token_hash, issued_by, expires_at, created_at) values
  ('00000000-0000-4000-8000-0000000007d5', '00000000-0000-4000-8000-0000000007f1', '00000000-0000-4000-8000-0000000007c1', repeat('5', 64), '00000000-0000-4000-8000-0000000007a1', now() + interval '72 hours', now());
select throws_ok($$insert into public.questionnaire_submissions (organization_id, consultation_id, link_id, definition_version, submission_key, answers) values ('00000000-0000-4000-8000-0000000007f1', '00000000-0000-4000-8000-0000000007c1', '00000000-0000-4000-8000-0000000007d5', 'v1-draft-2026-10-07', gen_random_uuid(), '{}')$$,
  '23505', null, '상담마다 제출은 한 번(다른 링크로도 두 번째 제출 거부)');
select is((select count(*)::int from public.questionnaire_submissions where consultation_id = '00000000-0000-4000-8000-0000000007c1'), 1, '제출 행 1개 유지');

-- 6) 감사 행위자: 직원은 직원 ID 필수, 질문지 링크는 제출 작업만·직원 ID 없음, metadata에 답변 키 거부
select throws_ok($$insert into public.audit_logs (organization_id, action, entity_type, entity_id) values ('00000000-0000-4000-8000-0000000007f1', 'PATIENT_UPDATED', 'PATIENT', gen_random_uuid())$$,
  '23514', null, '직원 행위자(기본)인데 직원 ID 없음 거부');
select throws_ok($$insert into public.audit_logs (organization_id, actor_type, action, entity_type, entity_id) values ('00000000-0000-4000-8000-0000000007f1', 'QUESTIONNAIRE_LINK', 'PATIENT_UPDATED', 'PATIENT', gen_random_uuid())$$,
  '23514', null, '질문지 링크 행위자는 제출 작업만');
select throws_ok($$insert into public.audit_logs (organization_id, actor_type, actor_user_id, action, entity_type, entity_id) values ('00000000-0000-4000-8000-0000000007f1', 'QUESTIONNAIRE_LINK', '00000000-0000-4000-8000-0000000007a1', 'QUESTIONNAIRE_SUBMITTED', 'QUESTIONNAIRE_SUBMISSION', gen_random_uuid())$$,
  '23514', null, '질문지 링크 행위자에 직원 ID 거부');
select throws_ok($$insert into public.audit_logs (organization_id, actor_type, action, entity_type, entity_id, metadata) values ('00000000-0000-4000-8000-0000000007f1', 'QUESTIONNAIRE_LINK', 'QUESTIONNAIRE_SUBMITTED', 'QUESTIONNAIRE_SUBMISSION', gen_random_uuid(), '{"answers":{}}')$$,
  '23514', null, '감사 metadata에 answers 키 거부');
select is((select count(*)::int from public.audit_logs where actor_type <> 'STAFF' and organization_id = '00000000-0000-4000-8000-000000000001'), 0, '기존 seed 감사 행위자는 모두 STAFF');
select is((select count(*)::int from public.audit_logs where actor_type = 'STAFF' and actor_user_id is null), 0, '직원 행위자 감사에는 직원 ID가 모두 있음');
select is((select count(*)::int from public.consultations where organization_id = '00000000-0000-4000-8000-000000000001'), 7, 'seed 상담 7건 보존');

select * from finish();
rollback;
