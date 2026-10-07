-- T06: 상담 접수·담당자·회차·상태(접수 → 사전질문)와 질문지 링크 발급·재발급·폐기에 필요한 열·테이블·제약·감사 대상·서버 역할 권한.
-- 앞선 마이그레이션은 로컬 DB에 적용되어 있으므로 고치지 않고 이 후속 마이그레이션으로 더합니다. 기존 행을 보존하고 표준 PostgreSQL만 씁니다.
-- 근거: docs/03(권한표·상담 흐름), docs/09(Consultation·QuestionnaireLink), docs/13(공개 질문지 링크), 구현 제안 P37~P39(docs/02).

-- 1) 상담: 접수 요청 키(같은 요청 재전송 시 새 회차를 만들지 않음, P37). 기존 행은 null로 둡니다(키 없이 만든 seed·T06 전 상담).
alter table public.consultations add column create_request_key uuid;
create unique index consultations_org_request_key_key on public.consultations (organization_id, create_request_key) where create_request_key is not null;
-- 회차 부여(삭제된 회차 포함 최대 회차 + 1)와 목록(최근 접수순 커서)용 인덱스
create index consultations_patient_sequence_idx on public.consultations (patient_id, sequence desc);
create index consultations_org_created_idx on public.consultations (organization_id, created_at desc, id desc) where deleted_at is null;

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
revoke execute on function public.consultations_check_transition() from public, anon, authenticated, service_role;
create trigger consultations_status_transition before update of status, final_decision on public.consultations
  for each row execute function public.consultations_check_transition();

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
create unique index questionnaire_links_one_open_key on public.questionnaire_links (consultation_id) where revoked_at is null and submitted_at is null;
create index questionnaire_links_consultation_idx on public.questionnaire_links (consultation_id, created_at desc);
create trigger questionnaire_links_set_updated_at before update on public.questionnaire_links
  for each row execute function public.set_updated_at();

-- RLS 기본 차단과 Data API 역할 권한 회수(T02와 같은 원칙). 새 테이블은 Supabase 기본 권한으로 Data API 역할에 열릴 수 있어 직접 회수합니다.
alter table public.questionnaire_links enable row level security;
revoke all on table public.questionnaire_links from anon, authenticated, service_role;

-- 4) 감사 대상 확장: 상담 접수·담당자 변경, 링크 발급·폐기(docs/13 감사 대상). metadata에는 ID·회차·단계·사유만 넣습니다.
--    토큰 원문·해시·링크 주소도 DB에서 막습니다(기존 비밀값·개인정보 키 목록에 더함).
alter table public.audit_logs drop constraint audit_logs_action_check;
alter table public.audit_logs add constraint audit_logs_action_check check (action in (
  'USER_CREATED', 'USER_DEACTIVATED', 'USER_REACTIVATED', 'USER_ROLE_CHANGED', 'USER_PASSWORD_RESET', 'USER_PROVISIONING_CANCELLED',
  'PATIENT_CREATED', 'PATIENT_UPDATED',
  'CONSULTATION_CREATED', 'CONSULTATION_REASSIGNED', 'QUESTIONNAIRE_LINK_ISSUED', 'QUESTIONNAIRE_LINK_REVOKED'
));
alter table public.audit_logs drop constraint audit_logs_entity_type_check;
alter table public.audit_logs add constraint audit_logs_entity_type_check check (entity_type in ('APP_USER', 'PATIENT', 'CONSULTATION', 'QUESTIONNAIRE_LINK'));
alter table public.audit_logs drop constraint audit_logs_metadata_check;
alter table public.audit_logs add constraint audit_logs_metadata_check check (
  jsonb_typeof(metadata) = 'object'
  and not (metadata ?| array[
    'password', 'temporaryPassword', 'token', 'accessToken', 'refreshToken', 'secret', 'apiKey',
    'name', 'patientName', 'phone', 'phoneNumber',
    'tokenHash', 'questionnaireToken', 'link', 'linkUrl', 'url'
  ])
);

-- 5) 서버 역할(outfoot_api) 권한: 상담 접수·조회·담당자 변경·단계(접수 → 사전질문)와 링크 발급·폐기·조회에 필요한 열·행만 엽니다.
--    기관 경계·담당자·역할 판단은 함수 코드가 하고(요청자의 업무 DB 기관만), 아래 정책은 "서버 역할이 어떤 행을 다룰 수 있는가"만 정합니다.
--    Data API 역할(anon·authenticated·service_role)에는 여전히 권한·정책이 없습니다(T02 회수 유지).
-- 상담: 상세·낙관적 잠금·요청 키 확인에 필요한 열 조회를 더합니다(T05의 회차 표시 열에 더함. 삭제 사유·삭제자는 여전히 열지 않음).
grant select (version, updated_at, create_request_key) on table public.consultations to outfoot_api;
-- 접수: ID(서버가 정함)·기관·환자·담당자·회차·요청 키만. 단계는 기본값(INTAKE)이며 정책이 접수 단계·결론 없음·삭제 아님만 허용합니다.
grant insert (id, organization_id, patient_id, practitioner_id, sequence, create_request_key) on table public.consultations to outfoot_api;
create policy consultations_insert_for_api on public.consultations for insert to outfoot_api
  with check (status = 'INTAKE' and final_decision is null and deleted_at is null);
-- 수정: 담당자·단계·버전만(기관·환자·회차·결론·삭제 상태 제외). 논리삭제된 상담은 수정하지 않습니다. 단계 전이는 위 트리거가 제한합니다.
-- 행 잠금(select ... for update)도 이 수정 권한으로 합니다.
grant update (practitioner_id, status, version) on table public.consultations to outfoot_api;
create policy consultations_update_for_api on public.consultations for update to outfoot_api using (deleted_at is null) with check (deleted_at is null);
-- 질문지 링크: 토큰 해시는 쓰기만 하고 읽지 않습니다(직원 경로는 해시가 필요 없음. 공개 질문지 경로의 해시 조회 권한은 T07에서 엽니다).
grant select (id, organization_id, consultation_id, issued_by, expires_at, revoked_at, revoked_by, revoke_reason, submitted_at, created_at, updated_at)
  on table public.questionnaire_links to outfoot_api;
grant insert (id, organization_id, consultation_id, token_hash, issued_by, expires_at) on table public.questionnaire_links to outfoot_api;
-- 폐기만 수정(폐기 시각·폐기자·사유). 열린 링크만 폐기할 수 있고 폐기를 되돌릴 수 없습니다(정책). 제출 기록은 T07.
grant update (revoked_at, revoked_by, revoke_reason) on table public.questionnaire_links to outfoot_api;
create policy questionnaire_links_select_for_api on public.questionnaire_links for select to outfoot_api using (true);
create policy questionnaire_links_insert_for_api on public.questionnaire_links for insert to outfoot_api
  with check (revoked_at is null and submitted_at is null);
create policy questionnaire_links_update_for_api on public.questionnaire_links for update to outfoot_api
  using (revoked_at is null and submitted_at is null) with check (revoked_at is not null);
