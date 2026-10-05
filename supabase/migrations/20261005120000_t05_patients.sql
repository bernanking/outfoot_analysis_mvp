-- T05: 환자 검색·등록·수정, 전화번호 중복 후보, 환자 상세·상담 회차 조회에 필요한 값 제약·감사 대상·서버 역할 권한.
-- 앞선 마이그레이션은 로컬 DB에 적용되어 있으므로 고치지 않고 이 후속 마이그레이션으로 더합니다. 기존 행을 보존하고 표준 PostgreSQL만 씁니다.
--
-- 전화번호(구현 제안 P31): 서버(packages/api-core)가 정규화한 번호를 AES-256-GCM으로 암호화해 phone_encrypted에, 기관 범위 HMAC-SHA-256 조회 해시를
-- phone_lookup_hash에 저장합니다. 키는 함수 비밀값(PATIENT_PHONE_ENCRYPTION_KEY·PATIENT_PHONE_LOOKUP_KEY)이며 DB·Git에 두지 않습니다.
-- DB에는 평문 번호가 들어오지 않아야 하므로 형식 제약으로 평문·해시 아닌 값이 저장되는 실수를 막습니다(키가 없으면 서버가 저장하지 않음).

-- 1) 환자 값 제약(구현 제안 P33, 성별 허용값은 O03 확정 전 제안). 기존 seed(FEMALE·MALE, 출생연도만, 전화번호 없음)는 모두 만족합니다.
--    성별: FEMALE·MALE·UNDISCLOSED(응답 안 함), NULL은 미입력(응답 안 함과 구분, D08).
alter table public.patients add constraint patients_sex_allowed check (sex is null or sex in ('FEMALE', 'MALE', 'UNDISCLOSED'));
--    나이 정보는 출생연도 또는 등록 시 나이 중 하나만(둘 다 비워 둘 수 있음).
alter table public.patients add constraint patients_age_input_single check (birth_year is null or age_at_registration is null);
--    이름 길이(앞뒤 공백 제거는 서버가 함). 비어 있지 않음 검사는 T02 제약 그대로.
alter table public.patients add constraint patients_name_length check (char_length(name) <= 50);
--    전화번호 암호문과 조회 해시는 함께 있거나 함께 없습니다.
alter table public.patients add constraint patients_phone_pair check ((phone_encrypted is null) = (phone_lookup_hash is null));
--    조회 해시는 HMAC-SHA-256 소문자 16진수 64자.
alter table public.patients add constraint patients_phone_lookup_hash_format check (phone_lookup_hash is null or phone_lookup_hash ~ '^[0-9a-f]{64}$');
--    암호문 형식: 1바이트 형식 버전(1) + 12바이트 IV + 암호문 + 16바이트 인증 태그. 평문 번호(최대 11바이트)는 길이로 걸러집니다.
alter table public.patients add constraint patients_phone_encrypted_format check (
  phone_encrypted is null or (octet_length(phone_encrypted) between 30 and 64 and get_byte(phone_encrypted, 0) = 1)
);

-- 2) 감사 기록 대상 확장: 환자 등록·핵심정보 수정(docs/13 감사 대상). metadata에는 바뀐 항목 이름·중복 확인 여부만 넣고 이름·전화번호 값을 넣지 않습니다.
--    대표적인 개인정보 키 이름도 DB에서 막습니다(T03의 비밀값 키 목록에 더함). 감사 기록 조회 화면과 그 밖의 대상은 T16입니다.
alter table public.audit_logs drop constraint audit_logs_action_check;
alter table public.audit_logs add constraint audit_logs_action_check check (action in (
  'USER_CREATED', 'USER_DEACTIVATED', 'USER_REACTIVATED', 'USER_ROLE_CHANGED', 'USER_PASSWORD_RESET', 'USER_PROVISIONING_CANCELLED',
  'PATIENT_CREATED', 'PATIENT_UPDATED'
));
alter table public.audit_logs drop constraint audit_logs_entity_type_check;
alter table public.audit_logs add constraint audit_logs_entity_type_check check (entity_type in ('APP_USER', 'PATIENT'));
alter table public.audit_logs drop constraint audit_logs_metadata_check;
alter table public.audit_logs add constraint audit_logs_metadata_check check (
  jsonb_typeof(metadata) = 'object'
  and not (metadata ?| array[
    'password', 'temporaryPassword', 'token', 'accessToken', 'refreshToken', 'secret', 'apiKey',
    'name', 'patientName', 'phone', 'phoneNumber'
  ])
);

-- 3) 서버 역할(outfoot_api) 권한: 환자 검색·등록·수정과 회차 조회에 필요한 열·행만 엽니다.
--    기관 경계·역할 판단은 함수 코드가 하고(요청자의 업무 DB 기관만), 아래 정책은 "서버 역할이 어떤 행을 다룰 수 있는가"만 정합니다.
--    Data API 역할(anon·authenticated·service_role)에는 여전히 권한·정책이 없습니다(T02 회수 유지).
-- 환자: 조회(검색·상세·중복 후보), 등록(ID는 서버가 미리 정함: 암호문을 환자 ID에 묶기 위함), 수정(기관·삭제 상태·작성 시각 제외). 삭제 권한 없음.
grant select (id, organization_id, name, phone_encrypted, phone_lookup_hash, sex, birth_year, age_at_registration, version, deleted_at, created_at, updated_at)
  on table public.patients to outfoot_api;
grant insert (id, organization_id, name, phone_encrypted, phone_lookup_hash, sex, birth_year, age_at_registration) on table public.patients to outfoot_api;
grant update (name, phone_encrypted, phone_lookup_hash, sex, birth_year, age_at_registration, version) on table public.patients to outfoot_api;
create policy patients_select_for_api on public.patients for select to outfoot_api using (true);
create policy patients_insert_for_api on public.patients for insert to outfoot_api with check (deleted_at is null);
-- 논리삭제된 환자는 수정하지 않습니다(행 잠금 select ... for update도 이 수정 권한으로 함).
create policy patients_update_for_api on public.patients for update to outfoot_api using (deleted_at is null) with check (deleted_at is null);
-- 상담 회차 조회(환자 상세·목록의 최근 상담). 삭제 사유·삭제자 등은 열지 않고, 상담 생성·수정은 T06 이후 마이그레이션에서 엽니다.
grant select (id, organization_id, patient_id, practitioner_id, sequence, status, final_decision, deleted_at, created_at) on table public.consultations to outfoot_api;
create policy consultations_select_for_api on public.consultations for select to outfoot_api using (true);
grant select (organization_id, consultation_id, source, concern_type) on table public.consultation_concern_types to outfoot_api;
create policy consultation_concern_types_select_for_api on public.consultation_concern_types for select to outfoot_api using (true);
-- 같은 전화번호의 동시 등록·변경은 서버가 트랜잭션 잠금(pg_advisory_xact_lock, PostgreSQL 기본 함수·PUBLIC 실행 가능)으로 차례로 처리해
-- 중복 후보 확인을 건너뛰지 않게 합니다. 별도 권한은 필요 없습니다(pgTAP으로 실행 가능 여부 확인).
