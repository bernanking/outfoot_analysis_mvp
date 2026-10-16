-- T06 검사(pgTAP): 상담 접수 요청 키·단계 전이 트리거, 질문지 링크 테이블 제약, 감사 대상 확장, 서버 역할(outfoot_api)의 상담·링크 권한.
-- 검토 보완(2026-10-06, 20261006150000_t06_review_request_identity): 요청 키 재전송 판정용 최초 담당자 열의 제약·권한도 확인합니다(8번).
-- 실행: npm run db:test (로컬 Supabase 필요). 모든 변경은 트랜잭션 안에서 하고 마지막에 되돌립니다. 합성 값만 씁니다(토큰 해시도 합성 16진수).
begin;
create extension if not exists pgtap with schema extensions;
select plan(60);

-- 기존 seed 보존(단계·결론 그대로)
select is((select count(*)::int from public.consultations where organization_id = '00000000-0000-4000-8000-000000000001'), 7, 'seed 상담 7건 보존(논리삭제 1건 포함)');

-- 1) 테이블·RLS·Data API 역할 차단
select has_table('public', 'questionnaire_links', '질문지 링크 테이블');
select ok((select relrowsecurity from pg_class where oid = 'public.questionnaire_links'::regclass), 'questionnaire_links RLS 켜짐');
select is((select count(*)::int from pg_roles r where r.rolname in ('anon', 'authenticated', 'service_role')
    and (has_table_privilege(r.rolname, 'public.questionnaire_links', 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN')
      or has_any_column_privilege(r.rolname, 'public.questionnaire_links', 'SELECT, INSERT, UPDATE, REFERENCES'))),
  0, 'Data API 역할은 questionnaire_links 권한 없음');
select is((select count(*)::int from pg_policies where schemaname = 'public' and tablename = 'questionnaire_links' and roles <> array['outfoot_api']::name[]),
  0, 'questionnaire_links 정책 대상은 outfoot_api뿐');

-- 2) 서버 역할 열 권한
select is(
  (select array_agg(a.attname::text order by a.attname) from pg_attribute a
   where a.attrelid = 'public.consultations'::regclass and a.attnum > 0 and not a.attisdropped
     and has_column_privilege('outfoot_api', 'public.consultations'::regclass, a.attnum, 'INSERT')),
  array['create_request_key', 'id', 'initial_practitioner_id', 'organization_id', 'patient_id', 'practitioner_id', 'sequence'],
  'consultations 추가 열: ID·기관·환자·담당자·최초 담당자·회차·요청 키(단계·결론·삭제·버전 제외)');
select is(
  (select array_agg(a.attname::text order by a.attname) from pg_attribute a
   where a.attrelid = 'public.consultations'::regclass and a.attnum > 0 and not a.attisdropped
     and has_column_privilege('outfoot_api', 'public.consultations'::regclass, a.attnum, 'UPDATE')),
  array['final_decision', 'practitioner_id', 'status', 'version'], 'consultations 수정 열: 담당자·단계·버전 및 T15 결론(확정 트리거 보호)');
select is(
  (select array_agg(a.attname::text order by a.attname) from pg_attribute a
   where a.attrelid = 'public.questionnaire_links'::regclass and a.attnum > 0 and not a.attisdropped
     and has_column_privilege('outfoot_api', 'public.questionnaire_links'::regclass, a.attnum, 'SELECT')),
  array['consultation_id', 'created_at', 'expires_at', 'id', 'issued_by', 'organization_id', 'revoke_reason', 'revoked_at', 'revoked_by', 'submitted_at', 'token_hash', 'updated_at'],
  'questionnaire_links 조회 열: T06은 토큰 해시 제외, T07에서 공개 경로의 해시 조회를 엶');
select is(
  (select array_agg(a.attname::text order by a.attname) from pg_attribute a
   where a.attrelid = 'public.questionnaire_links'::regclass and a.attnum > 0 and not a.attisdropped
     and has_column_privilege('outfoot_api', 'public.questionnaire_links'::regclass, a.attnum, 'INSERT')),
  array['consultation_id', 'expires_at', 'id', 'issued_by', 'organization_id', 'token_hash'], 'questionnaire_links 추가 열: 폐기·제출 제외');
