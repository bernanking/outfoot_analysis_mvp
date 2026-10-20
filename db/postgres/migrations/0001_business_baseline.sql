-- M02A derived baseline. Originals are NOT executed by this migration runner.
-- See legacy-map.json for every source file, statement checksum, object and disposition.

-- source: 20261002091646_t02_core_schema.sql statement 1
-- T02 기본 구조: 기관, 업무 사용자(인증 사용자 매핑), 환자, 상담, 상담 유형
-- 근거: docs/09_DATA_MODEL.md, docs/10_API_CONTRACT.md, docs/02_DECISIONS.md(D25·P19)
--
-- 원칙
-- - 표준 PostgreSQL만 사용합니다(AWS RDS로 옮길 수 있게). Supabase 전용 auth 스키마로 외래키를 걸지 않습니다.
-- - 업무 테이블은 Data API에 노출하지 않습니다. RLS를 켜고 정책을 두지 않으며, anon·authenticated·service_role 권한을 회수합니다.
--   config.toml의 auto_expose_new_tables=false는 로컬 설정이므로 원격 환경과 무관하게 이 파일에서 직접 회수합니다.
--   브라우저는 업무 데이터를 Edge Function(api)으로만 다루고, 서버의 DB 접근 방식은 T03·T05에서 정합니다(docs/09).
-- - 상태·역할 값은 Postgres enum 대신 text + CHECK로 둡니다(값 추가·이전이 쉬움).
-- - 삭제는 논리삭제만 합니다(외래키에 ON DELETE CASCADE 없음).
-- - 낙관적 잠금 version은 애플리케이션이 UPDATE ... WHERE version = ? 로 올립니다(T05~T08).

create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- source: 20261002091646_t02_core_schema.sql statement 2
-- 트리거 전용 함수입니다. Data API의 RPC로 부를 수 없게 실행 권한을 회수합니다.
revoke execute on function public.set_updated_at() from public;

-- source: 20261002091646_t02_core_schema.sql statement 3
-- 기관: MVP는 1개 기관(P01)이지만 모든 업무 데이터의 소유 경계입니다.
create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) > 0),
  status text not null default 'ACTIVE' check (status in ('ACTIVE', 'INACTIVE')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- source: 20261002091646_t02_core_schema.sql statement 4
-- 업무 사용자(직원). 업무 사용자 ID(id)와 인증 사용자 ID(auth_user_id)를 분리합니다.
-- auth_user_id는 Supabase auth.users.id를 가리키지만 이식성을 위해 외래키를 걸지 않습니다. 연결은 T03에서 합니다.
-- 비밀번호 해시는 두지 않습니다(Supabase Auth가 관리, P20). 로그인 아이디 형식 규칙은 O13 결정 전이라 정규화(소문자·앞뒤 공백 없음)만 검사합니다.
create table public.app_users (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  auth_user_id uuid unique,
  login_id text not null check (length(login_id) > 0 and login_id = lower(btrim(login_id))),
  display_name text not null check (length(btrim(display_name)) > 0),
  role text not null check (role in ('PRACTITIONER', 'ADMIN')),
  status text not null default 'ACTIVE' check (status in ('ACTIVE', 'INACTIVE')),
  password_change_required boolean not null default false,
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id)
);

-- source: 20261002091646_t02_core_schema.sql statement 5
-- 로그인 아이디는 인증 이메일 매핑(P20)과 1:1이라 기관과 관계없이 유일합니다.
create unique index app_users_login_id_key on public.app_users (login_id);

-- source: 20261002091646_t02_core_schema.sql statement 6
-- 환자 기본정보. 상담 회차와 분리합니다(D03).
-- 전화번호는 표시용 암호문과 중복검색용 해시를 분리하는 제안(docs/09)에 따라 두 열만 두고, 암호화 방식은 T05에서 정합니다.
-- 성별 허용값은 화면·문항 확정(O03) 전이라 제약을 두지 않습니다.
create table public.patients (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  name text not null check (length(btrim(name)) > 0),
  phone_encrypted bytea,
  phone_lookup_hash text,
  sex text,
  birth_year smallint check (birth_year between 1900 and 2100),
  age_at_registration smallint check (age_at_registration between 0 and 150),
  version integer not null default 1 check (version > 0),
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id)
);

-- source: 20261002091646_t02_core_schema.sql statement 7
create index patients_org_name_idx on public.patients (organization_id, name) where deleted_at is null;

-- source: 20261002091646_t02_core_schema.sql statement 8
create index patients_org_phone_lookup_idx on public.patients (organization_id, phone_lookup_hash)
  where deleted_at is null and phone_lookup_hash is not null;

-- source: 20261002091646_t02_core_schema.sql statement 9
-- 상담 회차. 기관 경계를 DB에서도 지키도록 환자·담당자·삭제자를 (기관, ID) 복합 외래키로 묶습니다.
-- 회차 번호는 삭제되지 않은 상담 사이에서만 유일하게 둡니다. 삭제 후 번호 재사용 여부는 T06에서 정합니다(이 제약은 두 정책 모두 허용).
-- 논리삭제는 관리자만 하며(D03·P07) 삭제 시각·삭제자·사유를 함께 남깁니다. 삭제자의 역할 확인은 서버가 합니다.
create table public.consultations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  patient_id uuid not null,
  practitioner_id uuid not null,
  sequence integer not null check (sequence > 0),
  status text not null default 'INTAKE'
    check (status in ('INTAKE', 'QUESTIONNAIRE', 'IN_VISIT', 'ANALYSIS_REVIEW', 'FINALIZED')),
  final_decision text check (final_decision in ('CARE_PLANNED', 'NEEDS_MORE_INFO', 'REFER_MEDICAL', 'ON_HOLD')),
  version integer not null default 1 check (version > 0),
  deleted_at timestamptz,
  deleted_by uuid,
  deletion_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (organization_id, patient_id) references public.patients (organization_id, id),
  foreign key (organization_id, practitioner_id) references public.app_users (organization_id, id),
  foreign key (organization_id, deleted_by) references public.app_users (organization_id, id),
  constraint consultations_deletion_complete check (
    (deleted_at is null and deleted_by is null and deletion_reason is null)
    or (deleted_at is not null and deleted_by is not null and length(btrim(deletion_reason)) > 0)
  )
);

-- source: 20261002091646_t02_core_schema.sql statement 10
create unique index consultations_patient_sequence_active_key on public.consultations (patient_id, sequence)
  where deleted_at is null;

-- source: 20261002091646_t02_core_schema.sql statement 11
create index consultations_org_status_idx on public.consultations (organization_id, status) where deleted_at is null;

-- source: 20261002091646_t02_core_schema.sql statement 12
create index consultations_practitioner_idx on public.consultations (practitioner_id) where deleted_at is null;

-- source: 20261002091646_t02_core_schema.sql statement 13
-- 상담 유형. 두 유형 함께는 세 번째 유형이 아니라 두 행입니다(D06).
-- 환자 원선택(PATIENT_SELECTED)과 시술자 확인 유형(PRACTITIONER_CONFIRMED)을 분리해 원선택을 덮어쓰지 않습니다.
create table public.consultation_concern_types (
  consultation_id uuid not null references public.consultations (id),
  source text not null check (source in ('PATIENT_SELECTED', 'PRACTITIONER_CONFIRMED')),
  concern_type text not null check (concern_type in ('NAIL', 'PAIN_INSOLE')),
  recorded_by uuid references public.app_users (id),
  created_at timestamptz not null default now(),
  primary key (consultation_id, source, concern_type)
);

-- source: 20261002091646_t02_core_schema.sql statement 14
create trigger organizations_set_updated_at before update on public.organizations
  for each row execute function public.set_updated_at();

-- source: 20261002091646_t02_core_schema.sql statement 15
create trigger app_users_set_updated_at before update on public.app_users
  for each row execute function public.set_updated_at();

-- source: 20261002091646_t02_core_schema.sql statement 16
create trigger patients_set_updated_at before update on public.patients
  for each row execute function public.set_updated_at();

-- source: 20261002091646_t02_core_schema.sql statement 17
create trigger consultations_set_updated_at before update on public.consultations
  for each row execute function public.set_updated_at();

-- source: 20261002091646_t02_core_schema.sql statement 18
-- RLS 기본 차단: 정책을 두지 않습니다. 필요한 접근은 이후 마이그레이션에서 이유와 함께 정책·GRANT로 엽니다.
alter table public.organizations enable row level security;

-- source: 20261002091646_t02_core_schema.sql statement 19
alter table public.app_users enable row level security;

-- source: 20261002091646_t02_core_schema.sql statement 20
alter table public.patients enable row level security;

-- source: 20261002091646_t02_core_schema.sql statement 21
alter table public.consultations enable row level security;

-- source: 20261002091646_t02_core_schema.sql statement 22
alter table public.consultation_concern_types enable row level security;

-- source: 20261002091646_t02_core_schema.sql statement 23
-- Data API 역할의 권한 회수. service_role은 RLS를 우회하지만 테이블 권한이 없으면 접근할 수 없습니다.
revoke all on table
  public.organizations,
  public.app_users,
  public.patients,
  public.consultations,
  public.consultation_concern_types
from public;

-- source: 20261002093918_t02_review_constraints.sql statement 1
-- T02 검토 보완(2026-10-02). 앞선 마이그레이션은 로컬 DB에 적용되어 있으므로 고치지 않고 이 후속 마이그레이션으로 바꿉니다.
-- 기존 행을 보존합니다(새 열은 기존 관계에서 채운 뒤 NOT NULL로 바꿈). 표준 PostgreSQL만 사용합니다.

-- 1) 상담 논리삭제 사유
--    이전 제약은 사유가 NULL이면 식 전체가 NULL이 되어 CHECK를 통과했고(PostgreSQL은 NULL을 위반으로 보지 않음),
--    btrim이 일반 공백만 지워 탭·줄바꿈·전각 공백만 있는 사유도 통과했습니다.
--    사유가 NULL이 아니고, 공백류(일반·탭·줄바꿈·NBSP·폭 없는 공백·전각 공백 등)가 아닌 글자를 하나 이상 포함해야 합니다.
alter table public.consultations drop constraint consultations_deletion_complete;

-- source: 20261002093918_t02_review_constraints.sql statement 2
alter table public.consultations add constraint consultations_deletion_complete check (
  (deleted_at is null and deleted_by is null and deletion_reason is null)
  or (
    deleted_at is not null
    and deleted_by is not null
    and deletion_reason is not null
    and deletion_reason ~ '[^[:space:]  -​    　﻿]'
  )
);

-- source: 20261002093918_t02_review_constraints.sql statement 3
-- 2) 상담 유형의 기관 경계
--    기록자(recorded_by)가 app_users(id)만 가리켜 다른 기관 직원을 연결할 수 있었습니다.
--    organization_id를 더해 상담과 기록자를 모두 (기관, ID) 복합 외래키로 묶습니다.
alter table public.consultations add constraint consultations_organization_id_id_key unique (organization_id, id);

-- source: 20261002093918_t02_review_constraints.sql statement 4
alter table public.consultation_concern_types add column organization_id uuid;

-- source: 20261002093918_t02_review_constraints.sql statement 5
update public.consultation_concern_types as t
  set organization_id = c.organization_id
  from public.consultations as c
  where c.id = t.consultation_id;

-- source: 20261002093918_t02_review_constraints.sql statement 6
alter table public.consultation_concern_types alter column organization_id set not null;

-- source: 20261002093918_t02_review_constraints.sql statement 7
alter table public.consultation_concern_types drop constraint consultation_concern_types_consultation_id_fkey;

-- source: 20261002093918_t02_review_constraints.sql statement 8
alter table public.consultation_concern_types drop constraint consultation_concern_types_recorded_by_fkey;

-- source: 20261002093918_t02_review_constraints.sql statement 9
alter table public.consultation_concern_types
  add constraint consultation_concern_types_consultation_fkey
    foreign key (organization_id, consultation_id) references public.consultations (organization_id, id),
  add constraint consultation_concern_types_recorder_fkey
    foreign key (organization_id, recorded_by) references public.app_users (organization_id, id);

-- source: 20261002093918_t02_review_constraints.sql statement 10
-- 3) 시술자 확인 유형은 확인자를 남깁니다(구현 제안: 확인값에는 확인자를 함께 기록한다는 docs/09·18 원칙을 따름).
--    환자 원선택은 링크 제출이라 기록자가 없을 수 있어 비워 둘 수 있습니다. 직원이 대신 입력하는 경우의 기록 방식은 정하지 않았습니다.
alter table public.consultation_concern_types add constraint consultation_concern_types_confirmed_recorder
  check (source <> 'PRACTITIONER_CONFIRMED' or recorded_by is not null);

-- source: 20261003081839_t03_api_role.sql statement 3
grant usage on schema public to outfoot_api;

-- source: 20261003081839_t03_api_role.sql statement 4
-- 직원 인증: auth_user_id로 업무 사용자를 찾고 활성 상태·역할·기관을 확인합니다(요청마다 현재 값).
grant select (id, organization_id, auth_user_id, login_id, display_name, role, status, password_change_required)
  on table public.app_users to outfoot_api;

-- source: 20261003081839_t03_api_role.sql statement 5
grant select (id, name, status) on table public.organizations to outfoot_api;

-- source: 20261003081839_t03_api_role.sql statement 6
-- RLS가 켜진 테이블은 정책이 없으면 소유자 외 역할에 행을 돌려주지 않습니다. 서버 역할에만 조회 정책을 둡니다.
-- 기관·역할·담당자 판단은 함수 코드(packages/api-core)가 하며, 이 정책은 "어떤 DB 역할이 읽을 수 있는가"만 정합니다.
-- Data API 역할에는 정책을 두지 않으므로 GRANT가 실수로 열리더라도 행이 보이지 않습니다.
create policy app_users_select_for_api on public.app_users for select to outfoot_api using (true);

-- source: 20261003081839_t03_api_role.sql statement 7
create policy organizations_select_for_api on public.organizations for select to outfoot_api using (true);

-- source: 20261003081839_t03_api_role.sql statement 8
-- 로그인 아이디 형식(P20 구현 제안, O13 결정 전 · 고객 확정 아님). packages/contracts의 loginIdSchema와 같은 규칙입니다.
-- 아이디가 그대로 내부 인증 이메일의 로컬 파트가 되므로 3~32자, 영문 소문자·숫자로 시작·끝, 사이에 . _ - 하나씩만 허용합니다.
-- 기존 행(합성 seed)은 이 규칙을 만족합니다. O13에서 정책이 바뀌면 후속 마이그레이션으로 바꿉니다.
alter table public.app_users add constraint app_users_login_id_format
  check (char_length(login_id) between 3 and 32 and login_id ~ '^[a-z0-9]+([._-][a-z0-9]+)*$');

-- source: 20261003131200_t03_admin_accounts.sql statement 1
-- T03 후속 단계: 관리자 계정관리(목록·생성·사용 중지·다시 사용·역할 변경·비밀번호 초기화)에 필요한 상태값·감사 기록·서버 역할 권한.
-- 앞선 마이그레이션은 로컬 DB에 적용되어 있으므로 고치지 않고 이 후속 마이그레이션으로 더합니다. 기존 행을 보존하고 표준 PostgreSQL만 씁니다.
--
-- 계정 변경은 업무 DB와 인증 서버(Supabase Auth)에 걸쳐 있어 한 트랜잭션이 아닙니다. 함수(packages/api-core)는 다음 순서를 지킵니다.
-- - 생성: 업무 사용자를 PENDING으로 예약(미리 정한 auth_user_id 포함)하고 커밋 → 그 ID로 인증 사용자 생성 → ACTIVE + 감사 기록(한 트랜잭션).
--   예약이 커밋돼 있으므로 인증 서버에 그 ID의 사용자가 있으면 이 시스템이 만든 것임을 확인할 수 있고, 기존 인증 사용자를 추측해 연결하지 않습니다.
-- - 사용 중지·다시 사용: 업무 DB 상태 + 감사 기록을 먼저 커밋(업무 API 차단 보장) → 인증 서버 차단(ban)·해제를 맞춤. 맞추지 못하면 표시가 남습니다.
-- - 역할 변경: 업무 DB 역할 + 감사 기록만(차단·로그아웃 없음).

-- 1) 생성 예약 상태(PENDING). 로그인할 수 없는 상태이며 업무 API는 ACCOUNT_DISABLED로 답합니다. 예약 행은 인증 사용자 ID를 미리 가집니다.
alter table public.app_users drop constraint app_users_status_check;

-- source: 20261003131200_t03_admin_accounts.sql statement 2
alter table public.app_users add constraint app_users_status_check check (status in ('PENDING', 'ACTIVE', 'INACTIVE'));

-- source: 20261003131200_t03_admin_accounts.sql statement 3
alter table public.app_users add constraint app_users_pending_has_auth_user check (status <> 'PENDING' or auth_user_id is not null);

-- source: 20261003131200_t03_admin_accounts.sql statement 4
-- 2) 인증 서버 차단 동기화 필요 표시. 상태를 바꾼 트랜잭션에서 true로 두고, 인증 서버 차단·해제를 실제로 맞춘 뒤 false로 바꿉니다.
--    실패하면 true로 남아 관리자 화면이 숨기지 않고 보여 주며, 같은 상태 변경을 다시 요청해 맞출 수 있습니다. 기존 행은 false(seed는 ban 없음).
alter table public.app_users add column auth_sync_required boolean not null default false;

-- source: 20261003131200_t03_admin_accounts.sql statement 5
-- 이 마이그레이션 전에 비활성화된 계정(인증 사용자 연결됨)은 인증 서버 차단을 한 적이 없으므로 동기화 필요로 표시합니다(숨기지 않음).
-- 업무 API는 이미 업무 DB 상태로 거부하며, 관리자 화면에서 같은 상태로 다시 요청하면 ban을 맞춥니다. 행 자체는 바꾸지 않습니다(버전 유지).
update public.app_users set auth_sync_required = true where status = 'INACTIVE' and auth_user_id is not null;

-- source: 20261003131200_t03_admin_accounts.sql statement 6
-- 3) 상태 전이 제한(모든 DB 역할에 적용). PENDING → ACTIVE, ACTIVE ↔ INACTIVE만 허용합니다. PENDING으로 되돌리거나
--    PENDING을 바로 INACTIVE로 바꾸지 않습니다(생성을 끝내지 않은 예약은 취소 = 행 삭제).
create function public.app_users_check_status_transition()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status is distinct from old.status and not (
    (old.status = 'PENDING' and new.status = 'ACTIVE')
    or (old.status in ('ACTIVE', 'INACTIVE') and new.status in ('ACTIVE', 'INACTIVE'))
  ) then
    raise exception 'app_users status transition is not allowed' using errcode = '23514';
  end if;
  return new;
end;
$$;

-- source: 20261003131200_t03_admin_accounts.sql statement 7
revoke execute on function public.app_users_check_status_transition() from public;

-- source: 20261003131200_t03_admin_accounts.sql statement 8
create trigger app_users_status_transition before update of status on public.app_users
  for each row execute function public.app_users_check_status_transition();

-- source: 20261003131200_t03_admin_accounts.sql statement 9
-- 4) 감사 기록(최소 구조). 이번에는 계정관리 작업만 기록하고, 조회 화면·다른 대상(로그인·환자·상담 등)은 T16에서 넓힙니다.
--    추가만 하는 기록입니다(서버 역할에 수정·삭제 권한 없음). 대상 ID(entity_id)는 외래키를 두지 않습니다(생성 취소한 예약 행은 삭제되므로).
--    metadata에는 바뀐 값의 요약(이전·이후 상태·역할)만 넣고 비밀번호·토큰·키를 넣지 않습니다. 대표 키 이름은 DB에서도 막습니다.
create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  actor_user_id uuid not null,
  action text not null check (action in (
    'USER_CREATED', 'USER_DEACTIVATED', 'USER_REACTIVATED', 'USER_ROLE_CHANGED', 'USER_PASSWORD_RESET', 'USER_PROVISIONING_CANCELLED'
  )),
  entity_type text not null check (entity_type in ('APP_USER')),
  entity_id uuid not null,
  metadata jsonb not null default '{}'::jsonb check (
    jsonb_typeof(metadata) = 'object'
    and not (metadata ?| array['password', 'temporaryPassword', 'token', 'accessToken', 'refreshToken', 'secret', 'apiKey'])
  ),
  request_id text check (request_id is null or char_length(request_id) between 1 and 100),
  occurred_at timestamptz not null default now(),
  foreign key (organization_id, actor_user_id) references public.app_users (organization_id, id)
);

-- source: 20261003131200_t03_admin_accounts.sql statement 10
create index audit_logs_org_occurred_idx on public.audit_logs (organization_id, occurred_at desc);

-- source: 20261003131200_t03_admin_accounts.sql statement 11
create index audit_logs_entity_idx on public.audit_logs (entity_type, entity_id);

-- source: 20261003131200_t03_admin_accounts.sql statement 12
-- RLS 기본 차단과 Data API 역할 권한 회수(T02와 같은 원칙). 새 테이블은 Supabase 기본 권한으로 Data API 역할에 열릴 수 있어 직접 회수합니다.
alter table public.audit_logs enable row level security;

-- source: 20261003131200_t03_admin_accounts.sql statement 13
revoke all on table public.audit_logs from public;

-- source: 20261003131200_t03_admin_accounts.sql statement 14
-- 5) 서버 역할(outfoot_api) 권한: 계정관리에 필요한 열·행만 엽니다. 기관·역할·자기 자신·마지막 관리자 판단은 함수 코드가 하고,
--    아래 정책은 "서버 역할이 어떤 행을 추가·수정·삭제할 수 있는가"만 정합니다. Data API 역할에는 여전히 정책·권한이 없습니다.
-- 목록·낙관적 잠금·동기화 표시에 필요한 열 조회(T03 1단계의 8개 열에 더함)
grant select (version, created_at, auth_sync_required) on table public.app_users to outfoot_api;

-- source: 20261003131200_t03_admin_accounts.sql statement 15
-- 생성 예약: PENDING 행만 추가(정책). 기관 ID는 함수가 요청자의 업무 DB 기관으로 채웁니다(요청 본문 값 아님).
grant insert (organization_id, auth_user_id, login_id, display_name, role, status, password_change_required) on table public.app_users to outfoot_api;

-- source: 20261003131200_t03_admin_accounts.sql statement 16
create policy app_users_insert_pending_for_api on public.app_users for insert to outfoot_api with check (status = 'PENDING');

-- source: 20261003131200_t03_admin_accounts.sql statement 17
-- 상태·역할·비밀번호 변경 필요·버전·동기화 표시만 수정(기관·로그인 아이디·인증 사용자 ID는 바꿀 수 없음). 상태 전이는 위 트리거가 제한합니다.
-- 행 잠금(select ... for update)도 이 수정 권한으로 합니다.
grant update (role, status, password_change_required, version, auth_sync_required) on table public.app_users to outfoot_api;

-- source: 20261003131200_t03_admin_accounts.sql statement 18
create policy app_users_update_for_api on public.app_users for update to outfoot_api using (true) with check (true);

-- source: 20261003131200_t03_admin_accounts.sql statement 19
-- 생성 취소: 아직 ACTIVE가 된 적 없는 PENDING 예약 행만 삭제(정책). 사용한 계정은 삭제하지 않고 사용 중지합니다(논리삭제 원칙).
grant delete on table public.app_users to outfoot_api;

-- source: 20261003131200_t03_admin_accounts.sql statement 20
create policy app_users_delete_pending_for_api on public.app_users for delete to outfoot_api using (status = 'PENDING');

-- source: 20261003131200_t03_admin_accounts.sql statement 21
-- 감사 기록 추가만(조회·수정·삭제 없음)
grant insert (organization_id, actor_user_id, action, entity_type, entity_id, metadata, request_id) on table public.audit_logs to outfoot_api;

-- source: 20261003131200_t03_admin_accounts.sql statement 22
create policy audit_logs_insert_for_api on public.audit_logs for insert to outfoot_api with check (true);

-- source: 20261005120000_t05_patients.sql statement 1
-- T05: 환자 검색·등록·수정, 전화번호 중복 후보, 환자 상세·상담 회차 조회에 필요한 값 제약·감사 대상·서버 역할 권한.
-- 앞선 마이그레이션은 로컬 DB에 적용되어 있으므로 고치지 않고 이 후속 마이그레이션으로 더합니다. 기존 행을 보존하고 표준 PostgreSQL만 씁니다.
--
-- 전화번호(구현 제안 P31): 서버(packages/api-core)가 정규화한 번호를 AES-256-GCM으로 암호화해 phone_encrypted에, 기관 범위 HMAC-SHA-256 조회 해시를
-- phone_lookup_hash에 저장합니다. 키는 함수 비밀값(PATIENT_PHONE_ENCRYPTION_KEY·PATIENT_PHONE_LOOKUP_KEY)이며 DB·Git에 두지 않습니다.
-- DB에는 평문 번호가 들어오지 않아야 하므로 형식 제약으로 평문·해시 아닌 값이 저장되는 실수를 막습니다(키가 없으면 서버가 저장하지 않음).

