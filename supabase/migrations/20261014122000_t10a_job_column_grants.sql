-- 기존 최소 열 권한 원칙을 유지하고 API 역할에서 임대 토큰/만료 정보 조회를 제거합니다.
revoke select on public.footprint_jobs, public.footprint_job_events, public.footprint_synthetic_approvals from outfoot_api;
grant select(id,organization_id,consultation_id,requested_by,idempotency_key,request_payload,input_version,input_snapshot,input_hash,provenance,
  status,attempt,max_attempts,run_after,dispatch_state,retry_of,retry_acknowledged_at,error_code,result,created_at,finished_at)
  on public.footprint_jobs to outfoot_api;
grant select(sequence,organization_id,consultation_id,job_id,attempt,event,status,error_code,occurred_at) on public.footprint_job_events to outfoot_api;
grant select(organization_id,consultation_id,version,scenario) on public.footprint_synthetic_approvals to outfoot_api;
