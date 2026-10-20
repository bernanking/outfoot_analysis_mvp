# 원본 마이그레이션 매핑 — M02A

기준 커밋 a94d35d의 원본26개 파일을 이름·순서·바이트 SHA-256으로 고정했습니다. 원본은 수정하지 않았습니다. [기계 검증 원장](legacy-map.json)은 SQL442개 문장 각각의 checksum, 참조 객체, KEEP/REPLACE/DEFER, 이유, 담당 단계, 대상 파일·문장 checksum을 기록합니다. 테이블 안의 FK/CHECK/UNIQUE, 함수 안의 잠금·조건도 문장 전체에 포함합니다.

새 DB에는 [0001 baseline](migrations/0001_business_baseline.sql)만 실행하며 원본26개 파일을 다시 실행하지 않습니다. baseline의 source 표시는 출처이며 실행 이력이 아닙니다. [0002](migrations/0002_owner_and_audit_boundary.sql)는 PUBLIC/default 권한과 감사 UPDATE 불변 방어입니다.

| 원본 파일 | SHA-256 | 유지 / 대체 / 이관 문장 수 |
| --- | --- | --- |
| `20261002091646_t02_core_schema.sql` | `065135517a626443deac6aa18c71946cc4af0ceb5d2c5a49128f22967aea6ced` | 21 / 2 / 0 |
| `20261002093918_t02_review_constraints.sql` | `6a58c38a056444d918878992cf2981e8f6eb89103a49d3f26694c4c70969f374` | 10 / 0 / 0 |
| `20261003081839_t03_api_role.sql` | `128790fc79e778dc0e618000062ac976bd2d00759bc6c549a899efb9512ad812` | 6 / 2 / 0 |
| `20261003131200_t03_admin_accounts.sql` | `88c1f6ce80c2bab64988d9f1a6aba1c9157f2d58b5b11aad0a2b657659572b22` | 20 / 2 / 0 |
| `20261005120000_t05_patients.sql` | `d47b15a0c89947771927439000dfac5a6dccfaa62c88f7ed7560d9e1ec0c0e01` | 22 / 0 / 0 |
| `20261006120000_t06_consultations.sql` | `dec82ccfb1959fbf64f0d3d5062a41e0d1413cf8ddbd8a4edabd5f1116c67f30` | 28 / 2 / 0 |
| `20261006150000_t06_review_request_identity.sql` | `6ab6bbafcaf3272681201eadc0e3cbd10e1dd3450da320c424b9e6862cb0bf75` | 9 / 0 / 0 |
| `20261007120000_t07_questionnaire_submissions.sql` | `22a9fcdd7fba51c26134456ce0bdd1bd61b5c02bd3eb5117c9703b5e1bf00a53` | 30 / 4 / 0 |
| `20261008120000_t08_visit_records.sql` | `10afc3b44d2e103f1d785d73db507fb93b0347356cbced0394d28b9fe464e4d3` | 17 / 4 / 0 |
| `20261008130000_t08_review_audit.sql` | `df7455d33af441eb21408bdf8ac13ec71555351da1de19e9098c7bfca31865da` | 2 / 0 / 0 |
| `20261013120000_t09_media.sql` | `37dc2033b6d7d190e1014abeeb85810727c04502cda7925401d6ead93adf5516` | 39 / 3 / 1 |
| `20261014120000_t10a_footprint_jobs.sql` | `5d3fca7d50989588d8b98c38ccee405e900bbf595a83cc77be2f30d7593b6ad0` | 28 / 4 / 0 |
| `20261014121000_t10a_scheduler.sql` | `a37ab67e1fe32f3d57c9944eb7769efcb95a91555cdd7c5133b57ceec54bca16` | 0 / 1 / 15 |
| `20261014122000_t10a_job_column_grants.sql` | `ef675ad4f1229d05a7e5ad9ad57562b888256e9da0be295b6a83a955d0da62d3` | 3 / 1 / 0 |
| `20261015120000_t13_ai_jobs.sql` | `ac4c503e3e8ccccfb023b84b392f12efd142be1eeed2bad01466a027cee56b70` | 32 / 6 / 0 |
| `20261015121000_t13_ai_scheduler.sql` | `f10924da976a683e69d24b789387bc423a71be3b89d7413d5c52fc3af3ce22bf` | 0 / 1 / 15 |
| `20261015122000_t13_response_fence.sql` | `bc761bf15db8f852b3012ffd6f0879d72b56fda9b2b5c6717ade97f175879626` | 3 / 1 / 0 |
| `20261015130000_t15_final_reports.sql` | `cd167f13be41bd0c044a316184aeb3dcd75d6b1a07d8a75ee3fed55aff7525e9` | 36 / 4 / 0 |
| `20261015131000_t15_worker_lock_order.sql` | `21329dd550a7630b5d909174d5b1daa3576cb64d9159945daf1137920ba995c0` | 6 / 0 / 0 |
| `20261016120000_t16_admin_records.sql` | `71d94f4638a56b0c0561e3e847ee0a09aac17c6b279d4e3129ca4afb66ac5a12` | 19 / 7 / 2 |
| `20261016121000_t16_job_audit_targets.sql` | `72547908640e7ae47811fac88ae8835267f6edec07e94d36e270cf4c21499480` | 3 / 0 / 0 |
| `20261016122000_t16_history_reference.sql` | `ee93b80d003071503a514bf5db950d27b0b05df486e738e4c99a5090961173c3` | 0 / 1 / 0 |
| `20261016123000_t16_finalized_deletion.sql` | `a3a6587b1ba0c266af22caaecc905d0e01af03462b79d83fbf1165cb74eb80a4` | 2 / 0 / 0 |
| `20261016124000_t16_media_audit_reference.sql` | `01ceff57a222bcaa774d7d36f319d7bf581017724ce9b3d1083865524ebea3cd` | 0 / 1 / 0 |
| `20261016130000_t16_auth_password_failures.sql` | `200a665559ae0cbc8916cbe6f58f6c3a43e7d21dca5d156ed036c1da448731d0` | 4 / 1 / 16 |
| `20261016131000_t16_auth_hook_acl.sql` | `95ad5d2ad3f0e6fac1fea54735dc35abb2a80f1444fc68804a0c97016a945ac5` | 0 / 0 / 6 |

