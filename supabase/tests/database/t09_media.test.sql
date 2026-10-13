-- T09 합성 pgTAP. 원본/개정/기관/권한/제출 binding을 검사하고 모든 fixture를 마지막에 rollback합니다.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

select has_table('public', 'media_assets', '파일 메타데이터');
select has_table('public', 'media_assessments', '품질 이력');
select has_table('public', 'footprint_slot_records', '미제공 이력');
select is((select count(*)::int from pg_class where oid in ('public.media_assets'::regclass, 'public.media_assessments'::regclass,
  'public.footprint_slot_records'::regclass) and relrowsecurity), 3, '세 테이블 RLS');
select is((select count(*)::int from pg_roles r cross join (values ('public.media_assets'), ('public.media_assessments'), ('public.footprint_slot_records')) t(name)
  where r.rolname in ('anon', 'authenticated', 'service_role') and (has_table_privilege(r.rolname, t.name, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN')
    or has_any_column_privilege(r.rolname, t.name, 'SELECT, INSERT, UPDATE, REFERENCES'))), 0, 'Data API 실효 권한 없음');
select is((select count(*)::int from pg_policies where schemaname = 'public' and tablename in ('media_assets', 'media_assessments', 'footprint_slot_records')
  and roles <> array['outfoot_api']::name[]), 0, '브라우저 RLS 정책 없음');
select is((select count(*)::int from (values ('public.media_assets'), ('public.media_assessments'), ('public.footprint_slot_records')) t(name)
  where has_table_privilege('outfoot_api', t.name, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN')), 0, '서버 역할은 열별 권한만');
select is((select array_agg(a.attname::text order by a.attname) from pg_attribute a where a.attrelid = 'public.media_assets'::regclass and a.attnum > 0 and not a.attisdropped
  and has_column_privilege('outfoot_api', a.attrelid, a.attnum, 'UPDATE')),
  array['completed_at', 'height', 'state', 'submission_id', 'version', 'width'], '변경 권한은 상태·검증·제출 연결뿐');
select ok(not has_any_column_privilege('outfoot_api', 'public.media_assessments', 'UPDATE')
  and not has_any_column_privilege('outfoot_api', 'public.footprint_slot_records', 'UPDATE'), '개정 덮어쓰기 권한 없음');
select is((select count(*)::int from pg_roles r cross join (values ('public.media_assets_check_write()'), ('public.media_records_check_insert()'), ('public.media_records_immutable()')) f(name)
  where r.rolname in ('anon', 'authenticated', 'service_role', 'outfoot_api') and has_function_privilege(r.rolname, f.name, 'execute')), 0, '트리거 직접 실행 권한 없음');
select is((select count(*)::int from storage.buckets where id in ('outfoot-quarantine', 'outfoot-media') and not public and file_size_limit = 10485760
  and cardinality(allowed_mime_types) = 3 and allowed_mime_types @> array['image/jpeg', 'image/png', 'image/webp']::text[]), 2, '두 private bucket 크기·MIME 제한');

insert into public.organizations (id, name) values
  ('00000000-0000-4000-8000-0000000009f1', 'T09 합성 기관'), ('00000000-0000-4000-8000-0000000009f2', 'T09 다른 기관');
insert into public.app_users (id, organization_id, login_id, display_name, role, status) values
  ('00000000-0000-4000-8000-0000000009a1', '00000000-0000-4000-8000-0000000009f1', 't09.probe.owner', 'T09 담당', 'PRACTITIONER', 'ACTIVE'),
  ('00000000-0000-4000-8000-0000000009a2', '00000000-0000-4000-8000-0000000009f1', 't09.probe.other', 'T09 비담당', 'PRACTITIONER', 'ACTIVE'),
  ('00000000-0000-4000-8000-0000000009a3', '00000000-0000-4000-8000-0000000009f1', 't09.probe.admin', 'T09 관리자', 'ADMIN', 'ACTIVE'),
  ('00000000-0000-4000-8000-0000000009a4', '00000000-0000-4000-8000-0000000009f1', 't09.probe.inactive', 'T09 비활성', 'ADMIN', 'INACTIVE'),
  ('00000000-0000-4000-8000-0000000009a5', '00000000-0000-4000-8000-0000000009f2', 't09.probe.foreign', 'T09 타기관', 'ADMIN', 'ACTIVE');
insert into public.patients (id, organization_id, name) values ('00000000-0000-4000-8000-0000000009b1', '00000000-0000-4000-8000-0000000009f1', 'T09 합성 환자');
insert into public.consultations (id, organization_id, patient_id, practitioner_id, sequence, status) values
  ('00000000-0000-4000-8000-0000000009c1', '00000000-0000-4000-8000-0000000009f1', '00000000-0000-4000-8000-0000000009b1', '00000000-0000-4000-8000-0000000009a1', 1, 'QUESTIONNAIRE'),
  ('00000000-0000-4000-8000-0000000009c2', '00000000-0000-4000-8000-0000000009f1', '00000000-0000-4000-8000-0000000009b1', '00000000-0000-4000-8000-0000000009a1', 2, 'QUESTIONNAIRE'),
  ('00000000-0000-4000-8000-0000000009c3', '00000000-0000-4000-8000-0000000009f1', '00000000-0000-4000-8000-0000000009b1', '00000000-0000-4000-8000-0000000009a1', 3, 'FINALIZED'),
  ('00000000-0000-4000-8000-0000000009c4', '00000000-0000-4000-8000-0000000009f1', '00000000-0000-4000-8000-0000000009b1', '00000000-0000-4000-8000-0000000009a1', 4, 'QUESTIONNAIRE');
insert into public.questionnaire_links (id, organization_id, consultation_id, token_hash, issued_by, expires_at) values
  ('00000000-0000-4000-8000-0000000009d1', '00000000-0000-4000-8000-0000000009f1', '00000000-0000-4000-8000-0000000009c1', repeat('9', 64), '00000000-0000-4000-8000-0000000009a1', now() + interval '72 hours'),
  ('00000000-0000-4000-8000-0000000009d2', '00000000-0000-4000-8000-0000000009f1', '00000000-0000-4000-8000-0000000009c2', repeat('a9', 32), '00000000-0000-4000-8000-0000000009a1', now() + interval '72 hours'),
  -- now()에는 유효하지만 현재 벽시계에는 만료된 링크. 트랜잭션 시작 뒤의 시간 경과를 별도 대기 없이 검사합니다.
  ('00000000-0000-4000-8000-0000000009d3', '00000000-0000-4000-8000-0000000009f1', '00000000-0000-4000-8000-0000000009c4', repeat('b9', 32), '00000000-0000-4000-8000-0000000009a1', now() + interval '1 microsecond');

-- SECURITY INVOKER fixture 조립기. 실제 권한·RLS·트리거를 우회하지 않습니다.
create function pg_temp.t09_reserve(
  asset uuid default gen_random_uuid(), request uuid default gen_random_uuid(),
  org uuid default '00000000-0000-4000-8000-0000000009f1', consult uuid default '00000000-0000-4000-8000-0000000009c1',
  actor uuid default '00000000-0000-4000-8000-0000000009a1', link uuid default null,
  kind text default 'FOOT_PHOTO', side text default 'UNSPECIFIED', toe smallint default null,
  mime text default 'image/png', bytes integer default 100, digest text default repeat('a', 64), replace_id uuid default null,
  quarantine_prefix text default '', object_prefix text default ''
) returns void language plpgsql as $$
begin
  insert into public.media_assets (id, organization_id, consultation_id, source, uploaded_by, questionnaire_link_id, request_key,
    media_type, laterality, toe_number, mime_type, size_bytes, checksum, replace_asset_id, quarantine_bucket, quarantine_path, object_bucket, object_path)
  values (asset, org, consult, case when link is null then 'STAFF' else 'QUESTIONNAIRE' end, case when link is null then actor end, link, request,
    kind, side, toe, mime, bytes, digest, replace_id, 'outfoot-quarantine', quarantine_prefix || org || '/' || consult || '/' || asset,
    'outfoot-media', object_prefix || org || '/' || consult || '/' || asset || '/' || gen_random_uuid());
end;
$$;
create function pg_temp.t09_complete(asset uuid, w integer default 100, h integer default 200) returns void language plpgsql as $$
begin
  update public.media_assets set state = 'READY', version = version + 1, width = w, height = h, completed_at = now() where id = asset;
end;
$$;
create function pg_temp.t09_assess(
  asset uuid default '00000000-0000-4000-8000-000000000911', revision integer default 1, value text default 'USABLE', note text default null,
  actor uuid default '00000000-0000-4000-8000-0000000009a1', org uuid default '00000000-0000-4000-8000-0000000009f1'
) returns void language plpgsql as $$
begin
  insert into public.media_assessments (organization_id, consultation_id, media_id, quality, reason, version, recorded_by)
  values (org, '00000000-0000-4000-8000-0000000009c1', asset, value, note, revision, actor);
end;
$$;
create function pg_temp.t09_slot(revision integer default 1, value text default 'NOT_PROVIDED', note text default null, side text default 'RIGHT',
  actor uuid default '00000000-0000-4000-8000-0000000009a1') returns void language plpgsql as $$
begin
  insert into public.footprint_slot_records (organization_id, consultation_id, laterality, state, reason, version, recorded_by)
  values ('00000000-0000-4000-8000-0000000009f1', '00000000-0000-4000-8000-0000000009c1', side, value, note, revision, actor);
end;
$$;
create function pg_temp.t09_complete_check(asset uuid) returns void language plpgsql as $$
begin
  perform pg_temp.t09_complete(asset);
  set constraints public.media_assets_ready_footprint_key immediate;
end;
$$;
create function pg_temp.t09_replace() returns void language plpgsql as $$
begin
  set constraints public.media_assets_ready_footprint_key deferred;
  perform pg_temp.t09_complete('00000000-0000-4000-8000-000000000914');
  update public.media_assets set state = 'REPLACED', version = version + 1 where id = '00000000-0000-4000-8000-000000000913';
  set constraints public.media_assets_ready_footprint_key immediate;
end;
$$;
create function pg_temp.t09_four_bindings() returns void language plpgsql as $$
declare asset uuid;
begin
  -- API의 공개 예약 한도와 별도로 DB binding 자체의 최대 4개 제약을 독립 검사합니다.
  for i in 1..5 loop
    asset := gen_random_uuid();
    perform pg_temp.t09_reserve(asset => asset, consult => '00000000-0000-4000-8000-0000000009c2', link => '00000000-0000-4000-8000-0000000009d2');
    perform pg_temp.t09_complete(asset);
    if i <= 4 then
      update public.media_assets set submission_id = '00000000-0000-4000-8000-0000000009e2', version = version + 1 where id = asset;
    end if;
  end loop;
end;
$$;

grant usage on schema extensions to outfoot_api;
set local role outfoot_api;
select throws_ok($$select pg_temp.t09_reserve(actor => '00000000-0000-4000-8000-0000000009a2')$$, '23514', null, '비담당 예약 거부');
select throws_ok($$select pg_temp.t09_reserve(actor => '00000000-0000-4000-8000-0000000009a4')$$, '23514', null, '비활성 예약 거부');
select throws_ok($$select pg_temp.t09_reserve(actor => '00000000-0000-4000-8000-0000000009a5')$$, '23514', null, '타기관 업로더 거부');
select throws_ok($$select pg_temp.t09_reserve(org => '00000000-0000-4000-8000-0000000009f2')$$, '23514', null, '타기관 상담 연결 거부');
select throws_ok($$select pg_temp.t09_reserve(consult => '00000000-0000-4000-8000-0000000009c3')$$, '23514', null, '종결 상담 예약 거부');
select throws_ok($$select pg_temp.t09_reserve(mime => 'image/svg+xml')$$, '23514', null, 'SVG 거부');
select throws_ok($$select pg_temp.t09_reserve(bytes => 10485761)$$, '23514', null, '10 MiB 초과 거부');
select throws_ok($$select pg_temp.t09_reserve(digest => 'invalid')$$, '23514', null, '잘못된 sha256 거부');
select throws_ok($$select pg_temp.t09_reserve(kind => 'FOOTPRINT')$$, '23514', null, '좌우 없는 발도장 거부');
select throws_ok($$select pg_temp.t09_reserve(kind => 'FOOT_PHOTO', toe => 1::smallint)$$, '23514', null, '발 사진 발가락번호 거부');
select throws_ok($$select pg_temp.t09_reserve(link => '00000000-0000-4000-8000-0000000009d2')$$, '23514', null, '다른 상담 링크 거부');
select throws_ok($$select pg_temp.t09_reserve(link => '00000000-0000-4000-8000-0000000009d1', kind => 'FOOTPRINT', side => 'LEFT')$$, '23514', null, '공개 링크 발도장 거부');
select throws_ok($$select pg_temp.t09_reserve(quarantine_prefix => 'quarantine/')$$, '23514', null, '이전 quarantine 접두사 경로 거부');
select throws_ok($$select pg_temp.t09_reserve(object_prefix => 'originals/')$$, '23514', null, '이전 originals 접두사 경로 거부');
select ok((select expires_at > now() and expires_at < clock_timestamp() from public.questionnaire_links where id = '00000000-0000-4000-8000-0000000009d3'),
  '트랜잭션 시작에는 유효했지만 현재는 만료된 합성 링크');
select throws_ok($$select pg_temp.t09_reserve(consult => '00000000-0000-4000-8000-0000000009c4', link => '00000000-0000-4000-8000-0000000009d3')$$,
  '23514', null, '현재 벽시계에 만료된 링크 예약 거부');
select lives_ok($$select pg_temp.t09_reserve(asset => '00000000-0000-4000-8000-000000000911', request => '00000000-0000-4000-8000-000000000991')$$, '직원 예약');
select is((select state from public.media_assets where id = '00000000-0000-4000-8000-000000000911'), 'PENDING', '예약 상태');
select is((select expires_at - created_at from public.media_assets where id = '00000000-0000-4000-8000-000000000911'), interval '30 minutes', 'DB 예약 만료 30분');
select throws_ok($$select pg_temp.t09_reserve(request => '00000000-0000-4000-8000-000000000991')$$, '23505', null, '동일 소유자 요청 키 중복 금지');
select lives_ok($$select pg_temp.t09_reserve(request => '00000000-0000-4000-8000-000000000991', actor => '00000000-0000-4000-8000-0000000009a3')$$, '요청 키 DB 범위는 source owner 포함');
select throws_ok($$update public.media_assets set checksum = repeat('b',64) where id = '00000000-0000-4000-8000-000000000911'$$, '42501', null, '서버 원본 identity UPDATE 권한 없음');
select throws_ok($$delete from public.media_assets where id = '00000000-0000-4000-8000-000000000911'$$, '42501', null, '서버 파일 삭제 권한 없음');
select throws_ok($$select pg_temp.t09_assess()$$, '23514', null, 'PENDING 평가 거부');
select throws_ok($$select pg_temp.t09_complete('00000000-0000-4000-8000-000000000911', 0, 10)$$, '23514', null, '0 픽셀 거부');
select throws_ok($$select pg_temp.t09_complete('00000000-0000-4000-8000-000000000911', 10000, 10000)$$, '23514', null, '40M 픽셀 초과 거부');
select throws_ok($$update public.media_assets set state = 'READY', width = 10, height = 10, completed_at = now() where id = '00000000-0000-4000-8000-000000000911'$$,
  '23514', null, '상태 변경 버전 누락 거부');
select lives_ok($$select pg_temp.t09_complete('00000000-0000-4000-8000-000000000911')$$, '검증 크기와 함께 완료');
select is((select version from public.media_assets where id = '00000000-0000-4000-8000-000000000911'), 2, '완료 개정 증가');
select throws_ok($$select pg_temp.t09_complete('00000000-0000-4000-8000-000000000911')$$, '23514', null, 'READY 완료 사실 덮어쓰기 거부');
select throws_ok($$select pg_temp.t09_assess(revision => 2)$$, '23514', null, '평가 개정 건너뛰기 거부');
select throws_ok($$select pg_temp.t09_assess(actor => '00000000-0000-4000-8000-0000000009a2')$$, '23514', null, '비담당 평가 거부');
select throws_ok($$select pg_temp.t09_assess(org => '00000000-0000-4000-8000-0000000009f2')$$, '23514', null, '타기관 평가 거부');
select throws_ok($$select pg_temp.t09_assess(value => 'UNUSABLE')$$, '23514', null, '사용 불가 사유 필수');
select throws_ok($$select pg_temp.t09_assess(note => '')$$, '23514', null, 'DB는 빈 품질 사유 거부(API가 null로 정규화)');
select throws_ok($$select pg_temp.t09_assess(note => '   ')$$, '23514', null, 'DB는 공백 품질 사유 거부');
select lives_ok($$select pg_temp.t09_assess()$$, '평가 개정 1');
select ok((select reason is null from public.media_assessments where media_id = '00000000-0000-4000-8000-000000000911' and version = 1), '선택 품질 사유 null 보존');
select lives_ok($$select pg_temp.t09_assess(revision => 2, value => 'UNUSABLE', note => 'T09 합성 흐림')$$, '품질 변경 개정 2');
select is((select array_agg(quality order by version) from public.media_assessments where media_id = '00000000-0000-4000-8000-000000000911'),
  array['USABLE', 'UNUSABLE'], '이전 품질 보존');
select throws_ok($$update public.media_assessments set reason = 'changed' where media_id = '00000000-0000-4000-8000-000000000911'$$, '42501', null, '평가 서버 수정 금지');
select throws_ok($$delete from public.media_assessments where media_id = '00000000-0000-4000-8000-000000000911'$$, '42501', null, '평가 서버 삭제 금지');
select throws_ok($$select pg_temp.t09_slot(revision => 2)$$, '23514', null, '슬롯 개정 건너뛰기 거부');
select throws_ok($$select pg_temp.t09_slot(value => 'CAPTURE_UNAVAILABLE')$$, '23514', null, '촬영 불가 사유 필수');
select throws_ok($$select pg_temp.t09_slot(actor => '00000000-0000-4000-8000-0000000009a2')$$, '23514', null, '비담당 슬롯 기록 금지');
select throws_ok($$select pg_temp.t09_slot(note => '')$$, '23514', null, 'DB는 빈 슬롯 사유 거부(API가 null로 정규화)');
select throws_ok($$select pg_temp.t09_slot(note => '   ')$$, '23514', null, 'DB는 공백 슬롯 사유 거부');
select lives_ok($$select pg_temp.t09_slot()$$, '오른쪽 미제공 기록');
select ok((select reason is null from public.footprint_slot_records where consultation_id = '00000000-0000-4000-8000-0000000009c1' and version = 1), '선택 슬롯 사유 null 보존');
select lives_ok($$select pg_temp.t09_slot(revision => 2, value => 'CAPTURE_UNAVAILABLE', note => 'T09 합성 촬영 불가')$$, '오른쪽 미제공 개정');
select is((select array_agg(state order by version) from public.footprint_slot_records where consultation_id = '00000000-0000-4000-8000-0000000009c1'),
  array['NOT_PROVIDED', 'CAPTURE_UNAVAILABLE'], '미제공 이력 보존');
select throws_ok($$delete from public.footprint_slot_records where consultation_id = '00000000-0000-4000-8000-0000000009c1'$$, '42501', null, '슬롯 서버 삭제 금지');

select lives_ok($$select pg_temp.t09_reserve(asset => '00000000-0000-4000-8000-000000000913', kind => 'FOOTPRINT', side => 'LEFT')$$, '왼쪽 발도장 예약');
select lives_ok($$select pg_temp.t09_complete('00000000-0000-4000-8000-000000000913')$$, '왼쪽 발도장 완료');
select throws_ok($$select pg_temp.t09_slot(side => 'LEFT')$$, '23514', null, 'READY 발도장과 미제공 충돌 금지');
select lives_ok($$select pg_temp.t09_reserve(asset => '00000000-0000-4000-8000-000000000914', kind => 'FOOTPRINT', side => 'LEFT', replace_id => '00000000-0000-4000-8000-000000000913')$$, '발도장 교체 예약');
select throws_ok($$select pg_temp.t09_complete_check('00000000-0000-4000-8000-000000000914')$$, '23505', null, 'READY 발도장 중복은 트랜잭션 제약이 차단');
select lives_ok($$select pg_temp.t09_replace()$$, '새 완료와 기존 REPLACED가 함께 원자적으로 성공');
select is((select state from public.media_assets where id = '00000000-0000-4000-8000-000000000913'), 'REPLACED', '이전 원본은 기록 보존');
select is((select count(*)::int from public.media_assets where consultation_id = '00000000-0000-4000-8000-0000000009c1' and state = 'READY' and media_type = 'FOOTPRINT' and laterality = 'LEFT'), 1, '왼쪽 활성 원본 하나');
select throws_ok($$update public.media_assets set state = 'READY', version = version + 1 where id = '00000000-0000-4000-8000-000000000913'$$, '23514', null, '교체된 원본 재활성 금지');
select lives_ok($$update public.media_assets set state = 'REMOVED', version = version + 1 where id = '00000000-0000-4000-8000-000000000914'$$, '직원 원본 논리 제거');
select is((select width from public.media_assets where id = '00000000-0000-4000-8000-000000000914'), 100, '제거 후에도 검증 사실 보존');

-- 제출 연결은 READY·같은 기관/상담/링크이며 링크가 열린 동일 트랜잭션에서만 가능합니다.
select lives_ok($$select pg_temp.t09_reserve(asset => '00000000-0000-4000-8000-000000000915', link => '00000000-0000-4000-8000-0000000009d1')$$, '공개 사진 예약');
select lives_ok($$select pg_temp.t09_complete('00000000-0000-4000-8000-000000000915')$$, '공개 사진 완료');
select throws_ok($$select pg_temp.t09_assess(asset => '00000000-0000-4000-8000-000000000915')$$, '23514', null, '미제출 공개 원본 직원 평가 거부');
select lives_ok($$insert into public.questionnaire_submissions (id, organization_id, consultation_id, link_id, definition_version, submission_key, answers)
  values ('00000000-0000-4000-8000-0000000009e1', '00000000-0000-4000-8000-0000000009f1', '00000000-0000-4000-8000-0000000009c1',
    '00000000-0000-4000-8000-0000000009d1', 'v1-draft-2026-10-07', gen_random_uuid(), '{"C01":["NAIL"]}')$$, '질문지 원답 저장');
select lives_ok($$insert into public.questionnaire_submissions (id, organization_id, consultation_id, link_id, definition_version, submission_key, answers)
  values ('00000000-0000-4000-8000-0000000009e2', '00000000-0000-4000-8000-0000000009f1', '00000000-0000-4000-8000-0000000009c2',
    '00000000-0000-4000-8000-0000000009d2', 'v1-draft-2026-10-07', gen_random_uuid(), '{"C01":["NAIL"]}')$$, '다른 상담 원답');
select throws_ok($$update public.media_assets set submission_id = '00000000-0000-4000-8000-0000000009e2', version = version + 1 where id = '00000000-0000-4000-8000-000000000915'$$,
  '23514', null, '다른 상담 제출 binding 차단');
select throws_ok($$update public.media_assets set submission_id = '00000000-0000-4000-8000-0000000009e1', version = version + 1 where id = '00000000-0000-4000-8000-000000000911'$$,
  '23514', null, '직원 원본을 환자 제출에 연결 금지');
select lives_ok($$update public.media_assets set submission_id = '00000000-0000-4000-8000-0000000009e1', version = version + 1 where id = '00000000-0000-4000-8000-000000000915'$$, '같은 원답에 공개 사진 고정');
select lives_ok($$update public.questionnaire_links set submitted_at = now() where id = '00000000-0000-4000-8000-0000000009d1'$$, '파일 고정 후 링크 제출');
select throws_ok($$update public.media_assets set submission_id = null, version = version + 1 where id = '00000000-0000-4000-8000-000000000915'$$, '23514', null, '제출 binding 해제 금지');
select throws_ok($$update public.media_assets set state = 'REMOVED', version = version + 1 where id = '00000000-0000-4000-8000-000000000915'$$, '23514', null, '제출 원본 직원 제거 금지');
select lives_ok($$select pg_temp.t09_assess(asset => '00000000-0000-4000-8000-000000000915')$$, '제출 원본 직원 품질 평가 별도 기록');
select throws_ok($$select pg_temp.t09_reserve(link => '00000000-0000-4000-8000-0000000009d1')$$, '23514', null, '제출된 링크 추가 업로드 거부');
select lives_ok($$select pg_temp.t09_four_bindings()$$, '최대 네 개 READY 원본 binding');
select throws_ok($$update public.media_assets set submission_id = '00000000-0000-4000-8000-0000000009e2', version = version + 1
  where consultation_id = '00000000-0000-4000-8000-0000000009c2' and submission_id is null$$, '23514', null, '다섯 번째 원본 binding 거부');
select is((select count(*)::int from public.media_assets where submission_id = '00000000-0000-4000-8000-0000000009e2'), 4, '실패 후 네 개 연결 보존');
select lives_ok($$select pg_temp.t09_reserve(asset => '00000000-0000-4000-8000-000000000916', consult => '00000000-0000-4000-8000-0000000009c2', link => '00000000-0000-4000-8000-0000000009d2')$$, '미완료 binding 검사 예약');
select throws_ok($$update public.media_assets set submission_id = '00000000-0000-4000-8000-0000000009e2', version = version + 1 where id = '00000000-0000-4000-8000-000000000916'$$,
  '23514', null, 'PENDING 원본 binding 거부');

-- 감사 값은 코드·버전만 허용하고 이전 T08 정책도 계속 거부해야 합니다.
select lives_ok($$insert into public.audit_logs (organization_id, actor_user_id, action, entity_type, entity_id, metadata)
  values ('00000000-0000-4000-8000-0000000009f1', '00000000-0000-4000-8000-0000000009a1', 'MEDIA_ASSESSED', 'MEDIA_ASSET', '00000000-0000-4000-8000-000000000915', '{"quality":"USABLE","revision":"1"}')$$,
  '파일 감사 코드만 저장');
select throws_ok($$insert into public.audit_logs (organization_id, actor_user_id, action, entity_type, entity_id, metadata)
  values ('00000000-0000-4000-8000-0000000009f1', '00000000-0000-4000-8000-0000000009a1', 'MEDIA_ASSESSED', 'MEDIA_ASSET', '00000000-0000-4000-8000-000000000915', '{"quality":"UNUSABLE","revision":"2","reason":"synthetic text"}')$$,
  '23514', null, '감사 자유입력 사유 차단');
select throws_ok($$insert into public.audit_logs (organization_id, actor_user_id, action, entity_type, entity_id, metadata)
  values ('00000000-0000-4000-8000-0000000009f1', '00000000-0000-4000-8000-0000000009a1', 'MEDIA_RESERVED', 'MEDIA_ASSET', '00000000-0000-4000-8000-000000000915', '{"mediaType":"FOOT_PHOTO","laterality":"LEFT","objectPath":"synthetic"}')$$,
  '23514', null, '감사 객체 경로 차단');
select throws_ok($$insert into public.audit_logs (organization_id, actor_type, action, entity_type, entity_id, metadata)
  values ('00000000-0000-4000-8000-0000000009f1', 'QUESTIONNAIRE_LINK', 'MEDIA_ASSESSED', 'MEDIA_ASSET', '00000000-0000-4000-8000-000000000915', '{"quality":"USABLE","revision":"1"}')$$,
  '23514', null, '공개 행위자의 평가 감사 거부');
select throws_ok($$insert into public.audit_logs (organization_id, actor_user_id, action, entity_type, entity_id, metadata)
  values ('00000000-0000-4000-8000-0000000009f1', '00000000-0000-4000-8000-0000000009a1', 'VISIT_SAVED', 'CONSULTATION', '00000000-0000-4000-8000-0000000009c1', '{"revision":"1","completionState":"DRAFT","fieldIds":"V02","fields":{}}')$$,
  '23514', null, '기존 방문 감사 payload 차단 유지');
reset role;
select throws_ok($$update public.media_assets set checksum = repeat('b',64), version = version + 1 where id = '00000000-0000-4000-8000-000000000911'$$, '23514', null, '소유자도 원본 identity 변경 불가');
select throws_ok($$update public.media_assets set expires_at = expires_at + interval '1 minute', version = version + 1 where id = '00000000-0000-4000-8000-000000000911'$$, '23514', null, '소유자도 만료 변경 불가');
select throws_ok($$update public.media_assessments set reason = 'changed' where media_id = '00000000-0000-4000-8000-000000000911'$$, '23514', null, '소유자도 평가 snapshot 불변');
select throws_ok($$update public.footprint_slot_records set reason = 'changed' where consultation_id = '00000000-0000-4000-8000-0000000009c1'$$, '23514', null, '소유자도 미제공 snapshot 불변');
select throws_ok($$update public.questionnaire_submissions set answers = '{}' where id = '00000000-0000-4000-8000-0000000009e1'$$, '23514', null, '기존 원답 불변 유지');
select is((select answers -> 'C01' from public.questionnaire_submissions where id = '00000000-0000-4000-8000-0000000009e1'), '["NAIL"]'::jsonb, '환자 원답 보존');
select * from finish();
rollback;