-- 1) 환자 값 제약(구현 제안 P33, 성별 허용값은 O03 확정 전 제안). 기존 seed(FEMALE·MALE, 출생연도만, 전화번호 없음)는 모두 만족합니다.
--    성별: FEMALE·MALE·UNDISCLOSED(응답 안 함), NULL은 미입력(응답 안 함과 구분, D08).
alter table public.patients add constraint patients_sex_allowed check (sex is null or sex in ('FEMALE', 'MALE', 'UNDISCLOSED'));

-- source: 20261005120000_t05_patients.sql statement 2
--    나이 정보는 출생연도 또는 등록 시 나이 중 하나만(둘 다 비워 둘 수 있음).
alter table public.patients add constraint patients_age_input_single check (birth_year is null or age_at_registration is null);

-- source: 20261005120000_t05_patients.sql statement 3
--    이름 길이(앞뒤 공백 제거는 서버가 함). 비어 있지 않음 검사는 T02 제약 그대로.
alter table public.patients add constraint patients_name_length check (char_length(name) <= 50);

-- source: 20261005120000_t05_patients.sql statement 4
--    전화번호 암호문과 조회 해시는 함께 있거나 함께 없습니다.
alter table public.patients add constraint patients_phone_pair check ((phone_encrypted is null) = (phone_lookup_hash is null));

-- source: 20261005120000_t05_patients.sql statement 5
--    조회 해시는 HMAC-SHA-256 소문자 16진수 64자.
alter table public.patients add constraint patients_phone_lookup_hash_format check (phone_lookup_hash is null or phone_lookup_hash ~ '^[0-9a-f]{64}$');

-- source: 20261005120000_t05_patients.sql statement 6
--    암호문 형식: 1바이트 형식 버전(1) + 12바이트 IV + 암호문 + 16바이트 인증 태그. 평문 번호(최대 11바이트)는 길이로 걸러집니다.
alter table public.patients add constraint patients_phone_encrypted_format check (
  phone_encrypted is null or (octet_length(phone_encrypted) between 30 and 64 and get_byte(phone_encrypted, 0) = 1)
);

-- source: 20261005120000_t05_patients.sql statement 7
-- 2) 감사 기록 대상 확장: 환자 등록·핵심정보 수정(docs/13 감사 대상). metadata에는 바뀐 항목 이름·중복 확인 여부만 넣고 이름·전화번호 값을 넣지 않습니다.
--    대표적인 개인정보 키 이름도 DB에서 막습니다(T03의 비밀값 키 목록에 더함). 감사 기록 조회 화면과 그 밖의 대상은 T16입니다.
alter table public.audit_logs drop constraint audit_logs_action_check;

-- source: 20261005120000_t05_patients.sql statement 8
alter table public.audit_logs add constraint audit_logs_action_check check (action in (
  'USER_CREATED', 'USER_DEACTIVATED', 'USER_REACTIVATED', 'USER_ROLE_CHANGED', 'USER_PASSWORD_RESET', 'USER_PROVISIONING_CANCELLED',
  'PATIENT_CREATED', 'PATIENT_UPDATED'
));

-- source: 20261005120000_t05_patients.sql statement 9
alter table public.audit_logs drop constraint audit_logs_entity_type_check;

-- source: 20261005120000_t05_patients.sql statement 10
alter table public.audit_logs add constraint audit_logs_entity_type_check check (entity_type in ('APP_USER', 'PATIENT'));

-- source: 20261005120000_t05_patients.sql statement 11
alter table public.audit_logs drop constraint audit_logs_metadata_check;

-- source: 20261005120000_t05_patients.sql statement 12
alter table public.audit_logs add constraint audit_logs_metadata_check check (
  jsonb_typeof(metadata) = 'object'
  and not (metadata ?| array[
    'password', 'temporaryPassword', 'token', 'accessToken', 'refreshToken', 'secret', 'apiKey',
    'name', 'patientName', 'phone', 'phoneNumber'
  ])
);

-- source: 20261005120000_t05_patients.sql statement 13
-- 3) 서버 역할(outfoot_api) 권한: 환자 검색·등록·수정과 회차 조회에 필요한 열·행만 엽니다.
--    기관 경계·역할 판단은 함수 코드가 하고(요청자의 업무 DB 기관만), 아래 정책은 "서버 역할이 어떤 행을 다룰 수 있는가"만 정합니다.
--    Data API 역할(anon·authenticated·service_role)에는 여전히 권한·정책이 없습니다(T02 회수 유지).
-- 환자: 조회(검색·상세·중복 후보), 등록(ID는 서버가 미리 정함: 암호문을 환자 ID에 묶기 위함), 수정(기관·삭제 상태·작성 시각 제외). 삭제 권한 없음.
grant select (id, organization_id, name, phone_encrypted, phone_lookup_hash, sex, birth_year, age_at_registration, version, deleted_at, created_at, updated_at)
  on table public.patients to outfoot_api;

-- source: 20261005120000_t05_patients.sql statement 14
grant insert (id, organization_id, name, phone_encrypted, phone_lookup_hash, sex, birth_year, age_at_registration) on table public.patients to outfoot_api;

-- source: 20261005120000_t05_patients.sql statement 15
grant update (name, phone_encrypted, phone_lookup_hash, sex, birth_year, age_at_registration, version) on table public.patients to outfoot_api;

-- source: 20261005120000_t05_patients.sql statement 16
create policy patients_select_for_api on public.patients for select to outfoot_api using (true);

-- source: 20261005120000_t05_patients.sql statement 17
create policy patients_insert_for_api on public.patients for insert to outfoot_api with check (deleted_at is null);

-- source: 20261005120000_t05_patients.sql statement 18
-- 논리삭제된 환자는 수정하지 않습니다(행 잠금 select ... for update도 이 수정 권한으로 함).
create policy patients_update_for_api on public.patients for update to outfoot_api using (deleted_at is null) with check (deleted_at is null);

-- source: 20261005120000_t05_patients.sql statement 19
-- 상담 회차 조회(환자 상세·목록의 최근 상담). 삭제 사유·삭제자 등은 열지 않고, 상담 생성·수정은 T06 이후 마이그레이션에서 엽니다.
grant select (id, organization_id, patient_id, practitioner_id, sequence, status, final_decision, deleted_at, created_at) on table public.consultations to outfoot_api;

-- source: 20261005120000_t05_patients.sql statement 20
create policy consultations_select_for_api on public.consultations for select to outfoot_api using (true);

-- source: 20261005120000_t05_patients.sql statement 21
grant select (organization_id, consultation_id, source, concern_type) on table public.consultation_concern_types to outfoot_api;

-- source: 20261005120000_t05_patients.sql statement 22
create policy consultation_concern_types_select_for_api on public.consultation_concern_types for select to outfoot_api using (true);

-- source: 20261006120000_t06_consultations.sql statement 1
-- T06: 상담 접수·담당자·회차·상태(접수 → 사전질문)와 질문지 링크 발급·재발급·폐기에 필요한 열·테이블·제약·감사 대상·서버 역할 권한.
-- 앞선 마이그레이션은 로컬 DB에 적용되어 있으므로 고치지 않고 이 후속 마이그레이션으로 더합니다. 기존 행을 보존하고 표준 PostgreSQL만 씁니다.
-- 근거: docs/03(권한표·상담 흐름), docs/09(Consultation·QuestionnaireLink), docs/13(공개 질문지 링크), 구현 제안 P37~P39(docs/02).

-- 1) 상담: 접수 요청 키(같은 요청 재전송 시 새 회차를 만들지 않음, P37). 기존 행은 null로 둡니다(키 없이 만든 seed·T06 전 상담).
alter table public.consultations add column create_request_key uuid;

-- source: 20261006120000_t06_consultations.sql statement 2
create unique index consultations_org_request_key_key on public.consultations (organization_id, create_request_key) where create_request_key is not null;

-- source: 20261006120000_t06_consultations.sql statement 3
-- 회차 부여(삭제된 회차 포함 최대 회차 + 1)와 목록(최근 접수순 커서)용 인덱스
create index consultations_patient_sequence_idx on public.consultations (patient_id, sequence desc);

-- source: 20261006120000_t06_consultations.sql statement 4
create index consultations_org_created_idx on public.consultations (organization_id, created_at desc, id desc) where deleted_at is null;

-- source: 20261006120000_t06_consultations.sql statement 5
-- 2) 상담 단계 전이 제한(P38). T06에서 허용하는 단계 변경은 첫 질문지 링크 발급 때의 접수(INTAKE) → 사전질문(QUESTIONNAIRE)뿐입니다.
--    방문 상담·분석 검토·종결과 결론(final_decision)은 T07·T08·T15가 각자의 절차(제출·저장·원자적 확정)와 함께 이 함수를 바꿔 엽니다.
--    서버 코드에 단계 변경 경로가 없어도 DB에서 한 번 더 막아, 단계 변경으로 질문지 제출·방문 기록·최종확정 절차를 건너뛸 수 없게 합니다.
--    모든 DB 역할에 적용됩니다(seed·검사는 원하는 단계로 행을 새로 넣고, 기존 행의 단계를 바꾸지 않음). 논리삭제(deleted_*)는 이 트리거와 무관합니다.
create function public.consultations_check_transition()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status is distinct from old.status and not (old.status = 'INTAKE' and new.status = 'QUESTIONNAIRE') then
    raise exception 'consultation status transition is not allowed' using errcode = '23514';
  end if;
  if new.final_decision is distinct from old.final_decision then
    raise exception 'consultation final decision is set only by finalization' using errcode = '23514';
  end if;
  return new;
end;
$$;

-- source: 20261006120000_t06_consultations.sql statement 6
revoke execute on function public.consultations_check_transition() from public;

-- source: 20261006120000_t06_consultations.sql statement 7
create trigger consultations_status_transition before update of status, final_decision on public.consultations
  for each row execute function public.consultations_check_transition();

-- source: 20261006120000_t06_consultations.sql statement 8
-- 3) 질문지 링크(P39). 토큰 원문은 저장하지 않고 SHA-256 해시(소문자 16진수 64자)만 둡니다. 원문은 발급 응답에 한 번만 담깁니다.
--    상담마다 "열린 링크"(폐기·제출 전, 만료 여부 무관)는 최대 하나입니다(부분 유일 인덱스). 재발급은 같은 트랜잭션에서 열린 링크를 폐기한 뒤 새 링크를 넣습니다.
--    만료는 저장하지 않고 expires_at과 현재 시각으로 판단합니다(유효 72시간은 P08 제안값). 제출 시각(submitted_at)은 공개 질문지 제출(T07)이 기록합니다.
--    기관 경계: 상담·발급자·폐기자를 (기관, ID) 복합 외래키로 묶어 다른 기관 데이터와 연결되지 않게 합니다. 삭제는 하지 않습니다(이력 보존).
create table public.questionnaire_links (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  consultation_id uuid not null,
  token_hash text not null check (token_hash ~ '^[0-9a-f]{64}$'),
  issued_by uuid not null,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  revoked_by uuid,
  revoke_reason text check (revoke_reason in ('REISSUED', 'REVOKED_BY_STAFF')),
  submitted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (organization_id, consultation_id) references public.consultations (organization_id, id),
  foreign key (organization_id, issued_by) references public.app_users (organization_id, id),
  foreign key (organization_id, revoked_by) references public.app_users (organization_id, id),
  constraint questionnaire_links_token_hash_key unique (token_hash),
  constraint questionnaire_links_expiry_after_issue check (expires_at > created_at),
  constraint questionnaire_links_revocation_complete check (
    (revoked_at is null and revoked_by is null and revoke_reason is null)
    or (revoked_at is not null and revoked_by is not null and revoke_reason is not null)
  ),
  constraint questionnaire_links_revoked_or_submitted check (revoked_at is null or submitted_at is null)
);

-- source: 20261006120000_t06_consultations.sql statement 9
create unique index questionnaire_links_one_open_key on public.questionnaire_links (consultation_id) where revoked_at is null and submitted_at is null;

-- source: 20261006120000_t06_consultations.sql statement 10
create index questionnaire_links_consultation_idx on public.questionnaire_links (consultation_id, created_at desc);

-- source: 20261006120000_t06_consultations.sql statement 11
create trigger questionnaire_links_set_updated_at before update on public.questionnaire_links
  for each row execute function public.set_updated_at();

-- source: 20261006120000_t06_consultations.sql statement 12
-- RLS 기본 차단과 Data API 역할 권한 회수(T02와 같은 원칙). 새 테이블은 Supabase 기본 권한으로 Data API 역할에 열릴 수 있어 직접 회수합니다.
alter table public.questionnaire_links enable row level security;

-- source: 20261006120000_t06_consultations.sql statement 13
revoke all on table public.questionnaire_links from public;

-- source: 20261006120000_t06_consultations.sql statement 14
-- 4) 감사 대상 확장: 상담 접수·담당자 변경, 링크 발급·폐기(docs/13 감사 대상). metadata에는 ID·회차·단계·사유만 넣습니다.
--    토큰 원문·해시·링크 주소도 DB에서 막습니다(기존 비밀값·개인정보 키 목록에 더함).
alter table public.audit_logs drop constraint audit_logs_action_check;

-- source: 20261006120000_t06_consultations.sql statement 15
alter table public.audit_logs add constraint audit_logs_action_check check (action in (
  'USER_CREATED', 'USER_DEACTIVATED', 'USER_REACTIVATED', 'USER_ROLE_CHANGED', 'USER_PASSWORD_RESET', 'USER_PROVISIONING_CANCELLED',
  'PATIENT_CREATED', 'PATIENT_UPDATED',
  'CONSULTATION_CREATED', 'CONSULTATION_REASSIGNED', 'QUESTIONNAIRE_LINK_ISSUED', 'QUESTIONNAIRE_LINK_REVOKED'
));

-- source: 20261006120000_t06_consultations.sql statement 16
alter table public.audit_logs drop constraint audit_logs_entity_type_check;

-- source: 20261006120000_t06_consultations.sql statement 17
alter table public.audit_logs add constraint audit_logs_entity_type_check check (entity_type in ('APP_USER', 'PATIENT', 'CONSULTATION', 'QUESTIONNAIRE_LINK'));

-- source: 20261006120000_t06_consultations.sql statement 18
alter table public.audit_logs drop constraint audit_logs_metadata_check;

-- source: 20261006120000_t06_consultations.sql statement 19
alter table public.audit_logs add constraint audit_logs_metadata_check check (
  jsonb_typeof(metadata) = 'object'
  and not (metadata ?| array[
    'password', 'temporaryPassword', 'token', 'accessToken', 'refreshToken', 'secret', 'apiKey',
    'name', 'patientName', 'phone', 'phoneNumber',
    'tokenHash', 'questionnaireToken', 'link', 'linkUrl', 'url'
  ])
);

-- source: 20261006120000_t06_consultations.sql statement 20
-- 5) 서버 역할(outfoot_api) 권한: 상담 접수·조회·담당자 변경·단계(접수 → 사전질문)와 링크 발급·폐기·조회에 필요한 열·행만 엽니다.
--    기관 경계·담당자·역할 판단은 함수 코드가 하고(요청자의 업무 DB 기관만), 아래 정책은 "서버 역할이 어떤 행을 다룰 수 있는가"만 정합니다.
--    Data API 역할(anon·authenticated·service_role)에는 여전히 권한·정책이 없습니다(T02 회수 유지).
-- 상담: 상세·낙관적 잠금·요청 키 확인에 필요한 열 조회를 더합니다(T05의 회차 표시 열에 더함. 삭제 사유·삭제자는 여전히 열지 않음).
grant select (version, updated_at, create_request_key) on table public.consultations to outfoot_api;

-- source: 20261006120000_t06_consultations.sql statement 21
-- 접수: ID(서버가 정함)·기관·환자·담당자·회차·요청 키만. 단계는 기본값(INTAKE)이며 정책이 접수 단계·결론 없음·삭제 아님만 허용합니다.
grant insert (id, organization_id, patient_id, practitioner_id, sequence, create_request_key) on table public.consultations to outfoot_api;

-- source: 20261006120000_t06_consultations.sql statement 22
create policy consultations_insert_for_api on public.consultations for insert to outfoot_api
  with check (status = 'INTAKE' and final_decision is null and deleted_at is null);

-- source: 20261006120000_t06_consultations.sql statement 23
-- 수정: 담당자·단계·버전만(기관·환자·회차·결론·삭제 상태 제외). 논리삭제된 상담은 수정하지 않습니다. 단계 전이는 위 트리거가 제한합니다.
-- 행 잠금(select ... for update)도 이 수정 권한으로 합니다.
grant update (practitioner_id, status, version) on table public.consultations to outfoot_api;

-- source: 20261006120000_t06_consultations.sql statement 24
create policy consultations_update_for_api on public.consultations for update to outfoot_api using (deleted_at is null) with check (deleted_at is null);

-- source: 20261006120000_t06_consultations.sql statement 25
-- 질문지 링크: 토큰 해시는 쓰기만 하고 읽지 않습니다(직원 경로는 해시가 필요 없음. 공개 질문지 경로의 해시 조회 권한은 T07에서 엽니다).
grant select (id, organization_id, consultation_id, issued_by, expires_at, revoked_at, revoked_by, revoke_reason, submitted_at, created_at, updated_at)
  on table public.questionnaire_links to outfoot_api;

-- source: 20261006120000_t06_consultations.sql statement 26
grant insert (id, organization_id, consultation_id, token_hash, issued_by, expires_at) on table public.questionnaire_links to outfoot_api;

-- source: 20261006120000_t06_consultations.sql statement 27
-- 폐기만 수정(폐기 시각·폐기자·사유). 열린 링크만 폐기할 수 있고 폐기를 되돌릴 수 없습니다(정책). 제출 기록은 T07.
grant update (revoked_at, revoked_by, revoke_reason) on table public.questionnaire_links to outfoot_api;

-- source: 20261006120000_t06_consultations.sql statement 28
create policy questionnaire_links_select_for_api on public.questionnaire_links for select to outfoot_api using (true);

-- source: 20261006120000_t06_consultations.sql statement 29
create policy questionnaire_links_insert_for_api on public.questionnaire_links for insert to outfoot_api
  with check (revoked_at is null and submitted_at is null);

-- source: 20261006120000_t06_consultations.sql statement 30
create policy questionnaire_links_update_for_api on public.questionnaire_links for update to outfoot_api
  using (revoked_at is null and submitted_at is null) with check (revoked_at is not null);

-- source: 20261006150000_t06_review_request_identity.sql statement 1
-- T06 검토 보완(2026-10-06): 접수 요청 키 재전송의 동일성을 바뀔 수 있는 현재 담당자가 아니라 최초 접수 요청의 불변 정보로 판정합니다(P37).
-- 응답을 받지 못한 뒤 관리자가 담당자를 바꾸면, 같은 요청을 다시 보내도 현재 담당자와 달라 "다른 요청"으로 거부되던 문제를 고칩니다.
-- 이미 적용한 20261006120000_t06_consultations는 고치지 않고 이 후속 마이그레이션으로 더합니다. 기존 행을 보존하고 표준 PostgreSQL만 씁니다.

-- 1) 최초 담당자: 요청 키로 접수한 상담이 접수될 때의 담당자입니다. 이후 담당자 변경과 관계없이 바뀌지 않습니다.
--    요청 키 없이 만든 상담(seed·T06 전 상담)은 재전송 판정이 없으므로 null로 둡니다.
alter table public.consultations add column initial_practitioner_id uuid;

-- source: 20261006150000_t06_review_request_identity.sql statement 2
-- 2) 기존 요청 키 행 채우기: 같은 트랜잭션에서 남긴 접수 감사 기록의 담당자 → (없으면) 첫 담당자 변경 기록의 이전 담당자 → (변경 기록도 없으면)
--    현재 담당자 순으로 정합니다. 감사 기록의 값은 UUID 형식이고 같은 기관 직원일 때만 씁니다(아래 외래 키와 같은 조건).
--    값 채우기는 내용 변경이 아니므로 수정 시각(updated_at)·버전을 바꾸지 않습니다(수정 시각 트리거를 이 문장 동안만 끕니다).
alter table public.consultations disable trigger consultations_set_updated_at;

-- source: 20261006150000_t06_review_request_identity.sql statement 3
update public.consultations c
set initial_practitioner_id = coalesce(
  (select (a.metadata->>'practitionerId')::uuid
     from public.audit_logs a
     join public.app_users u on u.organization_id = c.organization_id and u.id::text = a.metadata->>'practitionerId'
    where a.organization_id = c.organization_id and a.entity_type = 'CONSULTATION' and a.entity_id = c.id
      and a.action = 'CONSULTATION_CREATED'
      and a.metadata->>'practitionerId' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    order by a.occurred_at, a.id limit 1),
  (select (a.metadata->>'fromPractitionerId')::uuid
     from public.audit_logs a
     join public.app_users u on u.organization_id = c.organization_id and u.id::text = a.metadata->>'fromPractitionerId'
    where a.organization_id = c.organization_id and a.entity_type = 'CONSULTATION' and a.entity_id = c.id
      and a.action = 'CONSULTATION_REASSIGNED'
      and a.metadata->>'fromPractitionerId' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    order by a.occurred_at, a.id limit 1),
  c.practitioner_id)
where c.create_request_key is not null and c.initial_practitioner_id is null;

-- source: 20261006150000_t06_review_request_identity.sql statement 4
alter table public.consultations enable trigger consultations_set_updated_at;

-- source: 20261006150000_t06_review_request_identity.sql statement 5
-- 3) 제약: 최초 담당자는 같은 기관 직원이며, 요청 키로 접수한 상담에는 반드시 있습니다.
alter table public.consultations
  add constraint consultations_initial_practitioner_fkey
    foreign key (organization_id, initial_practitioner_id) references public.app_users (organization_id, id),
  add constraint consultations_request_key_initial_practitioner check (create_request_key is null or initial_practitioner_id is not null);

-- source: 20261006150000_t06_review_request_identity.sql statement 6
-- 4) 서버 역할(outfoot_api) 권한: 접수 때 쓰기와 재전송 판정용 조회만 엽니다. 수정 권한은 주지 않아 서버 역할은 최초 담당자를 바꿀 수 없습니다.
--    Data API 역할(anon·authenticated·service_role)에는 여전히 권한·정책이 없습니다(T02 회수 유지).
grant select (initial_practitioner_id) on table public.consultations to outfoot_api;

-- source: 20261006150000_t06_review_request_identity.sql statement 7
grant insert (initial_practitioner_id) on table public.consultations to outfoot_api;

-- source: 20261006150000_t06_review_request_identity.sql statement 8
-- 접수 정책: 기존 조건(접수 단계·결론 없음·삭제 아님)에 "최초 담당자는 접수 때 담당자와 같음"을 더합니다.
drop policy consultations_insert_for_api on public.consultations;

-- source: 20261006150000_t06_review_request_identity.sql statement 9
create policy consultations_insert_for_api on public.consultations for insert to outfoot_api
  with check (
    status = 'INTAKE' and final_decision is null and deleted_at is null
    and (initial_practitioner_id is null or initial_practitioner_id = practitioner_id)
  );

-- source: 20261007120000_t07_questionnaire_submissions.sql statement 1
-- T07: 공개 질문지 제출. 환자 원답 스냅샷(불변)·질문지 버전, 링크 제출 상태, 환자가 고른 상담 유형, 환자 제출 감사 기록, 서버 역할 권한.
-- 앞선 마이그레이션은 로컬 DB에 적용되어 있으므로 고치지 않고 이 후속 마이그레이션으로 더합니다. 기존 행을 보존하고 표준 PostgreSQL만 씁니다.
-- 근거: docs/05(질문지·분기), docs/09(QuestionnaireSubmission), docs/13(공개 질문지 링크·감사 대상), 구현 제안 P40~P42(docs/02).

-- 1) 질문지 제출: 상담마다 한 번(P42), 링크마다 한 번. 원답은 정의 버전과 함께 answers(jsonb 객체)에 서버가 검증·정리한 형태로 저장하고 바꾸지 않습니다.
--    방문 시 확인·정정은 이 행을 고치지 않고 별도 확인 기록으로 남깁니다(T08). 동의 버전은 O07 확정 전이라 두지 않습니다.
alter table public.questionnaire_links add constraint questionnaire_links_consultation_link_key unique (consultation_id, id);

-- source: 20261007120000_t07_questionnaire_submissions.sql statement 2
create table public.questionnaire_submissions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  consultation_id uuid not null,
  link_id uuid not null,
  definition_version text not null check (definition_version ~ '^[A-Za-z0-9._-]{1,64}$'),
  -- 화면이 제출 시도마다 만든 키. 응답을 받지 못한 뒤 같은 키로 다시 보내면 새로 저장하지 않고 처음 결과를 돌려줍니다.
  submission_key uuid not null,
  answers jsonb not null check (jsonb_typeof(answers) = 'object'),
  submitted_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  foreign key (organization_id, consultation_id) references public.consultations (organization_id, id),
  foreign key (consultation_id, link_id) references public.questionnaire_links (consultation_id, id),
  constraint questionnaire_submissions_consultation_key unique (consultation_id),
  constraint questionnaire_submissions_link_key unique (link_id)
);

