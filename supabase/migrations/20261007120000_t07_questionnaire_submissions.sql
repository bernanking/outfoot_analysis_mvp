-- T07: 공개 질문지 제출. 환자 원답 스냅샷(불변)·질문지 버전, 링크 제출 상태, 환자가 고른 상담 유형, 환자 제출 감사 기록, 서버 역할 권한.
-- 앞선 마이그레이션은 로컬 DB에 적용되어 있으므로 고치지 않고 이 후속 마이그레이션으로 더합니다. 기존 행을 보존하고 표준 PostgreSQL만 씁니다.
-- 근거: docs/05(질문지·분기), docs/09(QuestionnaireSubmission), docs/13(공개 질문지 링크·감사 대상), 구현 제안 P40~P42(docs/02).

-- 1) 질문지 제출: 상담마다 한 번(P42), 링크마다 한 번. 원답은 정의 버전과 함께 answers(jsonb 객체)에 서버가 검증·정리한 형태로 저장하고 바꾸지 않습니다.
--    방문 시 확인·정정은 이 행을 고치지 않고 별도 확인 기록으로 남깁니다(T08). 동의 버전은 O07 확정 전이라 두지 않습니다.
alter table public.questionnaire_links add constraint questionnaire_links_consultation_link_key unique (consultation_id, id);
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
revoke execute on function public.questionnaire_submissions_immutable() from public, anon, authenticated, service_role;
create trigger questionnaire_submissions_no_update before update on public.questionnaire_submissions
  for each row execute function public.questionnaire_submissions_immutable();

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
revoke execute on function public.questionnaire_submissions_check_link() from public, anon, authenticated, service_role;
create trigger questionnaire_submissions_check_link before insert on public.questionnaire_submissions
  for each row execute function public.questionnaire_submissions_check_link();

alter table public.questionnaire_submissions enable row level security;
revoke all on table public.questionnaire_submissions from anon, authenticated, service_role;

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
revoke execute on function public.questionnaire_links_check_submission() from public, anon, authenticated, service_role;
create trigger questionnaire_links_check_submission before update of submitted_at on public.questionnaire_links
  for each row execute function public.questionnaire_links_check_submission();

-- 3) 환자 제출 감사: 행위자가 직원이 아닌 질문지 링크(환자)일 수 있게 합니다. 기존 행은 모두 직원(STAFF)입니다.
--    링크 행위자는 제출 작업에만 쓰고, 직원 행위자는 이전처럼 같은 기관 직원 ID가 반드시 있습니다.
alter table public.audit_logs add column actor_type text not null default 'STAFF' check (actor_type in ('STAFF', 'QUESTIONNAIRE_LINK'));
alter table public.audit_logs alter column actor_user_id drop not null;
alter table public.audit_logs add constraint audit_logs_actor_present check ((actor_type = 'STAFF') = (actor_user_id is not null));
alter table public.audit_logs add constraint audit_logs_link_actor_action check (actor_type <> 'QUESTIONNAIRE_LINK' or action = 'QUESTIONNAIRE_SUBMITTED');
alter table public.audit_logs drop constraint audit_logs_action_check;
alter table public.audit_logs add constraint audit_logs_action_check check (action in (
  'USER_CREATED', 'USER_DEACTIVATED', 'USER_REACTIVATED', 'USER_ROLE_CHANGED', 'USER_PASSWORD_RESET', 'USER_PROVISIONING_CANCELLED',
  'PATIENT_CREATED', 'PATIENT_UPDATED',
  'CONSULTATION_CREATED', 'CONSULTATION_REASSIGNED', 'QUESTIONNAIRE_LINK_ISSUED', 'QUESTIONNAIRE_LINK_REVOKED',
  'QUESTIONNAIRE_SUBMITTED'
));
alter table public.audit_logs drop constraint audit_logs_entity_type_check;
alter table public.audit_logs add constraint audit_logs_entity_type_check check (entity_type in ('APP_USER', 'PATIENT', 'CONSULTATION', 'QUESTIONNAIRE_LINK', 'QUESTIONNAIRE_SUBMISSION'));
-- metadata 금지 키에 답변 원문 키를 더합니다(제출 감사에는 ID·버전·상담 유형 코드만).
alter table public.audit_logs drop constraint audit_logs_metadata_check;
alter table public.audit_logs add constraint audit_logs_metadata_check check (
  jsonb_typeof(metadata) = 'object'
  and not (metadata ?| array[
    'password', 'temporaryPassword', 'token', 'accessToken', 'refreshToken', 'secret', 'apiKey',
    'name', 'patientName', 'phone', 'phoneNumber',
    'tokenHash', 'questionnaireToken', 'link', 'linkUrl', 'url',
    'answers', 'answer'
  ])
);

-- 4) 서버 역할(outfoot_api) 권한: 공개 질문지 경로가 쓰는 열·행만 엽니다. Data API 역할(anon·authenticated·service_role)에는 여전히 권한·정책이 없습니다.
-- 링크: 토큰 해시로 링크를 찾는 조회(공개 경로의 유일한 입력), 제출 시각 기록. 제출은 열린 링크에만 하고, 폐기와 제출을 함께 기록할 수 없습니다(T06 제약).
grant select (token_hash) on table public.questionnaire_links to outfoot_api;
grant update (submitted_at) on table public.questionnaire_links to outfoot_api;
drop policy questionnaire_links_update_for_api on public.questionnaire_links;
create policy questionnaire_links_update_for_api on public.questionnaire_links for update to outfoot_api
  using (revoked_at is null and submitted_at is null)
  with check ((revoked_at is not null) <> (submitted_at is not null));
-- 제출: 추가만(원답 열은 서버 역할이 다시 읽지 않음 — 직원 화면의 원답 조회는 T08에서 엶). 수정·삭제 권한 없음.
grant insert (id, organization_id, consultation_id, link_id, definition_version, submission_key, answers) on table public.questionnaire_submissions to outfoot_api;
grant select (id, organization_id, consultation_id, link_id, definition_version, submission_key, submitted_at, created_at) on table public.questionnaire_submissions to outfoot_api;
create policy questionnaire_submissions_select_for_api on public.questionnaire_submissions for select to outfoot_api using (true);
create policy questionnaire_submissions_insert_for_api on public.questionnaire_submissions for insert to outfoot_api with check (true);
-- 환자가 고른 상담 유형: 환자 선택(PATIENT_SELECTED)만 추가하고 기록자는 비워 둡니다(시술자 확인은 T08).
grant insert (organization_id, consultation_id, source, concern_type) on table public.consultation_concern_types to outfoot_api;
create policy consultation_concern_types_insert_for_api on public.consultation_concern_types for insert to outfoot_api
  with check (source = 'PATIENT_SELECTED' and recorded_by is null);
-- 감사: 행위자 종류를 함께 넣습니다(기존 직원 경로는 기본값 STAFF).
grant insert (actor_type) on table public.audit_logs to outfoot_api;
