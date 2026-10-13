-- T08 검토 보완: 방문 payload 키의 전역 금지가 기존 PATIENT_UPDATED의 fields(변경 항목 이름)까지 거부했습니다.
-- 공통 금지 키는 T07과 동일하게 유지하고 VISIT_SAVED에만 revision/completionState/fieldIds 허용 목록을 적용합니다.
-- T08 초기 마이그레이션을 이미 적용한 로컬 DB에 같은 제약을 반영합니다. 빈 DB의 순차 적용에도 안전합니다.
alter table public.audit_logs drop constraint audit_logs_metadata_check;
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