-- source: 20261007120000_t07_questionnaire_submissions.sql statement 3
-- 원답 불변: 어떤 DB 역할도 제출 행을 수정할 수 없습니다(T06 단계 전이 트리거와 같은 방식). 삭제는 서버 역할 권한이 없고 소유자만 할 수 있습니다.
create function public.questionnaire_submissions_immutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'questionnaire submissions are immutable' using errcode = '23514';
end;
$$;

-- source: 20261007120000_t07_questionnaire_submissions.sql statement 4
revoke execute on function public.questionnaire_submissions_immutable() from public;

-- source: 20261007120000_t07_questionnaire_submissions.sql statement 5
create trigger questionnaire_submissions_no_update before update on public.questionnaire_submissions
  for each row execute function public.questionnaire_submissions_immutable();

-- source: 20261007120000_t07_questionnaire_submissions.sql statement 6
-- 제출 조건을 DB에서 한 번 더 확인합니다(서버 코드가 먼저 판단): 같은 기관·같은 상담의 열린 링크(폐기·제출 전, 만료 전)이고 상담이 사전질문 단계·삭제 아님.
create function public.questionnaire_submissions_check_link()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (
    select 1
    from public.questionnaire_links l
    join public.consultations c on c.organization_id = l.organization_id and c.id = l.consultation_id
    where l.id = new.link_id and l.consultation_id = new.consultation_id and l.organization_id = new.organization_id
      and l.revoked_at is null and l.submitted_at is null and l.expires_at > now()
      and c.status = 'QUESTIONNAIRE' and c.deleted_at is null
  ) then
    raise exception 'questionnaire link is not open for submission' using errcode = '23514';
  end if;
  return new;
end;
$$;

-- source: 20261007120000_t07_questionnaire_submissions.sql statement 7
revoke execute on function public.questionnaire_submissions_check_link() from public;

-- source: 20261007120000_t07_questionnaire_submissions.sql statement 8
create trigger questionnaire_submissions_check_link before insert on public.questionnaire_submissions
  for each row execute function public.questionnaire_submissions_check_link();

-- source: 20261007120000_t07_questionnaire_submissions.sql statement 9
alter table public.questionnaire_submissions enable row level security;

-- source: 20261007120000_t07_questionnaire_submissions.sql statement 10
revoke all on table public.questionnaire_submissions from public;

-- source: 20261007120000_t07_questionnaire_submissions.sql statement 11
-- 2) 링크 제출 상태: 제출 행이 있을 때만 submitted_at을 기록할 수 있고(같은 트랜잭션에서 제출 행을 먼저 넣음), 기록한 제출 시각은 바꾸지 않습니다.
create function public.questionnaire_links_check_submission()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.submitted_at is not null and new.submitted_at is distinct from old.submitted_at then
    raise exception 'questionnaire link submission time cannot change' using errcode = '23514';
  end if;
  if old.submitted_at is null and new.submitted_at is not null
    and not exists (select 1 from public.questionnaire_submissions s where s.link_id = new.id) then
    raise exception 'questionnaire link has no submission' using errcode = '23514';
  end if;
  return new;
end;
$$;

-- source: 20261007120000_t07_questionnaire_submissions.sql statement 12
revoke execute on function public.questionnaire_links_check_submission() from public;

-- source: 20261007120000_t07_questionnaire_submissions.sql statement 13
create trigger questionnaire_links_check_submission before update of submitted_at on public.questionnaire_links
  for each row execute function public.questionnaire_links_check_submission();

-- source: 20261007120000_t07_questionnaire_submissions.sql statement 14
-- 3) 환자 제출 감사: 행위자가 직원이 아닌 질문지 링크(환자)일 수 있게 합니다. 기존 행은 모두 직원(STAFF)입니다.
--    링크 행위자는 제출 작업에만 쓰고, 직원 행위자는 이전처럼 같은 기관 직원 ID가 반드시 있습니다.
alter table public.audit_logs add column actor_type text not null default 'STAFF' check (actor_type in ('STAFF', 'QUESTIONNAIRE_LINK'));

-- source: 20261007120000_t07_questionnaire_submissions.sql statement 15
alter table public.audit_logs alter column actor_user_id drop not null;

-- source: 20261007120000_t07_questionnaire_submissions.sql statement 16
alter table public.audit_logs add constraint audit_logs_actor_present check ((actor_type = 'STAFF') = (actor_user_id is not null));

-- source: 20261007120000_t07_questionnaire_submissions.sql statement 17
alter table public.audit_logs add constraint audit_logs_link_actor_action check (actor_type <> 'QUESTIONNAIRE_LINK' or action = 'QUESTIONNAIRE_SUBMITTED');

-- source: 20261007120000_t07_questionnaire_submissions.sql statement 18
alter table public.audit_logs drop constraint audit_logs_action_check;

-- source: 20261007120000_t07_questionnaire_submissions.sql statement 19
alter table public.audit_logs add constraint audit_logs_action_check check (action in (
  'USER_CREATED', 'USER_DEACTIVATED', 'USER_REACTIVATED', 'USER_ROLE_CHANGED', 'USER_PASSWORD_RESET', 'USER_PROVISIONING_CANCELLED',
  'PATIENT_CREATED', 'PATIENT_UPDATED',
  'CONSULTATION_CREATED', 'CONSULTATION_REASSIGNED', 'QUESTIONNAIRE_LINK_ISSUED', 'QUESTIONNAIRE_LINK_REVOKED',
  'QUESTIONNAIRE_SUBMITTED'
));

-- source: 20261007120000_t07_questionnaire_submissions.sql statement 20
alter table public.audit_logs drop constraint audit_logs_entity_type_check;

-- source: 20261007120000_t07_questionnaire_submissions.sql statement 21
alter table public.audit_logs add constraint audit_logs_entity_type_check check (entity_type in ('APP_USER', 'PATIENT', 'CONSULTATION', 'QUESTIONNAIRE_LINK', 'QUESTIONNAIRE_SUBMISSION'));

-- source: 20261007120000_t07_questionnaire_submissions.sql statement 22
-- metadata 금지 키에 답변 원문 키를 더합니다(제출 감사에는 ID·버전·상담 유형 코드만).
alter table public.audit_logs drop constraint audit_logs_metadata_check;

-- source: 20261007120000_t07_questionnaire_submissions.sql statement 23
alter table public.audit_logs add constraint audit_logs_metadata_check check (
  jsonb_typeof(metadata) = 'object'
  and not (metadata ?| array[
    'password', 'temporaryPassword', 'token', 'accessToken', 'refreshToken', 'secret', 'apiKey',
    'name', 'patientName', 'phone', 'phoneNumber',
    'tokenHash', 'questionnaireToken', 'link', 'linkUrl', 'url',
    'answers', 'answer'
  ])
);

-- source: 20261007120000_t07_questionnaire_submissions.sql statement 24
-- 4) 서버 역할(outfoot_api) 권한: 공개 질문지 경로가 쓰는 열·행만 엽니다. Data API 역할(anon·authenticated·service_role)에는 여전히 권한·정책이 없습니다.
-- 링크: 토큰 해시로 링크를 찾는 조회(공개 경로의 유일한 입력), 제출 시각 기록. 제출은 열린 링크에만 하고, 폐기와 제출을 함께 기록할 수 없습니다(T06 제약).
grant select (token_hash) on table public.questionnaire_links to outfoot_api;

-- source: 20261007120000_t07_questionnaire_submissions.sql statement 25
grant update (submitted_at) on table public.questionnaire_links to outfoot_api;

-- source: 20261007120000_t07_questionnaire_submissions.sql statement 26
drop policy questionnaire_links_update_for_api on public.questionnaire_links;

-- source: 20261007120000_t07_questionnaire_submissions.sql statement 27
create policy questionnaire_links_update_for_api on public.questionnaire_links for update to outfoot_api
  using (revoked_at is null and submitted_at is null)
  with check ((revoked_at is not null) <> (submitted_at is not null));

-- source: 20261007120000_t07_questionnaire_submissions.sql statement 28
-- 제출: 추가만(원답 열은 서버 역할이 다시 읽지 않음 — 직원 화면의 원답 조회는 T08에서 엶). 수정·삭제 권한 없음.
grant insert (id, organization_id, consultation_id, link_id, definition_version, submission_key, answers) on table public.questionnaire_submissions to outfoot_api;

-- source: 20261007120000_t07_questionnaire_submissions.sql statement 29
grant select (id, organization_id, consultation_id, link_id, definition_version, submission_key, submitted_at, created_at) on table public.questionnaire_submissions to outfoot_api;

-- source: 20261007120000_t07_questionnaire_submissions.sql statement 30
create policy questionnaire_submissions_select_for_api on public.questionnaire_submissions for select to outfoot_api using (true);

-- source: 20261007120000_t07_questionnaire_submissions.sql statement 31
create policy questionnaire_submissions_insert_for_api on public.questionnaire_submissions for insert to outfoot_api with check (true);

-- source: 20261007120000_t07_questionnaire_submissions.sql statement 32
-- 환자가 고른 상담 유형: 환자 선택(PATIENT_SELECTED)만 추가하고 기록자는 비워 둡니다(시술자 확인은 T08).
grant insert (organization_id, consultation_id, source, concern_type) on table public.consultation_concern_types to outfoot_api;

-- source: 20261007120000_t07_questionnaire_submissions.sql statement 33
create policy consultation_concern_types_insert_for_api on public.consultation_concern_types for insert to outfoot_api
  with check (source = 'PATIENT_SELECTED' and recorded_by is null);

-- source: 20261007120000_t07_questionnaire_submissions.sql statement 34
-- 감사: 행위자 종류를 함께 넣습니다(기존 직원 경로는 기본값 STAFF).
grant insert (actor_type) on table public.audit_logs to outfoot_api;

-- source: 20261008120000_t08_visit_records.sql statement 1
-- T08: 직원 원답 조회·방문 상담 개정. 기존 제출·환자 선택 유형·이전 방문값을 바꾸지 않고 snapshot을 추가합니다.
-- 소유자의 합성 검사 정리를 제외하면 삭제 권한을 열지 않습니다. 원격 변경·기존 seed 변경은 없습니다.

create table public.visit_records (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  consultation_id uuid not null,
  submission_id uuid not null references public.questionnaire_submissions (id),
  definition_version text not null check (definition_version ~ '^[A-Za-z0-9._-]{1,64}$'),
  version integer not null check (version > 0),
  completion_state text not null check (completion_state in ('DRAFT', 'COMPLETE')),
  confirmed_types text[] not null check (confirmed_types in (
    array['NAIL'], array['PAIN_INSOLE'], array['NAIL', 'PAIN_INSOLE'], array['PAIN_INSOLE', 'NAIL']
  )),
  fields jsonb not null check (jsonb_typeof(fields) = 'object'),
  additional_answers jsonb not null check (jsonb_typeof(additional_answers) = 'object'),
  confirmations jsonb not null check (jsonb_typeof(confirmations) = 'object'),
  recorded_by uuid not null,
  created_at timestamptz not null default now(),
  foreign key (organization_id, consultation_id) references public.consultations (organization_id, id),
  foreign key (organization_id, recorded_by) references public.app_users (organization_id, id),
  unique (consultation_id, version)
);

-- source: 20261008120000_t08_visit_records.sql statement 2
create index visit_records_org_consultation_version_idx on public.visit_records (organization_id, consultation_id, version desc);

-- source: 20261008120000_t08_visit_records.sql statement 3
-- API가 먼저 검증하고, DB는 기관·제출·기록자·상태·연속 개정을 다시 제한합니다.
-- 상담 행 잠금은 동시 append를 직렬화합니다. 요청자 직원 행은 API가 상담보다 먼저 잠급니다.
-- 여기서 직원을 뒤늦게 잠그면 계정관리의 직원 ID 순 잠금과 교착할 수 있어 직원 조회에는 잠금을 더하지 않습니다.
create function public.visit_records_check_insert()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  consultation record;
  latest_version integer;
begin
  select c.practitioner_id, c.status, c.deleted_at into consultation
  from public.consultations c
  where c.organization_id = new.organization_id and c.id = new.consultation_id
  for update of c;
  if not found or consultation.deleted_at is not null or consultation.status not in ('QUESTIONNAIRE', 'IN_VISIT') then
    raise exception 'consultation is not open for visit records' using errcode = '23514';
  end if;
  if not exists (
    select 1 from public.app_users u join public.organizations o on o.id = u.organization_id
    where u.organization_id = new.organization_id and u.id = new.recorded_by and u.status = 'ACTIVE' and o.status = 'ACTIVE'
      and (u.role = 'ADMIN' or (u.role = 'PRACTITIONER' and u.id = consultation.practitioner_id))
  ) then
    raise exception 'visit recorder is not allowed' using errcode = '23514';
  end if;
  if not exists (
    select 1 from public.questionnaire_submissions s
    where s.id = new.submission_id and s.organization_id = new.organization_id and s.consultation_id = new.consultation_id
      and s.definition_version = new.definition_version
  ) then
    raise exception 'visit has no matching questionnaire submission' using errcode = '23514';
  end if;
  -- 환자 원선택은 확인 유형에 반드시 포함합니다. 기존 concern 행은 건드리지 않습니다.
  if exists (
    select 1 from public.consultation_concern_types t
    where t.organization_id = new.organization_id and t.consultation_id = new.consultation_id and t.source = 'PATIENT_SELECTED'
      and not (t.concern_type = any(new.confirmed_types))
  ) then
    raise exception 'visit cannot remove patient concern types' using errcode = '23514';
  end if;
  select coalesce(max(v.version), 0) into latest_version from public.visit_records v
    where v.organization_id = new.organization_id and v.consultation_id = new.consultation_id;
  if new.version <> latest_version + 1 then
    raise exception 'visit revision must append the next version' using errcode = '23514';
  end if;
  return new;
end;
$$;

-- source: 20261008120000_t08_visit_records.sql statement 4
revoke execute on function public.visit_records_check_insert() from public;

-- source: 20261008120000_t08_visit_records.sql statement 5
create trigger visit_records_check_insert before insert on public.visit_records
  for each row execute function public.visit_records_check_insert();

-- source: 20261008120000_t08_visit_records.sql statement 6
create function public.visit_records_immutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'visit records are immutable' using errcode = '23514';
end;
$$;

-- source: 20261008120000_t08_visit_records.sql statement 7
revoke execute on function public.visit_records_immutable() from public;

-- source: 20261008120000_t08_visit_records.sql statement 8
create trigger visit_records_no_update before update on public.visit_records
  for each row execute function public.visit_records_immutable();

-- source: 20261008120000_t08_visit_records.sql statement 9
-- 첫 snapshot을 같은 트랜잭션에서 저장한 뒤에만 방문 단계로 전이합니다.
-- 분석검토·최종확정 및 final_decision은 T10~T15의 절차 전까지 계속 차단합니다.
create or replace function public.consultations_check_transition()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status is distinct from old.status then
    if old.status = 'INTAKE' and new.status = 'QUESTIONNAIRE' then
      null;
    elsif old.status = 'QUESTIONNAIRE' and new.status = 'IN_VISIT'
      and old.deleted_at is null and new.deleted_at is null
      and exists (select 1 from public.questionnaire_submissions s where s.organization_id = old.organization_id and s.consultation_id = old.id)
      and exists (select 1 from public.visit_records v where v.organization_id = old.organization_id and v.consultation_id = old.id)
    then
      null;
    else
      raise exception 'consultation status transition is not allowed' using errcode = '23514';
    end if;
  end if;
  if new.final_decision is distinct from old.final_decision then
    raise exception 'consultation final decision is set only by finalization' using errcode = '23514';
  end if;
  return new;
end;
$$;

-- source: 20261008120000_t08_visit_records.sql statement 10
revoke execute on function public.consultations_check_transition() from public;

-- source: 20261008120000_t08_visit_records.sql statement 11
-- RLS는 서버 역할 조회·추가만 허용합니다. API가 요청자 기관을 검사하고 각 SQL에도 기관 조건을 넣습니다.
alter table public.visit_records enable row level security;

-- source: 20261008120000_t08_visit_records.sql statement 12
revoke all on table public.visit_records from public;

-- source: 20261008120000_t08_visit_records.sql statement 13
grant select (id, organization_id, consultation_id, submission_id, definition_version, version, completion_state,
  confirmed_types, fields, additional_answers, confirmations, recorded_by, created_at) on table public.visit_records to outfoot_api;

-- source: 20261008120000_t08_visit_records.sql statement 14
grant insert (organization_id, consultation_id, submission_id, definition_version, version, completion_state,
  confirmed_types, fields, additional_answers, confirmations, recorded_by) on table public.visit_records to outfoot_api;

-- source: 20261008120000_t08_visit_records.sql statement 15
create policy visit_records_select_for_api on public.visit_records for select to outfoot_api using (true);

-- source: 20261008120000_t08_visit_records.sql statement 16
create policy visit_records_insert_for_api on public.visit_records for insert to outfoot_api with check (true);

-- source: 20261008120000_t08_visit_records.sql statement 17
-- 직원용 adapter만 원답을 읽습니다. 공개 questionnaire 응답 DTO·SELECT에는 원답을 추가하지 않습니다.
grant select (answers) on table public.questionnaire_submissions to outfoot_api;

-- source: 20261008120000_t08_visit_records.sql statement 18
-- 감사는 snapshot 개정·완료 상태·변경 필드 ID만 기록합니다. 원답·확인값·관찰 내용은 metadata에 넣지 않습니다.
alter table public.audit_logs drop constraint audit_logs_action_check;

-- source: 20261008120000_t08_visit_records.sql statement 19
alter table public.audit_logs add constraint audit_logs_action_check check (action in (
  'USER_CREATED', 'USER_DEACTIVATED', 'USER_REACTIVATED', 'USER_ROLE_CHANGED', 'USER_PASSWORD_RESET', 'USER_PROVISIONING_CANCELLED',
  'PATIENT_CREATED', 'PATIENT_UPDATED',
  'CONSULTATION_CREATED', 'CONSULTATION_REASSIGNED', 'QUESTIONNAIRE_LINK_ISSUED', 'QUESTIONNAIRE_LINK_REVOKED',
  'QUESTIONNAIRE_SUBMITTED', 'VISIT_SAVED'
));

-- source: 20261008120000_t08_visit_records.sql statement 20
alter table public.audit_logs drop constraint audit_logs_metadata_check;

-- source: 20261008120000_t08_visit_records.sql statement 21
alter table public.audit_logs add constraint audit_logs_metadata_check check (
  jsonb_typeof(metadata) = 'object'
  and not (metadata ?| array[
    'password', 'temporaryPassword', 'token', 'accessToken', 'refreshToken', 'secret', 'apiKey',
    'name', 'patientName', 'phone', 'phoneNumber',
    'tokenHash', 'questionnaireToken', 'link', 'linkUrl', 'url',
    'answers', 'answer'
  ])
  -- T05 PATIENT_UPDATED의 fields(변경 항목 이름)는 기존대로 허용합니다.
  -- 방문 작업에만 명시적 키 목록을 적용해 새 payload·확인 내용이 감사로 유입되지 않게 합니다.
  and (action <> 'VISIT_SAVED' or (
    metadata ?& array['revision', 'completionState', 'fieldIds']
    and (metadata - array['revision', 'completionState', 'fieldIds']) = '{}'::jsonb
    and jsonb_typeof(metadata -> 'revision') = 'string'
    and (metadata ->> 'revision') ~ '^[1-9][0-9]*$'
    and jsonb_typeof(metadata -> 'completionState') = 'string'
    and (metadata ->> 'completionState') in ('DRAFT', 'COMPLETE')
    and jsonb_typeof(metadata -> 'fieldIds') = 'string'
    and (metadata ->> 'fieldIds') ~ '^([A-Z][A-Z0-9_]*(,[A-Z][A-Z0-9_]*)*)?$'
  ))
);

-- source: 20261008130000_t08_review_audit.sql statement 1
-- T08 검토 보완: 방문 payload 키의 전역 금지가 기존 PATIENT_UPDATED의 fields(변경 항목 이름)까지 거부했습니다.
-- 공통 금지 키는 T07과 동일하게 유지하고 VISIT_SAVED에만 revision/completionState/fieldIds 허용 목록을 적용합니다.
-- T08 초기 마이그레이션을 이미 적용한 로컬 DB에 같은 제약을 반영합니다. 빈 DB의 순차 적용에도 안전합니다.
alter table public.audit_logs drop constraint audit_logs_metadata_check;

-- source: 20261008130000_t08_review_audit.sql statement 2
alter table public.audit_logs add constraint audit_logs_metadata_check check (
  jsonb_typeof(metadata) = 'object'
  and not (metadata ?| array[
    'password', 'temporaryPassword', 'token', 'accessToken', 'refreshToken', 'secret', 'apiKey',
    'name', 'patientName', 'phone', 'phoneNumber',
    'tokenHash', 'questionnaireToken', 'link', 'linkUrl', 'url',
    'answers', 'answer'
  ])
  and (action <> 'VISIT_SAVED' or (
    metadata ?& array['revision', 'completionState', 'fieldIds']
    and (metadata - array['revision', 'completionState', 'fieldIds']) = '{}'::jsonb
    and jsonb_typeof(metadata -> 'revision') = 'string'
    and (metadata ->> 'revision') ~ '^[1-9][0-9]*$'
    and jsonb_typeof(metadata -> 'completionState') = 'string'
    and (metadata ->> 'completionState') in ('DRAFT', 'COMPLETE')
    and jsonb_typeof(metadata -> 'fieldIds') = 'string'
    and (metadata ->> 'fieldIds') ~ '^([A-Z][A-Z0-9_]*(,[A-Z][A-Z0-9_]*)*)?$'
  ))
);

-- source: 20261013120000_t09_media.sql statement 2
create table public.media_assets (
  id uuid primary key,
  organization_id uuid not null references public.organizations (id),
  consultation_id uuid not null,
  source text not null check (source in ('STAFF', 'QUESTIONNAIRE')),
  uploaded_by uuid,
  questionnaire_link_id uuid,
  submission_id uuid references public.questionnaire_submissions (id),
  request_key uuid not null,
  media_type text not null check (media_type in ('FOOT_PHOTO', 'NAIL_PHOTO', 'FOOTPRINT')),
  laterality text not null check (laterality in ('LEFT', 'RIGHT', 'UNSPECIFIED')),
  toe_number smallint check (toe_number between 1 and 5),
  mime_type text not null check (mime_type in ('image/jpeg', 'image/png', 'image/webp')),
  size_bytes integer not null check (size_bytes between 1 and 10485760),
  checksum text not null check (checksum ~ '^[0-9a-f]{64}$'),
  replace_asset_id uuid,
  quarantine_bucket text not null check (quarantine_bucket = 'outfoot-quarantine'),
  quarantine_path text not null,
  object_bucket text not null check (object_bucket = 'outfoot-media'),
  object_path text not null,
  state text not null default 'PENDING' check (state in ('PENDING', 'READY', 'REMOVED', 'REPLACED', 'REJECTED')),
  version integer not null default 1 check (version > 0),
  width integer,
  height integer,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '30 minutes'),
  completed_at timestamptz,
  source_owner_id uuid generated always as (case when source = 'STAFF' then uploaded_by else questionnaire_link_id end) stored,
  ready_footprint_side text generated always as (case when state = 'READY' and media_type = 'FOOTPRINT' then laterality end) stored,
  foreign key (organization_id, consultation_id) references public.consultations (organization_id, id),
  foreign key (organization_id, uploaded_by) references public.app_users (organization_id, id),
  foreign key (consultation_id, questionnaire_link_id) references public.questionnaire_links (consultation_id, id),
  unique (organization_id, consultation_id, id),
  foreign key (organization_id, consultation_id, replace_asset_id) references public.media_assets (organization_id, consultation_id, id),
  unique (organization_id, consultation_id, source, source_owner_id, request_key),
  unique (quarantine_bucket, quarantine_path),
  unique (object_bucket, object_path),
  -- 완료 후 기존 파일을 REPLACED로 기록하는 같은 트랜잭션의 순서를 허용하되 커밋 시 한쪽에 READY 하나만 남습니다.
  constraint media_assets_ready_footprint_key unique (consultation_id, ready_footprint_side) deferrable initially deferred,
  constraint media_assets_source_identity check (
    (source = 'STAFF' and uploaded_by is not null and questionnaire_link_id is null and submission_id is null)
    or (source = 'QUESTIONNAIRE' and uploaded_by is null and questionnaire_link_id is not null and media_type <> 'FOOTPRINT')
  ),
  constraint media_assets_position check (
    (media_type <> 'FOOTPRINT' or (laterality in ('LEFT', 'RIGHT') and toe_number is null))
    and (toe_number is null or (media_type = 'NAIL_PHOTO' and laterality <> 'UNSPECIFIED'))
  ),
  constraint media_assets_paths check (
    quarantine_path = organization_id::text || '/' || consultation_id::text || '/' || id::text
    and object_path ~ ('^' || organization_id::text || '/' || consultation_id::text || '/' || id::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
  ),
  constraint media_assets_dimensions check (
    (width is null and height is null and completed_at is null and state <> 'READY')
    or (width is not null and height is not null and width > 0 and height > 0 and width::bigint * height::bigint <= 40000000
      and completed_at is not null and state <> 'PENDING')
  ),
  constraint media_assets_expiry check (expires_at = created_at + interval '30 minutes'),
  constraint media_assets_submission_ready check (submission_id is null or (source = 'QUESTIONNAIRE' and state = 'READY')),
  check (replace_asset_id is null or replace_asset_id <> id)
);

