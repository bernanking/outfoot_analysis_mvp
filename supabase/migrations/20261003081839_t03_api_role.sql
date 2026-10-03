-- T03 1단계: 서버(Edge Function api)의 업무 DB 접근 역할과 직원 인증 조회 권한.
-- 앞선 T02 마이그레이션은 로컬 DB에 적용되어 있으므로 고치지 않고 이 후속 마이그레이션으로 더합니다. 표준 PostgreSQL만 사용합니다.
--
-- 결정(docs/09_DATA_MODEL.md "서버 DB 접근 방식"): 함수는 Data API가 아니라 PostgreSQL에 직접 연결하고,
-- 업무 쿼리는 모두 트랜잭션 안에서 `SET LOCAL ROLE outfoot_api`로 바꾼 뒤 실행합니다.
-- - outfoot_api는 로그인할 수 없는 역할입니다. 연결 계정(postgres)만 이 역할로 바꿀 수 있습니다.
-- - Data API 역할(anon·authenticated·service_role)과 PostgREST 연결 역할(authenticator)은 구성원이 아니어서 이 권한을 쓸 수 없습니다.
-- - T02의 Data API 역할 권한 회수와 RLS 기본 차단은 그대로입니다.
-- - 이번에 여는 권한은 직원 인증(/me)에 필요한 두 테이블의 일부 열 조회뿐입니다. 이후 작업은 필요한 권한을 각자의 마이그레이션에서 엽니다.

-- 역할은 데이터베이스가 아니라 클러스터 단위 객체라 이미 있을 수 있습니다(같은 클러스터에서 마이그레이션을 다시 적용하는 경우).
-- 새 역할의 기본 속성은 superuser·createdb·createrole·replication·bypassrls 모두 없음입니다. 실제 속성은 pgTAP(t03)으로 확인합니다.
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'outfoot_api') then
    create role outfoot_api nologin noinherit;
  end if;
end;
$$;

-- 연결 계정이 트랜잭션 안에서 이 역할로 바꿀 수 있게 합니다(SET 권한). 연결 계정이 이 역할의 권한을 자동 상속하는지와 무관하게
-- 함수 코드는 항상 명시적으로 역할을 바꿉니다.
grant outfoot_api to postgres;

grant usage on schema public to outfoot_api;

-- 직원 인증: auth_user_id로 업무 사용자를 찾고 활성 상태·역할·기관을 확인합니다(요청마다 현재 값).
grant select (id, organization_id, auth_user_id, login_id, display_name, role, status, password_change_required)
  on table public.app_users to outfoot_api;
grant select (id, name, status) on table public.organizations to outfoot_api;

-- RLS가 켜진 테이블은 정책이 없으면 소유자 외 역할에 행을 돌려주지 않습니다. 서버 역할에만 조회 정책을 둡니다.
-- 기관·역할·담당자 판단은 함수 코드(packages/api-core)가 하며, 이 정책은 "어떤 DB 역할이 읽을 수 있는가"만 정합니다.
-- Data API 역할에는 정책을 두지 않으므로 GRANT가 실수로 열리더라도 행이 보이지 않습니다.
create policy app_users_select_for_api on public.app_users for select to outfoot_api using (true);
create policy organizations_select_for_api on public.organizations for select to outfoot_api using (true);

-- 로그인 아이디 형식(P20 구현 제안, O13 결정 전 · 고객 확정 아님). packages/contracts의 loginIdSchema와 같은 규칙입니다.
-- 아이디가 그대로 내부 인증 이메일의 로컬 파트가 되므로 3~32자, 영문 소문자·숫자로 시작·끝, 사이에 . _ - 하나씩만 허용합니다.
-- 기존 행(합성 seed)은 이 규칙을 만족합니다. O13에서 정책이 바뀌면 후속 마이그레이션으로 바꿉니다.
alter table public.app_users add constraint app_users_login_id_format
  check (char_length(login_id) between 3 and 32 and login_id ~ '^[a-z0-9]+([._-][a-z0-9]+)*$');