select is(
  (select array_agg(a.attname::text order by a.attname) from pg_attribute a
   where a.attrelid = 'public.questionnaire_links'::regclass and a.attnum > 0 and not a.attisdropped
     and has_column_privilege('outfoot_api', 'public.questionnaire_links'::regclass, a.attnum, 'UPDATE')),
  array['revoke_reason', 'revoked_at', 'revoked_by', 'submitted_at'], 'questionnaire_links 수정 열: 폐기 시각·폐기자·사유(T06)와 제출 시각(T07)뿐');
select ok(not has_table_privilege('outfoot_api', 'public.questionnaire_links', 'DELETE') and not has_table_privilege('outfoot_api', 'public.consultations', 'DELETE'),
  '상담·링크 삭제 권한 없음');
select is((select count(*)::int from pg_roles r where r.rolname in ('anon', 'authenticated', 'service_role', 'outfoot_api')
    and has_function_privilege(r.rolname, 'public.consultations_check_transition()', 'execute')),
  0, '단계 전이 트리거 함수는 Data API 역할·서버 역할이 직접 실행 불가');

-- 검사용 합성 행(되돌림)
insert into public.organizations (id, name) values
  ('00000000-0000-4000-8000-0000000006f1', 'T06 합성 기관'), ('00000000-0000-4000-8000-0000000006f2', 'T06 합성 타기관');
insert into public.app_users (id, organization_id, login_id, display_name, role, status) values
  ('00000000-0000-4000-8000-0000000006a1', '00000000-0000-4000-8000-0000000006f1', 't06.probe.staff', 'T06 합성 시술자', 'PRACTITIONER', 'ACTIVE'),
  ('00000000-0000-4000-8000-0000000006a2', '00000000-0000-4000-8000-0000000006f2', 't06.probe.other', 'T06 합성 타기관 시술자', 'PRACTITIONER', 'ACTIVE'),
  ('00000000-0000-4000-8000-0000000006a3', '00000000-0000-4000-8000-0000000006f1', 't06.probe.staff2', 'T06 합성 시술자 2', 'PRACTITIONER', 'ACTIVE');
insert into public.patients (id, organization_id, name) values
  ('00000000-0000-4000-8000-0000000006b1', '00000000-0000-4000-8000-0000000006f1', 'T06 합성 환자'),
  ('00000000-0000-4000-8000-0000000006b2', '00000000-0000-4000-8000-0000000006f2', 'T06 합성 타기관 환자');
insert into public.consultations (id, organization_id, patient_id, practitioner_id, sequence, status) values
  ('00000000-0000-4000-8000-0000000006c1', '00000000-0000-4000-8000-0000000006f1', '00000000-0000-4000-8000-0000000006b1', '00000000-0000-4000-8000-0000000006a1', 1, 'INTAKE'),
  ('00000000-0000-4000-8000-0000000006c2', '00000000-0000-4000-8000-0000000006f1', '00000000-0000-4000-8000-0000000006b1', '00000000-0000-4000-8000-0000000006a1', 2, 'INTAKE'),
  ('00000000-0000-4000-8000-0000000006c3', '00000000-0000-4000-8000-0000000006f1', '00000000-0000-4000-8000-0000000006b1', '00000000-0000-4000-8000-0000000006a1', 3, 'INTAKE');

-- 3) 단계 전이 트리거(모든 역할): 접수 → 사전질문만, 결론은 바꿀 수 없음, 논리삭제는 영향 없음
select lives_ok($$update public.consultations set status = 'QUESTIONNAIRE' where id = '00000000-0000-4000-8000-0000000006c1'$$, '접수 → 사전질문 허용');
select throws_ok($$update public.consultations set status = 'IN_VISIT' where id = '00000000-0000-4000-8000-0000000006c1'$$, '23514', null, '사전질문 → 방문 상담은 T06에서 거부(T07·T08)');
select throws_ok($$update public.consultations set status = 'FINALIZED' where id = '00000000-0000-4000-8000-0000000006c2'$$, '23514', null, '접수 → 종결 건너뛰기 거부');
select throws_ok($$update public.consultations set status = 'INTAKE' where id = '00000000-0000-4000-8000-0000000006c1'$$, '23514', null, '사전질문 → 접수 되돌리기 거부');
select throws_ok($$update public.consultations set final_decision = 'ON_HOLD' where id = '00000000-0000-4000-8000-0000000006c2'$$, '23514', null, '결론은 최종확정 절차 밖에서 바꿀 수 없음(T15)');
select lives_ok($$update public.consultations set deleted_at = now(), deleted_by = '00000000-0000-4000-8000-0000000006a1', deletion_reason = 'T06 합성 삭제' where id = '00000000-0000-4000-8000-0000000006c3'$$,
  '논리삭제(단계 변경 없음)는 트리거와 무관');