-- source: 20261013120000_t09_media.sql statement 3
create index media_assets_org_consultation_idx on public.media_assets (organization_id, consultation_id, created_at, id);

-- source: 20261013120000_t09_media.sql statement 4
create index media_assets_submission_idx on public.media_assets (submission_id) where submission_id is not null;

-- source: 20261013120000_t09_media.sql statement 5
create table public.media_assessments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  consultation_id uuid not null,
  media_id uuid not null,
  quality text not null check (quality in ('NEEDS_REVIEW', 'USABLE', 'UNUSABLE')),
  reason text check (reason is null or (length(reason) between 1 and 500 and reason = btrim(reason))),
  version integer not null check (version > 0),
  recorded_by uuid not null,
  created_at timestamptz not null default now(),
  foreign key (organization_id, consultation_id, media_id) references public.media_assets (organization_id, consultation_id, id),
  foreign key (organization_id, recorded_by) references public.app_users (organization_id, id),
  unique (media_id, version),
  check (quality <> 'UNUSABLE' or reason is not null)
);

-- source: 20261013120000_t09_media.sql statement 6
create table public.footprint_slot_records (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  consultation_id uuid not null,
  laterality text not null check (laterality in ('LEFT', 'RIGHT')),
  state text not null check (state in ('NOT_PROVIDED', 'CAPTURE_UNAVAILABLE')),
  reason text check (reason is null or (length(reason) between 1 and 500 and reason = btrim(reason))),
  version integer not null check (version > 0),
  recorded_by uuid not null,
  created_at timestamptz not null default now(),
  foreign key (organization_id, consultation_id) references public.consultations (organization_id, id),
  foreign key (organization_id, recorded_by) references public.app_users (organization_id, id),
  unique (consultation_id, laterality, version),
  check (state <> 'CAPTURE_UNAVAILABLE' or reason is not null)
);

-- source: 20261013120000_t09_media.sql statement 7
create index media_assessments_org_media_version_idx on public.media_assessments (organization_id, media_id, version desc);

-- source: 20261013120000_t09_media.sql statement 8
create index footprint_slot_records_org_consultation_idx on public.footprint_slot_records (organization_id, consultation_id, laterality, version desc);

-- source: 20261013120000_t09_media.sql statement 9
-- 같은 상담의 업로드·제출·평가는 상담부터 잠급니다. 직원 행은 API가 먼저 잠그며 여기서는 추가 잠그지 않습니다.
create function public.media_assets_check_write()
returns trigger language plpgsql set search_path = '' as $$
declare
  consultation record;
begin
  select c.practitioner_id, c.status, c.deleted_at into consultation from public.consultations c
    where c.organization_id = new.organization_id and c.id = new.consultation_id for update of c;
  if not found or consultation.deleted_at is not null or consultation.status = 'FINALIZED'
    or not exists (select 1 from public.organizations o where o.id = new.organization_id and o.status = 'ACTIVE') then
    raise exception 'consultation is not open for media' using errcode = '23514';
  end if;
  if tg_op = 'INSERT' then
    if new.state <> 'PENDING' or new.version <> 1 or new.submission_id is not null or new.width is not null or new.height is not null
      or new.completed_at is not null or new.created_at <> now() or new.expires_at <> now() + interval '30 minutes' then
      raise exception 'media must begin as a pending reservation' using errcode = '23514';
    end if;
    if new.source = 'STAFF' and not exists (select 1 from public.app_users u
      where u.organization_id = new.organization_id and u.id = new.uploaded_by and u.status = 'ACTIVE'
        and (u.role = 'ADMIN' or (u.role = 'PRACTITIONER' and u.id = consultation.practitioner_id))) then
      raise exception 'media uploader is not allowed' using errcode = '23514';
    end if;
  else
    if row(new.id, new.organization_id, new.consultation_id, new.source, new.uploaded_by, new.questionnaire_link_id,
      new.request_key, new.media_type, new.laterality, new.toe_number, new.mime_type, new.size_bytes, new.checksum, new.replace_asset_id,
      new.quarantine_bucket, new.quarantine_path, new.object_bucket, new.object_path, new.created_at, new.expires_at)
      is distinct from row(old.id, old.organization_id, old.consultation_id, old.source, old.uploaded_by, old.questionnaire_link_id,
      old.request_key, old.media_type, old.laterality, old.toe_number, old.mime_type, old.size_bytes, old.checksum, old.replace_asset_id,
      old.quarantine_bucket, old.quarantine_path, old.object_bucket, old.object_path, old.created_at, old.expires_at) then
      raise exception 'media identity is immutable' using errcode = '23514';
    end if;
    if old.submission_id is not null then
      raise exception 'submitted media is immutable' using errcode = '23514';
    end if;
    if new.version <> old.version + 1 then
      raise exception 'media version must increase once' using errcode = '23514';
    end if;
    if new.submission_id is not null then
      if old.source <> 'QUESTIONNAIRE' or old.state <> 'READY' or new.state <> old.state
        or row(new.width, new.height, new.completed_at) is distinct from row(old.width, old.height, old.completed_at)
        or not exists (select 1 from public.questionnaire_submissions s where s.id = new.submission_id
          and s.organization_id = new.organization_id and s.consultation_id = new.consultation_id and s.link_id = new.questionnaire_link_id) then
        raise exception 'media submission binding does not match' using errcode = '23514';
      end if;
      if (select count(*) from public.media_assets m where m.submission_id = new.submission_id) >= 4 then
        raise exception 'questionnaire media limit exceeded' using errcode = '23514';
      end if;
    elsif old.state = 'PENDING' and new.state = 'READY' then
      if old.expires_at <= clock_timestamp() or new.completed_at is distinct from now() or new.width is null or new.height is null then
        raise exception 'media completion requires a current reservation and dimensions' using errcode = '23514';
      end if;
    elsif (old.state in ('PENDING', 'READY') and new.state = 'REMOVED') or (old.state = 'READY' and new.state = 'REPLACED') then
      if row(new.width, new.height, new.completed_at) is distinct from row(old.width, old.height, old.completed_at) then
        raise exception 'completed media facts are immutable' using errcode = '23514';
      end if;
    else
      raise exception 'media state transition is not allowed' using errcode = '23514';
    end if;
  end if;
  if new.source = 'QUESTIONNAIRE' then
    if consultation.status <> 'QUESTIONNAIRE' or not exists (select 1 from public.questionnaire_links l
      where l.organization_id = new.organization_id and l.consultation_id = new.consultation_id and l.id = new.questionnaire_link_id
        and l.revoked_at is null and l.submitted_at is null and l.expires_at > clock_timestamp()) then
      raise exception 'media questionnaire link is not open' using errcode = '23514';
    end if;
  end if;
  if new.replace_asset_id is not null and (tg_op = 'INSERT' or (old.state = 'PENDING' and new.state = 'READY')) and not exists (
    select 1 from public.media_assets m where m.organization_id = new.organization_id and m.consultation_id = new.consultation_id and m.id = new.replace_asset_id
      and m.state = 'READY' and m.submission_id is null and m.source = new.source
      and m.questionnaire_link_id is not distinct from new.questionnaire_link_id
      and row(m.media_type, m.laterality, m.toe_number) is not distinct from row(new.media_type, new.laterality, new.toe_number)
  ) then
    raise exception 'media replacement does not match a current original' using errcode = '23514';
  end if;
  return new;
end;
$$;

-- source: 20261013120000_t09_media.sql statement 10
revoke execute on function public.media_assets_check_write() from public;

-- source: 20261013120000_t09_media.sql statement 11
create trigger media_assets_check_write before insert or update on public.media_assets for each row execute function public.media_assets_check_write();

-- source: 20261013120000_t09_media.sql statement 12
create function public.media_records_check_insert()
returns trigger language plpgsql set search_path = '' as $$
declare
  consultation record;
  latest_version integer;
begin
  select c.practitioner_id, c.status, c.deleted_at into consultation from public.consultations c
    where c.organization_id = new.organization_id and c.id = new.consultation_id for update of c;
  if not found or consultation.deleted_at is not null or consultation.status = 'FINALIZED' then
    raise exception 'consultation is not open for media records' using errcode = '23514';
  end if;
  if not exists (select 1 from public.app_users u join public.organizations o on o.id = u.organization_id
    where u.organization_id = new.organization_id and u.id = new.recorded_by and u.status = 'ACTIVE' and o.status = 'ACTIVE'
      and (u.role = 'ADMIN' or (u.role = 'PRACTITIONER' and u.id = consultation.practitioner_id))) then
    raise exception 'media recorder is not allowed' using errcode = '23514';
  end if;
  if tg_table_name = 'media_assessments' then
    if not exists (select 1 from public.media_assets m where m.organization_id = new.organization_id and m.consultation_id = new.consultation_id
      and m.id = new.media_id and m.state = 'READY' and (m.source = 'STAFF' or m.submission_id is not null)) then
      raise exception 'media assessment requires a visible ready original' using errcode = '23514';
    end if;
    select coalesce(max(version), 0) into latest_version from public.media_assessments where media_id = new.media_id;
  else
    if exists (select 1 from public.media_assets m where m.organization_id = new.organization_id and m.consultation_id = new.consultation_id
      and m.media_type = 'FOOTPRINT' and m.state = 'READY' and m.laterality = new.laterality) then
      raise exception 'footprint slot already has a ready original' using errcode = '23514';
    end if;
    select coalesce(max(version), 0) into latest_version from public.footprint_slot_records
      where consultation_id = new.consultation_id and laterality = new.laterality;
  end if;
  if new.version <> latest_version + 1 or new.created_at <> now() then
    raise exception 'media record must append the next version' using errcode = '23514';
  end if;
  return new;
end;
$$;

-- source: 20261013120000_t09_media.sql statement 13
create function public.media_records_immutable()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'media records are immutable' using errcode = '23514';
end;
$$;

-- source: 20261013120000_t09_media.sql statement 14
revoke execute on function public.media_records_check_insert(), public.media_records_immutable() from public;

-- source: 20261013120000_t09_media.sql statement 15
create trigger media_assessments_check_insert before insert on public.media_assessments for each row execute function public.media_records_check_insert();

-- source: 20261013120000_t09_media.sql statement 16
create trigger footprint_slot_records_check_insert before insert on public.footprint_slot_records for each row execute function public.media_records_check_insert();

-- source: 20261013120000_t09_media.sql statement 17
create trigger media_assessments_no_update before update on public.media_assessments for each row execute function public.media_records_immutable();

-- source: 20261013120000_t09_media.sql statement 18
create trigger footprint_slot_records_no_update before update on public.footprint_slot_records for each row execute function public.media_records_immutable();

-- source: 20261013120000_t09_media.sql statement 19
alter table public.media_assets enable row level security;

-- source: 20261013120000_t09_media.sql statement 20
alter table public.media_assessments enable row level security;

-- source: 20261013120000_t09_media.sql statement 21
alter table public.footprint_slot_records enable row level security;

-- source: 20261013120000_t09_media.sql statement 22
revoke all on public.media_assets, public.media_assessments, public.footprint_slot_records from public;

-- source: 20261013120000_t09_media.sql statement 23
grant select (id, organization_id, consultation_id, source, uploaded_by, questionnaire_link_id, submission_id, request_key, media_type, laterality, toe_number,
  mime_type, size_bytes, checksum, replace_asset_id, quarantine_bucket, quarantine_path, object_bucket, object_path, state, version, width, height,
  created_at, expires_at, completed_at, source_owner_id, ready_footprint_side) on public.media_assets to outfoot_api;

-- source: 20261013120000_t09_media.sql statement 24
grant insert (id, organization_id, consultation_id, source, uploaded_by, questionnaire_link_id, request_key, media_type, laterality, toe_number,
  mime_type, size_bytes, checksum, replace_asset_id, quarantine_bucket, quarantine_path, object_bucket, object_path) on public.media_assets to outfoot_api;

-- source: 20261013120000_t09_media.sql statement 25
grant update (state, version, width, height, completed_at, submission_id) on public.media_assets to outfoot_api;

-- source: 20261013120000_t09_media.sql statement 26
grant select (id, organization_id, consultation_id, media_id, quality, reason, version, recorded_by, created_at) on public.media_assessments to outfoot_api;

-- source: 20261013120000_t09_media.sql statement 27
grant insert (organization_id, consultation_id, media_id, quality, reason, version, recorded_by) on public.media_assessments to outfoot_api;

-- source: 20261013120000_t09_media.sql statement 28
grant select (id, organization_id, consultation_id, laterality, state, reason, version, recorded_by, created_at) on public.footprint_slot_records to outfoot_api;

-- source: 20261013120000_t09_media.sql statement 29
grant insert (organization_id, consultation_id, laterality, state, reason, version, recorded_by) on public.footprint_slot_records to outfoot_api;

-- source: 20261013120000_t09_media.sql statement 30
create policy media_assets_select_for_api on public.media_assets for select to outfoot_api using (true);

-- source: 20261013120000_t09_media.sql statement 31
create policy media_assets_insert_for_api on public.media_assets for insert to outfoot_api with check (true);

-- source: 20261013120000_t09_media.sql statement 32
create policy media_assets_update_for_api on public.media_assets for update to outfoot_api using (true) with check (true);

-- source: 20261013120000_t09_media.sql statement 33
create policy media_assessments_select_for_api on public.media_assessments for select to outfoot_api using (true);

-- source: 20261013120000_t09_media.sql statement 34
create policy media_assessments_insert_for_api on public.media_assessments for insert to outfoot_api with check (true);

-- source: 20261013120000_t09_media.sql statement 35
create policy footprint_slot_records_select_for_api on public.footprint_slot_records for select to outfoot_api using (true);

-- source: 20261013120000_t09_media.sql statement 36
create policy footprint_slot_records_insert_for_api on public.footprint_slot_records for insert to outfoot_api with check (true);

-- source: 20261013120000_t09_media.sql statement 37
-- 기존 감사 metadata 금지·VISIT_SAVED 허용목록은 그대로 유지하고 파일 작업의 좁은 허용목록을 별도로 더합니다.
alter table public.audit_logs drop constraint audit_logs_action_check;

-- source: 20261013120000_t09_media.sql statement 38
alter table public.audit_logs add constraint audit_logs_action_check check (action in (
  'USER_CREATED', 'USER_DEACTIVATED', 'USER_REACTIVATED', 'USER_ROLE_CHANGED', 'USER_PASSWORD_RESET', 'USER_PROVISIONING_CANCELLED',
  'PATIENT_CREATED', 'PATIENT_UPDATED', 'CONSULTATION_CREATED', 'CONSULTATION_REASSIGNED', 'QUESTIONNAIRE_LINK_ISSUED', 'QUESTIONNAIRE_LINK_REVOKED',
  'QUESTIONNAIRE_SUBMITTED', 'VISIT_SAVED', 'MEDIA_RESERVED', 'MEDIA_COMPLETED', 'MEDIA_REMOVED', 'MEDIA_ASSESSED', 'FOOTPRINT_SLOT_UPDATED'
));

-- source: 20261013120000_t09_media.sql statement 39
alter table public.audit_logs drop constraint audit_logs_entity_type_check;

-- source: 20261013120000_t09_media.sql statement 40
alter table public.audit_logs add constraint audit_logs_entity_type_check check (entity_type in ('APP_USER', 'PATIENT', 'CONSULTATION', 'QUESTIONNAIRE_LINK', 'QUESTIONNAIRE_SUBMISSION', 'MEDIA_ASSET'));

-- source: 20261013120000_t09_media.sql statement 41
alter table public.audit_logs drop constraint audit_logs_link_actor_action;

-- source: 20261013120000_t09_media.sql statement 42
alter table public.audit_logs add constraint audit_logs_link_actor_action check (actor_type <> 'QUESTIONNAIRE_LINK'
  or action in ('QUESTIONNAIRE_SUBMITTED', 'MEDIA_RESERVED', 'MEDIA_COMPLETED', 'MEDIA_REMOVED'));

