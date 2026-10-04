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
alter table public.app_users add constraint app_users_status_check check (status in ('PENDING', 'ACTIVE', 'INACTIVE'));
alter table public.app_users add constraint app_users_pending_has_auth_user check (status <> 'PENDING' or auth_user_id is not null);

-- 2) 인증 서버 차단 동기화 필요 표시. 상태를 바꾼 트랜잭션에서 true로 두고, 인증 서버 차단·해제를 실제로 맞춘 뒤 false로 바꿉니다.
--    실패하면 true로 남아 관리자 화면이 숨기지 않고 보여 주며, 같은 상태 변경을 다시 요청해 맞출 수 있습니다. 기존 행은 false(seed는 ban 없음).
alter table public.app_users add column auth_sync_required boolean not null default false;
-- 이 마이그레이션 전에 비활성화된 계정(인증 사용자 연결됨)은 인증 서버 차단을 한 적이 없으므로 동기화 필요로 표시합니다(숨기지 않음).
-- 업무 API는 이미 업무 DB 상태로 거부하며, 관리자 화면에서 같은 상태로 다시 요청하면 ban을 맞춥니다. 행 자체는 바꾸지 않습니다(버전 유지).
update public.app_users set auth_sync_required = true where status = 'INACTIVE' and auth_user_id is not null;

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
revoke execute on function public.app_users_check_status_transition() from public, anon, authenticated, service_role;
create trigger app_users_status_transition before update of status on public.app_users
  for each row execute function public.app_users_check_status_transition();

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
create index audit_logs_org_occurred_idx on public.audit_logs (organization_id, occurred_at desc);
create index audit_logs_entity_idx on public.audit_logs (entity_type, entity_id);

-- RLS 기본 차단과 Data API 역할 권한 회수(T02와 같은 원칙). 새 테이블은 Supabase 기본 권한으로 Data API 역할에 열릴 수 있어 직접 회수합니다.
alter table public.audit_logs enable row level security;
revoke all on table public.audit_logs from anon, authenticated, service_role;

-- 5) 서버 역할(outfoot_api) 권한: 계정관리에 필요한 열·행만 엽니다. 기관·역할·자기 자신·마지막 관리자 판단은 함수 코드가 하고,
--    아래 정책은 "서버 역할이 어떤 행을 추가·수정·삭제할 수 있는가"만 정합니다. Data API 역할에는 여전히 정책·권한이 없습니다.
-- 목록·낙관적 잠금·동기화 표시에 필요한 열 조회(T03 1단계의 8개 열에 더함)
grant select (version, created_at, auth_sync_required) on table public.app_users to outfoot_api;
-- 생성 예약: PENDING 행만 추가(정책). 기관 ID는 함수가 요청자의 업무 DB 기관으로 채웁니다(요청 본문 값 아님).
grant insert (organization_id, auth_user_id, login_id, display_name, role, status, password_change_required) on table public.app_users to outfoot_api;
create policy app_users_insert_pending_for_api on public.app_users for insert to outfoot_api with check (status = 'PENDING');
-- 상태·역할·비밀번호 변경 필요·버전·동기화 표시만 수정(기관·로그인 아이디·인증 사용자 ID는 바꿀 수 없음). 상태 전이는 위 트리거가 제한합니다.
-- 행 잠금(select ... for update)도 이 수정 권한으로 합니다.
grant update (role, status, password_change_required, version, auth_sync_required) on table public.app_users to outfoot_api;
create policy app_users_update_for_api on public.app_users for update to outfoot_api using (true) with check (true);
-- 생성 취소: 아직 ACTIVE가 된 적 없는 PENDING 예약 행만 삭제(정책). 사용한 계정은 삭제하지 않고 사용 중지합니다(논리삭제 원칙).
grant delete on table public.app_users to outfoot_api;
create policy app_users_delete_pending_for_api on public.app_users for delete to outfoot_api using (status = 'PENDING');
-- 감사 기록 추가만(조회·수정·삭제 없음)
grant insert (organization_id, actor_user_id, action, entity_type, entity_id, metadata, request_id) on table public.audit_logs to outfoot_api;
create policy audit_logs_insert_for_api on public.audit_logs for insert to outfoot_api with check (true);