-- 4) 접수 요청 키: 같은 기관에서 유일
select lives_ok($$insert into public.consultations (organization_id, patient_id, practitioner_id, initial_practitioner_id, sequence, create_request_key) values ('00000000-0000-4000-8000-0000000006f1', '00000000-0000-4000-8000-0000000006b1', '00000000-0000-4000-8000-0000000006a1', '00000000-0000-4000-8000-0000000006a1', 4, '00000000-0000-4000-9000-000000000601')$$,
  '요청 키가 있는 접수 저장');
select throws_ok($$insert into public.consultations (organization_id, patient_id, practitioner_id, initial_practitioner_id, sequence, create_request_key) values ('00000000-0000-4000-8000-0000000006f1', '00000000-0000-4000-8000-0000000006b1', '00000000-0000-4000-8000-0000000006a1', '00000000-0000-4000-8000-0000000006a1', 5, '00000000-0000-4000-9000-000000000601')$$,
  '23505', null, '같은 기관 같은 요청 키 거부');

-- 5) 질문지 링크 제약
select throws_ok($$insert into public.questionnaire_links (organization_id, consultation_id, token_hash, issued_by, expires_at) values ('00000000-0000-4000-8000-0000000006f1', '00000000-0000-4000-8000-0000000006c1', 'not-a-hash', '00000000-0000-4000-8000-0000000006a1', now() + interval '72 hours')$$,
  '23514', null, '해시 형식이 아닌 토큰 값(원문 등) 거부');
select throws_ok($$insert into public.questionnaire_links (organization_id, consultation_id, token_hash, issued_by, expires_at) values ('00000000-0000-4000-8000-0000000006f2', '00000000-0000-4000-8000-0000000006c1', repeat('a', 64), '00000000-0000-4000-8000-0000000006a2', now() + interval '72 hours')$$,
  '23503', null, '다른 기관 상담에 링크 연결 거부(복합 외래키)');
select throws_ok($$insert into public.questionnaire_links (organization_id, consultation_id, token_hash, issued_by, expires_at) values ('00000000-0000-4000-8000-0000000006f1', '00000000-0000-4000-8000-0000000006c1', repeat('a', 64), '00000000-0000-4000-8000-0000000006a2', now() + interval '72 hours')$$,
  '23503', null, '다른 기관 직원을 발급자로 거부');
select throws_ok($$insert into public.questionnaire_links (organization_id, consultation_id, token_hash, issued_by, expires_at) values ('00000000-0000-4000-8000-0000000006f1', '00000000-0000-4000-8000-0000000006c1', repeat('a', 64), '00000000-0000-4000-8000-0000000006a1', now())$$,
  '23514', null, '만료 시각이 발급 시각보다 뒤가 아니면 거부');
select lives_ok($$insert into public.questionnaire_links (id, organization_id, consultation_id, token_hash, issued_by, expires_at) values ('00000000-0000-4000-8000-0000000006d1', '00000000-0000-4000-8000-0000000006f1', '00000000-0000-4000-8000-0000000006c1', repeat('b', 64), '00000000-0000-4000-8000-0000000006a1', now() + interval '72 hours')$$,
  '열린 링크 저장');
select throws_ok($$insert into public.questionnaire_links (organization_id, consultation_id, token_hash, issued_by, expires_at) values ('00000000-0000-4000-8000-0000000006f1', '00000000-0000-4000-8000-0000000006c1', repeat('c', 64), '00000000-0000-4000-8000-0000000006a1', now() + interval '72 hours')$$,
  '23505', null, '상담마다 열린 링크는 하나(부분 유일 인덱스)');
