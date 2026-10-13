-- T08 검사(pgTAP): 최소 권한·기관/담당자·원답 참조·추가 개정·단계 전이·원본 보존.
-- 실행: npm run db:test. 합성 행만 트랜잭션 안에서 만들고 마지막에 되돌립니다.
begin;
create extension if not exists pgtap with schema extensions;
select plan(53);

select has_table('public', 'visit_records', '방문 개정 테이블');
select ok((select relrowsecurity from pg_class where oid = 'public.visit_records'::regclass), 'visit_records RLS 켜짐');
select is((select count(*)::int from pg_roles r where r.rolname in ('anon', 'authenticated', 'service_role')
  and (has_table_privilege(r.rolname, 'public.visit_records', 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN')
    or has_any_column_privilege(r.rolname, 'public.visit_records', 'SELECT, INSERT, UPDATE, REFERENCES'))), 0, 'Data API 실효 권한 없음');
select is((select array_agg(cmd order by cmd) from pg_policies where schemaname = 'public' and tablename = 'visit_records'
  and roles = array['outfoot_api']::name[]), array['INSERT', 'SELECT'], '서버 역할 조회·추가 정책뿐');
select is((select count(*)::int from pg_roles r cross join (values ('public.visit_records_immutable()'), ('public.visit_records_check_insert()')) f(name)
  where r.rolname in ('anon', 'authenticated', 'service_role', 'outfoot_api') and has_function_privilege(r.rolname, f.name, 'execute')),
  0, '방문 트리거는 Data API·서버 역할이 직접 실행 불가');
select is((select array_agg(a.attname::text order by a.attname) from pg_attribute a
  where a.attrelid = 'public.visit_records'::regclass and a.attnum > 0 and not a.attisdropped
    and has_column_privilege('outfoot_api', 'public.visit_records'::regclass, a.attnum, 'INSERT')),
  array['additional_answers', 'completion_state', 'confirmations', 'confirmed_types', 'consultation_id', 'definition_version', 'fields', 'organization_id', 'recorded_by', 'submission_id', 'version'],
  '방문 추가는 payload·참조·개정·기록자 열만(ID·시각은 DB 기본값)');
select is((select array_agg(a.attname::text order by a.attname) from pg_attribute a
  where a.attrelid = 'public.visit_records'::regclass and a.attnum > 0 and not a.attisdropped
    and has_column_privilege('outfoot_api', 'public.visit_records'::regclass, a.attnum, 'SELECT')),
  array['additional_answers', 'completion_state', 'confirmations', 'confirmed_types', 'consultation_id', 'created_at', 'definition_version', 'fields', 'id', 'organization_id', 'recorded_by', 'submission_id', 'version'],
  '방문 조회 열은 저장 snapshot');
select ok(not has_any_column_privilege('outfoot_api', 'public.visit_records', 'UPDATE') and not has_table_privilege('outfoot_api', 'public.visit_records', 'DELETE'),
  '서버 역할 방문 수정·삭제 없음');
select ok(has_column_privilege('outfoot_api', 'public.questionnaire_submissions', 'answers', 'SELECT'), '직원 조회용 원답 열 권한');
select ok(not has_any_column_privilege('outfoot_api', 'public.consultation_concern_types', 'UPDATE')
  and not has_table_privilege('outfoot_api', 'public.consultation_concern_types', 'DELETE')
  and not has_column_privilege('outfoot_api', 'public.consultation_concern_types', 'recorded_by', 'INSERT'), '기존 상담 유형 변경 권한을 늘리지 않음');

-- 기관·담당자·제출 상태가 서로 다른 합성 상담. 기존 seed와 겹치지 않습니다.
insert into public.organizations (id, name) values
  ('00000000-0000-4000-8000-0000000008f1', 'T08 합성 기관'),
  ('00000000-0000-4000-8000-0000000008f2', 'T08 합성 다른 기관');
insert into public.app_users (id, organization_id, login_id, display_name, role, status) values
  ('00000000-0000-4000-8000-0000000008a1', '00000000-0000-4000-8000-0000000008f1', 't08.probe.owner', 'T08 담당', 'PRACTITIONER', 'ACTIVE'),
  ('00000000-0000-4000-8000-0000000008a2', '00000000-0000-4000-8000-0000000008f1', 't08.probe.other', 'T08 비담당', 'PRACTITIONER', 'ACTIVE'),
  ('00000000-0000-4000-8000-0000000008a3', '00000000-0000-4000-8000-0000000008f1', 't08.probe.admin', 'T08 관리자', 'ADMIN', 'ACTIVE'),
  ('00000000-0000-4000-8000-0000000008a4', '00000000-0000-4000-8000-0000000008f1', 't08.probe.inactive', 'T08 비활성', 'ADMIN', 'INACTIVE'),
  ('00000000-0000-4000-8000-0000000008a5', '00000000-0000-4000-8000-0000000008f2', 't08.probe.foreign', 'T08 타기관', 'ADMIN', 'ACTIVE');
insert into public.patients (id, organization_id, name) values
  ('00000000-0000-4000-8000-0000000008b1', '00000000-0000-4000-8000-0000000008f1', 'T08 합성 환자');
insert into public.consultations (id, organization_id, patient_id, practitioner_id, sequence, status) values
  ('00000000-0000-4000-8000-0000000008c1', '00000000-0000-4000-8000-0000000008f1', '00000000-0000-4000-8000-0000000008b1', '00000000-0000-4000-8000-0000000008a1', 1, 'QUESTIONNAIRE'),
  ('00000000-0000-4000-8000-0000000008c2', '00000000-0000-4000-8000-0000000008f1', '00000000-0000-4000-8000-0000000008b1', '00000000-0000-4000-8000-0000000008a1', 2, 'QUESTIONNAIRE'),
  ('00000000-0000-4000-8000-0000000008c3', '00000000-0000-4000-8000-0000000008f1', '00000000-0000-4000-8000-0000000008b1', '00000000-0000-4000-8000-0000000008a1', 3, 'FINALIZED');
insert into public.questionnaire_links (id, organization_id, consultation_id, token_hash, issued_by, expires_at) values
  ('00000000-0000-4000-8000-0000000008d1', '00000000-0000-4000-8000-0000000008f1', '00000000-0000-4000-8000-0000000008c1', repeat('8', 64), '00000000-0000-4000-8000-0000000008a1', now() + interval '72 hours');
insert into public.questionnaire_submissions (id, organization_id, consultation_id, link_id, definition_version, submission_key, answers) values
  ('00000000-0000-4000-8000-0000000008e1', '00000000-0000-4000-8000-0000000008f1', '00000000-0000-4000-8000-0000000008c1', '00000000-0000-4000-8000-0000000008d1', 'v1-draft-2026-10-07', gen_random_uuid(), '{"C01":["NAIL"],"C02":"T08 합성 원답"}');
update public.questionnaire_links set submitted_at = now() where id = '00000000-0000-4000-8000-0000000008d1';
insert into public.consultation_concern_types (organization_id, consultation_id, source, concern_type) values
  ('00000000-0000-4000-8000-0000000008f1', '00000000-0000-4000-8000-0000000008c1', 'PATIENT_SELECTED', 'NAIL');

-- 테스트 입력 조립만 하는 임시 함수. SECURITY INVOKER이며 INSERT는 실제 현재 역할 권한·정책·트리거를 모두 거칩니다.
create function pg_temp.t08_insert(
  revision integer default 1,
  actor uuid default '00000000-0000-4000-8000-0000000008a1',
  consultation uuid default '00000000-0000-4000-8000-0000000008c1',
  organization uuid default '00000000-0000-4000-8000-0000000008f1',
  submission uuid default '00000000-0000-4000-8000-0000000008e1',
  definition text default 'v1-draft-2026-10-07',
  completion text default 'DRAFT',
  types text[] default array['NAIL'],
  field_values jsonb default '{"V02":"T08 합성 방문값"}',
  added_answers jsonb default '{}',
  checked_answers jsonb default '{}'
) returns void language plpgsql as $$
begin
  insert into public.visit_records (organization_id, consultation_id, submission_id, definition_version, version, recorded_by,
    completion_state, confirmed_types, fields, additional_answers, confirmations)
  values (organization, consultation, submission, definition, revision, actor, completion, types, field_values, added_answers, checked_answers);
end;
$$;

grant usage on schema extensions to outfoot_api;
set local role outfoot_api;
select throws_ok($$update public.consultations set status = 'IN_VISIT' where id = '00000000-0000-4000-8000-0000000008c2'$$,
  '23514', null, '미제출 상담의 방문 전이 거부');
select throws_ok($$update public.consultations set status = 'IN_VISIT' where id = '00000000-0000-4000-8000-0000000008c1'$$,
  '23514', null, '제출만 있고 방문 snapshot 없으면 전이 거부');
select throws_ok($$select pg_temp.t08_insert(consultation => '00000000-0000-4000-8000-0000000008c2')$$,
  '23514', null, '미제출 상담에 다른 상담 원답을 연결해 저장 거부');
select throws_ok($$select pg_temp.t08_insert(organization => '00000000-0000-4000-8000-0000000008f2')$$,
  '23514', null, '다른 기관 상담 연결 거부');
select throws_ok($$select pg_temp.t08_insert(actor => '00000000-0000-4000-8000-0000000008a5')$$,
  '23514', null, '다른 기관 기록자 거부');
select throws_ok($$select pg_temp.t08_insert(actor => '00000000-0000-4000-8000-0000000008a2')$$,
  '23514', null, '담당자가 아닌 시술자 기록 거부');
select throws_ok($$select pg_temp.t08_insert(actor => '00000000-0000-4000-8000-0000000008a4')$$,
  '23514', null, '비활성 기록자 거부');
select throws_ok($$select pg_temp.t08_insert(definition => 'other-version')$$,
  '23514', null, '제출 정의 버전과 다른 방문 버전 거부');
select throws_ok($$select pg_temp.t08_insert(consultation => '00000000-0000-4000-8000-0000000008c3')$$,
  '23514', null, '종결 상담 방문 저장 거부');
select throws_ok($$select pg_temp.t08_insert(revision => 2)$$, '23514', null, '첫 개정은 1부터 시작');
select throws_ok($$select pg_temp.t08_insert(types => array['PAIN_INSOLE'])$$, '23514', null, '환자 선택 발톱을 제거한 확인 유형 거부');
select throws_ok($$select pg_temp.t08_insert(types => array['NAIL', 'NAIL'])$$, '23514', null, '유형 중복 거부');
select throws_ok($$select pg_temp.t08_insert(types => array['NAIL', 'BOTH'])$$, '23514', null, '정의되지 않은 복합 유형 거부');
select throws_ok($$select pg_temp.t08_insert(completion => 'APPROVED')$$, '23514', null, '알 수 없는 완료 상태 거부');
select throws_ok($$select pg_temp.t08_insert(field_values => '[]')$$, '23514', null, '방문 입력은 JSON 객체');
select throws_ok($$select pg_temp.t08_insert(added_answers => '[]')$$, '23514', null, '추가 분기 답변은 JSON 객체');
select throws_ok($$select pg_temp.t08_insert(checked_answers => '[]')$$, '23514', null, '원답 확인값은 JSON 객체');
select lives_ok($$select pg_temp.t08_insert()$$, '담당자가 첫 방문 snapshot 추가');
select lives_ok($$update public.consultations set status = 'IN_VISIT', version = version + 1 where id = '00000000-0000-4000-8000-0000000008c1'$$,
  '제출·방문 저장 뒤 방문 단계 전이');
select is((select version from public.consultations where id = '00000000-0000-4000-8000-0000000008c1'), 2, '상담 입력 버전 증가');
select throws_ok($$select pg_temp.t08_insert()$$, '23514', null, '기존 개정 번호 재사용 거부');
select throws_ok($$select pg_temp.t08_insert(revision => 3)$$, '23514', null, '개정 번호 건너뛰기 거부');
select lives_ok($$select pg_temp.t08_insert(revision => 2, actor => '00000000-0000-4000-8000-0000000008a3', types => array['NAIL', 'PAIN_INSOLE'], field_values => '{"V02":"T08 변경 방문값"}')$$,
  '관리자가 두 번째 snapshot에 추가 유형 기록');
select is((select fields ->> 'V02' from public.visit_records where consultation_id = '00000000-0000-4000-8000-0000000008c1' and version = 1),
  'T08 합성 방문값', '이전 방문값 보존');
select is((select answers ->> 'C02' from public.questionnaire_submissions where id = '00000000-0000-4000-8000-0000000008e1'), 'T08 합성 원답', '환자 원답 보존');
select is((select array_agg(concern_type order by concern_type) from public.consultation_concern_types where consultation_id = '00000000-0000-4000-8000-0000000008c1' and source = 'PATIENT_SELECTED'),
  array['NAIL'], '환자 원선택 보존');
select throws_ok($$update public.visit_records set fields = '{}'$$, '42501', null, '서버 역할 방문 UPDATE 거부');
select throws_ok($$delete from public.visit_records$$, '42501', null, '서버 역할 방문 DELETE 거부');
select throws_ok($$update public.consultations set status = 'ANALYSIS_REVIEW' where id = '00000000-0000-4000-8000-0000000008c1'$$,
  '23514', null, '분석검토 단계 우회 거부');
select throws_ok($$update public.consultations set status = 'FINALIZED' where id = '00000000-0000-4000-8000-0000000008c1'$$,
  '23514', null, '최종확정 단계 우회 거부');
select lives_ok($$insert into public.audit_logs (organization_id, actor_user_id, action, entity_type, entity_id, metadata)
  values ('00000000-0000-4000-8000-0000000008f1', '00000000-0000-4000-8000-0000000008a1', 'VISIT_SAVED', 'CONSULTATION', '00000000-0000-4000-8000-0000000008c1', '{"revision":"2","completionState":"DRAFT","fieldIds":"V02"}')$$,
  '방문 감사는 개정·상태·필드 ID만');
select throws_ok($$insert into public.audit_logs (organization_id, actor_user_id, action, entity_type, entity_id, metadata)
  values ('00000000-0000-4000-8000-0000000008f1', '00000000-0000-4000-8000-0000000008a1', 'VISIT_SAVED', 'CONSULTATION', '00000000-0000-4000-8000-0000000008c1', '{"revision":"2","completionState":"DRAFT","fieldIds":"V02","confirmations":{}}')$$,
  '23514', null, '감사에 확인값 저장 거부');
select lives_ok($$insert into public.audit_logs (organization_id, actor_user_id, action, entity_type, entity_id, metadata)
  values ('00000000-0000-4000-8000-0000000008f1', '00000000-0000-4000-8000-0000000008a1', 'PATIENT_UPDATED', 'PATIENT', '00000000-0000-4000-8000-0000000008b1', '{"fields":"name,phone"}')$$,
  '기존 T05 환자 감사의 fields(변경 항목 이름) 허용 유지');
select throws_ok($$insert into public.audit_logs (organization_id, actor_user_id, action, entity_type, entity_id, metadata)
  values ('00000000-0000-4000-8000-0000000008f1', '00000000-0000-4000-8000-0000000008a1', 'VISIT_SAVED', 'CONSULTATION', '00000000-0000-4000-8000-0000000008c1', '{"revision":"2","completionState":"DRAFT","fieldIds":"V02","fields":"V02"}')$$,
  '23514', null, '방문 감사에서는 기존 fields 키도 거부(fieldIds만)');
select throws_ok($$insert into public.audit_logs (organization_id, actor_user_id, action, entity_type, entity_id, metadata)
  values ('00000000-0000-4000-8000-0000000008f1', '00000000-0000-4000-8000-0000000008a1', 'VISIT_SAVED', 'CONSULTATION', '00000000-0000-4000-8000-0000000008c1', '{"revision":"2","completionState":"DRAFT","fieldIds":"V02","extra":{"V02":"합성 내용"}}')$$,
  '23514', null, '방문 감사에 미정의 추가 키 거부');
select throws_ok($$insert into public.audit_logs (organization_id, actor_user_id, action, entity_type, entity_id, metadata)
  values ('00000000-0000-4000-8000-0000000008f1', '00000000-0000-4000-8000-0000000008a1', 'VISIT_SAVED', 'CONSULTATION', '00000000-0000-4000-8000-0000000008c1', '{"revision":"2","completionState":"DRAFT","fieldIds":{"V02":"합성 내용"}}')$$,
  '23514', null, '허용 키 안에 방문 내용을 중첩해도 거부');
select throws_ok($$insert into public.audit_logs (organization_id, actor_user_id, action, entity_type, entity_id, metadata)
  values ('00000000-0000-4000-8000-0000000008f1', '00000000-0000-4000-8000-0000000008a1', 'VISIT_SAVED', 'CONSULTATION', '00000000-0000-4000-8000-0000000008c1', '{"completionState":"DRAFT","fieldIds":"V02"}')$$,
  '23514', null, '방문 감사 필수 개정 누락도 거부(SQL null check 우회 없음)');
reset role;

select throws_ok($$update public.visit_records set fields = '{}' where consultation_id = '00000000-0000-4000-8000-0000000008c1'$$,
  '23514', null, '소유자도 방문 snapshot 수정 거부');
update public.organizations set status = 'INACTIVE' where id = '00000000-0000-4000-8000-0000000008f1';
select throws_ok($$select pg_temp.t08_insert(revision => 3)$$, '23514', null, '비활성 기관 기록 거부');
update public.organizations set status = 'ACTIVE' where id = '00000000-0000-4000-8000-0000000008f1';
update public.consultations set deleted_at = now(), deleted_by = '00000000-0000-4000-8000-0000000008a3', deletion_reason = '합성 삭제 검사'
  where id = '00000000-0000-4000-8000-0000000008c1';
select throws_ok($$select pg_temp.t08_insert(revision => 3)$$, '23514', null, '삭제된 상담 기록 거부');
select is((select count(*)::int from public.visit_records where organization_id = '00000000-0000-4000-8000-0000000008f1'), 2, '허용된 두 개정만 남음');
select is((select count(*)::int from public.consultations where organization_id = '00000000-0000-4000-8000-000000000001'), 7, 'seed 상담 7개 보존');
select is((select count(*)::int from public.visit_records where organization_id = '00000000-0000-4000-8000-000000000001'), 0, 'seed에 방문 완료를 만들어 넣지 않음');

select * from finish();
rollback;