-- source: 20261013120000_t09_media.sql statement 43
alter table public.audit_logs add constraint audit_logs_media_metadata_check check (
  case when action in ('MEDIA_RESERVED', 'MEDIA_COMPLETED') then
    entity_type = 'MEDIA_ASSET' and metadata ?& array['mediaType', 'laterality']
    and metadata - (case when action = 'MEDIA_COMPLETED' then array['mediaType', 'laterality', 'replacedAssetId'] else array['mediaType', 'laterality'] end) = '{}'::jsonb
    and jsonb_typeof(metadata -> 'mediaType') = 'string' and metadata ->> 'mediaType' in ('FOOT_PHOTO', 'NAIL_PHOTO', 'FOOTPRINT')
    and jsonb_typeof(metadata -> 'laterality') = 'string' and metadata ->> 'laterality' in ('LEFT', 'RIGHT', 'UNSPECIFIED')
    and (not (metadata ? 'replacedAssetId') or (jsonb_typeof(metadata -> 'replacedAssetId') = 'string'
      and metadata ->> 'replacedAssetId' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'))
  when action = 'MEDIA_REMOVED' then
    entity_type = 'MEDIA_ASSET' and metadata ? 'mediaType' and metadata - 'mediaType' = '{}'::jsonb
    and jsonb_typeof(metadata -> 'mediaType') = 'string' and metadata ->> 'mediaType' in ('FOOT_PHOTO', 'NAIL_PHOTO', 'FOOTPRINT')
  when action = 'MEDIA_ASSESSED' then
    actor_type = 'STAFF' and entity_type = 'MEDIA_ASSET' and metadata ?& array['quality', 'revision'] and metadata - array['quality', 'revision'] = '{}'::jsonb
    and jsonb_typeof(metadata -> 'quality') = 'string' and metadata ->> 'quality' in ('NEEDS_REVIEW', 'USABLE', 'UNUSABLE')
    and jsonb_typeof(metadata -> 'revision') = 'string' and metadata ->> 'revision' ~ '^[1-9][0-9]*$'
  when action = 'FOOTPRINT_SLOT_UPDATED' then
    actor_type = 'STAFF' and entity_type = 'CONSULTATION' and metadata ?& array['laterality', 'state', 'revision']
    and metadata - array['laterality', 'state', 'revision'] = '{}'::jsonb
    and jsonb_typeof(metadata -> 'laterality') = 'string' and metadata ->> 'laterality' in ('LEFT', 'RIGHT')
    and jsonb_typeof(metadata -> 'state') = 'string' and metadata ->> 'state' in ('NOT_PROVIDED', 'CAPTURE_UNAVAILABLE')
    and jsonb_typeof(metadata -> 'revision') = 'string' and metadata ->> 'revision' ~ '^[1-9][0-9]*$'
  else true end
);

-- source: 20261014120000_t10a_footprint_jobs.sql statement 3
grant usage on schema public to outfoot_worker;

-- source: 20261014120000_t10a_footprint_jobs.sql statement 4
-- 운영자가 합성 자료임을 확인한 상담 개정만 등록. API·직원·실행기에 쓰기 권한 없음.
create table public.footprint_synthetic_approvals (
  organization_id uuid not null, consultation_id uuid not null, version integer not null check(version > 0),
  scenario text not null check(scenario in ('SUCCESS','INPUT_INCOMPLETE','NOT_CONFIGURED','FAILED','OUTCOME_UNKNOWN')),
  created_at timestamptz not null default clock_timestamp(),
  primary key (consultation_id, version),
  foreign key (organization_id, consultation_id) references public.consultations(organization_id, id)
);

-- source: 20261014120000_t10a_footprint_jobs.sql statement 5
create table public.footprint_jobs (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null, consultation_id uuid not null,
  requested_by uuid not null, idempotency_key uuid not null, request_payload jsonb not null,
  input_version integer not null check(input_version > 0), input_snapshot jsonb not null,
  input_hash text not null check(input_hash ~ '^[a-f0-9]{64}$'), provenance jsonb not null,
  status text not null default 'QUEUED' check(status in ('QUEUED','RUNNING','SUCCEEDED','FAILED','NOT_CONFIGURED','OUTCOME_UNKNOWN')),
  attempt integer not null default 0 check(attempt between 0 and 3), max_attempts integer not null default 3 check(max_attempts = 3),
  run_after timestamptz not null default clock_timestamp(), locked_until timestamptz, lock_token uuid,
  dispatch_state text not null default 'NOT_SENT' check(dispatch_state in ('NOT_SENT','SENDING','RESPONSE_STORED')), dispatched_at timestamptz,
  retry_of uuid, retry_acknowledged_at timestamptz,
  error_code text check(error_code in ('INPUT_INCOMPLETE','PROVIDER_FAILED','PROVIDER_OUTPUT_INVALID','PROVIDER_NOT_CONFIGURED',
    'OUTCOME_UNKNOWN','ACCESS_REVOKED','MAX_ATTEMPTS','CONFIG_BLOCKED','PRE_DISPATCH_TRANSIENT')),
  result jsonb, created_at timestamptz not null default clock_timestamp(), finished_at timestamptz,
  unique(organization_id, consultation_id, id), unique(organization_id, consultation_id, idempotency_key),
  foreign key (organization_id, consultation_id) references public.consultations(organization_id, id),
  foreign key (organization_id, requested_by) references public.app_users(organization_id, id),
  foreign key (organization_id, consultation_id, retry_of) references public.footprint_jobs(organization_id, consultation_id, id),
  check((retry_of is null) = (retry_acknowledged_at is null)),
  check((status = 'RUNNING') = (lock_token is not null and locked_until is not null)),
  check((status in ('QUEUED','RUNNING')) = (finished_at is null)),
  check(status not in ('SUCCEEDED','NOT_CONFIGURED') or result is not null),
  check(status not in ('QUEUED','RUNNING') or result is null),
  check(status <> 'SUCCEEDED' or error_code is null),
  check(status not in ('FAILED','NOT_CONFIGURED','OUTCOME_UNKNOWN') or error_code is not null),
  check(jsonb_typeof(input_snapshot) = 'object' and jsonb_typeof(provenance) = 'object'),
  check(result is null or (result->>'status' = status and result->>'inputSnapshotHash' = input_hash and result->'provenance' = provenance))
);

-- source: 20261014120000_t10a_footprint_jobs.sql statement 6
create unique index footprint_jobs_one_active on public.footprint_jobs(consultation_id) where status in ('QUEUED','RUNNING');

-- source: 20261014120000_t10a_footprint_jobs.sql statement 7
create index footprint_jobs_due on public.footprint_jobs(run_after, created_at) where status in ('QUEUED','RUNNING');

-- source: 20261014120000_t10a_footprint_jobs.sql statement 8
create table public.footprint_job_events (
  sequence bigint generated always as identity primary key,
  organization_id uuid not null, consultation_id uuid not null, job_id uuid not null,
  attempt integer not null, event text not null check(event in ('CREATED','CLAIMED','DISPATCHED','RECOVERED','RETRY_SCHEDULED','FINISHED')),
  status text not null, error_code text, occurred_at timestamptz not null default clock_timestamp(),
  foreign key (organization_id, consultation_id, job_id) references public.footprint_jobs(organization_id, consultation_id, id)
);

-- source: 20261014120000_t10a_footprint_jobs.sql statement 9
alter table public.footprint_jobs enable row level security;

-- source: 20261014120000_t10a_footprint_jobs.sql statement 10
alter table public.footprint_job_events enable row level security;

-- source: 20261014120000_t10a_footprint_jobs.sql statement 11
alter table public.footprint_synthetic_approvals enable row level security;

-- source: 20261014120000_t10a_footprint_jobs.sql statement 12
revoke all on public.footprint_jobs, public.footprint_job_events, public.footprint_synthetic_approvals from public;

-- source: 20261014120000_t10a_footprint_jobs.sql statement 13
grant select on public.footprint_jobs, public.footprint_job_events, public.footprint_synthetic_approvals to outfoot_api;

-- source: 20261014120000_t10a_footprint_jobs.sql statement 14
grant insert(organization_id, consultation_id, requested_by, idempotency_key, request_payload, input_version, input_snapshot, input_hash, provenance, retry_of, retry_acknowledged_at)
  on public.footprint_jobs to outfoot_api;

-- source: 20261014120000_t10a_footprint_jobs.sql statement 15
create policy footprint_jobs_api_read on public.footprint_jobs for select to outfoot_api using(true);

-- source: 20261014120000_t10a_footprint_jobs.sql statement 16
create policy footprint_jobs_api_insert on public.footprint_jobs for insert to outfoot_api with check(true);

-- source: 20261014120000_t10a_footprint_jobs.sql statement 17
create policy footprint_events_api_read on public.footprint_job_events for select to outfoot_api using(true);

-- source: 20261014120000_t10a_footprint_jobs.sql statement 18
create policy footprint_approvals_api_read on public.footprint_synthetic_approvals for select to outfoot_api using(true);

-- source: 20261014120000_t10a_footprint_jobs.sql statement 19
create function public.footprint_job_guard() returns trigger language plpgsql security definer set search_path = '' as $$
declare c public.consultations; u public.app_users;
begin
  if tg_op = 'INSERT' then
    select * into c from public.consultations where id = new.consultation_id and organization_id = new.organization_id;
    select * into u from public.app_users where id = new.requested_by and organization_id = new.organization_id;
    if c.id is null or u.id is null or c.deleted_at is not null or c.status = 'FINALIZED' or c.version <> new.input_version
      or u.status <> 'ACTIVE' or (u.role <> 'ADMIN' and u.id <> c.practitioner_id)
      or not exists(select 1 from public.organizations where id = new.organization_id and status = 'ACTIVE') then
      raise exception 'footprint job access' using errcode = '23514';
    end if;
    if new.input_snapshot->>'organizationId' is distinct from new.organization_id::text
      or new.input_snapshot->>'consultationId' is distinct from new.consultation_id::text
      or new.input_snapshot->>'consultationVersion' is distinct from new.input_version::text
      or new.input_snapshot->>'schemaVersion' is distinct from 'footprint-input-v1'
      or new.request_payload->>'version' is distinct from new.input_version::text
      or new.request_payload->>'idempotencyKey' is distinct from new.idempotency_key::text then
      raise exception 'footprint input reference' using errcode = '23514';
    end if;
    if new.provenance->>'kind' = 'MOCK' then
      if new.input_snapshot->>'dataOrigin' is distinct from 'SYNTHETIC' or not exists(
        select 1 from public.footprint_synthetic_approvals a where a.consultation_id = c.id and a.organization_id = c.organization_id
          and a.version = c.version and a.scenario = new.provenance->>'fixtureId'
      ) then raise exception 'footprint mock approval' using errcode = '23514'; end if;
    elsif new.provenance->>'kind' is distinct from 'NONE' then raise exception 'footprint provider unavailable' using errcode = '23514'; end if;
    if new.retry_of is not null and not exists(select 1 from public.footprint_jobs p where p.id = new.retry_of
      and p.organization_id = new.organization_id and p.consultation_id = new.consultation_id and p.status in ('FAILED','OUTCOME_UNKNOWN')) then
      raise exception 'footprint retry parent' using errcode = '23514';
    end if;
    if new.status <> 'QUEUED' or new.attempt <> 0 or new.result is not null or new.dispatch_state <> 'NOT_SENT' then
      raise exception 'footprint initial state' using errcode = '23514';
    end if;
  else
    if row(new.id,new.organization_id,new.consultation_id,new.requested_by,new.idempotency_key,new.request_payload,new.input_version,new.input_snapshot,new.input_hash,new.provenance,new.retry_of,new.retry_acknowledged_at,new.created_at,new.max_attempts)
      is distinct from row(old.id,old.organization_id,old.consultation_id,old.requested_by,old.idempotency_key,old.request_payload,old.input_version,old.input_snapshot,old.input_hash,old.provenance,old.retry_of,old.retry_acknowledged_at,old.created_at,old.max_attempts)
      or old.status not in ('QUEUED','RUNNING') then raise exception 'footprint immutable original' using errcode = '23514'; end if;
  end if;
  return new;
end $$;

-- source: 20261014120000_t10a_footprint_jobs.sql statement 20
create trigger footprint_jobs_guard before insert or update on public.footprint_jobs for each row execute function public.footprint_job_guard();

-- source: 20261014120000_t10a_footprint_jobs.sql statement 21
create function public.footprint_job_event() returns trigger language plpgsql security definer set search_path = '' as $$
declare kind text;
begin
  kind := case when tg_op = 'INSERT' then 'CREATED'
    when new.status not in ('QUEUED','RUNNING') then 'FINISHED'
    when new.attempt > old.attempt then 'CLAIMED'
    when new.dispatch_state = 'SENDING' and old.dispatch_state = 'NOT_SENT' then 'DISPATCHED'
    when new.status = 'QUEUED' and old.locked_until <= clock_timestamp() then 'RECOVERED'
    when new.status = 'QUEUED' then 'RETRY_SCHEDULED' else null end;
  if kind is not null then
    insert into public.footprint_job_events(organization_id,consultation_id,job_id,attempt,event,status,error_code)
      values(new.organization_id,new.consultation_id,new.id,new.attempt,kind,new.status,new.error_code);
  end if;
  return new;
end $$;

-- source: 20261014120000_t10a_footprint_jobs.sql statement 22
create trigger footprint_jobs_event after insert or update on public.footprint_jobs for each row execute function public.footprint_job_event();

-- source: 20261014120000_t10a_footprint_jobs.sql statement 23
create trigger footprint_events_immutable before update on public.footprint_job_events for each row execute function public.media_records_immutable();

-- source: 20261014120000_t10a_footprint_jobs.sql statement 24
create function public.claim_footprint_job() returns jsonb language plpgsql security definer set search_path = '' as $$
declare j public.footprint_jobs; n integer;
begin
  for n in 1..10 loop
    select * into j from public.footprint_jobs where (status = 'QUEUED' and run_after <= clock_timestamp())
      or (status = 'RUNNING' and locked_until <= clock_timestamp()) order by run_after, created_at, id for update skip locked limit 1;
    if not found then return null; end if;
    if j.status = 'RUNNING' then
      if j.dispatch_state = 'SENDING' or j.attempt >= j.max_attempts then
        update public.footprint_jobs set status = case when j.dispatch_state = 'SENDING' then 'OUTCOME_UNKNOWN' else 'FAILED' end,
          error_code = case when j.dispatch_state = 'SENDING' then 'OUTCOME_UNKNOWN' else 'MAX_ATTEMPTS' end,
          finished_at = clock_timestamp(), lock_token = null, locked_until = null where id = j.id;
      else
        update public.footprint_jobs set status = 'QUEUED', error_code = 'PRE_DISPATCH_TRANSIENT', lock_token = null, locked_until = null,
          run_after = clock_timestamp() + case when j.attempt = 1 then interval '60 seconds' else interval '300 seconds' end where id = j.id;
      end if;
    else
      update public.footprint_jobs set status = 'RUNNING', attempt = attempt + 1, error_code = null,
        lock_token = gen_random_uuid(), locked_until = clock_timestamp() + interval '120 seconds'
        where id = j.id returning * into j;
      return to_jsonb(j);
    end if;
  end loop;
  return null;
end $$;

-- source: 20261014120000_t10a_footprint_jobs.sql statement 25
-- 권한 행을 먼저 잠근 후 상담→작업. 선점 함수는 작업만 잠그며 직원 잠금을 기다리지 않습니다.
create function public.dispatch_footprint_job(job uuid, token uuid) returns boolean language plpgsql security definer set search_path = '' as $$
declare j public.footprint_jobs; c public.consultations; u public.app_users;
begin
  select * into j from public.footprint_jobs where id = job;
  if not found then return false; end if;
  select * into u from public.app_users where id = j.requested_by and organization_id = j.organization_id for share;
  select * into c from public.consultations where id = j.consultation_id and organization_id = j.organization_id for update;
  select * into j from public.footprint_jobs where id = job and status = 'RUNNING' and lock_token = token
    and locked_until > clock_timestamp() and dispatch_state = 'NOT_SENT' for update;
  if not found then return false; end if;
  if u.id is null or c.id is null or u.status <> 'ACTIVE' or c.deleted_at is not null or c.status = 'FINALIZED'
    or (u.role <> 'ADMIN' and u.id <> c.practitioner_id)
    or not exists(select 1 from public.organizations where id = j.organization_id and status = 'ACTIVE') then
    update public.footprint_jobs set status = 'FAILED', error_code = 'ACCESS_REVOKED', finished_at = clock_timestamp(), lock_token = null, locked_until = null where id = job;
    return false;
  end if;
  if j.provenance->>'kind' = 'MOCK' and not exists(select 1 from public.footprint_synthetic_approvals where consultation_id = j.consultation_id
    and organization_id = j.organization_id and version = j.input_version and scenario = j.provenance->>'fixtureId') then
    update public.footprint_jobs set status = 'FAILED', error_code = 'CONFIG_BLOCKED', finished_at = clock_timestamp(), lock_token = null, locked_until = null where id = job;
    return false;
  end if;
  if j.provenance->>'kind' = 'MOCK' then
    update public.footprint_jobs set dispatch_state = 'SENDING', dispatched_at = clock_timestamp()
      where id = job and lock_token = token and locked_until > clock_timestamp();
    return found;
  end if;
  return j.locked_until > clock_timestamp();
end $$;

-- source: 20261014120000_t10a_footprint_jobs.sql statement 26
create function public.finish_footprint_job(job uuid, token uuid, output jsonb, failure text) returns boolean language plpgsql security definer set search_path = '' as $$
declare j public.footprint_jobs; final_status text;
begin
  select * into j from public.footprint_jobs where id = job and status = 'RUNNING' and lock_token = token and locked_until > clock_timestamp() for update;
  if not found then return false; end if;
  if output is not null then
    if output->>'inputSnapshotHash' is distinct from j.input_hash or output->'provenance' is distinct from j.provenance
      or output->>'schemaVersion' is distinct from 'footprint-result-v1'
      or (j.provenance->>'kind' = 'MOCK' and j.dispatch_state <> 'SENDING')
      or output->>'status' not in ('SUCCEEDED','FAILED','NOT_CONFIGURED','OUTCOME_UNKNOWN')
      or output->'error'->>'code' is distinct from failure then raise exception 'footprint result mismatch' using errcode = '23514'; end if;
    final_status := output->>'status';
  else
    if failure is null then raise exception 'footprint failure missing' using errcode = '23514'; end if;
    final_status := case when failure = 'OUTCOME_UNKNOWN' then 'OUTCOME_UNKNOWN' else 'FAILED' end;
  end if;
  update public.footprint_jobs set status = final_status, result = output, error_code = failure,
    dispatch_state = case when output is null then dispatch_state else 'RESPONSE_STORED' end,
    finished_at = clock_timestamp(), lock_token = null, locked_until = null
    where id = job and lock_token = token and locked_until > clock_timestamp();
  return found;
end $$;

-- source: 20261014120000_t10a_footprint_jobs.sql statement 27
create function public.retry_footprint_before_dispatch(job uuid, token uuid) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update public.footprint_jobs set
    status = case when attempt >= max_attempts then 'FAILED' else 'QUEUED' end,
    error_code = case when attempt >= max_attempts then 'MAX_ATTEMPTS' else 'PRE_DISPATCH_TRANSIENT' end,
    finished_at = case when attempt >= max_attempts then clock_timestamp() else null end,
    run_after = clock_timestamp() + case when attempt = 1 then interval '60 seconds' else interval '300 seconds' end,
    lock_token = null, locked_until = null
    where id = job and lock_token = token and status = 'RUNNING' and locked_until > clock_timestamp() and dispatch_state = 'NOT_SENT';
  return found;
end $$;

-- source: 20261014120000_t10a_footprint_jobs.sql statement 28
revoke all on function public.footprint_job_guard(), public.footprint_job_event(), public.claim_footprint_job(), public.dispatch_footprint_job(uuid,uuid),
  public.finish_footprint_job(uuid,uuid,jsonb,text), public.retry_footprint_before_dispatch(uuid,uuid) from public, outfoot_api;

-- source: 20261014120000_t10a_footprint_jobs.sql statement 29
grant execute on function public.claim_footprint_job(), public.dispatch_footprint_job(uuid,uuid), public.finish_footprint_job(uuid,uuid,jsonb,text),
  public.retry_footprint_before_dispatch(uuid,uuid) to outfoot_worker;

-- source: 20261014120000_t10a_footprint_jobs.sql statement 30
alter table public.audit_logs drop constraint audit_logs_action_check;

-- source: 20261014120000_t10a_footprint_jobs.sql statement 31
alter table public.audit_logs add constraint audit_logs_action_check check(action in (
  'USER_CREATED','USER_DEACTIVATED','USER_REACTIVATED','USER_ROLE_CHANGED','USER_PASSWORD_RESET','USER_PROVISIONING_CANCELLED',
  'PATIENT_CREATED','PATIENT_UPDATED','CONSULTATION_CREATED','CONSULTATION_REASSIGNED','QUESTIONNAIRE_LINK_ISSUED','QUESTIONNAIRE_LINK_REVOKED',
  'QUESTIONNAIRE_SUBMITTED','VISIT_SAVED','MEDIA_RESERVED','MEDIA_COMPLETED','MEDIA_REMOVED','MEDIA_ASSESSED','FOOTPRINT_SLOT_UPDATED',
  'FOOTPRINT_JOB_REQUESTED','FOOTPRINT_JOB_RETRIED'
));

-- source: 20261014120000_t10a_footprint_jobs.sql statement 32
alter table public.audit_logs add constraint footprint_job_audit_metadata check(action not in ('FOOTPRINT_JOB_REQUESTED','FOOTPRINT_JOB_RETRIED')
  or (actor_type = 'STAFF' and entity_type = 'CONSULTATION' and metadata ?& array['jobId','inputVersion'] and metadata - array['jobId','inputVersion','retryOf'] = '{}'::jsonb));

-- source: 20261014121000_t10a_scheduler.sql statement 16
revoke all on sequence public.footprint_job_events_sequence_seq from public, outfoot_api, outfoot_worker;

-- source: 20261014122000_t10a_job_column_grants.sql statement 1
-- 기존 최소 열 권한 원칙을 유지하고 API 역할에서 임대 토큰/만료 정보 조회를 제거합니다.
revoke select on public.footprint_jobs, public.footprint_job_events, public.footprint_synthetic_approvals from public, outfoot_api;

-- source: 20261014122000_t10a_job_column_grants.sql statement 2
grant select(id,organization_id,consultation_id,requested_by,idempotency_key,request_payload,input_version,input_snapshot,input_hash,provenance,
  status,attempt,max_attempts,run_after,dispatch_state,retry_of,retry_acknowledged_at,error_code,result,created_at,finished_at)
  on public.footprint_jobs to outfoot_api;

-- source: 20261014122000_t10a_job_column_grants.sql statement 3
grant select(sequence,organization_id,consultation_id,job_id,attempt,event,status,error_code,occurred_at) on public.footprint_job_events to outfoot_api;

-- source: 20261014122000_t10a_job_column_grants.sql statement 4
grant select(organization_id,consultation_id,version,scenario) on public.footprint_synthetic_approvals to outfoot_api;

-- source: 20261015120000_t13_ai_jobs.sql statement 3
grant usage on schema public to outfoot_worker;

-- source: 20261015120000_t13_ai_jobs.sql statement 4
-- 운영자가 합성 자료임을 확인한 상담 개정만 등록. API·직원·실행기에 쓰기 권한 없음.
create table public.ai_synthetic_approvals (
  organization_id uuid not null, consultation_id uuid not null, version integer not null check(version > 0),
  scenario text not null check(scenario in ('SUCCESS','INPUT_INCOMPLETE','NOT_CONFIGURED','FAILED','REFUSED','INVALID_STRUCTURE','INVALID_EVIDENCE','OUTCOME_UNKNOWN','INJECTION')),
  created_at timestamptz not null default clock_timestamp(),
  primary key (consultation_id, version),
  foreign key (organization_id, consultation_id) references public.consultations(organization_id, id)
);

-- source: 20261015120000_t13_ai_jobs.sql statement 5
create table public.ai_jobs (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null, consultation_id uuid not null,
  requested_by uuid not null, idempotency_key uuid not null, request_payload jsonb not null,
  input_version integer not null check(input_version > 0), input_snapshot jsonb not null,
  input_hash text not null check(input_hash ~ '^[a-f0-9]{64}$'), provenance jsonb not null,
  status text not null default 'QUEUED' check(status in ('QUEUED','RUNNING','SUCCEEDED','FAILED','NOT_CONFIGURED','OUTCOME_UNKNOWN')),
  attempt integer not null default 0 check(attempt between 0 and 3), max_attempts integer not null default 3 check(max_attempts = 3),
  run_after timestamptz not null default clock_timestamp(), locked_until timestamptz, lock_token uuid,
  dispatch_state text not null default 'NOT_SENT' check(dispatch_state in ('NOT_SENT','SENDING','RESPONSE_STORED')), dispatched_at timestamptz,
  retry_of uuid, retry_acknowledged_at timestamptz,
  error_code text check(error_code in ('INPUT_INCOMPLETE','PROVIDER_FAILED','PROVIDER_OUTPUT_INVALID','PROVIDER_NOT_CONFIGURED',
    'OUTCOME_UNKNOWN','ACCESS_REVOKED','MAX_ATTEMPTS','CONFIG_BLOCKED','PRE_DISPATCH_TRANSIENT','SAFETY_REFUSAL')),
  result jsonb, created_at timestamptz not null default clock_timestamp(), finished_at timestamptz,
  unique(organization_id, consultation_id, id), unique(organization_id, consultation_id, idempotency_key),
  foreign key (organization_id, consultation_id) references public.consultations(organization_id, id),
  foreign key (organization_id, requested_by) references public.app_users(organization_id, id),
  foreign key (organization_id, consultation_id, retry_of) references public.ai_jobs(organization_id, consultation_id, id),
  check((retry_of is null) = (retry_acknowledged_at is null)),
  check((status = 'RUNNING') = (lock_token is not null and locked_until is not null)),
  check((status in ('QUEUED','RUNNING')) = (finished_at is null)),
  check(status not in ('SUCCEEDED','NOT_CONFIGURED') or result is not null),
  check(status not in ('QUEUED','RUNNING') or result is null),
  check(status <> 'SUCCEEDED' or error_code is null),
  check(status not in ('FAILED','NOT_CONFIGURED','OUTCOME_UNKNOWN') or error_code is not null),
  check(jsonb_typeof(input_snapshot) = 'object' and jsonb_typeof(provenance) = 'object'),
  check(result is null or (result->>'status' = status and result->>'inputSnapshotHash' = input_hash and result->'provenance' = provenance))
);

-- source: 20261015120000_t13_ai_jobs.sql statement 6
create unique index ai_jobs_one_active on public.ai_jobs(consultation_id) where status in ('QUEUED','RUNNING');

-- source: 20261015120000_t13_ai_jobs.sql statement 7
create index ai_jobs_due on public.ai_jobs(run_after, created_at) where status in ('QUEUED','RUNNING');

-- source: 20261015120000_t13_ai_jobs.sql statement 8
create table public.ai_job_events (
  sequence bigint generated always as identity primary key,
  organization_id uuid not null, consultation_id uuid not null, job_id uuid not null,
  attempt integer not null, event text not null check(event in ('CREATED','CLAIMED','DISPATCHED','RECOVERED','RETRY_SCHEDULED','FINISHED')),
  status text not null, error_code text, occurred_at timestamptz not null default clock_timestamp(),
  foreign key (organization_id, consultation_id, job_id) references public.ai_jobs(organization_id, consultation_id, id)
);

-- source: 20261015120000_t13_ai_jobs.sql statement 9
alter table public.ai_jobs enable row level security;

-- source: 20261015120000_t13_ai_jobs.sql statement 10
alter table public.ai_job_events enable row level security;

-- source: 20261015120000_t13_ai_jobs.sql statement 11
alter table public.ai_synthetic_approvals enable row level security;

-- source: 20261015120000_t13_ai_jobs.sql statement 12
revoke all on public.ai_jobs, public.ai_job_events, public.ai_synthetic_approvals from public;

-- source: 20261015120000_t13_ai_jobs.sql statement 13
grant select on public.ai_job_events, public.ai_synthetic_approvals to outfoot_api;

-- source: 20261015120000_t13_ai_jobs.sql statement 14
grant select(id,organization_id,consultation_id,requested_by,idempotency_key,request_payload,input_version,input_snapshot,input_hash,provenance,status,attempt,max_attempts,run_after,dispatch_state,retry_of,retry_acknowledged_at,error_code,result,created_at,finished_at) on public.ai_jobs to outfoot_api;

-- source: 20261015120000_t13_ai_jobs.sql statement 15
grant insert(organization_id, consultation_id, requested_by, idempotency_key, request_payload, input_version, input_snapshot, input_hash, provenance, retry_of, retry_acknowledged_at)
  on public.ai_jobs to outfoot_api;

-- source: 20261015120000_t13_ai_jobs.sql statement 16
create policy ai_jobs_api_read on public.ai_jobs for select to outfoot_api using(true);

-- source: 20261015120000_t13_ai_jobs.sql statement 17
create policy ai_jobs_api_insert on public.ai_jobs for insert to outfoot_api with check(true);

-- source: 20261015120000_t13_ai_jobs.sql statement 18
create policy ai_events_api_read on public.ai_job_events for select to outfoot_api using(true);

-- source: 20261015120000_t13_ai_jobs.sql statement 19
create policy ai_approvals_api_read on public.ai_synthetic_approvals for select to outfoot_api using(true);

-- source: 20261015120000_t13_ai_jobs.sql statement 20
create function public.ai_job_guard() returns trigger language plpgsql security definer set search_path = '' as $$
declare c public.consultations; u public.app_users;
begin
  if tg_op = 'INSERT' then
    select * into c from public.consultations where id = new.consultation_id and organization_id = new.organization_id;
    select * into u from public.app_users where id = new.requested_by and organization_id = new.organization_id;
    if c.id is null or u.id is null or c.deleted_at is not null or c.status = 'FINALIZED' or c.version <> new.input_version
      or u.status <> 'ACTIVE' or (u.role <> 'ADMIN' and u.id <> c.practitioner_id)
      or not exists(select 1 from public.organizations where id = new.organization_id and status = 'ACTIVE') then
      raise exception 'ai job access' using errcode = '23514';
    end if;
    if new.input_snapshot->>'organizationId' is distinct from new.organization_id::text
      or new.input_snapshot->>'consultationId' is distinct from new.consultation_id::text
      or new.input_snapshot->>'consultationVersion' is distinct from new.input_version::text
      or new.input_snapshot->>'schemaVersion' is distinct from 'ai-input-v1'
      or new.input_snapshot->>'mode' is distinct from 'SUMMARY_ONLY'
      or new.request_payload->>'mode' is distinct from 'SUMMARY_ONLY'
      or octet_length(new.input_snapshot::text) > 524288
      or new.request_payload->>'version' is distinct from new.input_version::text
      or new.request_payload->>'idempotencyKey' is distinct from new.idempotency_key::text then
      raise exception 'ai input reference' using errcode = '23514';
    end if;
    if new.provenance->>'kind' = 'MOCK' then
      if new.input_snapshot->>'dataOrigin' is distinct from 'SYNTHETIC' or not exists(
        select 1 from public.ai_synthetic_approvals a where a.consultation_id = c.id and a.organization_id = c.organization_id
          and a.version = c.version and a.scenario = new.provenance->>'fixtureId'
      ) then raise exception 'ai mock approval' using errcode = '23514'; end if;
    elsif new.provenance->>'kind' is distinct from 'NONE' then raise exception 'ai provider unavailable' using errcode = '23514'; end if;
    if new.retry_of is not null and not exists(select 1 from public.ai_jobs p where p.id = new.retry_of
      and p.organization_id = new.organization_id and p.consultation_id = new.consultation_id and p.status in ('FAILED','OUTCOME_UNKNOWN')) then
      raise exception 'ai retry parent' using errcode = '23514';
    end if;
    if new.status <> 'QUEUED' or new.attempt <> 0 or new.result is not null or new.dispatch_state <> 'NOT_SENT' then
      raise exception 'ai initial state' using errcode = '23514';
    end if;
  else
    if row(new.id,new.organization_id,new.consultation_id,new.requested_by,new.idempotency_key,new.request_payload,new.input_version,new.input_snapshot,new.input_hash,new.provenance,new.retry_of,new.retry_acknowledged_at,new.created_at,new.max_attempts)
      is distinct from row(old.id,old.organization_id,old.consultation_id,old.requested_by,old.idempotency_key,old.request_payload,old.input_version,old.input_snapshot,old.input_hash,old.provenance,old.retry_of,old.retry_acknowledged_at,old.created_at,old.max_attempts)
      or old.status not in ('QUEUED','RUNNING') then raise exception 'ai immutable original' using errcode = '23514'; end if;
  end if;
  return new;
end $$;

-- source: 20261015120000_t13_ai_jobs.sql statement 21
create trigger ai_jobs_guard before insert or update on public.ai_jobs for each row execute function public.ai_job_guard();

-- source: 20261015120000_t13_ai_jobs.sql statement 22
create function public.ai_job_event() returns trigger language plpgsql security definer set search_path = '' as $$
declare kind text;
begin
  kind := case when tg_op = 'INSERT' then 'CREATED'
    when new.status not in ('QUEUED','RUNNING') then 'FINISHED'
    when new.attempt > old.attempt then 'CLAIMED'
    when new.dispatch_state = 'SENDING' and old.dispatch_state = 'NOT_SENT' then 'DISPATCHED'
    when new.status = 'QUEUED' and old.locked_until <= clock_timestamp() then 'RECOVERED'
    when new.status = 'QUEUED' then 'RETRY_SCHEDULED' else null end;
  if kind is not null then
    insert into public.ai_job_events(organization_id,consultation_id,job_id,attempt,event,status,error_code)
      values(new.organization_id,new.consultation_id,new.id,new.attempt,kind,new.status,new.error_code);
  end if;
  return new;
end $$;

-- source: 20261015120000_t13_ai_jobs.sql statement 23
create trigger ai_jobs_event after insert or update on public.ai_jobs for each row execute function public.ai_job_event();

-- source: 20261015120000_t13_ai_jobs.sql statement 24
create trigger ai_events_immutable before update on public.ai_job_events for each row execute function public.media_records_immutable();

-- source: 20261015120000_t13_ai_jobs.sql statement 25
-- Raw provider responses are never selected by the staff API or worker role.
create table public.ai_job_responses (
  job_id uuid primary key, organization_id uuid not null, consultation_id uuid not null,
  raw_response text not null check(octet_length(raw_response) <= 65536), parsed_response jsonb,
  validation jsonb not null, created_at timestamptz not null default clock_timestamp(),
  foreign key(organization_id,consultation_id,job_id) references public.ai_jobs(organization_id,consultation_id,id)
);

-- source: 20261015120000_t13_ai_jobs.sql statement 26
alter table public.ai_job_responses enable row level security;

-- source: 20261015120000_t13_ai_jobs.sql statement 27
revoke all on public.ai_job_responses from public, outfoot_api, outfoot_worker;

-- source: 20261015120000_t13_ai_jobs.sql statement 28
create trigger ai_responses_immutable before update on public.ai_job_responses for each row execute function public.media_records_immutable();

-- source: 20261015120000_t13_ai_jobs.sql statement 29
create function public.claim_ai_job() returns jsonb language plpgsql security definer set search_path = '' as $$
declare j public.ai_jobs; n integer;
begin
  for n in 1..10 loop
    select * into j from public.ai_jobs where (status = 'QUEUED' and run_after <= clock_timestamp())
      or (status = 'RUNNING' and locked_until <= clock_timestamp()) order by run_after, created_at, id for update skip locked limit 1;
    if not found then return null; end if;
    if j.status = 'RUNNING' then
      if j.dispatch_state = 'SENDING' or j.attempt >= j.max_attempts then
        update public.ai_jobs set status = case when j.dispatch_state = 'SENDING' then 'OUTCOME_UNKNOWN' else 'FAILED' end,
          error_code = case when j.dispatch_state = 'SENDING' then 'OUTCOME_UNKNOWN' else 'MAX_ATTEMPTS' end,
          finished_at = clock_timestamp(), lock_token = null, locked_until = null where id = j.id;
      else
        update public.ai_jobs set status = 'QUEUED', error_code = 'PRE_DISPATCH_TRANSIENT', lock_token = null, locked_until = null,
          run_after = clock_timestamp() + case when j.attempt = 1 then interval '60 seconds' else interval '300 seconds' end where id = j.id;
      end if;
    else
      update public.ai_jobs set status = 'RUNNING', attempt = attempt + 1, error_code = null,
        lock_token = gen_random_uuid(), locked_until = clock_timestamp() + interval '120 seconds'
        where id = j.id returning * into j;
      return to_jsonb(j);
    end if;
  end loop;
  return null;
end $$;

-- source: 20261015120000_t13_ai_jobs.sql statement 30
-- 권한 행을 먼저 잠근 후 상담→작업. 선점 함수는 작업만 잠그며 직원 잠금을 기다리지 않습니다.
create function public.dispatch_ai_job(job uuid, token uuid) returns boolean language plpgsql security definer set search_path = '' as $$
declare j public.ai_jobs; c public.consultations; u public.app_users;
begin
  select * into j from public.ai_jobs where id = job;
  if not found then return false; end if;
  select * into u from public.app_users where id = j.requested_by and organization_id = j.organization_id for share;
  select * into c from public.consultations where id = j.consultation_id and organization_id = j.organization_id for update;
  select * into j from public.ai_jobs where id = job and status = 'RUNNING' and lock_token = token
    and locked_until > clock_timestamp() and dispatch_state = 'NOT_SENT' for update;
  if not found then return false; end if;
  if u.id is null or c.id is null or u.status <> 'ACTIVE' or c.deleted_at is not null or c.status = 'FINALIZED'
    or (u.role <> 'ADMIN' and u.id <> c.practitioner_id)
    or not exists(select 1 from public.organizations where id = j.organization_id and status = 'ACTIVE') then
    update public.ai_jobs set status = 'FAILED', error_code = 'ACCESS_REVOKED', finished_at = clock_timestamp(), lock_token = null, locked_until = null where id = job;
    return false;
  end if;
  if j.provenance->>'kind' = 'MOCK' and not exists(select 1 from public.ai_synthetic_approvals where consultation_id = j.consultation_id
    and organization_id = j.organization_id and version = j.input_version and scenario = j.provenance->>'fixtureId') then
    update public.ai_jobs set status = 'FAILED', error_code = 'CONFIG_BLOCKED', finished_at = clock_timestamp(), lock_token = null, locked_until = null where id = job;
    return false;
  end if;
  if j.provenance->>'kind' = 'MOCK' then
    update public.ai_jobs set dispatch_state = 'SENDING', dispatched_at = clock_timestamp()
      where id = job and lock_token = token and locked_until > clock_timestamp();
    return found;
  end if;
  return j.locked_until > clock_timestamp();
end $$;

-- source: 20261015120000_t13_ai_jobs.sql statement 31
create function public.finish_ai_job(job uuid, token uuid, output jsonb, failure text, raw_response text, parsed_response jsonb) returns boolean language plpgsql security definer set search_path = '' as $$
declare j public.ai_jobs; final_status text;
begin
  select * into j from public.ai_jobs where id = job and status = 'RUNNING' and lock_token = token and locked_until > clock_timestamp() for update;
  if not found then return false; end if;
  if output is not null then
    if output->>'inputSnapshotHash' is distinct from j.input_hash or output->'provenance' is distinct from j.provenance
      or output->>'schemaVersion' is distinct from 'ai-result-v1'
      or output->>'mode' is distinct from 'SUMMARY_ONLY'
      or output->'configuration' is distinct from j.input_snapshot->'configuration'
      or output->>'reviewState' is distinct from 'UNREVIEWED_DRAFT'
      or output->'usage' is distinct from 'null'::jsonb
      or (output->>'status' = 'SUCCEEDED' and (output->'validation'->>'status' is distinct from 'REVIEW_REQUIRED' or jsonb_typeof(output->'draft') is distinct from 'object'))
      or (j.provenance->>'kind' = 'MOCK' and j.dispatch_state <> 'SENDING')
      or output->>'status' not in ('SUCCEEDED','FAILED','NOT_CONFIGURED','OUTCOME_UNKNOWN')
      or output->'error'->>'code' is distinct from failure then raise exception 'ai result mismatch' using errcode = '23514'; end if;
    final_status := output->>'status';
  else
    if failure is null then raise exception 'ai failure missing' using errcode = '23514'; end if;
    final_status := case when failure = 'OUTCOME_UNKNOWN' then 'OUTCOME_UNKNOWN' else 'FAILED' end;
  end if;
  if raw_response is not null then
    if output is null or j.dispatch_state <> 'SENDING' or octet_length(raw_response) > 65536 then raise exception 'ai raw response invalid' using errcode = '23514'; end if;
    insert into public.ai_job_responses(job_id,organization_id,consultation_id,raw_response,parsed_response,validation)
      values(j.id,j.organization_id,j.consultation_id,raw_response,parsed_response,output->'validation');
  elsif parsed_response is not null then raise exception 'ai parsed without raw' using errcode = '23514'; end if;
  update public.ai_jobs set status = final_status, result = output, error_code = failure,
    dispatch_state = case when output is null then dispatch_state else 'RESPONSE_STORED' end,
    finished_at = clock_timestamp(), lock_token = null, locked_until = null
    where id = job and lock_token = token and locked_until > clock_timestamp();
  return found;
end $$;

-- source: 20261015120000_t13_ai_jobs.sql statement 32
create function public.retry_ai_before_dispatch(job uuid, token uuid) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update public.ai_jobs set
    status = case when attempt >= max_attempts then 'FAILED' else 'QUEUED' end,
    error_code = case when attempt >= max_attempts then 'MAX_ATTEMPTS' else 'PRE_DISPATCH_TRANSIENT' end,
    finished_at = case when attempt >= max_attempts then clock_timestamp() else null end,
    run_after = clock_timestamp() + case when attempt = 1 then interval '60 seconds' else interval '300 seconds' end,
    lock_token = null, locked_until = null
    where id = job and lock_token = token and status = 'RUNNING' and locked_until > clock_timestamp() and dispatch_state = 'NOT_SENT';
  return found;
end $$;

-- source: 20261015120000_t13_ai_jobs.sql statement 33
revoke all on function public.ai_job_guard(), public.ai_job_event(), public.claim_ai_job(), public.dispatch_ai_job(uuid,uuid),
  public.finish_ai_job(uuid,uuid,jsonb,text,text,jsonb), public.retry_ai_before_dispatch(uuid,uuid) from public, outfoot_api;

-- source: 20261015120000_t13_ai_jobs.sql statement 34
grant execute on function public.claim_ai_job(), public.dispatch_ai_job(uuid,uuid), public.finish_ai_job(uuid,uuid,jsonb,text,text,jsonb),
  public.retry_ai_before_dispatch(uuid,uuid) to outfoot_worker;

-- source: 20261015120000_t13_ai_jobs.sql statement 35
alter table public.audit_logs drop constraint audit_logs_action_check;

-- source: 20261015120000_t13_ai_jobs.sql statement 36
alter table public.audit_logs add constraint audit_logs_action_check check(action in (
  'USER_CREATED','USER_DEACTIVATED','USER_REACTIVATED','USER_ROLE_CHANGED','USER_PASSWORD_RESET','USER_PROVISIONING_CANCELLED',
  'PATIENT_CREATED','PATIENT_UPDATED','CONSULTATION_CREATED','CONSULTATION_REASSIGNED','QUESTIONNAIRE_LINK_ISSUED','QUESTIONNAIRE_LINK_REVOKED',
  'QUESTIONNAIRE_SUBMITTED','VISIT_SAVED','MEDIA_RESERVED','MEDIA_COMPLETED','MEDIA_REMOVED','MEDIA_ASSESSED','FOOTPRINT_SLOT_UPDATED',
  'FOOTPRINT_JOB_REQUESTED','FOOTPRINT_JOB_RETRIED','AI_JOB_REQUESTED','AI_JOB_RETRIED'
));

-- source: 20261015120000_t13_ai_jobs.sql statement 37
alter table public.audit_logs add constraint ai_job_audit_metadata check(action not in ('AI_JOB_REQUESTED','AI_JOB_RETRIED')
  or (actor_type = 'STAFF' and entity_type = 'CONSULTATION' and metadata ?& array['jobId','inputVersion'] and metadata - array['jobId','inputVersion','retryOf'] = '{}'::jsonb));

-- source: 20261015120000_t13_ai_jobs.sql statement 38
revoke all on sequence public.ai_job_events_sequence_seq from public, outfoot_api, outfoot_worker;

-- source: 20261015121000_t13_ai_scheduler.sql statement 16
revoke all on sequence public.ai_job_events_sequence_seq from public, outfoot_api, outfoot_worker;

-- source: 20261015122000_t13_response_fence.sql statement 1
-- T13 review: keep column grants and reject late raw storage with the same result CAS.
revoke select on public.ai_job_events, public.ai_synthetic_approvals from public, outfoot_api;

-- source: 20261015122000_t13_response_fence.sql statement 2
grant select(sequence,organization_id,consultation_id,job_id,attempt,event,status,error_code,occurred_at) on public.ai_job_events to outfoot_api;

-- source: 20261015122000_t13_response_fence.sql statement 3
grant select(organization_id,consultation_id,version,scenario) on public.ai_synthetic_approvals to outfoot_api;

-- source: 20261015122000_t13_response_fence.sql statement 4
create or replace function public.finish_ai_job(job uuid, token uuid, output jsonb, failure text, raw_response text, parsed_response jsonb) returns boolean language plpgsql security definer set search_path = '' as $$
declare j public.ai_jobs; final_status text;
begin
  select * into j from public.ai_jobs where id = job and status = 'RUNNING' and lock_token = token and locked_until > clock_timestamp() for update;
  if not found then return false; end if;
  if output is not null then
    if output->>'inputSnapshotHash' is distinct from j.input_hash or output->'provenance' is distinct from j.provenance
      or output->>'schemaVersion' is distinct from 'ai-result-v1'
      or output->>'mode' is distinct from 'SUMMARY_ONLY'
      or output->'configuration' is distinct from j.input_snapshot->'configuration'
      or output->>'reviewState' is distinct from 'UNREVIEWED_DRAFT'
      or output->'usage' is distinct from 'null'::jsonb
      or (output->>'status' = 'SUCCEEDED' and (output->'validation'->>'status' is distinct from 'REVIEW_REQUIRED' or jsonb_typeof(output->'draft') is distinct from 'object'))
      or (j.provenance->>'kind' = 'MOCK' and j.dispatch_state <> 'SENDING')
      or output->>'status' not in ('SUCCEEDED','FAILED','NOT_CONFIGURED','OUTCOME_UNKNOWN')
      or output->'error'->>'code' is distinct from failure then raise exception 'ai result mismatch' using errcode = '23514'; end if;
    final_status := output->>'status';
  else
    if failure is null then raise exception 'ai failure missing' using errcode = '23514'; end if;
    final_status := case when failure = 'OUTCOME_UNKNOWN' then 'OUTCOME_UNKNOWN' else 'FAILED' end;
  end if;
  update public.ai_jobs set status = final_status, result = output, error_code = failure,
    dispatch_state = case when output is null then dispatch_state else 'RESPONSE_STORED' end,
    finished_at = clock_timestamp(), lock_token = null, locked_until = null
    where id = job and lock_token = token and locked_until > clock_timestamp();
  if not found then return false; end if;
  if raw_response is not null then
    if output is null or j.dispatch_state <> 'SENDING' or octet_length(raw_response) > 65536 then raise exception 'ai raw response invalid' using errcode = '23514'; end if;
    insert into public.ai_job_responses(job_id,organization_id,consultation_id,raw_response,parsed_response,validation)
      values(j.id,j.organization_id,j.consultation_id,raw_response,parsed_response,output->'validation');
  elsif parsed_response is not null then raise exception 'ai parsed without raw' using errcode = '23514'; end if;
  return true;
end $$;

-- source: 20261015130000_t15_final_reports.sql statement 1
-- T15 proposals: immutable final revisions, separate editable draft and exact request replay.
alter table public.consultations add column analysis_input_version integer not null default 1 check(analysis_input_version>0);

-- source: 20261015130000_t15_final_reports.sql statement 2
update public.consultations set analysis_input_version=version;

-- source: 20261015130000_t15_final_reports.sql statement 3
grant select(analysis_input_version) on public.consultations to outfoot_api;

-- source: 20261015130000_t15_final_reports.sql statement 4
create table public.final_report_drafts (
 organization_id uuid not null, consultation_id uuid primary key, version integer not null check(version>0),
 base_revision_id uuid, content jsonb not null, basis jsonb not null, input_snapshot jsonb not null,
 saved_by uuid not null, saved_at timestamptz not null default clock_timestamp(), consumed_by uuid,
 foreign key(organization_id,consultation_id) references public.consultations(organization_id,id),
 foreign key(organization_id,saved_by) references public.app_users(organization_id,id),
 check(jsonb_typeof(content)='object' and jsonb_typeof(basis)='object' and octet_length(input_snapshot::text)<=524288),
 check(octet_length(content::text)<=65536)
);

-- source: 20261015130000_t15_final_reports.sql statement 5
create table public.final_report_revisions (
 id uuid primary key default gen_random_uuid(), organization_id uuid not null, consultation_id uuid not null,
 revision integer not null check(revision>0), previous_revision_id uuid, draft_version integer not null,
 consultation_version_after integer not null, report jsonb not null, input_snapshot jsonb not null,
 unique(organization_id,consultation_id,id), unique(consultation_id,revision), unique(consultation_id,draft_version),
 foreign key(organization_id,consultation_id) references public.consultations(organization_id,id),
 foreign key(organization_id,consultation_id,previous_revision_id) references public.final_report_revisions(organization_id,consultation_id,id),
 check(jsonb_typeof(report)='object' and octet_length(report::text)<=131072 and octet_length(input_snapshot::text)<=524288)
);

-- source: 20261015130000_t15_final_reports.sql statement 6
alter table public.final_report_drafts add foreign key(organization_id,consultation_id,base_revision_id) references public.final_report_revisions(organization_id,consultation_id,id);

-- source: 20261015130000_t15_final_reports.sql statement 7
alter table public.final_report_drafts add foreign key(organization_id,consultation_id,consumed_by) references public.final_report_revisions(organization_id,consultation_id,id);

-- source: 20261015130000_t15_final_reports.sql statement 8
create table public.final_report_requests (
 organization_id uuid not null, consultation_id uuid not null, idempotency_key uuid not null,
 actor_id uuid not null, request_hash text not null check(request_hash ~ '^[a-f0-9]{64}$'), response jsonb not null,
 created_at timestamptz not null default clock_timestamp(), primary key(consultation_id,idempotency_key),
 foreign key(organization_id,consultation_id) references public.consultations(organization_id,id),
 foreign key(organization_id,actor_id) references public.app_users(organization_id,id),
 check(octet_length(response::text)<=131072)
);

-- source: 20261015130000_t15_final_reports.sql statement 9
alter table public.final_report_drafts enable row level security;

-- source: 20261015130000_t15_final_reports.sql statement 10
alter table public.final_report_revisions enable row level security;

-- source: 20261015130000_t15_final_reports.sql statement 11
alter table public.final_report_requests enable row level security;

-- source: 20261015130000_t15_final_reports.sql statement 12
revoke all on public.final_report_drafts,public.final_report_revisions,public.final_report_requests from public, outfoot_worker;

-- source: 20261015130000_t15_final_reports.sql statement 13
grant select(organization_id,consultation_id,version,base_revision_id,content,basis,input_snapshot,saved_by,saved_at,consumed_by),
 insert(organization_id,consultation_id,version,base_revision_id,content,basis,input_snapshot,saved_by),
 update(version,base_revision_id,content,basis,input_snapshot,saved_by,saved_at,consumed_by) on public.final_report_drafts to outfoot_api;

-- source: 20261015130000_t15_final_reports.sql statement 14
grant select(id,organization_id,consultation_id,revision,previous_revision_id,draft_version,consultation_version_after,report),
 insert(id,organization_id,consultation_id,revision,previous_revision_id,draft_version,consultation_version_after,report,input_snapshot) on public.final_report_revisions to outfoot_api;

-- source: 20261015130000_t15_final_reports.sql statement 15
grant select(organization_id,consultation_id,idempotency_key,actor_id,request_hash,response),
 insert(organization_id,consultation_id,idempotency_key,actor_id,request_hash,response) on public.final_report_requests to outfoot_api;

-- source: 20261015130000_t15_final_reports.sql statement 16
create policy final_draft_read on public.final_report_drafts for select to outfoot_api using(true);

-- source: 20261015130000_t15_final_reports.sql statement 17
create policy final_draft_insert on public.final_report_drafts for insert to outfoot_api with check(true);

-- source: 20261015130000_t15_final_reports.sql statement 18
create policy final_draft_update on public.final_report_drafts for update to outfoot_api using(true) with check(true);

-- source: 20261015130000_t15_final_reports.sql statement 19
create policy final_revision_read on public.final_report_revisions for select to outfoot_api using(true);

-- source: 20261015130000_t15_final_reports.sql statement 20
create policy final_revision_insert on public.final_report_revisions for insert to outfoot_api with check(true);

-- source: 20261015130000_t15_final_reports.sql statement 21
create policy final_request_read on public.final_report_requests for select to outfoot_api using(true);

-- source: 20261015130000_t15_final_reports.sql statement 22
create policy final_request_insert on public.final_report_requests for insert to outfoot_api with check(true);

-- source: 20261015130000_t15_final_reports.sql statement 23
create trigger final_revisions_immutable before update on public.final_report_revisions for each row execute function public.media_records_immutable();

-- source: 20261015130000_t15_final_reports.sql statement 24
create trigger final_requests_immutable before update on public.final_report_requests for each row execute function public.media_records_immutable();

-- source: 20261015130000_t15_final_reports.sql statement 25
-- Staff locks are already held. Narrow locks avoid granting UPDATE on organization identity.
create function public.lock_final_identity(org uuid, consult uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare c public.consultations; o public.organizations; p public.patients;
begin
 select * into c from public.consultations where organization_id=org and id=consult and deleted_at is null;
 if not found then return null; end if;
 select * into o from public.organizations where id=org for share;
 select * into p from public.patients where organization_id=org and id=c.patient_id and deleted_at is null for share;
 if not found then return null; end if;
 return jsonb_build_object('organizationName',o.name,'organizationStatus',o.status,'patientName',p.name);
end $$;

-- source: 20261015130000_t15_final_reports.sql statement 26
revoke all on function public.lock_final_identity(uuid,uuid) from public, outfoot_worker;

-- source: 20261015130000_t15_final_reports.sql statement 27
grant execute on function public.lock_final_identity(uuid,uuid) to outfoot_api;

-- source: 20261015130000_t15_final_reports.sql statement 28
create function public.final_report_check_insert() returns trigger language plpgsql security definer set search_path='' as $$
declare c public.consultations; d public.final_report_drafts; u public.app_users; prev uuid; next_revision integer;
begin
 select * into c from public.consultations where organization_id=new.organization_id and id=new.consultation_id for update;
 select * into d from public.final_report_drafts where organization_id=new.organization_id and consultation_id=c.id;
 select * into u from public.app_users where organization_id=new.organization_id and id=(new.report->>'finalizedBy')::uuid;
 select id into prev from public.final_report_revisions where consultation_id=c.id order by revision desc limit 1;
 select coalesce(max(revision),0)+1 into next_revision from public.final_report_revisions where consultation_id=c.id;
 if c.deleted_at is not null or c.status not in ('IN_VISIT','ANALYSIS_REVIEW','FINALIZED') or u.id is null or u.id<>c.practitioner_id
  or u.role<>'PRACTITIONER' or u.status<>'ACTIVE' or not exists(select 1 from public.organizations where id=new.organization_id and status='ACTIVE')
  or d.consultation_id is null or d.consumed_by is not null or d.version<>new.draft_version
  or new.consultation_version_after<>c.version+1 or new.revision<>next_revision or new.previous_revision_id is distinct from prev
  or d.base_revision_id is distinct from prev or new.report->'content' is distinct from d.content or new.report->'basis' is distinct from d.basis
  or new.input_snapshot is distinct from d.input_snapshot or new.report->>'id' is distinct from new.id::text
  or new.report->>'consultationId' is distinct from c.id::text or new.report->>'revision' is distinct from new.revision::text
  or (d.basis->>'consultationVersion')::integer<>c.version then
  raise exception 'final report boundary' using errcode='23514';
 end if;
 if d.content->>'sourceRunId' is not null and not exists(select 1 from public.ai_jobs j where j.id=(d.content->>'sourceRunId')::uuid
  and j.organization_id=c.organization_id and j.consultation_id=c.id and j.status='SUCCEEDED' and j.input_hash=d.basis->>'inputHash') then
  raise exception 'final report source' using errcode='23514'; end if;
 return new;
end $$;

-- source: 20261015130000_t15_final_reports.sql statement 29
create trigger final_revision_check before insert on public.final_report_revisions for each row execute function public.final_report_check_insert();

-- source: 20261015130000_t15_final_reports.sql statement 30
revoke all on function public.final_report_check_insert() from public, outfoot_api, outfoot_worker;

-- source: 20261015130000_t15_final_reports.sql statement 31
-- Workflow-only finalization increments optimistic version, not analysis input version.
create function public.consultation_analysis_version() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.version is distinct from old.version then
  if new.status='FINALIZED' and exists(select 1 from public.final_report_revisions r where r.consultation_id=new.id and r.consultation_version_after=new.version) then
   new.analysis_input_version:=old.analysis_input_version;
  else new.analysis_input_version:=new.version; end if;
 else new.analysis_input_version:=old.analysis_input_version; end if;
 return new;
end $$;

-- source: 20261015130000_t15_final_reports.sql statement 32
create trigger consultation_analysis_version before update on public.consultations for each row execute function public.consultation_analysis_version();

-- source: 20261015130000_t15_final_reports.sql statement 33
revoke all on function public.consultation_analysis_version() from public, outfoot_api, outfoot_worker;

-- source: 20261015130000_t15_final_reports.sql statement 34
create or replace function public.consultations_check_transition() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.status='FINALIZED' and (new.status is distinct from old.status or new.final_decision is distinct from old.final_decision or new.version is distinct from old.version) then
  if old.status not in ('IN_VISIT','ANALYSIS_REVIEW','FINALIZED') or not exists(select 1 from public.final_report_revisions r
   where r.consultation_id=new.id and r.consultation_version_after=new.version and r.report->'content'->>'decision'=new.final_decision) then
   raise exception 'consultation finalization requires revision' using errcode='23514'; end if;
 elsif new.status is distinct from old.status then
  if old.status='INTAKE' and new.status='QUESTIONNAIRE' then null;
  elsif old.status='QUESTIONNAIRE' and new.status='IN_VISIT' and old.deleted_at is null and new.deleted_at is null
   and exists(select 1 from public.questionnaire_submissions s where s.consultation_id=old.id)
   and exists(select 1 from public.visit_records v where v.consultation_id=old.id) then null;
  else raise exception 'consultation status transition is not allowed' using errcode='23514'; end if;
 elsif new.final_decision is distinct from old.final_decision then
  raise exception 'consultation final decision is set only by finalization' using errcode='23514';
 end if;
 return new;
end $$;

-- source: 20261015130000_t15_final_reports.sql statement 35
drop trigger consultations_status_transition on public.consultations;

-- source: 20261015130000_t15_final_reports.sql statement 36
create trigger consultations_status_transition before update of status,final_decision,version on public.consultations for each row execute function public.consultations_check_transition();

-- source: 20261015130000_t15_final_reports.sql statement 37
grant update(final_decision) on public.consultations to outfoot_api;

-- source: 20261015130000_t15_final_reports.sql statement 38
alter table public.audit_logs drop constraint audit_logs_action_check;

-- source: 20261015130000_t15_final_reports.sql statement 39
alter table public.audit_logs add constraint audit_logs_action_check check(action in (
 'USER_CREATED','USER_DEACTIVATED','USER_REACTIVATED','USER_ROLE_CHANGED','USER_PASSWORD_RESET','USER_PROVISIONING_CANCELLED',
 'PATIENT_CREATED','PATIENT_UPDATED','CONSULTATION_CREATED','CONSULTATION_REASSIGNED','QUESTIONNAIRE_LINK_ISSUED','QUESTIONNAIRE_LINK_REVOKED',
 'QUESTIONNAIRE_SUBMITTED','VISIT_SAVED','MEDIA_RESERVED','MEDIA_COMPLETED','MEDIA_REMOVED','MEDIA_ASSESSED','FOOTPRINT_SLOT_UPDATED',
 'FOOTPRINT_JOB_REQUESTED','FOOTPRINT_JOB_RETRIED','AI_JOB_REQUESTED','AI_JOB_RETRIED','FINAL_REPORT_FINALIZED','FINAL_REPORT_REVISED'));

-- source: 20261015130000_t15_final_reports.sql statement 40
alter table public.audit_logs add constraint final_report_audit_metadata check(action not in ('FINAL_REPORT_FINALIZED','FINAL_REPORT_REVISED')
 or (actor_type='STAFF' and entity_type='CONSULTATION' and metadata ?& array['reportId','revision','inputHash']
 and metadata-array['reportId','revision','inputHash','previousRevisionId']='{}'::jsonb));

-- source: 20261015131000_t15_worker_lock_order.sql statement 1
-- T15: every worker mutation acquires consultation before job. No lock spans provider calls.

create or replace function public.claim_footprint_job() returns jsonb language plpgsql security definer set search_path = '' as $$
declare j public.footprint_jobs; n integer;
begin
  for n in 1..10 loop
    select q.* into j from public.footprint_jobs q join public.consultations c on c.id=q.consultation_id
      where (q.status='QUEUED' and q.run_after<=clock_timestamp()) or (q.status='RUNNING' and q.locked_until<=clock_timestamp())
      order by q.run_after,q.created_at,q.id for update of c skip locked limit 1;
    if not found then return null; end if;
    select * into j from public.footprint_jobs where id=j.id and ((status='QUEUED' and run_after<=clock_timestamp())
      or (status='RUNNING' and locked_until<=clock_timestamp())) for update skip locked;
    if not found then return null; end if;
    if j.status = 'RUNNING' then
      if j.dispatch_state = 'SENDING' or j.attempt >= j.max_attempts then
        update public.footprint_jobs set status = case when j.dispatch_state = 'SENDING' then 'OUTCOME_UNKNOWN' else 'FAILED' end,
          error_code = case when j.dispatch_state = 'SENDING' then 'OUTCOME_UNKNOWN' else 'MAX_ATTEMPTS' end,
          finished_at = clock_timestamp(), lock_token = null, locked_until = null where id = j.id;
      else
        update public.footprint_jobs set status = 'QUEUED', error_code = 'PRE_DISPATCH_TRANSIENT', lock_token = null, locked_until = null,
          run_after = clock_timestamp() + case when j.attempt = 1 then interval '60 seconds' else interval '300 seconds' end where id = j.id;
      end if;
    else
      update public.footprint_jobs set status = 'RUNNING', attempt = attempt + 1, error_code = null,
        lock_token = gen_random_uuid(), locked_until = clock_timestamp() + interval '120 seconds'
        where id = j.id returning * into j;
      return to_jsonb(j);
    end if;
  end loop;
  return null;
end $$;

-- source: 20261015131000_t15_worker_lock_order.sql statement 2
create or replace function public.finish_footprint_job(job uuid, token uuid, output jsonb, failure text) returns boolean language plpgsql security definer set search_path = '' as $$
declare j public.footprint_jobs; final_status text;
begin
  perform 1 from public.consultations where id=(select consultation_id from public.footprint_jobs where id=job) for update;
  select * into j from public.footprint_jobs where id = job and status = 'RUNNING' and lock_token = token and locked_until > clock_timestamp() for update;
  if not found then return false; end if;
  if output is not null then
    if output->>'inputSnapshotHash' is distinct from j.input_hash or output->'provenance' is distinct from j.provenance
      or output->>'schemaVersion' is distinct from 'footprint-result-v1'
      or (j.provenance->>'kind' = 'MOCK' and j.dispatch_state <> 'SENDING')
      or output->>'status' not in ('SUCCEEDED','FAILED','NOT_CONFIGURED','OUTCOME_UNKNOWN')
      or output->'error'->>'code' is distinct from failure then raise exception 'footprint result mismatch' using errcode = '23514'; end if;
    final_status := output->>'status';
  else
    if failure is null then raise exception 'footprint failure missing' using errcode = '23514'; end if;
    final_status := case when failure = 'OUTCOME_UNKNOWN' then 'OUTCOME_UNKNOWN' else 'FAILED' end;
  end if;
  update public.footprint_jobs set status = final_status, result = output, error_code = failure,
    dispatch_state = case when output is null then dispatch_state else 'RESPONSE_STORED' end,
    finished_at = clock_timestamp(), lock_token = null, locked_until = null
    where id = job and lock_token = token and locked_until > clock_timestamp();
  return found;
end $$;

-- source: 20261015131000_t15_worker_lock_order.sql statement 3
create or replace function public.retry_footprint_before_dispatch(job uuid, token uuid) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.consultations where id=(select consultation_id from public.footprint_jobs where id=job) for update;
  update public.footprint_jobs set
    status = case when attempt >= max_attempts then 'FAILED' else 'QUEUED' end,
    error_code = case when attempt >= max_attempts then 'MAX_ATTEMPTS' else 'PRE_DISPATCH_TRANSIENT' end,
    finished_at = case when attempt >= max_attempts then clock_timestamp() else null end,
    run_after = clock_timestamp() + case when attempt = 1 then interval '60 seconds' else interval '300 seconds' end,
    lock_token = null, locked_until = null
    where id = job and lock_token = token and status = 'RUNNING' and locked_until > clock_timestamp() and dispatch_state = 'NOT_SENT';
  return found;
end $$;

-- source: 20261015131000_t15_worker_lock_order.sql statement 4
create or replace function public.claim_ai_job() returns jsonb language plpgsql security definer set search_path = '' as $$
declare j public.ai_jobs; n integer;
begin
  for n in 1..10 loop
    select q.* into j from public.ai_jobs q join public.consultations c on c.id=q.consultation_id
      where (q.status='QUEUED' and q.run_after<=clock_timestamp()) or (q.status='RUNNING' and q.locked_until<=clock_timestamp())
      order by q.run_after,q.created_at,q.id for update of c skip locked limit 1;
    if not found then return null; end if;
    select * into j from public.ai_jobs where id=j.id and ((status='QUEUED' and run_after<=clock_timestamp())
      or (status='RUNNING' and locked_until<=clock_timestamp())) for update skip locked;
    if not found then return null; end if;
    if j.status = 'RUNNING' then
      if j.dispatch_state = 'SENDING' or j.attempt >= j.max_attempts then
        update public.ai_jobs set status = case when j.dispatch_state = 'SENDING' then 'OUTCOME_UNKNOWN' else 'FAILED' end,
          error_code = case when j.dispatch_state = 'SENDING' then 'OUTCOME_UNKNOWN' else 'MAX_ATTEMPTS' end,
          finished_at = clock_timestamp(), lock_token = null, locked_until = null where id = j.id;
      else
        update public.ai_jobs set status = 'QUEUED', error_code = 'PRE_DISPATCH_TRANSIENT', lock_token = null, locked_until = null,
          run_after = clock_timestamp() + case when j.attempt = 1 then interval '60 seconds' else interval '300 seconds' end where id = j.id;
      end if;
    else
      update public.ai_jobs set status = 'RUNNING', attempt = attempt + 1, error_code = null,
        lock_token = gen_random_uuid(), locked_until = clock_timestamp() + interval '120 seconds'
        where id = j.id returning * into j;
      return to_jsonb(j);
    end if;
  end loop;
  return null;
end $$;

-- source: 20261015131000_t15_worker_lock_order.sql statement 5
create or replace function public.finish_ai_job(job uuid, token uuid, output jsonb, failure text, raw_response text, parsed_response jsonb) returns boolean language plpgsql security definer set search_path = '' as $$
declare j public.ai_jobs; final_status text;
begin
  perform 1 from public.consultations where id=(select consultation_id from public.ai_jobs where id=job) for update;
  select * into j from public.ai_jobs where id = job and status = 'RUNNING' and lock_token = token and locked_until > clock_timestamp() for update;
  if not found then return false; end if;
  if output is not null then
    if output->>'inputSnapshotHash' is distinct from j.input_hash or output->'provenance' is distinct from j.provenance
      or output->>'schemaVersion' is distinct from 'ai-result-v1'
      or output->>'mode' is distinct from 'SUMMARY_ONLY'
      or output->'configuration' is distinct from j.input_snapshot->'configuration'
      or output->>'reviewState' is distinct from 'UNREVIEWED_DRAFT'
      or output->'usage' is distinct from 'null'::jsonb
      or (output->>'status' = 'SUCCEEDED' and (output->'validation'->>'status' is distinct from 'REVIEW_REQUIRED' or jsonb_typeof(output->'draft') is distinct from 'object'))
      or (j.provenance->>'kind' = 'MOCK' and j.dispatch_state <> 'SENDING')
      or output->>'status' not in ('SUCCEEDED','FAILED','NOT_CONFIGURED','OUTCOME_UNKNOWN')
      or output->'error'->>'code' is distinct from failure then raise exception 'ai result mismatch' using errcode = '23514'; end if;
    final_status := output->>'status';
  else
    if failure is null then raise exception 'ai failure missing' using errcode = '23514'; end if;
    final_status := case when failure = 'OUTCOME_UNKNOWN' then 'OUTCOME_UNKNOWN' else 'FAILED' end;
  end if;
  update public.ai_jobs set status = final_status, result = output, error_code = failure,
    dispatch_state = case when output is null then dispatch_state else 'RESPONSE_STORED' end,
    finished_at = clock_timestamp(), lock_token = null, locked_until = null
    where id = job and lock_token = token and locked_until > clock_timestamp();
  if not found then return false; end if;
  if raw_response is not null then
    if output is null or j.dispatch_state <> 'SENDING' or octet_length(raw_response) > 65536 then raise exception 'ai raw response invalid' using errcode = '23514'; end if;
    insert into public.ai_job_responses(job_id,organization_id,consultation_id,raw_response,parsed_response,validation)
      values(j.id,j.organization_id,j.consultation_id,raw_response,parsed_response,output->'validation');
  elsif parsed_response is not null then raise exception 'ai parsed without raw' using errcode = '23514'; end if;
  return true;
end $$;

-- source: 20261015131000_t15_worker_lock_order.sql statement 6
create or replace function public.retry_ai_before_dispatch(job uuid, token uuid) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.consultations where id=(select consultation_id from public.ai_jobs where id=job) for update;
  update public.ai_jobs set
    status = case when attempt >= max_attempts then 'FAILED' else 'QUEUED' end,
    error_code = case when attempt >= max_attempts then 'MAX_ATTEMPTS' else 'PRE_DISPATCH_TRANSIENT' end,
    finished_at = case when attempt >= max_attempts then clock_timestamp() else null end,
    run_after = clock_timestamp() + case when attempt = 1 then interval '60 seconds' else interval '300 seconds' end,
    lock_token = null, locked_until = null
    where id = job and lock_token = token and status = 'RUNNING' and locked_until > clock_timestamp() and dispatch_state = 'NOT_SENT';
  return found;
end $$;

-- source: 20261016120000_t16_admin_records.sql statement 1
-- T16: narrow server-only administrator boundary. No general SELECT on audit/auth tables.
create table public.consultation_delete_requests (
 organization_id uuid not null, idempotency_key uuid not null, consultation_id uuid not null, actor_id uuid not null,
 request_hash text not null check(request_hash ~ '^[a-f0-9]{64}$'), response jsonb not null,
 created_at timestamptz not null default clock_timestamp(), primary key(organization_id,idempotency_key),
 foreign key(organization_id,consultation_id) references public.consultations(organization_id,id),
 foreign key(organization_id,actor_id) references public.app_users(organization_id,id),
 check(octet_length(response::text)<=16384)
);

-- source: 20261016120000_t16_admin_records.sql statement 2
alter table public.consultation_delete_requests enable row level security;

-- source: 20261016120000_t16_admin_records.sql statement 3
revoke all on public.consultation_delete_requests from public, outfoot_api, outfoot_worker;

-- source: 20261016120000_t16_admin_records.sql statement 4
create trigger consultation_delete_requests_immutable before update on public.consultation_delete_requests for each row execute function public.media_records_immutable();

-- source: 20261016120000_t16_admin_records.sql statement 5
alter table public.audit_logs drop constraint audit_logs_action_check;

-- source: 20261016120000_t16_admin_records.sql statement 6
alter table public.audit_logs add constraint audit_logs_action_check check(action in (
 'USER_CREATED','USER_DEACTIVATED','USER_REACTIVATED','USER_ROLE_CHANGED','USER_PASSWORD_RESET','USER_PROVISIONING_CANCELLED',
 'PATIENT_CREATED','PATIENT_UPDATED','CONSULTATION_CREATED','CONSULTATION_REASSIGNED','QUESTIONNAIRE_LINK_ISSUED','QUESTIONNAIRE_LINK_REVOKED',
 'QUESTIONNAIRE_SUBMITTED','VISIT_SAVED','MEDIA_RESERVED','MEDIA_COMPLETED','MEDIA_REMOVED','MEDIA_ASSESSED','FOOTPRINT_SLOT_UPDATED',
 'FOOTPRINT_JOB_REQUESTED','FOOTPRINT_JOB_RETRIED','AI_JOB_REQUESTED','AI_JOB_RETRIED','FINAL_REPORT_FINALIZED','FINAL_REPORT_REVISED',
 'CONSULTATION_DELETED','FOOTPRINT_JOB_FINISHED','AI_JOB_FINISHED'));

-- source: 20261016120000_t16_admin_records.sql statement 7
alter table public.audit_logs drop constraint audit_logs_actor_type_check;

-- source: 20261016120000_t16_admin_records.sql statement 8
alter table public.audit_logs add constraint audit_logs_actor_type_check check(actor_type in ('STAFF','QUESTIONNAIRE_LINK','INTERNAL'));

-- source: 20261016120000_t16_admin_records.sql statement 9
alter table public.audit_logs add constraint audit_logs_internal_action check((actor_type='INTERNAL')=(action in ('FOOTPRINT_JOB_FINISHED','AI_JOB_FINISHED')));

-- source: 20261016120000_t16_admin_records.sql statement 10
alter table public.audit_logs add constraint audit_logs_t16_metadata check(
 case when action='CONSULTATION_DELETED' then actor_type='STAFF' and entity_type='CONSULTATION'
  and metadata ?& array['version','reasonRecorded'] and metadata-array['version','reasonRecorded']='{}'::jsonb
 when action in ('FOOTPRINT_JOB_FINISHED','AI_JOB_FINISHED') then
  metadata ?& array['status','dispatchState','attempt','origin'] and metadata-array['status','dispatchState','attempt','origin','errorCode']='{}'::jsonb
 else true end);

-- source: 20261016120000_t16_admin_records.sql statement 11
create index audit_logs_org_time_id on public.audit_logs(organization_id,occurred_at desc,id desc);

-- source: 20261016120000_t16_admin_records.sql statement 12
create index consultations_admin_time_id on public.consultations(organization_id,created_at desc,id desc);

-- source: 20261016120000_t16_admin_records.sql statement 13
create function public.audit_job_finished() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if old.status in ('QUEUED','RUNNING') and new.status not in ('QUEUED','RUNNING') then
  insert into public.audit_logs(organization_id,actor_type,action,entity_type,entity_id,metadata)
  values(new.organization_id,'INTERNAL',case when tg_table_name='ai_jobs' then 'AI_JOB_FINISHED' else 'FOOTPRINT_JOB_FINISHED' end,
   case when tg_table_name='ai_jobs' then 'AI_JOB' else 'FOOTPRINT_JOB' end,new.id,
   jsonb_strip_nulls(jsonb_build_object('status',new.status,'dispatchState',new.dispatch_state,'attempt',new.attempt::text,'origin',new.provenance->>'kind','errorCode',new.error_code)));
 end if;
 return new;
end $$;

-- source: 20261016120000_t16_admin_records.sql statement 14
revoke all on function public.audit_job_finished() from public, outfoot_api, outfoot_worker;

-- source: 20261016120000_t16_admin_records.sql statement 15
create trigger ai_job_audit_finished after update on public.ai_jobs for each row execute function public.audit_job_finished();

-- source: 20261016120000_t16_admin_records.sql statement 16
create trigger footprint_job_audit_finished after update on public.footprint_jobs for each row execute function public.audit_job_finished();

-- source: 20261016120000_t16_admin_records.sql statement 17
-- Existing deleted rows and their metadata remain immutable; no restore path.
create function public.consultation_deletion_guard() returns trigger language plpgsql set search_path='' as $$
begin
 if old.deleted_at is not null and row(new.deleted_at,new.deleted_by,new.deletion_reason) is distinct from row(old.deleted_at,old.deleted_by,old.deletion_reason) then
  raise exception 'deleted consultation is immutable' using errcode='23514';
 end if;
 return new;
end $$;

-- source: 20261016120000_t16_admin_records.sql statement 18
revoke all on function public.consultation_deletion_guard() from public, outfoot_api, outfoot_worker;

-- source: 20261016120000_t16_admin_records.sql statement 19
create trigger consultation_deletion_guard before update on public.consultations for each row execute function public.consultation_deletion_guard();

-- source: 20261016120000_t16_admin_records.sql statement 20
create function public.admin_record_json(c public.consultations) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',c.id,'patientId',c.patient_id,'patientName',p.name,'sequence',c.sequence,
 'practitionerId',c.practitioner_id,'practitionerName',u.display_name,'status',c.status,'finalDecision',c.final_decision,
 'concernTypes',coalesce((select jsonb_agg(distinct x.concern_type order by x.concern_type) from public.consultation_concern_types x where x.consultation_id=c.id),'[]'::jsonb),
 'version',c.version,'createdAt',c.created_at,'updatedAt',c.updated_at,'deletedAt',c.deleted_at,'deletedBy',c.deleted_by,'deletedByName',d.display_name,'deletionReason',c.deletion_reason)
 from public.patients p join public.app_users u on u.id=c.practitioner_id left join public.app_users d on d.id=c.deleted_by where p.id=c.patient_id
$$;

-- source: 20261016120000_t16_admin_records.sql statement 21
revoke all on function public.admin_record_json(public.consultations) from public, outfoot_api, outfoot_worker;

-- source: 20261016120000_t16_admin_records.sql statement 22
create function public.admin_history_items(org uuid, consultation uuid) returns table(id uuid,at timestamptz,item jsonb)
language sql stable security definer set search_path='' as $$
 select v.id,v.created_at,jsonb_build_object('id',v.id,'at',v.created_at,'kind','VISIT','record',jsonb_build_object(
 'version',v.version,'completionState',v.completion_state,'confirmedTypes',v.confirmed_types,'fields',v.fields,'additionalAnswers',v.additional_answers,
 'confirmations',v.confirmations,'recordedBy',jsonb_build_object('id',v.recorded_by,'displayName',u.display_name),'recordedAt',v.created_at))
 from public.visit_records v join public.app_users u on u.id=v.recorded_by where v.organization_id=org and v.consultation_id=consultation
 union all select s.id,s.submitted_at,jsonb_build_object('id',s.id,'at',s.submitted_at,'kind','SUBMISSION','record',jsonb_build_object(
 'id',s.id,'definitionVersion',s.definition_version,'answers',s.answers,'submittedAt',s.submitted_at)) from public.questionnaire_submissions s where s.organization_id=org and s.consultation_id=consultation
 union all select r.id,(r.report->>'finalizedAt')::timestamptz,jsonb_build_object('id',r.id,'at',r.report->>'finalizedAt','kind','FINAL_REPORT','record',r.report)
 from public.final_report_revisions r where r.organization_id=org and r.consultation_id=consultation
 union all select m.id,m.created_at,jsonb_build_object('id',m.id,'at',m.created_at,'kind','MEDIA','mediaType',m.media_type,'laterality',m.laterality,'toeNumber',m.toe_number,
 'state',m.state,'version',m.version,'replaceAssetId',m.replace_asset_id) from public.media_assets m where m.organization_id=org and m.consultation_id=consultation
 union all select a.id,a.created_at,jsonb_build_object('id',a.id,'at',a.created_at,'kind','ASSESSMENT','mediaId',a.media_id,'laterality',m.laterality,
 'quality',a.quality,'reason',a.reason,'version',a.version,'recordedBy',a.recorded_by) from public.media_assessments a join public.media_assets m on m.id=a.media_id where a.organization_id=org and a.consultation_id=consultation
 union all select s.id,s.created_at,jsonb_build_object('id',s.id,'at',s.created_at,'kind','SLOT','laterality',s.laterality,'state',s.state,'reason',s.reason,'version',s.version,'recordedBy',s.recorded_by)
 from public.footprint_slot_records s where s.organization_id=org and s.consultation_id=consultation
 union all select j.id,j.created_at,jsonb_build_object('id',j.id,'at',j.created_at,'kind','FOOTPRINT_JOB','status',j.status,'dispatchState',j.dispatch_state,
 'origin',j.provenance->>'kind','inputHash',j.input_hash,'retryOf',j.retry_of,'attempt',j.attempt,'errorCode',j.error_code)
 from public.footprint_jobs j where j.organization_id=org and j.consultation_id=consultation
 union all select j.id,j.created_at,jsonb_build_object('id',j.id,'at',j.created_at,'kind','AI_JOB','status',j.status,'dispatchState',j.dispatch_state,
 'origin',j.provenance->>'kind','inputHash',j.input_hash,'retryOf',j.retry_of,'attempt',j.attempt,'errorCode',j.error_code)
 from public.ai_jobs j where j.organization_id=org and j.consultation_id=consultation
$$;

-- source: 20261016120000_t16_admin_records.sql statement 23
revoke all on function public.admin_history_items(uuid,uuid) from public, outfoot_api, outfoot_worker;

-- source: 20261016120000_t16_admin_records.sql statement 26
create function public.admin_records(actor uuid,org uuid,operation text,f jsonb,target uuid default null,request_id text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u public.app_users; c public.consultations; prior public.consultation_delete_requests; result jsonb; rows_json jsonb; next_cursor jsonb;
 count_limit integer; request_hash text; key uuid;
begin
 -- Staff lock coordinates role/deactivation; shared identity locks follow T15 order.
 select * into u from public.app_users where id=actor and organization_id=org for share;
 if not found or u.status<>'ACTIVE' then raise exception 'ACCOUNT_DISABLED' using errcode='PT403'; end if;
 if u.role<>'ADMIN' then raise exception 'FORBIDDEN' using errcode='PT403'; end if;
 perform 1 from public.organizations where id=org and status='ACTIVE' for share;
 if not found then raise exception 'ACCOUNT_DISABLED' using errcode='PT403'; end if;
 count_limit:=coalesce((f->>'limit')::integer,20);
 if count_limit<1 or count_limit>50 or jsonb_typeof(f)<>'object' then raise exception 'VALIDATION_ERROR' using errcode='PT400'; end if;
 if operation='records' then
  with candidates as (
   select x.id,x.created_at as at,public.admin_record_json(x) as item from public.consultations x join public.patients p on p.id=x.patient_id
   where x.organization_id=org and (coalesce(f->>'query','')='' or strpos(lower(p.name),lower(f->>'query'))>0)
    and (f->>'practitionerId' is null or x.practitioner_id=(f->>'practitionerId')::uuid)
    and (f->>'status' is null or x.status=f->>'status')
    and (coalesce(f->>'deletion','ALL')='ALL' or (f->>'deletion'='DELETED')=(x.deleted_at is not null))
    and not exists(select 1 from jsonb_array_elements_text(coalesce(f->'concernTypes','[]'::jsonb)) t where not exists(select 1 from public.consultation_concern_types ct where ct.consultation_id=x.id and ct.concern_type=t.value))
    and (f->>'from' is null or x.created_at>=((f->>'from')::date::timestamp at time zone 'Asia/Seoul'))
    and (f->>'to' is null or x.created_at<(((f->>'to')::date+1)::timestamp at time zone 'Asia/Seoul'))
    and (f->'cursor'->>'id' is null or (x.created_at,x.id)<((f->'cursor'->>'at')::timestamptz,(f->'cursor'->>'id')::uuid))
   order by x.created_at desc,x.id desc limit count_limit+1
  ) select coalesce(jsonb_agg(item order by at desc,id desc),'[]'::jsonb) into rows_json from candidates;
  if jsonb_array_length(rows_json)>count_limit then rows_json:=rows_json-count_limit; next_cursor:=jsonb_build_object('at',rows_json->-1->>'createdAt','id',rows_json->-1->>'id'); end if;
  return jsonb_build_object('records',rows_json,'nextCursor',next_cursor);

 elsif operation in ('audit','logins') then
  raise exception 'AUTH_NOT_CONNECTED' using errcode='0A000';
 elsif operation not in ('history','delete') then raise exception 'VALIDATION_ERROR' using errcode='PT400'; end if;
 if operation='delete' then
  if f->>'reason' is null or length(f->>'reason') not between 1 and 500 or not (f->>'reason' ~ '[^[:space:]  -​    　﻿]') or coalesce((f->>'version')::integer,0)<1 then
   raise exception 'VALIDATION_ERROR' using errcode='PT400'; end if;
  key:=(f->>'idempotencyKey')::uuid;
  if key is null then raise exception 'VALIDATION_ERROR' using errcode='PT400'; end if;
  -- Same organization/key cannot race across different consultations.
  perform pg_advisory_xact_lock(hashtextextended(org::text||key::text,16));
  request_hash:=encode(sha256(convert_to(jsonb_build_object('target',target,'body',f)::text,'UTF8')),'hex');
  select * into prior from public.consultation_delete_requests r where r.organization_id=org and r.idempotency_key=key;
  if found then
   if prior.actor_id<>actor or prior.consultation_id<>target or prior.request_hash<>request_hash then raise exception 'REQUEST_KEY_REUSED' using errcode='PT409'; end if;
   return prior.response||jsonb_build_object('replayed',true);
  end if;
 end if;
 perform 1 from public.patients p join public.consultations x on x.patient_id=p.id where x.id=target and x.organization_id=org for share of p;
 select * into c from public.consultations where id=target and organization_id=org for update;
 if not found then raise exception 'NOT_FOUND' using errcode='PT404'; end if;
 if operation='history' then
  select coalesce(jsonb_agg(q.item order by q.at desc,q.id desc),'[]'::jsonb) into rows_json from (
   select * from public.admin_history_items(org,target) h where f->'cursor'->>'id' is null or (h.at,h.id)<((f->'cursor'->>'at')::timestamptz,(f->'cursor'->>'id')::uuid)
   order by h.at desc,h.id desc limit count_limit+1) q;
  if jsonb_array_length(rows_json)>count_limit then rows_json:=rows_json-count_limit; next_cursor:=jsonb_build_object('at',rows_json->-1->>'at','id',rows_json->-1->>'id'); end if;
  return jsonb_build_object('record',public.admin_record_json(c),'items',rows_json,'nextCursor',next_cursor);
 end if;
 if c.deleted_at is not null then raise exception 'INVALID_STATE' using errcode='PT409'; end if;
 if c.version<>(f->>'version')::integer then raise exception 'VERSION_CONFLICT' using errcode='PT409'; end if;
 update public.consultations set deleted_at=clock_timestamp(),deleted_by=actor,deletion_reason=f->>'reason',version=version+1 where id=c.id returning * into c;
 -- NOT_SENT is known not to have called a provider. SENDING retains its lease and original execution facts.
 update public.footprint_jobs set status='FAILED',error_code='ACCESS_REVOKED',finished_at=clock_timestamp(),lock_token=null,locked_until=null
  where consultation_id=c.id and status in ('QUEUED','RUNNING') and dispatch_state='NOT_SENT';
 update public.ai_jobs set status='FAILED',error_code='ACCESS_REVOKED',finished_at=clock_timestamp(),lock_token=null,locked_until=null
  where consultation_id=c.id and status in ('QUEUED','RUNNING') and dispatch_state='NOT_SENT';
 insert into public.audit_logs(organization_id,actor_user_id,action,entity_type,entity_id,metadata,request_id)
 values(org,actor,'CONSULTATION_DELETED','CONSULTATION',c.id,jsonb_build_object('version',c.version::text,'reasonRecorded',true),left(request_id,100));
 result:=jsonb_build_object('record',public.admin_record_json(c),'replayed',false);
 insert into public.consultation_delete_requests(organization_id,idempotency_key,consultation_id,actor_id,request_hash,response) values(org,key,c.id,actor,request_hash,result);
 return result;
end $$;

-- source: 20261016120000_t16_admin_records.sql statement 27
revoke all on function public.admin_records(uuid,uuid,text,jsonb,uuid,text) from public, outfoot_worker;

-- source: 20261016120000_t16_admin_records.sql statement 28
grant execute on function public.admin_records(uuid,uuid,text,jsonb,uuid,text) to outfoot_api;

-- source: 20261016121000_t16_job_audit_targets.sql statement 1
-- Terminal job audit targets are jobs, unlike request audits whose target remains the consultation.
alter table public.audit_logs drop constraint audit_logs_entity_type_check;

-- source: 20261016121000_t16_job_audit_targets.sql statement 2
alter table public.audit_logs add constraint audit_logs_entity_type_check check(entity_type in (
 'APP_USER','PATIENT','CONSULTATION','QUESTIONNAIRE_LINK','QUESTIONNAIRE_SUBMISSION','MEDIA_ASSET','AI_JOB','FOOTPRINT_JOB'));

-- source: 20261016121000_t16_job_audit_targets.sql statement 3
alter table public.audit_logs add constraint audit_logs_internal_target check(
 (action<>'AI_JOB_FINISHED' or entity_type='AI_JOB') and (action<>'FOOTPRINT_JOB_FINISHED' or entity_type='FOOTPRINT_JOB'));

-- source: 20261016122000_t16_history_reference.sql statement 1
-- Resolve an audit reference to the exact preserved revision, with the same current administrator boundary.
create or replace function public.admin_records(actor uuid,org uuid,operation text,f jsonb,target uuid default null,request_id text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u public.app_users; c public.consultations; prior public.consultation_delete_requests; result jsonb; rows_json jsonb; next_cursor jsonb;
 count_limit integer; request_hash text; key uuid;
begin
 -- Staff lock coordinates role/deactivation; shared identity locks follow T15 order.
 select * into u from public.app_users where id=actor and organization_id=org for share;
 if not found or u.status<>'ACTIVE' then raise exception 'ACCOUNT_DISABLED' using errcode='PT403'; end if;
 if u.role<>'ADMIN' then raise exception 'FORBIDDEN' using errcode='PT403'; end if;
 perform 1 from public.organizations where id=org and status='ACTIVE' for share;
 if not found then raise exception 'ACCOUNT_DISABLED' using errcode='PT403'; end if;
 count_limit:=coalesce((f->>'limit')::integer,20);
 if count_limit<1 or count_limit>50 or jsonb_typeof(f)<>'object' then raise exception 'VALIDATION_ERROR' using errcode='PT400'; end if;
 if operation='records' then
  with candidates as (
   select x.id,x.created_at as at,public.admin_record_json(x) as item from public.consultations x join public.patients p on p.id=x.patient_id
   where x.organization_id=org and (coalesce(f->>'query','')='' or strpos(lower(p.name),lower(f->>'query'))>0)
    and (f->>'practitionerId' is null or x.practitioner_id=(f->>'practitionerId')::uuid)
    and (f->>'status' is null or x.status=f->>'status')
    and (coalesce(f->>'deletion','ALL')='ALL' or (f->>'deletion'='DELETED')=(x.deleted_at is not null))
    and not exists(select 1 from jsonb_array_elements_text(coalesce(f->'concernTypes','[]'::jsonb)) t where not exists(select 1 from public.consultation_concern_types ct where ct.consultation_id=x.id and ct.concern_type=t.value))
    and (f->>'from' is null or x.created_at>=((f->>'from')::date::timestamp at time zone 'Asia/Seoul'))
    and (f->>'to' is null or x.created_at<(((f->>'to')::date+1)::timestamp at time zone 'Asia/Seoul'))
    and (f->'cursor'->>'id' is null or (x.created_at,x.id)<((f->'cursor'->>'at')::timestamptz,(f->'cursor'->>'id')::uuid))
   order by x.created_at desc,x.id desc limit count_limit+1
  ) select coalesce(jsonb_agg(item order by at desc,id desc),'[]'::jsonb) into rows_json from candidates;
  if jsonb_array_length(rows_json)>count_limit then rows_json:=rows_json-count_limit; next_cursor:=jsonb_build_object('at',rows_json->-1->>'createdAt','id',rows_json->-1->>'id'); end if;
  return jsonb_build_object('records',rows_json,'nextCursor',next_cursor);

 elsif operation in ('audit','logins') then
  raise exception 'AUTH_NOT_CONNECTED' using errcode='0A000';
 elsif operation not in ('history','delete') then raise exception 'VALIDATION_ERROR' using errcode='PT400'; end if;
 if operation='delete' then
  if f->>'reason' is null or length(f->>'reason') not between 1 and 500 or not (f->>'reason' ~ '[^[:space:]  -​    　﻿]') or coalesce((f->>'version')::integer,0)<1 then
   raise exception 'VALIDATION_ERROR' using errcode='PT400'; end if;
  key:=(f->>'idempotencyKey')::uuid;
  if key is null then raise exception 'VALIDATION_ERROR' using errcode='PT400'; end if;
  -- Same organization/key cannot race across different consultations.
  perform pg_advisory_xact_lock(hashtextextended(org::text||key::text,16));
  request_hash:=encode(sha256(convert_to(jsonb_build_object('target',target,'body',f)::text,'UTF8')),'hex');
  select * into prior from public.consultation_delete_requests r where r.organization_id=org and r.idempotency_key=key;
  if found then
   if prior.actor_id<>actor or prior.consultation_id<>target or prior.request_hash<>request_hash then raise exception 'REQUEST_KEY_REUSED' using errcode='PT409'; end if;
   return prior.response||jsonb_build_object('replayed',true);
  end if;
 end if;
 perform 1 from public.patients p join public.consultations x on x.patient_id=p.id where x.id=target and x.organization_id=org for share of p;
 select * into c from public.consultations where id=target and organization_id=org for update;
 if not found then raise exception 'NOT_FOUND' using errcode='PT404'; end if;
 if operation='history' then
  select coalesce(jsonb_agg(q.item order by q.at desc,q.id desc),'[]'::jsonb) into rows_json from (
   select * from public.admin_history_items(org,target) h where (f->>'itemId' is null or h.id=(f->>'itemId')::uuid)
    and (f->>'visitVersion' is null or (h.item->>'kind'='VISIT' and h.item->'record'->>'version'=f->>'visitVersion'))
    and (f->'cursor'->>'id' is null or (h.at,h.id)<((f->'cursor'->>'at')::timestamptz,(f->'cursor'->>'id')::uuid))
   order by h.at desc,h.id desc limit count_limit+1) q;
  if jsonb_array_length(rows_json)>count_limit then rows_json:=rows_json-count_limit; next_cursor:=jsonb_build_object('at',rows_json->-1->>'at','id',rows_json->-1->>'id'); end if;
  return jsonb_build_object('record',public.admin_record_json(c),'items',rows_json,'nextCursor',next_cursor);
 end if;
 if c.deleted_at is not null then raise exception 'INVALID_STATE' using errcode='PT409'; end if;
 if c.version<>(f->>'version')::integer then raise exception 'VERSION_CONFLICT' using errcode='PT409'; end if;
 update public.consultations set deleted_at=clock_timestamp(),deleted_by=actor,deletion_reason=f->>'reason',version=version+1 where id=c.id returning * into c;
 -- NOT_SENT is known not to have called a provider. SENDING retains its lease and original execution facts.
 update public.footprint_jobs set status='FAILED',error_code='ACCESS_REVOKED',finished_at=clock_timestamp(),lock_token=null,locked_until=null
  where consultation_id=c.id and status in ('QUEUED','RUNNING') and dispatch_state='NOT_SENT';
 update public.ai_jobs set status='FAILED',error_code='ACCESS_REVOKED',finished_at=clock_timestamp(),lock_token=null,locked_until=null
  where consultation_id=c.id and status in ('QUEUED','RUNNING') and dispatch_state='NOT_SENT';
 insert into public.audit_logs(organization_id,actor_user_id,action,entity_type,entity_id,metadata,request_id)
 values(org,actor,'CONSULTATION_DELETED','CONSULTATION',c.id,jsonb_build_object('version',c.version::text,'reasonRecorded',true),left(request_id,100));
 result:=jsonb_build_object('record',public.admin_record_json(c),'replayed',false);
 insert into public.consultation_delete_requests(organization_id,idempotency_key,consultation_id,actor_id,request_hash,response) values(org,key,c.id,actor,request_hash,result);
 return result;
end $$;

-- source: 20261016123000_t16_finalized_deletion.sql statement 1
-- A logical deletion preserves final report/status/input content; optimistic version still advances.
create or replace function public.consultations_check_transition() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if old.deleted_at is null and new.deleted_at is not null and new.deleted_by is not null and new.deletion_reason is not null
  and new.version=old.version+1
  and (to_jsonb(new)-array['deleted_at','deleted_by','deletion_reason','version','updated_at','analysis_input_version'])=(to_jsonb(old)-array['deleted_at','deleted_by','deletion_reason','version','updated_at','analysis_input_version']) then
  return new; -- Deletion changes workflow metadata only; it never authors a new report.
 end if;
 if new.status='FINALIZED' and (new.status is distinct from old.status or new.final_decision is distinct from old.final_decision or new.version is distinct from old.version) then
  if old.status not in ('IN_VISIT','ANALYSIS_REVIEW','FINALIZED') or not exists(select 1 from public.final_report_revisions r
   where r.consultation_id=new.id and r.consultation_version_after=new.version and r.report->'content'->>'decision'=new.final_decision) then
   raise exception 'consultation finalization requires revision' using errcode='23514'; end if;
 elsif new.status is distinct from old.status then
  if old.status='INTAKE' and new.status='QUESTIONNAIRE' then null;
  elsif old.status='QUESTIONNAIRE' and new.status='IN_VISIT' and old.deleted_at is null and new.deleted_at is null
   and exists(select 1 from public.questionnaire_submissions s where s.consultation_id=old.id)
   and exists(select 1 from public.visit_records v where v.consultation_id=old.id) then null;
  else raise exception 'consultation status transition is not allowed' using errcode='23514'; end if;
 elsif new.final_decision is distinct from old.final_decision then
  raise exception 'consultation final decision is set only by finalization' using errcode='23514';
 end if;
 return new;
end $$;

-- source: 20261016123000_t16_finalized_deletion.sql statement 2
create or replace function public.consultation_analysis_version() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if old.deleted_at is null and new.deleted_at is not null then
  new.analysis_input_version:=old.analysis_input_version;
 elsif new.version is distinct from old.version then
  if new.status='FINALIZED' and exists(select 1 from public.final_report_revisions r where r.consultation_id=new.id and r.consultation_version_after=new.version) then
   new.analysis_input_version:=old.analysis_input_version;
  else new.analysis_input_version:=new.version; end if;
 else new.analysis_input_version:=old.analysis_input_version; end if;
 return new;
end $$;

-- source: 20261016124000_t16_media_audit_reference.sql statement 1
-- Resolve media quality/slot audits to their preserved side and version, never the latest revision.
create or replace function public.admin_records(actor uuid,org uuid,operation text,f jsonb,target uuid default null,request_id text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u public.app_users; c public.consultations; prior public.consultation_delete_requests; result jsonb; rows_json jsonb; next_cursor jsonb;
 count_limit integer; request_hash text; key uuid;
begin
 -- Staff lock coordinates role/deactivation; shared identity locks follow T15 order.
 select * into u from public.app_users where id=actor and organization_id=org for share;
 if not found or u.status<>'ACTIVE' then raise exception 'ACCOUNT_DISABLED' using errcode='PT403'; end if;
 if u.role<>'ADMIN' then raise exception 'FORBIDDEN' using errcode='PT403'; end if;
 perform 1 from public.organizations where id=org and status='ACTIVE' for share;
 if not found then raise exception 'ACCOUNT_DISABLED' using errcode='PT403'; end if;
 count_limit:=coalesce((f->>'limit')::integer,20);
 if count_limit<1 or count_limit>50 or jsonb_typeof(f)<>'object' then raise exception 'VALIDATION_ERROR' using errcode='PT400'; end if;
 if operation='records' then
  with candidates as (
   select x.id,x.created_at as at,public.admin_record_json(x) as item from public.consultations x join public.patients p on p.id=x.patient_id
   where x.organization_id=org and (coalesce(f->>'query','')='' or strpos(lower(p.name),lower(f->>'query'))>0)
    and (f->>'practitionerId' is null or x.practitioner_id=(f->>'practitionerId')::uuid)
    and (f->>'status' is null or x.status=f->>'status')
    and (coalesce(f->>'deletion','ALL')='ALL' or (f->>'deletion'='DELETED')=(x.deleted_at is not null))
    and not exists(select 1 from jsonb_array_elements_text(coalesce(f->'concernTypes','[]'::jsonb)) t where not exists(select 1 from public.consultation_concern_types ct where ct.consultation_id=x.id and ct.concern_type=t.value))
    and (f->>'from' is null or x.created_at>=((f->>'from')::date::timestamp at time zone 'Asia/Seoul'))
    and (f->>'to' is null or x.created_at<(((f->>'to')::date+1)::timestamp at time zone 'Asia/Seoul'))
    and (f->'cursor'->>'id' is null or (x.created_at,x.id)<((f->'cursor'->>'at')::timestamptz,(f->'cursor'->>'id')::uuid))
   order by x.created_at desc,x.id desc limit count_limit+1
  ) select coalesce(jsonb_agg(item order by at desc,id desc),'[]'::jsonb) into rows_json from candidates;
  if jsonb_array_length(rows_json)>count_limit then rows_json:=rows_json-count_limit; next_cursor:=jsonb_build_object('at',rows_json->-1->>'createdAt','id',rows_json->-1->>'id'); end if;
  return jsonb_build_object('records',rows_json,'nextCursor',next_cursor);

 elsif operation in ('audit','logins') then
  raise exception 'AUTH_NOT_CONNECTED' using errcode='0A000';
 elsif operation not in ('history','delete') then raise exception 'VALIDATION_ERROR' using errcode='PT400'; end if;
 if operation='delete' then
  if f->>'reason' is null or length(f->>'reason') not between 1 and 500 or not (f->>'reason' ~ '[^[:space:]  -​    　﻿]') or coalesce((f->>'version')::integer,0)<1 then
   raise exception 'VALIDATION_ERROR' using errcode='PT400'; end if;
  key:=(f->>'idempotencyKey')::uuid;
  if key is null then raise exception 'VALIDATION_ERROR' using errcode='PT400'; end if;
  -- Same organization/key cannot race across different consultations.
  perform pg_advisory_xact_lock(hashtextextended(org::text||key::text,16));
  request_hash:=encode(sha256(convert_to(jsonb_build_object('target',target,'body',f)::text,'UTF8')),'hex');
  select * into prior from public.consultation_delete_requests r where r.organization_id=org and r.idempotency_key=key;
  if found then
   if prior.actor_id<>actor or prior.consultation_id<>target or prior.request_hash<>request_hash then raise exception 'REQUEST_KEY_REUSED' using errcode='PT409'; end if;
   return prior.response||jsonb_build_object('replayed',true);
  end if;
 end if;
 perform 1 from public.patients p join public.consultations x on x.patient_id=p.id where x.id=target and x.organization_id=org for share of p;
 select * into c from public.consultations where id=target and organization_id=org for update;
 if not found then raise exception 'NOT_FOUND' using errcode='PT404'; end if;
 if operation='history' then
  select coalesce(jsonb_agg(q.item order by q.at desc,q.id desc),'[]'::jsonb) into rows_json from (
   select * from public.admin_history_items(org,target) h where (f->>'itemId' is null or h.id=(f->>'itemId')::uuid)
    and (f->>'visitVersion' is null or (h.item->>'kind'='VISIT' and h.item->'record'->>'version'=f->>'visitVersion'))
    and (f->>'assessmentMediaId' is null or (h.item->>'kind'='ASSESSMENT' and h.item->>'mediaId'=f->>'assessmentMediaId' and h.item->>'version'=f->>'assessmentVersion'))
    and (f->>'slotLaterality' is null or (h.item->>'kind'='SLOT' and h.item->>'laterality'=f->>'slotLaterality' and h.item->>'version'=f->>'slotVersion'))
    and (f->'cursor'->>'id' is null or (h.at,h.id)<((f->'cursor'->>'at')::timestamptz,(f->'cursor'->>'id')::uuid))
   order by h.at desc,h.id desc limit count_limit+1) q;
  if jsonb_array_length(rows_json)>count_limit then rows_json:=rows_json-count_limit; next_cursor:=jsonb_build_object('at',rows_json->-1->>'at','id',rows_json->-1->>'id'); end if;
  return jsonb_build_object('record',public.admin_record_json(c),'items',rows_json,'nextCursor',next_cursor);
 end if;
 if c.deleted_at is not null then raise exception 'INVALID_STATE' using errcode='PT409'; end if;
 if c.version<>(f->>'version')::integer then raise exception 'VERSION_CONFLICT' using errcode='PT409'; end if;
 update public.consultations set deleted_at=clock_timestamp(),deleted_by=actor,deletion_reason=f->>'reason',version=version+1 where id=c.id returning * into c;
 -- NOT_SENT is known not to have called a provider. SENDING retains its lease and original execution facts.
 update public.footprint_jobs set status='FAILED',error_code='ACCESS_REVOKED',finished_at=clock_timestamp(),lock_token=null,locked_until=null
  where consultation_id=c.id and status in ('QUEUED','RUNNING') and dispatch_state='NOT_SENT';
 update public.ai_jobs set status='FAILED',error_code='ACCESS_REVOKED',finished_at=clock_timestamp(),lock_token=null,locked_until=null
  where consultation_id=c.id and status in ('QUEUED','RUNNING') and dispatch_state='NOT_SENT';
 insert into public.audit_logs(organization_id,actor_user_id,action,entity_type,entity_id,metadata,request_id)
 values(org,actor,'CONSULTATION_DELETED','CONSULTATION',c.id,jsonb_build_object('version',c.version::text,'reasonRecorded',true),left(request_id,100));
 result:=jsonb_build_object('record',public.admin_record_json(c),'replayed',false);
 insert into public.consultation_delete_requests(organization_id,idempotency_key,consultation_id,actor_id,request_hash,response) values(org,key,c.id,actor,request_hash,result);
 return result;
end $$;

-- source: 20261016130000_t16_auth_password_failures.sql statement 2
create table public.auth_password_failures (
 id uuid primary key,
 occurred_at timestamptz not null,
 collected_at timestamptz not null default clock_timestamp(),
 auth_user_id uuid not null,
 organization_id uuid references public.organizations(id),
 target_user_id uuid references public.app_users(id),
 constraint auth_failure_target_pair check ((organization_id is null) = (target_user_id is null))
);

-- source: 20261016130000_t16_auth_password_failures.sql statement 3
create index auth_password_failures_org_time_id on public.auth_password_failures(organization_id,occurred_at desc,id desc);

-- source: 20261016130000_t16_auth_password_failures.sql statement 4
alter table public.auth_password_failures enable row level security;

-- source: 20261016130000_t16_auth_password_failures.sql statement 5
revoke all on public.auth_password_failures from public, outfoot_api, outfoot_worker;

-- source: 20261016130000_t16_auth_password_failures.sql statement 12
create trigger auth_password_failures_immutable before update on public.auth_password_failures for each row execute function public.media_records_immutable();