select throws_ok($$insert into public.questionnaire_links (organization_id, consultation_id, token_hash, issued_by, expires_at) values ('00000000-0000-4000-8000-0000000006f1', '00000000-0000-4000-8000-0000000006c2', repeat('b', 64), '00000000-0000-4000-8000-0000000006a1', now() + interval '72 hours')$$,
  '23505', null, '토큰 해시는 전역 유일');
select throws_ok($$update public.questionnaire_links set revoked_at = now() where id = '00000000-0000-4000-8000-0000000006d1'$$, '23514', null, '폐기자·사유 없는 폐기 거부');
select throws_ok($$update public.questionnaire_links set revoked_at = now(), revoked_by = '00000000-0000-4000-8000-0000000006a1', revoke_reason = 'EXPIRED' where id = '00000000-0000-4000-8000-0000000006d1'$$,
  '23514', null, '정의하지 않은 폐기 사유 거부');
select throws_ok($$update public.questionnaire_links set revoked_at = now(), revoked_by = '00000000-0000-4000-8000-0000000006a1', revoke_reason = 'REVOKED_BY_STAFF', submitted_at = now() where id = '00000000-0000-4000-8000-0000000006d1'$$,
  '23514', null, '폐기와 제출을 함께 기록하지 않음');

-- 6) 감사 대상 확장과 토큰·링크 키 거부
select lives_ok($$insert into public.audit_logs (organization_id, actor_user_id, action, entity_type, entity_id, metadata) values ('00000000-0000-4000-8000-0000000006f1', '00000000-0000-4000-8000-0000000006a1', 'QUESTIONNAIRE_LINK_ISSUED', 'QUESTIONNAIRE_LINK', gen_random_uuid(), '{"consultationId":"x","ttlHours":"72"}')$$,
  '링크 발급 감사 저장');
select throws_ok($$insert into public.audit_logs (organization_id, actor_user_id, action, entity_type, entity_id, metadata) values ('00000000-0000-4000-8000-0000000006f1', '00000000-0000-4000-8000-0000000006a1', 'QUESTIONNAIRE_LINK_ISSUED', 'QUESTIONNAIRE_LINK', gen_random_uuid(), '{"tokenHash":"x"}')$$,
  '23514', null, '감사 metadata에 tokenHash 키 거부');
select throws_ok($$insert into public.audit_logs (organization_id, actor_user_id, action, entity_type, entity_id, metadata) values ('00000000-0000-4000-8000-0000000006f1', '00000000-0000-4000-8000-0000000006a1', 'QUESTIONNAIRE_LINK_ISSUED', 'QUESTIONNAIRE_LINK', gen_random_uuid(), '{"url":"x"}')$$,
  '23514', null, '감사 metadata에 url 키 거부');
select throws_ok($$insert into public.audit_logs (organization_id, actor_user_id, action, entity_type, entity_id) values ('00000000-0000-4000-8000-0000000006f1', '00000000-0000-4000-8000-0000000006a1', 'CONSULTATION_FINALIZED', 'CONSULTATION', gen_random_uuid())$$,
  '23514', null, '정의하지 않은 상담 작업 거부(확정 감사는 T15)');

-- 7) 서버 역할로 바꿔 실제 동작 확인
grant usage on schema extensions to outfoot_api;
set local role outfoot_api;
select lives_ok($$insert into public.consultations (id, organization_id, patient_id, practitioner_id, initial_practitioner_id, sequence, create_request_key) values ('00000000-0000-4000-8000-0000000006c5', '00000000-0000-4000-8000-0000000006f1', '00000000-0000-4000-8000-0000000006b1', '00000000-0000-4000-8000-0000000006a1', '00000000-0000-4000-8000-0000000006a1', 6, '00000000-0000-4000-9000-000000000602')$$,
  '서버 역할: 접수(단계는 기본값 INTAKE)');
