-- T06 검토 보완(2026-10-06): 접수 요청 키 재전송의 동일성을 바뀔 수 있는 현재 담당자가 아니라 최초 접수 요청의 불변 정보로 판정합니다(P37).
-- 응답을 받지 못한 뒤 관리자가 담당자를 바꾸면, 같은 요청을 다시 보내도 현재 담당자와 달라 "다른 요청"으로 거부되던 문제를 고칩니다.
-- 이미 적용한 20261006120000_t06_consultations는 고치지 않고 이 후속 마이그레이션으로 더합니다. 기존 행을 보존하고 표준 PostgreSQL만 씁니다.

-- 1) 최초 담당자: 요청 키로 접수한 상담이 접수될 때의 담당자입니다. 이후 담당자 변경과 관계없이 바뀌지 않습니다.
--    요청 키 없이 만든 상담(seed·T06 전 상담)은 재전송 판정이 없으므로 null로 둡니다.
alter table public.consultations add column initial_practitioner_id uuid;

-- 2) 기존 요청 키 행 채우기: 같은 트랜잭션에서 남긴 접수 감사 기록의 담당자 → (없으면) 첫 담당자 변경 기록의 이전 담당자 → (변경 기록도 없으면)
--    현재 담당자 순으로 정합니다. 감사 기록의 값은 UUID 형식이고 같은 기관 직원일 때만 씁니다(아래 외래 키와 같은 조건).
--    값 채우기는 내용 변경이 아니므로 수정 시각(updated_at)·버전을 바꾸지 않습니다(수정 시각 트리거를 이 문장 동안만 끕니다).
alter table public.consultations disable trigger consultations_set_updated_at;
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
alter table public.consultations enable trigger consultations_set_updated_at;

-- 3) 제약: 최초 담당자는 같은 기관 직원이며, 요청 키로 접수한 상담에는 반드시 있습니다.
alter table public.consultations
  add constraint consultations_initial_practitioner_fkey
    foreign key (organization_id, initial_practitioner_id) references public.app_users (organization_id, id),
  add constraint consultations_request_key_initial_practitioner check (create_request_key is null or initial_practitioner_id is not null);

-- 4) 서버 역할(outfoot_api) 권한: 접수 때 쓰기와 재전송 판정용 조회만 엽니다. 수정 권한은 주지 않아 서버 역할은 최초 담당자를 바꿀 수 없습니다.
--    Data API 역할(anon·authenticated·service_role)에는 여전히 권한·정책이 없습니다(T02 회수 유지).
grant select (initial_practitioner_id) on table public.consultations to outfoot_api;
grant insert (initial_practitioner_id) on table public.consultations to outfoot_api;
-- 접수 정책: 기존 조건(접수 단계·결론 없음·삭제 아님)에 "최초 담당자는 접수 때 담당자와 같음"을 더합니다.
drop policy consultations_insert_for_api on public.consultations;
create policy consultations_insert_for_api on public.consultations for insert to outfoot_api
  with check (
    status = 'INTAKE' and final_decision is null and deleted_at is null
    and (initial_practitioner_id is null or initial_practitioner_id = practitioner_id)
  );