## 객체별 처리와 호출 지점

| 대상 | 처리 / 다음 책임 |
| --- | --- |
| public 업무 테이블·인덱스·FK/CHECK/UNIQUE·트리거·정책 | 유지. 원답/방문, media 품질·슬롯, 작업/시도/임대/전송/재시도, 최종 개정, 삭제/감사를 원본 순서로 재현. 실제 catalog·함수 본문 비교는 pg:test |
| outfoot_api/outfoot_worker | 대체. 보호된 새 인스턴스 bootstrap에서 NOLOGIN 생성, 소유자와 분리. 기존 최소 열/함수 권한 유지. 프로세스·로그인 계정 미연결 |
| grant runtime to postgres | REPLACE로 추적. bootstrap/owner를 앱 연결에 사용하지 않음. 제한 로그인은 검사 중만 생성·삭제 |
| anon/authenticated/service_role/authenticator | 미생성. REVOKE는 PUBLIC 및 남은 업무 역할 회수로 대체. Data API 검사를 실행한 것으로 세지 않음 |
| app_users.auth_user_id | UUID/유일/생성예약 제약 유지. 원본에도 auth.users FK가 없음. Auth Admin/JWKS·실제 계정·세션은 M03 |
| auth_password_failures | 테이블·인덱스·FK/쌍 제약·RLS·불변 트리거 유지, runtime 접근 없음. 사건 복사/추정·수집 미실행 |
| outfoot_auth_audit_owner/supabase_auth_admin/hook_password_verification_attempt | M03 이관. 과거 훅/소유자/ACL을 새 인증처럼 복제하지 않음. outfoot_auth는 권한 없는 NOLOGIN 경계만 준비 |
| admin_audit_rows → auth.audit_log_entries | M03 이관, 미생성. 부분 수집을 전체 감사로 반환하지 않음 |
| admin_records audit/logins | M03까지 0A000 AUTH_NOT_CONNECTED. records/history/delete의 현재 역할·잠금·idempotency·감사 원자성 유지. Edge adminRecordsDatabase 호출 지점, Node 미연결 |
| storage.buckets 설정 | M04 이관. mediaStorage.ts의 REST/서명/격리/바이트 검증과 함께 대체. storage.objects나 가짜 버킷 미생성 |
| media_assets bucket/path·snapshot 출처 | 그대로 유지. 새 바이트 저장/S3 변환 없음. SQL READY는 외부 파일 존재/검증 증거가 아님 |
| pg_cron/pg_net/supabase_vault, outfoot_private.dispatch_* | M05 이관. DB 외부 HTTP/Vault 미호출 |
| *_runner_calls, consume_*_invocation | Edge nonce 경로는 M05 이관. 기존 Edge 보존, 새 무인증 경로 없음 |
| claim/dispatch/finish/retry·작업 이벤트 sequence | 표준 SQL 유지. 제한 worker 함수로 SQL 동등성만 검증. 공급자/예약/Worker는 M05 |
| pgcrypto/uuid-ossp/pg_stat_statements | 새 업무 baseline 필수 아님. PG17 내장 gen_random_uuid/sha256 사용, plpgsql 기본만. hmac은 이관된 scheduler 내부에만 존재 |

pg:map/pg:migrate는 원본 누락·순서/내용·baseline 변경을 거부합니다. 이미 적용한 baseline을 재생성하지 않습니다. 후속 업무 변경은 새 PG migration으로 추가합니다. 기존 Supabase에 새 이력이 생긴다면 해당 파일을 후속 PG migration에 명시 매핑하는 검토가 필요하며 현재 검사는 누락으로 중단합니다.

RLS 정책은 서버 역할 접근 범위이며 기관/세션 검증 자체가 아닙니다. api-core와 SQL의 기관 조건·현재 권한 재확인을 함께 연결해야 합니다. [실행·권한·검증·후속 경계](../../docs/25_POSTGRES_LOCAL.md)를 따릅니다.