select is((select status from public.consultations where id = '00000000-0000-4000-8000-0000000006c5'), 'INTAKE'::text, '서버 역할: 접수 단계 기본값');
select throws_ok($$insert into public.consultations (organization_id, patient_id, practitioner_id, sequence, status) values ('00000000-0000-4000-8000-0000000006f1', '00000000-0000-4000-8000-0000000006b1', '00000000-0000-4000-8000-0000000006a1', 7, 'FINALIZED')$$,
  '42501', null, '서버 역할: 단계 지정 접수 거부(열 권한 없음)');
select throws_ok($$insert into public.consultations (organization_id, patient_id, practitioner_id, sequence) values ('00000000-0000-4000-8000-0000000006f1', '00000000-0000-4000-8000-0000000006b2', '00000000-0000-4000-8000-0000000006a1', 1)$$,
  '23503', null, '서버 역할: 다른 기관 환자로 접수 거부(복합 외래키)');
with changed as (insert into public.consultations (organization_id, patient_id, practitioner_id, initial_practitioner_id, sequence, create_request_key) values ('00000000-0000-4000-8000-0000000006f1', '00000000-0000-4000-8000-0000000006b1', '00000000-0000-4000-8000-0000000006a1', '00000000-0000-4000-8000-0000000006a1', 8, '00000000-0000-4000-9000-000000000602')
  on conflict (organization_id, create_request_key) where create_request_key is not null do nothing returning 1)
select is((select count(*)::int from changed), 0, '서버 역할: 같은 요청 키 재전송은 추가하지 않음(on conflict do nothing)');
with changed as (update public.consultations set status = 'QUESTIONNAIRE', version = version + 1 where id = '00000000-0000-4000-8000-0000000006c5' and version = 1 returning 1)
select is((select count(*)::int from changed), 1, '서버 역할: 접수 → 사전질문(버전 일치) 1행');
with changed as (update public.consultations set practitioner_id = '00000000-0000-4000-8000-0000000006a1' where id = '00000000-0000-4000-8000-0000000006c3' returning 1)
select is((select count(*)::int from changed), 0, '서버 역할: 논리삭제된 상담 수정 0행(정책)');
select throws_ok($$update public.consultations set sequence = 99 where id = '00000000-0000-4000-8000-0000000006c5'$$, '42501', null, '서버 역할: 회차 변경 거부');
select throws_ok($$update public.consultations set status = 'IN_VISIT' where id = '00000000-0000-4000-8000-0000000006c5'$$, '23514', null, '서버 역할: 방문 상담으로 건너뛰기 거부(트리거)');
select lives_ok($$insert into public.questionnaire_links (id, organization_id, consultation_id, token_hash, issued_by, expires_at) values ('00000000-0000-4000-8000-0000000006d5', '00000000-0000-4000-8000-0000000006f1', '00000000-0000-4000-8000-0000000006c5', repeat('e', 64), '00000000-0000-4000-8000-0000000006a1', now() + make_interval(hours => 72))$$,
  '서버 역할: 링크 발급(해시만)');
select lives_ok($$select token_hash from public.questionnaire_links limit 1$$, '서버 역할: 토큰 해시 조회(T06은 거부, T07 공개 경로에서 엶)');
select throws_ok($$update public.questionnaire_links set revoke_reason = 'REISSUED' where id = '00000000-0000-4000-8000-0000000006d5'$$, '42501', null, '서버 역할: 폐기 시각 없이 사유만 바꾸기 거부(정책)');
with changed as (update public.questionnaire_links set revoked_at = now(), revoked_by = '00000000-0000-4000-8000-0000000006a1', revoke_reason = 'REVOKED_BY_STAFF' where id = '00000000-0000-4000-8000-0000000006d5' and revoked_at is null returning 1)
select is((select count(*)::int from changed), 1, '서버 역할: 열린 링크 폐기 1행');
with changed as (update public.questionnaire_links set revoke_reason = 'REISSUED' where id = '00000000-0000-4000-8000-0000000006d5' returning 1)
select is((select count(*)::int from changed), 0, '서버 역할: 이미 폐기된 링크 수정 0행(되돌리기·사유 변경 불가)');
select throws_ok($$insert into public.questionnaire_links (organization_id, consultation_id, token_hash, issued_by, expires_at, submitted_at) values ('00000000-0000-4000-8000-0000000006f1', '00000000-0000-4000-8000-0000000006c5', repeat('f', 64), '00000000-0000-4000-8000-0000000006a1', now() + interval '1 hour', now())$$,
  '42501', null, '서버 역할: 제출 시각 기록 거부(T07)');
select throws_ok($$delete from public.questionnaire_links$$, '42501', null, '서버 역할: 링크 삭제 거부');
reset role;

-- 8) 검토 보완: 요청 키 재전송 판정용 최초 담당자(불변). 요청 키 행에는 반드시 있고, 같은 기관 직원이며, 서버 역할은 접수 때만 쓰고 바꿀 수 없습니다.
select col_type_is('public', 'consultations', 'initial_practitioner_id', 'uuid', '최초 담당자 열(uuid)');
select is((select count(*)::int from pg_roles r where r.rolname in ('anon', 'authenticated', 'service_role')
    and has_column_privilege(r.rolname, 'public.consultations', 'initial_practitioner_id', 'SELECT, INSERT, UPDATE, REFERENCES')),
  0, 'Data API 역할은 최초 담당자 열 권한 없음');
select is((select count(*)::int from public.consultations where create_request_key is null and initial_practitioner_id is not null and organization_id = '00000000-0000-4000-8000-000000000001'),
  0, '요청 키 없는 seed 상담은 최초 담당자 없음(null 유지)');
select throws_ok($$insert into public.consultations (organization_id, patient_id, practitioner_id, sequence, create_request_key) values ('00000000-0000-4000-8000-0000000006f1', '00000000-0000-4000-8000-0000000006b1', '00000000-0000-4000-8000-0000000006a1', 9, '00000000-0000-4000-9000-000000000603')$$,
  '23514', null, '요청 키가 있는데 최초 담당자가 없으면 거부');
select throws_ok($$insert into public.consultations (organization_id, patient_id, practitioner_id, initial_practitioner_id, sequence, create_request_key) values ('00000000-0000-4000-8000-0000000006f1', '00000000-0000-4000-8000-0000000006b1', '00000000-0000-4000-8000-0000000006a1', '00000000-0000-4000-8000-0000000006a2', 9, '00000000-0000-4000-9000-000000000603')$$,
  '23503', null, '다른 기관 직원을 최초 담당자로 거부(복합 외래키)');
set local role outfoot_api;
select throws_ok($$insert into public.consultations (organization_id, patient_id, practitioner_id, initial_practitioner_id, sequence, create_request_key) values ('00000000-0000-4000-8000-0000000006f1', '00000000-0000-4000-8000-0000000006b1', '00000000-0000-4000-8000-0000000006a1', '00000000-0000-4000-8000-0000000006a3', 9, '00000000-0000-4000-9000-000000000603')$$,
  '42501', null, '서버 역할: 접수 때 담당자와 다른 최초 담당자 거부(정책)');
select throws_ok($$update public.consultations set initial_practitioner_id = '00000000-0000-4000-8000-0000000006a3' where id = '00000000-0000-4000-8000-0000000006c5'$$,
  '42501', null, '서버 역할: 최초 담당자 변경 거부(수정 권한 없음)');
with changed as (update public.consultations set practitioner_id = '00000000-0000-4000-8000-0000000006a3', version = version + 1 where id = '00000000-0000-4000-8000-0000000006c5' returning 1)
select is((select count(*)::int from changed), 1, '서버 역할: 담당자 변경 1행');
select is((select practitioner_id::text || '/' || initial_practitioner_id::text from public.consultations where id = '00000000-0000-4000-8000-0000000006c5'),
  '00000000-0000-4000-8000-0000000006a3/00000000-0000-4000-8000-0000000006a1', '서버 역할: 담당자 변경 뒤에도 최초 담당자는 그대로(재전송 판정 기준)');
reset role;
select is((select count(*)::int from pg_policies where schemaname = 'public' and tablename = 'consultations' and policyname = 'consultations_insert_for_api'
    and with_check like '%initial_practitioner_id%'), 1, '접수 정책에 최초 담당자 조건 포함');

select * from finish();
rollback;
