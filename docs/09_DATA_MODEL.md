# 데이터베이스 설계 기준

## 사전 질문지 수정 저장

`0018_questionnaire_revisions.sql`은 상담당 질문지 행과 첨부 참조를 유지하고 답변, 제출 시각 및 개정 번호를 갱신한다. 제출 키와 처리 시각은 `questionnaire_submission_requests`에 보존하므로 같은 요청을 다시 보내도 답변을 두 번 갱신하지 않는다. 개정에는 활성 기관과 사전질문 단계, 만료되지 않고 폐기되지 않은 해당 상담 링크가 필요하다. 상담 조회와 유형 필터는 최신 답변의 C01을 사용한다.

## M06C 원본/권한 복원 · 2026-10-18

업무0001~0011·role0001~0007과 Supabase 원본/checksum을 변경하지 않았다. 39개 업무/Auth/감사/registry/migration 테이블의 ID/내용/관계, schema/ACL/owner/불변 trigger, 역할 원장을 독립 복원했다. 대상 신원은 새 `outfoot_control`에 두고 해당 schema를 원본 dump에서 제외한다. 복원 receipt와 role ledger만 대상에 명시 기록한다. 기존 논리 참조/hash는 치환하지 않으며 phone 암호화/조회 키·AAD를 각각 검증한다. 세션 원본 대조 후 대상에서만 폐기한 사실과 이후 새 로그인을 분리한다. [포함/제외·정합성·증거](36_RESTORE_LOCAL.md). 새 업무 migration이나 인증 정책은 추가하지 않았다.

## M05 작업 SQL·실행 역할 · 2026-10-17

후속 업무 `0011_worker_dispatch_identity.sql`과 role `0007_worker_connection.sql`을 추가한다. 기존 작업/시도/이벤트/원본 구조와120초 임대·3회 상한·runAfter·lockToken·NOT_SENT/SENDING/RESPONSE_STORED는 유지한다. dispatch는 직원→기관/환자 identity SHARE→상담→작업 잠금을 사용해 현재 기관 상태와 직렬화한다. claim/recovery/finish/retry의 상담→작업 순서와 최종확정의 전체 입력 재검사는 유지한다.

Worker LOGIN은 NOINHERIT이며 outfoot_worker만 SET LOCAL ROLE 할 수 있다. 작업 함수8개와 대상/마이그레이션 확인에 필요한 권한만 사용한다. 직접 업무/승인/registry/인증/감사 쓰기는 허용하지 않는다. 기존0001~0010·role0001~0006 및 Supabase 이력은 변경하지 않는다. [권한·COMMIT 응답 단절·불변성 검사](33_NODE_WORKER_LOCAL.md).

## M04B 위치 registry와 입력 버전 · 2026-10-17

후속 PostgreSQL0009/0010, role0005/0006을 추가했다. `file_storage.configurations`는 설정 ID/provider/final bucket, `locations`는 파일·기관/상담·논리 참조·checksum/size/dimensions·검증된 물리 위치/evidence, `activations`는 location과 이전 개정 연결을 보존한다. 모두 불변이며 endpoint/키/서명 URL은 저장하지 않는다. API는 검증 사실/임의 위치를 쓰지 못하고 별도 verifier와 NOLOGIN relocator로 권한을 분리한다.

기존 SUPABASE_STORAGE v1과 hash는 유지하고 신규 파일만 논리 outfoot-media-v2/media-ref-v2·footprint-input-v2를 사용한다. 위치 개정은 업무 version/hash에 넣지 않는다. READY·위치 활성화·교체·상담 version·감사는 같은 트랜잭션이며 S3 final/검증 증거는 별도 보존된다. [제약·역할·호환성 검사](32_NODE_MEDIA_LOCAL.md). 기존 migration checksum과 실제 자료는 변경하지 않았다.

## M03D 불변 과거 사건 · 2026-10-17

staff_auth_audit.archive_approvals/archive_batches/archive_events는 native 사건과 분리한다. 원본 system/instance/stream/eventId 유일·내용 충돌 거부, 내부 ID/발생/수입 시각·당시 귀속·SYNTHETIC를 보존한다. 원본/완료 원장 불변·RLS/제한 함수·원자 배치이며 현재 사용자 조인으로 과거를 수정하지 않는다. [열·제약·매핑](30_AUTH_ARCHIVE_LOCAL.md).

## M03C 요청·소유 원장과 감사 조회

새 PostgreSQL migration0006은 `staff_auth.account_requests`(기관/키/행위자/동작/정규화 fingerprint/대상/완료 결과)와 `account_ownership`을 추가한다. 완료 결과는 불변이고 credential 원문/해시는 저장하지 않는다. PENDING 예약 뒤 Auth·업무·감사·요청 완료를 같은 transaction으로 저장한다. migration0007은 native D31+업무 감사의 제한 조회와 성공 발생시각 기반 최근 로그인을 연결한다. 원본0001~0005·역할0001~0003/Supabase 이력은 불변이다. 사건 출처·원래 귀속·실패 UNVERIFIED와 source cursor를 유지하며 실제 과거 감사 archive는 미구현이다. [DDL·함수·이전 제한](29_NODE_ACCOUNTS_LOCAL.md#db최소-권한감사-출처).

## M03B 정식 Auth 저장 · 2026-10-17

후속 migration0003~0005는 `staff_auth`의 user/session/account/verification, `staff_auth_audit.events`, 제한 admission counter·수집/최근 로그인 함수와 폐기 trigger를 추가한다. app_users.auth_user_id의 unique UUID와 업무 UUID/기관/담당 관계는 보존하고 username까지 일치해야 인증한다. 인증 schema를 PoC와 공유하지 않는다. Auth 세션 생성과 LOGIN_SUCCEEDED는 같은 트랜잭션, PASSWORD_MISMATCH는 독립 커밋이다. source/event_id·발생/수집 시각·확인된 대상/기관·미확인 행위자를 보존하며 원문 payload는 저장하지 않는다. 상태·매핑·비밀번호 변경은 세션 삭제 및 authVersion으로 늦은 발급도 거부한다. API는 credential/session 전체 조회 권한이 없다. 과거 Auth 감사와 실제 계정은 이전하지 않았다. [DDL·권한·사건 의미](28_NODE_AUTH_LOCAL.md).

## D32 데이터 전환 기준 · M02A DB 기반 완료

현재 스키마는 아래 Supabase 구현 기록이며 변경하지 않았습니다. M02A에서 P68/P72의 별도 baseline/후속 migration·원본26파일/442문장 checksum 매핑·새 ledger를 구현했습니다. 독립 PostgreSQL17에서만 적용하며 Node SQL 어댑터는 M02B에서 같은 업무 SQL을 재사용했습니다. 기존 `supabase/migrations`는 보존하고 DB 초기화나 소스 제약 해제로 이전하지 않습니다. 기존 SQL·RLS·GRANT·최소 실행 역할·불변 트리거와 잠금 순서의 동등성을 M02/M06에서 검증합니다.

업무 사용자/기관/환자/상담 UUID, 원답·방문/품질/슬롯 개정, 작업 입력/해시·원본, 최종 개정, 감사·회차·idempotency 기록을 보존합니다. 인증 계정/세션은 별도 전용 schema 후보이며 업무 `app_users`에 비밀번호를 추가하지 않습니다. Supabase `auth.audit_log_entries`와 훅 역할·Storage 메타·scheduler 확장은 분리 대상입니다. 최근 로그인/과거 감사 연결을 새 인증 구조에 맞게 별도 이식합니다.

파일의 업무 ID/기존 안정 참조와 실제 저장 위치를 구분하는 P69 registry를 제안합니다. 기존 SUPABASE_STORAGE 스냅샷을 S3 값으로 치환하거나 해시를 재작성하지 않습니다. 전화번호 암호화·조회 키, AAD에 사용한 ID, 원본 형식을 보존합니다. 새 환경 조회가 기존 스냅샷/최종본을 바꾸면 전환 실패입니다.

[객체·역할/이력 이전](24_RAILWAY_TRANSITION.md#postgresql-적용이력-보존), [파일 참조](24_RAILWAY_TRANSITION.md#파일과-분석-참조-보존), [M02~M06 검증](plans/2026-10-16-railway-migration.md). 아래 경로/인증 저장 방식은 현행 구현 설명이며 새 환경에서 이미 구현한 것으로 읽지 않습니다.

새 역할/소유자·적용 원장·미연결 객체와 불변성·권한 검증은 [M02A 절차](25_POSTGRES_LOCAL.md)와 [객체별 매핑](../db/postgres/legacy-map.md)을 따릅니다. 전화번호 형식·기존 안정 참조는 보존하며 보호 키/실제 자료는 이전하지 않았습니다.

M02B는 업무 표/원본 migration을 바꾸지 않고 bootstrap 소유 `outfoot_control.role_migrations`와 별도 제한 API 로그인 역할만 추가했습니다. 업무 원장0001/0002는 그대로이며 역할 DDL/checksum/비밀번호 주입은 [별도 절차](26_NODE_POSTGRES_LOCAL.md#sql-원본역할pool)입니다. API는 실제 계정 증명을 대체하지 않습니다. 파일 stable ref의 SUPABASE_STORAGE/provider/path와 과거 snapshot은 그대로 보존해 M04 resolver 책임으로 넘깁니다.

## T16 현재 연결 · 2026-10-16

T16 consultation_delete_requests는 기관+키 유일, 요청자/대상/해시/최초 응답을 보존합니다. 상담 삭제 열은 최초 삭제 뒤 변경 불가, 감사는 추가 전용 권한 유지입니다. 실행 종결 감사 INTERNAL과 AI_JOB/FOOTPRINT_JOB 대상 유형을 추가했습니다. 논리삭제는 확정 report JSON·입력 원본·이력·회차를 제거하지 않습니다.

D31 `auth_password_failures`는 Auth 사건 UUID PK, occurred_at/collected_at, auth_user_id와 수집 당시 organization_id/target_user_id(미매핑은 둘 다 null)를 별도로 저장합니다. 시도 행위자 ID는 만들지 않습니다. 동일 UUID·Auth ID·발생시각 재전달은1건, 다른 내용은 충돌이며 이후 계정 매핑으로 원본 기관을 바꾸지 않습니다. UPDATE 불변 트리거, RLS·최소 열/함수 권한과 직접 Data API 차단을 적용합니다. 원시 payload/아이디/비밀번호/토큰/IP/UA를 저장하지 않습니다. 마이그레이션20261016130000/131000으로 관리합니다. 상태는 **DONE(로컬 구현·검증, D31 범위)**이며 [구현·API·검증·제한](23_ADMIN_RECORDS_LOCAL.md#d31-결정-후-종료-검증--2026-10-16)을 따릅니다. T16 종료 당시 다음 작업을 대기했으며, 현재 전환 M02 완료 뒤 M03은 대기합니다. 아래 과거 단계 기록은 당시 근거로 보존합니다.


T15 구현 기준(2026-10-16): 기존 설계 후보를 실제 `final_report_drafts`(상담당 명시 저장 초안), `final_report_revisions`(불변 확정 개정), `final_report_requests`(저장/확정 재전송 응답)로 구체화했습니다. 입력 스냅샷·기준 해시·AI/발도장 출처·인쇄 identity/customer를 보존합니다. 가장 큰 개정 번호가 현재 확정본이며 새 초안은 이를 바꾸지 않습니다. `consultations.analysis_input_version`은 확정만의 version 증가와 실제 입력 변경을 구분합니다. 실제 마이그레이션·불변성·권한·정리 제한은 [T15 데이터 절차](22_FINAL_REPORTS_LOCAL.md)를 따릅니다. 감사에 고객 안내 전문을 복제하지 않습니다.

모든 핵심 테이블은 `id`, `createdAt`, `updatedAt`을 가집니다(연결 테이블 `consultation_concern_types`는 예외, 아래 T02 구현 참고). 개인정보가 있는 데이터는 기관 경계를 가지며 Supabase PostgreSQL의 SQL 마이그레이션(`supabase/migrations`)과 본 문서를 함께 갱신합니다(D25, 2026-10-02. 이전 기준은 D1). 엔터티 이름은 개념명이며 실제 테이블·열 이름은 T02에서 snake_case로 정합니다.

## 핵심 엔터티

| 엔터티 | 주요 필드·관계 |
| --- | --- |
| Organization | 이름, 상태. MVP는 1개여도 모든 업무 데이터의 소유자 |
| User | organizationId, authUserId(인증 사용자 ID, 유일), loginId, role, displayName, status(사용 중·사용 중지, T03 후속부터 생성 예약 `PENDING` 포함), passwordChangeRequired, authSyncRequired(인증 서버 로그인 차단 동기화 필요, T03 후속). 비밀번호 해시는 두지 않음(Supabase Auth 관리) |
| Patient | organizationId, name, phoneEncrypted/phoneLookupHash, sex, birthYear, ageAtRegistration, version, deletedAt |
| Consultation | patientId, practitionerId, sequence, status, finalDecision, version, deletedAt |
| ConsultationConcernType | consultationId, concernType. `NAIL`, `PAIN_INSOLE` 복수 선택 관계 |
| QuestionnaireLink | consultationId, tokenHash, expiresAt, revokedAt, submittedAt |
| QuestionnaireSubmission | consultationId, linkId, definitionVersion, submissionKey, answers(원답 스냅샷), submittedAt. 제출 후 불변(T07 구현: 상담마다 1회, consentVersion은 O07 전이라 없음) |
| QuestionnaireAnswer | submissionId, questionId, originalValue. 제출 후 불변. T07은 문항별 행 대신 제출 행의 `answers`(jsonb 객체, 문항 ID → 원답)로 저장하고 확인값(T08)은 (submissionId, questionId)로 참조(P42) |
| QuestionnaireConfirmation | consultationId, submissionId, questionId, confirmedValue, reason, confirmedBy, confirmedAt, version |
| SafetyFlag | consultationId, code, sourceRef, severity, reviewStatus, reviewedBy, note |
| VisitRecord | consultationId, commonData, nailData, painInsoleData, version |
| MediaAsset | consultationId, storageProvider(`SUPABASE_STORAGE`·이후 `S3`), bucket, objectPath, mediaType, laterality, toeNumber, mimeType, size, checksum, status, uploadedBy. 공개·서명 URL은 저장하지 않음 |
| FootprintAnalysis | consultationId, provider, providerVersion, inputSnapshotHash, status, quality, resultJson, errorCode |
| FootprintOverride | analysisId, practitionerId, valueJson, reason |
| AiKnowledgeVersion | name, version, status, manifest; 원문 파일 자체는 별도 보관 가능 |
| AiAnalysisRun | consultationId, mode, model, promptVersion, knowledgeVersion, inputSnapshotHash, status, rawOutput, parsedOutput |
| FinalReportRevision | consultationId, sourceRunId, internalConclusion, patientSummary, revision, finalizedBy, finalizedAt |
| Job | type, entityId, idempotencyKey(유일), inputVersion, status, attempt, maxAttempts, runAfter, lockedUntil, lockToken, dispatchState(`NOT_SENT`·`SENDING`·`RESPONSE_STORED`), dispatchedAt, retryOf, retryAcknowledgedBy, errorCode, providerRequestId |
| AuditLog | organizationId, actorId, action, entityType, entityId, metadataRedacted, occurredAt. T03 후속에서 계정관리 작업만 `audit_logs`로 구현(아래), 나머지 대상·조회는 T16 |

`questionnaire_definition`은 MVP에서 DB 편집 화면이 필요하지 않습니다. 코드 JSON 파일의 버전을 제출 스냅샷에 저장합니다(T07: `packages/questionnaire-definitions`의 버전 파일, `definition_version`).

## 값과 상태

- 역할: `PRACTITIONER`, `ADMIN`.
- 관심유형: `NAIL`, `PAIN_INSOLE` 복수값.
- 방향: `LEFT`, `RIGHT`; 발가락 번호 1~5. 여러 발은 행 또는 명시적 배열로 저장합니다.
- 결론: `CARE_PLANNED`, `NEEDS_MORE_INFO`, `REFER_MEDICAL`, `ON_HOLD` 제안.
- 외부작업: `QUEUED`, `RUNNING`, `SUCCEEDED`, `FAILED`, `NOT_CONFIGURED`, `OUTCOME_UNKNOWN`(외부 호출 성공 여부 불명, 자동 재호출 안 함).
- 현재성(T10/P49): `CURRENT`·`STALE`는 현재 입력 해시와의 비교 결과이며 원본 작업 상태를 덮어쓰지 않습니다. 예를 들어 성공한 과거 실행은 `SUCCEEDED`를 보존하면서 현재성은 `STALE`일 수 있습니다.
- 측정값 상태: `MEASURED`, `ESTIMATED`, `NOT_PROVIDED`, `NOT_MEASURABLE`, `NOT_APPLICABLE`.

DB의 null만으로 상태를 추측하지 않습니다. 0은 실제 값일 때만 저장합니다.

## 불변·개정 정책

제출된 환자 원답, 분석 실행 입력 스냅샷, AI 원본, 확정 리포트 개정은 불변입니다. 정정은 새 확인값·실행·개정을 만듭니다. 상담 입력이 바뀌면 그 이전 입력 해시를 사용한 분석을 `STALE`로 계산합니다.

삭제는 관리자만 수행하며 상담을 논리삭제하고 사유·행위자를 기록합니다. 실제 개인정보 파기는 보유정책 O07에 따라 별도 작업으로 처리합니다. 관리자 삭제 버튼이 즉시 모든 백업에서 지우는 것처럼 표시하지 않습니다.

## 사용자 ID 매핑

업무 사용자 ID(`User.id`)와 인증 사용자 ID(`User.authUserId`, 현재 Supabase `auth.users.id`)를 분리합니다. 업무 테이블의 작성자·담당자·확정자·감사 행위자는 업무 사용자 ID를 참조합니다. 인증 체계를 바꾸거나 AWS로 옮길 때 `authUserId`만 다시 연결하면 업무 이력은 그대로 남습니다. 이식성을 위해 업무 테이블에서 Supabase 전용 `auth` 스키마로 외래키를 걸지 않고, 매핑 일치는 서버 처리와 정기 점검으로 확인합니다.

## PostgreSQL·Supabase 사용 원칙

- 현행 Supabase 테이블·인덱스·제약·DB 함수·트리거·RLS 정책·GRANT는 `supabase/migrations`의 SQL로 관리합니다. D32의 새 PG 경로는 위 P68을 따릅니다. 대시보드에서만 바꾼 설정을 남기지 않습니다.
- 업무 테이블은 Data API에 자동 노출하지 않고(`auto_expose_new_tables = false`) RLS를 켠 상태로 만듭니다. 브라우저 접근이 필요한 객체가 생기면 해당 마이그레이션에서 GRANT와 최소 RLS 정책을 함께 추가하고 이유를 적습니다(P19).
- 최종확정은 한 DB 트랜잭션(DB 함수)에서 권한 확인 결과, 최신 입력 버전과 분석 입력 버전 비교, 확정본 개정 생성, 상담 상태 변경, 감사 기록을 함께 처리합니다. 하나라도 실패하면 전체를 취소합니다. 입력 수정과의 동시 요청, 중복 확정 요청, 담당자·권한 변경과의 경합을 막는 방법(예: 상담 행 잠금, `version` 비교, 확정 요청 키·개정 번호 유일 제약, 트랜잭션 안에서 담당자·역할 재확인)은 T15에서 구현하고 [검수](14_ACCEPTANCE_TESTS.md) AT-34~37로 검증합니다. 이번 문서는 방식을 확정하지 않습니다.
- 낙관적 잠금은 `version` 열 비교로 처리하고(`UPDATE ... WHERE id = ? AND version = ?`), 영향 행이 0이면 `VERSION_CONFLICT`입니다.
- 표준 PostgreSQL 기능을 먼저 씁니다. `gen_random_uuid()`(PostgreSQL 13+ 기본)처럼 RDS에서도 같은 기능을 우선합니다. Supabase 전용 기능·확장(pg_cron, pg_net, Vault, `auth` 스키마, Storage 스키마)을 쓰면 [플랫폼 의존 기록](19_PLATFORM_MIGRATION.md#supabase-전용-기능과-대체)에 사용 여부와 필요성을 기록하고, 이미 적은 대체 방법은 참고로 보존합니다(2026-10-06 D29 검토 보완: AWS 대체 방법을 새로 조사·구현하지 않음).
- 시드 데이터는 합성 데이터만 `supabase/seed.sql`에 둡니다(T02).

## T02 구현 (2026-10-02, `supabase/migrations/20261002091646_t02_core_schema.sql`, 검토 보완 `20261002093918_t02_review_constraints.sql`)

| 개념 | 테이블 | 구현 내용 |
| --- | --- | --- |
| Organization | `organizations` | 이름·상태(`ACTIVE`·`INACTIVE`) |
| User | `app_users` | `auth_user_id`(인증 사용자 ID, 유일, 비워 둘 수 있음, `auth` 스키마 외래키 없음), `login_id`(소문자·앞뒤 공백 없음 검사, 전역 유일), 역할·상태, `password_change_required`, `version`. 비밀번호 해시 없음 |
| Patient | `patients` | 이름, `phone_encrypted`·`phone_lookup_hash`(암호화 방식은 T05, 지금은 비움), `sex`(허용값은 O03·T05 전이라 제약 없음), 출생연도(1900~2100)·등록 시 나이(0~150) 범위 검사(범위는 입력 실수를 막는 구현 제안이며 고객 확정 아님), `version`, `deleted_at` |
| Consultation | `consultations` | 기관·환자·담당자를 (기관, ID) 복합 외래키로 묶어 다른 기관 데이터 연결을 DB에서 거부, 상태·결론 값 검사, `version`, 논리삭제(시각·같은 기관 삭제자·사유를 함께 남겨야 함. 사유는 NULL이 아니고 공백류(일반·탭·줄바꿈·NBSP·폭 없는 공백·전각 공백) 외 글자를 포함해야 함) |
| ConsultationConcernType | `consultation_concern_types` | `source`로 환자 원선택(`PATIENT_SELECTED`)과 시술자 확인 유형(`PRACTITIONER_CONFIRMED`)을 분리(구현 제안), 유형은 `NAIL`·`PAIN_INSOLE`만(두 유형 함께는 두 행). `organization_id`를 두고 상담과 기록자(`recorded_by`)를 모두 (기관, ID) 복합 외래키로 묶음. 시술자 확인 유형은 확인자를 반드시 남기고(확인값에 확인자를 기록하는 원칙, 구현 제안), 환자 원선택은 링크 제출이라 기록자를 비워 둘 수 있음(직원이 대신 입력하는 경우의 기록 방식은 미정) |

- 회차 번호는 삭제되지 않은 상담 사이에서만 유일합니다(부분 유일 인덱스). 삭제 후 번호 재사용 여부는 T06에서 정하며 이 제약은 두 정책을 모두 허용합니다. (2026-10-06 T06: 재사용하지 않음 — 아래 "상담·질문지 링크", P37.)
- `updated_at`은 표준 PL/pgSQL 트리거(`set_updated_at`)로 갱신하고, 이 함수는 Data API RPC로 실행할 수 없게 권한을 회수했습니다.
- 다섯 테이블 모두 RLS를 켜고 정책을 두지 않았으며, `anon`·`authenticated`·`service_role` 권한을 회수했습니다(`auto_expose_new_tables = false`에 기대지 않고 마이그레이션에서 직접). `service_role`은 RLS를 우회하지만 테이블 권한이 없어 Data API로도 접근하지 못합니다.
- 서버(Edge Function)의 DB 접근 방식은 T02에서 정하지 않았고 T03 1단계에서 직접 연결 + 서버 전용 역할로 정했습니다(아래 [서버 DB 접근 방식](#서버-db-접근-방식-t03-1단계-2026-10-03), P23).
- 연결 테이블 예외: `consultation_concern_types`는 (상담, 출처, 유형) 복합 기본키로 한 상담의 유형 집합을 나타내며 공통 원칙의 `id`·`updated_at`을 두지 않습니다. 행은 수정하지 않고 추가·삭제로 바꾸며, 기록 시각(`created_at`)과 기록자(`recorded_by`)를 남깁니다. 환자 원선택 행은 제출 후 바꾸지 않는 것(T07에서 구현)과 시술자 확인 유형 변경 이력의 감사 기록(T16)을 전제로 하며, 행 단위 수정 추적이 필요해지면 그때 열을 더합니다.
- 합성 seed는 `supabase/seed.sql`(기관 1, 직원 4, 환자 5, 상담 7 중 논리삭제 1, 상담 유형 8). 직원의 인증 연결은 seed가 아니라 로컬 준비 스크립트(`npm run auth:setup-local`, T03)로 합니다.
- 검사: `npm run db:test`(pgTAP 55개: 업무 테이블별 RLS, Data API 역할 대상 정책 없음(T03부터 서버 역할 `outfoot_api` 조회 정책만 허용), 세 역할의 실효 테이블 권한(조회·추가·수정·삭제·비우기·참조·트리거·PostgreSQL 17의 MAINTAIN)과 열 권한(PUBLIC·상속 포함), 세 역할의 트리거 함수 실행 권한, 역할별 직접 조회·변경 거부, 기관 경계, 상담 유형·논리삭제·회차 제약), `npm run db:check-access`(Data API HTTP로 anon·publishable·authenticated·service_role·secret 키의 조회·추가·수정·삭제와 RPC를 시도해, 역할별 기대 상태와 `42501`이 함께 맞거나 RPC가 `404 PGRST202`일 때만 차단 확인으로 판정. 그 밖의 결과는 검사 미완료, 합성 인증 사용자 삭제 실패는 정리 실패로 전체 실패. 합성 사용자 비밀번호는 로컬 Auth 정책(10자 이상·영문+숫자)을 항상 만족하도록 만듦. 기준은 [PostgREST 오류 표](https://docs.postgrest.org/en/stable/references/errors.html)).

## 서버 DB 접근 방식 (T03 1단계, 2026-10-03)

구현 제안 P23입니다(고객 확정 아님). 함수 `api`가 **PostgreSQL에 직접 연결**하고, 업무 쿼리는 모두 트랜잭션 안에서 `SET LOCAL ROLE outfoot_api`로 바꾼 뒤 실행합니다. 마이그레이션 `20261003081839_t03_api_role.sql`.

| 비교 | PostgreSQL 직접 연결(선택) | secret 키로 Data API(PostgREST) |
| --- | --- | --- |
| 권한 | 로그인할 수 없는 서버 전용 역할 `outfoot_api`에 필요한 열 조회만 부여. T02의 Data API 역할 권한 회수·RLS 기본 차단을 그대로 유지 | 업무 테이블에 `service_role` 권한을 다시 열어야 하고 `service_role`은 RLS를 우회함. secret 키가 새면 공개 HTTP 경로로 전 테이블 접근 가능, Data API 검사 기대값도 "허용"으로 바뀜 |
| 연결 관리 | 함수 인스턴스마다 DB 연결이 생김. Supabase 권장대로 트랜잭션 모드 풀러에서 `prepare: false`, 인스턴스당 최대 2개·유휴 20초(제안값). 원격 풀러 주소·연결 수 한도는 T18 확인 | HTTP 호출이라 연결 풀은 PostgREST가 관리 |
| 트랜잭션 | 여러 문장을 한 트랜잭션으로 처리 가능(T10A 원자적 선점, T15 원자적 확정에 필요) | 요청 하나가 한 문장. 여러 단계는 DB 함수를 RPC로 노출해야 해 노출면이 늘어남 |
| AWS 이전 | 같은 `postgres` 패키지·SQL을 Node에서 그대로 쓰고 접속 정보만 교체(RDS) | RDS에는 PostgREST가 없어 데이터 접근 코드를 다시 쓰거나 PostgREST를 직접 운영해야 함 |
| Supabase 전용 의존 | 자동 주입 `SUPABASE_DB_URL`만 | Data API·secret 키·PostgREST 오류 형식 |

- 연결 계정(`SUPABASE_DB_URL`의 `postgres`)은 권한이 넓으므로, 업무 쿼리는 `supabase/functions/api/database.ts`의 `withApiRole`(트랜잭션 + `SET LOCAL ROLE outfoot_api`) 안에서만 실행합니다. 역할 전환을 빠뜨린 코드는 DB가 막지 못하므로 이 함수 밖에서 쿼리하지 않는 것을 코드 규칙으로 두고, 연결 계정 자체를 전용 로그인 역할로 바꿀지는 원격 비밀값 관리와 함께 T18에서 재검토합니다.
- `outfoot_api` 권한(T03 1단계): `public` 스키마 사용, `app_users`의 `id·organization_id·auth_user_id·login_id·display_name·role·status·password_change_required` 조회, `organizations`의 `id·name·status` 조회, 두 테이블의 `outfoot_api` 대상 조회 정책(`using (true)`)뿐입니다. 쓰기·다른 테이블·함수 실행 권한은 없습니다. 기관·역할·담당자 판단은 함수 코드(`packages/api-core`)가 하며, 정책은 "어떤 DB 역할이 읽을 수 있는가"만 정합니다. 이후 작업은 필요한 권한을 각자의 마이그레이션에서 엽니다.
- 역할 전환 경로: `outfoot_api`의 구성원은 `postgres`뿐입니다. Data API 역할(anon·authenticated·service_role)과 PostgREST 연결 역할(authenticator)은 구성원이 아니어서, 로컬 서명 비밀로 `role: outfoot_api` JWT를 위조해도 Data API는 `403 42501 permission denied to set role`로 거부합니다(`npm run db:check-access`).
- 로그인 아이디 형식 CHECK(`app_users_login_id_format`): 3~32자, `^[a-z0-9]+([._-][a-z0-9]+)*$`. 공용 계약 `loginIdSchema`와 같은 규칙(P24)이며 O13에서 바뀔 수 있습니다. 기존 합성 seed는 규칙을 만족합니다.
- 업무 테이블의 `auth_user_id` 연결은 로컬 seed 직원 4명은 준비 스크립트가(연결할 때 `version` +1), 그 밖의 계정은 관리자 계정 생성 API(T03 후속, 아래)가 합니다. 준비 스크립트는 2026-10-03부터 seed 직원 ID 4개만 다루고 관리자 화면·API로 만든 계정과 생성 미완료 예약은 건드리지 않습니다.
- 검사: `npm run db:test`(pgTAP 86개 = T02 55 + T03 31: 역할 속성·구성원, 실효 권한이 지정 열 조회뿐인지, 정책 범위, `outfoot_api`로 바꿔 조회 성공·허용하지 않은 열·다른 테이블·변경 거부, 로그인 아이디 형식), `npm run db:check-access`(Data API 126건 차단: 기존 105건 + 위조 `outfoot_api` JWT 21건).

## 관리자 계정관리 데이터 (T03 후속, 2026-10-03)

구현 제안 P28~P30입니다(고객 확정 아님). 마이그레이션 `20261003131200_t03_admin_accounts.sql`(기존 행 보존, 앞선 마이그레이션은 고치지 않음).

| 변경 | 내용 |
| --- | --- |
| `app_users.status`에 `PENDING` | 계정 생성 예약(인증 서버 생성 결과를 확인하기 전). 로그인할 수 없고 업무 API는 `ACCOUNT_DISABLED`. `PENDING`이면 `auth_user_id`(미리 정한 인증 사용자 ID) 필수(CHECK `app_users_pending_has_auth_user`) |
| 상태 전이 트리거 `app_users_status_transition` | 모든 DB 역할에 적용. `PENDING → ACTIVE`, `ACTIVE ↔ INACTIVE`만 허용(위반은 `23514`). 끝내지 않은 예약은 상태를 바꾸지 않고 삭제(생성 취소). 트리거 함수는 Data API 역할·서버 역할이 직접 실행할 수 없음 |
| `app_users.auth_sync_required` | 업무 DB 상태를 인증 서버 로그인 차단(ban)에 아직 맞추지 못했다는 표시(기본 false). 상태 변경 트랜잭션에서 true, 차단·해제를 실제로 반영한 뒤 false. 이 마이그레이션 전에 비활성화된 계정(인증 사용자 연결됨, 로컬 seed `practitioner.choi`)은 ban을 한 적이 없어 true로 표시(행·버전은 그대로). 준비 스크립트도 비활성 seed 직원을 연결할 때 true로 둠 |
| `audit_logs`(새 테이블) | 최소 감사 기록. `organization_id`, `actor_user_id`(기관과 복합 외래키로 같은 기관 직원만), `action`(계정관리 6종: 생성·사용 중지·다시 사용·역할 변경·비밀번호 초기화·생성 취소), `entity_type`(`APP_USER`), `entity_id`(외래키 없음: 취소한 예약 행은 삭제되므로), `metadata`(객체만, 이전·이후 상태·역할 요약. `password`·`temporaryPassword`·`token`·`accessToken`·`refreshToken`·`secret`·`apiKey` 키는 CHECK로 거부), `request_id`, `occurred_at`. RLS 켜짐·Data API 역할 권한 회수. 조회 화면·다른 감사 대상(로그인·환자·상담 등)은 T16 |

- 원자성: 상태·역할 변경, 비밀번호 초기화 표시, 생성 활성화, 생성 취소는 각각 업무 DB 변경과 감사 기록을 한 트랜잭션으로 저장합니다. 인증 서버(Supabase Auth) 호출은 같은 트랜잭션이 아니므로 순서·실패 처리는 [보안 문서](13_SECURITY_OPERATIONS.md#직원-인증과-계정-상태)의 "계정관리 부분 실패와 재시도"를 따릅니다.
- 동시성: 변경은 트랜잭션 안에서 요청자·대상 행을 한 문장으로 ID 순서대로 잠그고(`select … for update`) 요청자의 현재 기관·상태·역할을 다시 확인합니다. 같은 로그인 아이디 동시 생성은 `insert … on conflict (login_id) do nothing`과 전역 유일 인덱스로 하나만 예약됩니다. 화면에서 본 `version`과 다르면 `VERSION_CONFLICT`이며, 바꿀 값이 이미 같으면 버전과 관계없이 변경 없이 성공합니다(재시도·응답 유실 뒤 재전송).
- 삭제: 사용한 적 있는 계정은 삭제하지 않고 사용 중지합니다(논리삭제 원칙). 예외로 `ACTIVE`가 된 적 없는 `PENDING` 예약 행만 생성 취소 때 물리 삭제합니다(서버 역할의 삭제 정책이 `PENDING` 행으로 제한).
- `outfoot_api` 권한(T03 후속에서 추가, 1단계 권한 유지): `app_users` 조회 열에 `version·created_at·auth_sync_required` 추가, 추가는 `organization_id·auth_user_id·login_id·display_name·role·status·password_change_required` 열과 `PENDING` 행만(정책 `app_users_insert_pending_for_api`), 수정은 `role·status·password_change_required·version·auth_sync_required` 열만(기관·로그인 아이디·인증 사용자 ID는 바꿀 수 없음, 정책 `app_users_update_for_api`, 행 잠금도 이 권한), 삭제는 `PENDING` 행만(정책 `app_users_delete_pending_for_api`), `audit_logs`는 추가만(조회·수정·삭제 없음, 정책 `audit_logs_insert_for_api`). `organizations`는 여전히 조회만입니다.
- 검사: `npm run db:test`(pgTAP 124개 = T02 55 + T03 1단계 권한 36(후속 단계 권한까지 반영해 갱신) + T03 후속 33: 상태값·예약 CHECK·상태 전이, 감사 기록 제약(기관 경계·작업 종류·metadata 형식·비밀값 키 거부), 서버 역할로 예약 추가·중복 예약 무시·잠금·활성화·버전 불일치 시 0행·사용한 계정 삭제 불가·예약 삭제·감사 추가만·감사 조회/수정/삭제 거부·기관 변경 거부), `npm run db:check-access`(Data API 156건 차단: 테이블 6개(`audit_logs` 포함) × 역할 6종 × 조회·추가·수정·삭제, RPC 2개 × 6). 마이그레이션은 로컬 DB에 `supabase migration up`으로 적용했고(초기화 없음, 기존 기관 1·직원 4·인증 사용자 4 보존), 같은 Postgres의 일회용 빈 데이터베이스에 마이그레이션 4개와 seed를 차례로 적용한 뒤 pgTAP 124개가 모두 통과하는 것을 확인하고 그 데이터베이스를 지웠습니다(임시 DB에는 Supabase와 같게 `extensions` 스키마 사용 권한만 줌).

## 환자 데이터 (T05, 2026-10-05)

구현 제안 P31~P34입니다(고객 확정 아님, 성별 허용값은 O03 전). 마이그레이션 `20261005120000_t05_patients.sql`(기존 행 보존, 앞선 마이그레이션은 고치지 않음).

| 변경 | 내용 |
| --- | --- |
| 환자 값 제약 | 성별 `FEMALE`·`MALE`·`UNDISCLOSED` 또는 NULL(미입력), 출생연도·등록 시 나이 중 하나만, 이름 50자 이하. 기존 seed(FEMALE·MALE, 출생연도만, 전화번호 없음)는 그대로 만족 |
| 전화번호 열 | `phone_encrypted`(AES-256-GCM 암호문: 형식 버전 1 + IV 12바이트 + 암호문·태그, 30~64바이트·첫 바이트 1 검사로 평문 번호 저장 실수를 막음)와 `phone_lookup_hash`(기관 범위 HMAC-SHA-256, 소문자 16진수 64자)는 함께 있거나 함께 없음. 평문 번호 열은 없음. 암호문은 기관·환자 ID에 묶여 다른 행으로 옮기면 복호화 실패 |
| 감사 대상 확장 | `audit_logs` 작업에 `PATIENT_CREATED`·`PATIENT_UPDATED`, 대상 종류에 `PATIENT`. metadata 금지 키에 `name`·`patientName`·`phone`·`phoneNumber`를 더함(기존 비밀값 키 유지). 환자 감사는 바뀐 항목 이름·중복 확인 여부만 |
| `outfoot_api` 권한 | `patients` 전체 열 조회, 추가는 ID(서버가 미리 정함: 암호문을 환자 ID에 묶기 위함)·기관·기본정보·전화번호 열만(정책: 삭제 상태로 추가 불가), 수정은 기본정보·전화번호·`version`만(기관·삭제 상태·ID 제외, 정책: 논리삭제된 환자 수정 불가, 행 잠금도 이 권한), 삭제 권한 없음. `consultations`는 회차 표시 열(ID·기관·환자·담당자·회차·상태·결론·삭제 시각·생성 시각)만 조회(삭제 사유·삭제자·버전 제외), `consultation_concern_types`는 기관·상담·출처·유형만 조회(기록자 제외). 상담 생성·수정 권한은 T06 이후 |

- 동시성: 등록·전화번호 변경은 트랜잭션 안에서 같은 기관·같은 조회 해시의 잠금(`pg_advisory_xact_lock(hashtextextended(...))`, PostgreSQL 기본 함수)을 잡은 뒤 후보를 찾고 저장해, 같은 번호의 동시 등록이 서로의 후보 확인을 건너뛰지 않게 합니다. 수정은 환자 행을 잠근 뒤(`select … for update`) 화면의 `version`을 비교합니다(`UPDATE … WHERE version = ?`). 쓰기 트랜잭션은 요청자 행을 공유 잠금(`for share`)으로 다시 읽어 사용 중인지 확인합니다. 이 잠금은 직원 행만 대상이라 직원 사용 중지(행 수정)는 진행 중인 쓰기가 끝날 때까지 기다리지만, 기관 행은 잠그지 않아(서버 역할에 기관 수정 권한 없음) 기관 비활성화는 기다리지 않고, 기관 상태 확인을 이미 통과한 진행 중 쓰기들도 커밋됩니다(건수 상한 없음, 관찰은 한 건)(2026-10-05 실제 PostgreSQL 재현, `npm run patients:check-local`의 "관찰" 항목). 계정관리 쓰기(T03)도 기관 상태를 잠그지 않고 읽는 같은 경계입니다. 기관 비활성화 절차의 직렬화(예: 비활성화 작업이 그 기관 직원 행을 먼저 잠그는 운영 절차)는 T18입니다.
- 중복 후보 조회(2026-10-05 검토 보완): 같은 번호 후보는 한 문장에서 최근 등록순 50명까지와 전체 수(`count(*) over ()`)를 함께 읽고, 저장 판정은 전체 수로 합니다(전에는 `LIMIT 50` 결과만 확인해 51명 이상이면 확인 누락). 조회 해시가 같아도 암호문을 복호화하지 못하면 같은 번호 재입력은 암호문 복구 변경으로 처리합니다(새 암호문, `version` +1, 감사).
- 조회: 목록은 최근 등록순 커서(등록 시각을 마이크로초까지 담은 값 + ID), 이름은 부분 일치(LIKE 특수문자 이스케이프), 전체 전화번호는 조회 해시 완전 일치입니다. 뒤 네 자리 검색은 기관 내 기존 암호문을 커서로 나눠 복호화해 끝 네 자리를 비교합니다. 목록·후보 행의 최근 상담·회차 수·최근 담당자는 삭제되지 않은 상담 기준입니다. 환자 상세의 회차는 삭제되지 않은 상담만, 회차 내림차순입니다.
- 검사: `npm run db:test`(pgTAP 164개 = 기존 124(T03 권한 표를 T05 권한까지 반영해 갱신) + T05 40: 값 제약·평문/형식 밖 번호 거부·감사 대상과 개인정보 키 거부·서버 역할 열 권한·정책·잠금 함수 실행·버전 불일치 0행·삭제 환자 수정 0행·기관/삭제 상태 변경·삭제 거부), `npm run db:check-access`(Data API 156건 차단·허용 0, 새 테이블 없음). 마이그레이션은 로컬 DB에 `supabase migration up`으로 적용했고(초기화 없음, 기관 1·직원 4·환자 5·상담 7·상담 유형 8·인증 사용자 4·감사 0 보존), 같은 Postgres의 일회용 빈 데이터베이스에 마이그레이션 5개와 seed를 차례로 적용한 뒤 pgTAP 164개가 모두 통과하는 것을 확인하고 그 데이터베이스를 지웠습니다(2026-10-05).

### 고객 주소와 해외 전화번호 (2026-11-25, Node/PostgreSQL)

`0016_patient_address.sql`은 선택 입력인 주소를 `patients.address_encrypted`에 저장합니다. 기존 고객 행의 초기 값은 NULL입니다. `0017_patient_address_update.sql`은 기존 고객 수정 권한에 암호화 주소 열의 갱신 권한을 추가합니다. AES-256-GCM 암호문은 기관·고객 ID와 주소 전용 인증 데이터에 묶입니다. 검색 응답에는 주소의 국내·해외 구분만 포함합니다. 상세 주소는 같은 기관의 단일 고객 상세에서만 반환합니다. 국내 전화번호는 기존 정규화·조회 해시를 유지하고, 해외 전화번호는 국가번호를 포함한 `+` 형식으로 정규화해 기존 암호문·조회 해시 열에 기록합니다.

## 상담·질문지 링크 (T06, 2026-10-06)

구현 제안 P37~P39입니다(고객 확정 아님, 링크 72시간은 P08 제안값). 마이그레이션 `20261006120000_t06_consultations.sql`(기존 행 보존, 앞선 마이그레이션은 고치지 않음).

| 변경 | 내용 |
| --- | --- |
| `consultations.create_request_key` | 접수 요청 키(UUID). 기관 안에서 유일(부분 유일 인덱스 `consultations_org_request_key_key`, 키가 있는 행만). 기존 seed·T06 전 상담은 null. 같은 키 재전송은 새 회차를 만들지 않음 |
| 회차·목록 인덱스 | `consultations_patient_sequence_idx`(환자·회차, 삭제 포함 최대 회차 계산), `consultations_org_created_idx`(기관·접수 시각·ID, 삭제되지 않은 상담 목록 커서) |
| 단계 전이 트리거 `consultations_status_transition` | 모든 DB 역할에 적용. 단계 변경은 접수(INTAKE) → 사전질문(QUESTIONNAIRE)만, 결론(`final_decision`)은 바꿀 수 없음(위반 `23514`). 방문 상담·분석 검토·종결과 결론은 T07·T08·T15가 각자의 절차와 함께 이 함수를 바꿔 엶. 논리삭제는 영향 없음. 트리거 함수는 Data API 역할·서버 역할이 직접 실행할 수 없음 |
| `questionnaire_links`(새 테이블) | `organization_id`, `consultation_id`(기관과 복합 외래키), `token_hash`(SHA-256 소문자 16진수 64자 검사, 전역 유일), `issued_by`(같은 기관 직원), `expires_at`(발급 시각보다 뒤), `revoked_at`·`revoked_by`(같은 기관 직원)·`revoke_reason`(`REISSUED`·`REVOKED_BY_STAFF`, 셋은 함께 있거나 함께 없음), `submitted_at`(T07, 폐기와 동시 불가), `created_at`(발급 시각)·`updated_at`. 상담마다 열린 링크(폐기·제출 전, 만료 여부 무관)는 하나(부분 유일 인덱스 `questionnaire_links_one_open_key`). 토큰 원문 열은 없음. RLS 켜짐·Data API 역할 권한 회수, 삭제하지 않음(이력 보존) |
| 감사 대상 확장 | 작업 `CONSULTATION_CREATED`·`CONSULTATION_REASSIGNED`·`QUESTIONNAIRE_LINK_ISSUED`·`QUESTIONNAIRE_LINK_REVOKED`, 대상 종류 `CONSULTATION`·`QUESTIONNAIRE_LINK`. metadata 금지 키에 `tokenHash`·`questionnaireToken`·`link`·`linkUrl`·`url`을 더함(기존 비밀값·개인정보 키 유지). metadata는 ID·회차·단계 변화·사유·유효 시간만 |
| `outfoot_api` 권한 | `consultations`: 조회 열에 `version`·`updated_at`·`create_request_key` 추가(삭제 사유·삭제자는 여전히 제외), 추가는 ID·기관·환자·담당자·회차·요청 키만(단계는 기본값, 정책: 접수 단계·결론 없음·삭제 아님), 수정은 담당자·단계·버전만(정책: 논리삭제된 상담 제외, 행 잠금도 이 권한). `questionnaire_links`: 조회는 토큰 해시를 뺀 열만, 추가는 ID·기관·상담·토큰 해시·발급자·만료 시각만(정책: 폐기·제출 전 상태로만), 수정은 폐기 시각·폐기자·사유만(정책: 열린 링크만 폐기, 폐기를 되돌리거나 사유만 바꿀 수 없음), 삭제 없음. 제출 기록·해시 조회는 T07 |

- 회차 부여와 동시성(P37): 접수 트랜잭션은 요청자·담당자 직원 행(한 문장에서 ID 순서로 공유 잠금, 아래 "검토 보완")과 환자 행(`select … for update`)을 잠근 뒤 같은 요청 키를 찾고(같은 요청이면 그 상담을 돌려줌), 담당자가 사용 중 시술자인지 확인한 다음 삭제된 회차를 포함한 최대 회차 + 1을 계산해 넣습니다. 같은 환자의 동시 접수는 환자 행 잠금으로 차례로 처리되고, 화면이 본 다음 회차와 다르면 저장하지 않습니다(`SEQUENCE_CONFLICT`). 같은 요청 키의 동시 요청이 서로 다른 환자로 오면 `insert … on conflict (organization_id, create_request_key) where create_request_key is not null do nothing`이 하나만 남깁니다. 담당자 사용 중지(직원 행 수정)는 진행 중인 배정과 직렬화됩니다(공유 잠금).
- 링크 발급과 동시성(P39): 상담 행을 잠근 뒤 열린 링크를 잠그고(`for update of l`) 화면이 본 열린 링크와 비교합니다. 같으면 그 링크를 폐기하고 새 링크를 같은 트랜잭션에서 넣으며, 첫 발급이면 상담 단계를 접수 → 사전질문으로 바꾸고 버전을 올립니다. 재발급만 하면 상담 버전은 그대로입니다. 만료는 저장하지 않고 `expires_at <= now()`(트랜잭션 시각)로 판단합니다. 서버 역할의 수정 정책이 폐기·제출된 링크를 대상에서 빼므로 그런 링크는 행 잠금 조회에 나오지 않아, 폐기 요청은 잠금 조회가 비면 잠그지 않고 다시 읽어 "이미 폐기"로 답합니다(그 링크는 이 역할로 바꿀 수 없음).
- 검사: `npm run db:test`(pgTAP 214개 = 기존 164(T03·T05 권한 표를 T06 권한까지 반영해 갱신) + T06 50: 테이블·RLS·Data API 역할 차단, 서버 역할 열 권한·정책, 트리거 함수 실행 불가, 단계 전이·결론 변경 거부·논리삭제 무관, 요청 키 유일, 토큰 해시 형식·전역 유일·다른 기관 상담·발급자 거부·만료 시각·열린 링크 하나·폐기 기록 완결·폐기와 제출 동시 불가, 감사 작업·토큰 키 거부, 서버 역할로 접수·단계 지정 거부·다른 기관 환자 거부·요청 키 재전송 0행·버전 일치 단계 변경·삭제 상담 수정 0행·회차 변경 거부·건너뛰기 거부·링크 발급·해시 조회 거부·사유만 변경 거부·열린 링크 폐기·폐기 링크 수정 0행·제출 기록 거부·삭제 거부), `npm run db:check-access`(Data API 186건 차단·허용 0: 테이블 7개 × 역할 6종 × 조회·추가·수정·삭제, RPC 3개 × 6). 마이그레이션은 로컬 DB에 `supabase migration up`으로 적용했고(초기화 없음, 기관 1·직원 4·환자 5·상담 7·상담 유형 8·인증 사용자 4·링크 0·감사 0 보존), 같은 Postgres의 일회용 빈 데이터베이스에 마이그레이션 6개와 seed를 차례로 적용한 뒤 pgTAP 214개가 모두 통과하는 것을 확인하고 그 데이터베이스를 지웠습니다(2026-10-06, 임시 DB에는 Supabase와 같게 `extensions` 스키마와 Data API 역할의 사용 권한만 줌).

### 검토 보완: 최초 담당자·잠금 순서 (2026-10-06)

후속 마이그레이션 `20261006150000_t06_review_request_identity.sql`입니다(이미 적용한 T06 마이그레이션은 고치지 않음, 기존 행 보존, P37·P38 보완).

| 변경 | 내용 |
| --- | --- |
| `consultations.initial_practitioner_id` | 요청 키로 접수한 상담의 접수 때 담당자(UUID, 같은 기관 직원 복합 외래키 `consultations_initial_practitioner_fkey`). 이후 담당자 변경과 무관하게 바뀌지 않으며 같은 요청 키 재전송 판정(환자·최초 담당자·회차)에 씀. 요청 키가 있으면 반드시 있음(CHECK `consultations_request_key_initial_practitioner`). 요청 키 없는 seed·T06 전 상담은 null |
| 기존 행 채우기 | 요청 키가 있고 값이 없는 행만: 같은 트랜잭션에서 남긴 접수 감사(`CONSULTATION_CREATED`)의 `practitionerId` → 없으면 첫 담당자 변경 감사(`CONSULTATION_REASSIGNED`)의 `fromPractitionerId` → 없으면 현재 담당자. 감사 값은 UUID 형식이고 같은 기관 직원일 때만 씀. 채우는 문장 동안 수정 시각 트리거를 꺼 `updated_at`·`version`을 바꾸지 않음(끝나면 다시 켬). 로컬 DB의 요청 키 행은 0건이었고, 일회용 DB에서 합성 6건(감사 있음·변경 기록만·감사 없음·형식 오류·키 없음·다른 기관 직원)으로 기대값·수정 시각 보존·트리거 재활성을 확인 |
| `outfoot_api` 권한 | 최초 담당자 열의 조회·추가만(수정 없음 → 서버 역할은 바꿀 수 없음). 접수 정책 `consultations_insert_for_api`를 다시 만들어 "최초 담당자는 null이거나 접수 때 담당자와 같음"을 더함(기존 조건 유지). Data API 역할 권한 없음 |

- 잠금 순서(P38 보완): 상담 접수·담당자 변경·링크 발급·폐기는 트랜잭션의 첫 잠금으로 요청자와 배정 대상 직원 행을 한 문장(`… where u.id = any(…) order by u.id for share of u`, 정렬 뒤 잠금)에서 ID 순서로 공유 잠금하고, 그 뒤 환자 → 상담 → 링크 순으로 잠급니다. 직원 행을 나중에 따로 잠그지 않습니다. 계정관리(`lockAccounts`, 같은 기관 직원 ID 순서 `for update`, 직원 행만)와 같은 순서라 서로 기다릴 뿐 교착하지 않습니다(전에는 요청자를 먼저 잠그고 배정 대상을 뒤에 따로 잠가, 대상 ID가 관리자 ID보다 작을 때 사용 중지·역할 변경과 교착 `40P01`). 환자 쓰기(요청자 1명 → 번호 잠금·환자 행)도 직원 행이 먼저입니다. 확인: `npm run consultations:check-locks`(접수·담당자 변경 × 사용 중지·역할 변경 × 대상 ID 대소 × 먼저 잠그는 쪽 = 16경우, 실제 PostgreSQL에서 잠금 획득 순서를 관문으로 제어). 검사 자체의 실패 경로(2026-10-07 재검토 보완): 관문은 어떤 예외에도 열고, 최초 잠금 대기·관찰 쿼리·두 작업 완료 대기에 시간제한을 두며, 중단되면 다음 경우를 실행하지 않고 이 검사의 연결만 정리(대기 쿼리 취소·클라이언트 연결 닫음)해 열린 트랜잭션 0을 확인한 뒤에만 임시 데이터를 지웁니다. 연결 이름(application_name)에는 실행마다 고유한 실행 식별자를 넣고(`outfoot-lockcheck-<12자리>-consultation|account|owner`, ASCII 44바이트 이하라 63바이트 제한에 잘리지 않음), 관찰·열린 트랜잭션 집계·쿼리 취소는 이 실행의 이름과 정확히 같은 연결만 대상으로 해 다른 실행·다른 연결에 영향을 주지 않습니다(2026-10-07 재검토 보완).
- 검사: `npm run db:test` pgTAP 224개(T06 파일 60 = 기존 50 + 최초 담당자 열 형식, Data API 역할 권한 없음, seed null 유지, 요청 키만 있고 최초 담당자 없으면 거부, 다른 기관 직원 거부, 서버 역할의 다른 최초 담당자 거부·최초 담당자 변경 거부·담당자 변경 뒤 최초 담당자 유지, 접수 정책 조건. T05 파일은 조회 열 목록 갱신), `npm run db:check-access` 186건 차단·허용 0. 로컬 DB에 `supabase migration up`(초기화 없음), 일회용 빈 데이터베이스에 마이그레이션 7개·seed 적용 뒤 pgTAP 224개 통과·삭제.

## 공개 질문지 제출 (T07, 2026-10-07)

구현 제안 P40~P42입니다(고객 확정 아님). 마이그레이션 `20261007120000_t07_questionnaire_submissions.sql`(기존 행 보존, 앞선 마이그레이션은 고치지 않음).

| 변경 | 내용 |
| --- | --- |
| `questionnaire_submissions`(새 테이블) | `organization_id`, `consultation_id`(기관과 복합 외래키), `link_id`(같은 상담의 링크와 복합 외래키 — 링크에 `(consultation_id, id)` 유일 제약 추가), `definition_version`(형식 검사), `submission_key`(UUID, 같은 키 재전송 판정), `answers`(jsonb 객체, 서버가 검증·정리한 원답), `submitted_at`·`created_at`. 상담마다 1건·링크마다 1건(유일 제약). `updated_at`은 없음(불변). RLS 켜짐·Data API 역할 권한 회수 |
| 원답 불변 트리거 `questionnaire_submissions_no_update` | 모든 DB 역할의 수정을 거부(`23514`). 삭제는 서버 역할 권한이 없고 소유자만 가능(검사 정리) |
| 제출 조건 트리거 `questionnaire_submissions_check_link` | 추가 전에 같은 기관·같은 상담의 열린 링크(폐기·제출 전, `expires_at > now()`)이고 상담이 사전질문 단계·삭제 아님을 다시 확인(`23514`) |
| 링크 제출 트리거 `questionnaire_links_check_submission` | `submitted_at`은 그 링크의 제출 행이 있을 때만 기록하고, 기록한 뒤에는 바꿀 수 없음(`23514`) |
| 감사 행위자 | `audit_logs.actor_type`(`STAFF` 기본·`QUESTIONNAIRE_LINK`) 추가, `actor_user_id`는 직원일 때만 필수(CHECK), 링크 행위자는 `QUESTIONNAIRE_SUBMITTED`만. 작업·대상 종류에 `QUESTIONNAIRE_SUBMITTED`·`QUESTIONNAIRE_SUBMISSION` 추가, metadata 금지 키에 `answers`·`answer` 추가. 기존 행은 모두 `STAFF` |
| `outfoot_api` 권한 | 링크: 토큰 해시 조회(공개 경로의 유일한 입력)·제출 시각 수정 추가, 수정 정책을 "폐기와 제출 중 하나만 기록"으로 다시 만듦. 제출: 추가(ID·기관·상담·링크·버전·제출 키·원답)와 원답을 뺀 조회만, 수정·삭제 없음. 상담 유형: 환자 선택(`PATIENT_SELECTED`, 기록자 없음)만 추가. 감사: `actor_type` 추가 |

- 제출 트랜잭션(P42): 상담 행 공유 잠금(`for share`, 같은 상담의 링크 재발급·폐기가 쥐는 배타 잠금과 차례로 처리) → 링크 상태 다시 읽기 → 열린 링크 배타 잠금(`for update`, 서버 역할 정책이 폐기·제출된 링크를 빼므로 비면 다시 읽어 판단) → 제출 행 → 링크 제출 시각 → 환자 선택 유형 → 감사. 잠금 순서는 T06의 직원 → 환자 → 상담 → 링크와 같은 방향이고 직원·환자 행은 잠그지 않습니다. 상담 단계는 바꾸지 않습니다(사전질문 그대로, 방문 상담 전이는 T08).
- 기존 상담 호환(2026-10-08 검토 보완, P42 제안): 열린 링크 잠금을 얻은 뒤 기존 `PATIENT_SELECTED` 집합을 조회합니다. 비어 있으면 C01을 추가하고, 정확히 같으면 기록 시각을 포함해 기존 행을 재사용하며, 다르면 어떤 쓰기보다 먼저 409로 거부합니다. 원답과 유형 집합의 일치는 업무 API가 보장합니다. DB는 원답 UPDATE 금지와 서버 역할의 유형 UPDATE·DELETE 금지를 보장하지만 두 집합의 일치를 독립 트리거로 검사하지는 않습니다. 이번 보완은 기존 SELECT 권한을 사용하며 마이그레이션·GRANT·정책·seed 변경이 없습니다.
- 초기 구현 검사(2026-10-07): `npm run db:test` pgTAP 266개(6개 파일 = 기존 224(T03·T05·T06 권한 표를 T07 권한까지 반영해 갱신) + T07 42: 테이블·RLS·Data API 역할 차단·트리거 함수 실행 불가, 서버 역할 열 권한(원답 조회 없음·수정·삭제 없음), 만료·방문 상담 단계·폐기 링크 제출 거부, 다른 상담 링크 거부, 버전 형식·원답 객체 검사, 제출 없이 링크 제출 시각 거부, 서버 역할로 해시 조회·제출·링크 제출 기록·원답 조회 거부·제출 수정·삭제 거부·제출된 링크 폐기·다시 기록 0행·폐기와 제출 동시 거부, 환자 선택 유형 기록·시술자 확인 유형·기록자 열 거부, 링크 행위자 감사, 소유자도 원답 수정 불가, 제출 시각 변경 거부, 상담당 제출 1회, 감사 행위자·답변 키 제약, seed 보존), `npm run db:check-access` 228건 차단·허용 0(테이블 8개 × 역할 6종 × 조회·추가·수정·삭제, 함수 6개 × 6). 로컬 DB에 `supabase migration up`(초기화 없음), 일회용 빈 데이터베이스에 마이그레이션 8개·seed 적용 뒤 pgTAP 266개 통과·삭제.

## 개인정보

전화번호는 표시용 암호문과 중복검색용 정규화 해시를 분리하는 방식을 제안합니다(T05에서 P31로 구현, 위 "환자 데이터"). AI 요청에는 이름·전화·고객번호·생년 등 직접 식별정보를 넣지 않습니다. 이미지 저장 키에 환자 이름을 사용하지 않습니다.

## 방문 상담·원답 직원 조회 (T08, 2026-10-08)

- `visit_records`: 기관·상담·제출 ID·제출 정의 버전, 개정 version(상담별 1부터 연속), completion_state, confirmed_types, fields, additional_answers, confirmations, recorded_by, created_at. 저장마다 INSERT이며 기존 개정 UPDATE를 트리거로 거부합니다. outfoot_api는 필요한 열 SELECT·INSERT만 가능하고 UPDATE·DELETE는 불가합니다(소유자의 이번 합성 검사 정리는 가능). 원답·PATIENT_SELECTED에는 쓰지 않습니다. 확인 유형의 현재 표시값은 최신 방문 개정 우선, 없으면 기존 시술자 확인 유형 행을 사용합니다.
- confirmations는 문항 ID별 상태·확인값·정정 사유·메모와 문항별 confirmedBy/confirmedAt를 보관합니다. 새·변경된 확인만 서버의 직원/DB 시각으로 기록하고 동일 확인은 이전 시각·확인자를 유지합니다. 클라이언트가 확인자·시각을 보내면 계약에서 거부합니다. 개정 전체 저장자와 개별 확인자는 구분합니다.
- 잠금: 현재 직원 공유 → 상담 배타 → 기존 제출·최신 방문 조회 → 새 개정 추가 → 상담 version 증가(처음만 QUESTIONNAIRE→IN_VISIT) → 감사, 한 트랜잭션. API가 역할·상태·기관·담당자·입력·version을 검사하고 DB는 기관/제출 연결·기록자 활성/담당 권한·허용 단계·연속 개정·환자 원선택 포함을 추가 검사합니다. 문항 의미·분기·필수 검증은 공유 정의를 사용하는 API 책임이고 DB JSON 객체 제약과 구분합니다.
- 직원 원답 조회를 위해 기존 `questionnaire_submissions.answers` SELECT 열 하나를 추가했습니다. 공개 질문지 처리기는 기존 답변을 SELECT·응답하지 않습니다. 브라우저 Data API 역할은 신규 테이블·함수도 차단합니다. 상담 종결·분석검토·결론 변경은 계속 차단합니다.
- 마이그레이션: `20261008120000_t08_visit_records.sql`, `20261008130000_t08_review_audit.sql`. 첫 로컬 적용 뒤 pgTAP에서 기존 PATIENT_UPDATED의 필드-ID `fields` 감사와 제약 충돌을 찾아 보완했습니다. 초기 파일은 빈 DB 적용에서도 기존 감사가 허용되도록 정정했고 후속 파일은 이미 적용한 로컬 DB를 같은 최종 제약으로 맞춥니다(초기화·기존 행 변경 없음). VISIT_SAVED는 revision·completionState·fieldIds만 허용합니다.
- 기관 비활성화 직렬화 경계는 T05/T06과 같습니다. 기관 상태 확인을 통과한 진행 중 요청들은 반영될 수 있고 다음 요청은 거부합니다(T18B 운영 결정). 목록의 유형·주의 조건은 SQL에서 커서·LIMIT 전에 적용합니다. 주의 건수는 미제출·미지원 정의에서 null이며 0과 다릅니다.

## T09 파일 데이터 (2026-10-13, P46~P48 제안)

- media_assets: 기관/상담/원천(STAFF·QUESTIONNAIRE)/직원 또는 링크, requestKey·최초 업로드 속성·checksum·크기·MIME·치수·상태/버전·예약 만료, quarantine/final의 안정 저장 참조. 원본 파일명·서명URL은 저장하지 않습니다. PENDING→READY→REMOVED/REPLACED, 물리삭제 권한 없음. 같은 키를 다른 내용으로 쓰면409입니다.
- media_assessments·footprint_slot_records: 품질/사유와 좌우 촬영 불가 기록의 불변 개정·서버 기록자/시각. 최신값을 화면에 표시하며 이전 행은 보존합니다.
- 공개 사진의 submission_id는 같은 기관/상담/링크의 READY 사진을 제출 트랜잭션에서 한 번만 연결합니다. 질문지 원답과 연결은 불변이고 제출 뒤 공개 접근은 닫습니다. T07 제출 잠금은 상담 배타→링크 배타→파일 순서로 통일해 첨부 연결 중 잠금 승격을 피합니다.
- outfoot_api는 필요한 열 SELECT/INSERT·media_assets 상태/완료/제출 연결 열 UPDATE만, 새 테이블 DELETE·기존 원답/방문 UPDATE 없음. anon/authenticated/service_role의 업무 Data API 권한 회수 유지. Storage는 private buckets, 브라우저 직접 RLS 정책 추가 없음. 서버 키는 Auth Admin·Storage REST에만 사용하며 업무 쿼리는 전용 DB 역할 그대로입니다.
- 직원 상태 변경은 직원 공유 잠금과 직렬화합니다. 기관 행은 기존과 같이 잠그지 않아 이미 상태 확인을 통과한 진행 중 요청은 반영될 수 있습니다(T18B 운영 결정). 파일 완료·제거·교체·품질/슬롯은 상담 version을 올려 후속 분석 입력 오래됨에 연결하고 예약만으로는 올리지 않습니다.

## T10 분석 데이터 계약 (2026-10-14, P49~P51 제안)

T10 당시에는 DB 테이블·마이그레이션·RLS·GRANT를 추가하거나 변경하지 않았습니다. T10A 영구 저장은 다음 절에 기록합니다. 입력 스냅샷·정규화 결과·별도 시술자 보완은 TypeScript/Zod 계약과 메모리 값으로만 구현했습니다. 깊은 동결은 메모리 원본 보호이며 DB 불변 보존의 검증이 아닙니다.

- 입력 해시는 상담 version, 불변 원답 ID/정의 버전, 방문 version/완성 상태/확인 유형과 좌우 파일·품질·슬롯 개정을 포함합니다. 발도장 계약은 질문지 답변·방문 메모 전체를 복제하지 않고 해당 불변 개정을 참조합니다. AI 입력 묶음은 T13에서 별도로 정의합니다.
- 실제 이름·전화번호·서명 URL·요청 키·기록 시각/직원 표시명은 해시 입력에서 제외합니다. 품질/촬영 불가 사유는 입력에 포함하므로 자유텍스트의 개인정보를 자동 제거한다는 보장은 없으며 로그에 출력하지 않습니다.
- READY인 현재 발도장만 포함하고 교체/제거/PENDING은 제외합니다. 실제 파일 상태·체크섬/참조·품질·슬롯·방문 변경은 새 입력 해시를 만들고 과거 결과의 CURRENT/STALE을 다시 계산합니다.
- T10A에서 동일 트랜잭션의 현재 권한/기관/담당자·상담 상태 재확인, 입력 수집, 작업 ID/중복 키/스냅샷 불변 저장, 결과 원본 보존을 연결해야 합니다. 임의 본문 스냅샷과 dataOrigin으로 작업을 만들면 안 됩니다.
- 시술자 보완은 원본 analysisId와 입력 해시를 참조하는 별도 개정입니다. 권한·개정 번호·감사·불변 영구 저장은 해당 보완 API 연결 작업, 오래된 결과 확정 차단은 T13·T15에서 구현합니다. 서명 URL은 영구 참조가 아닙니다.

## T10A 영구 작업·실행 권한 (2026-10-14~15)

| 실제 테이블 | 보존 내용·변경 경계 |
| --- | --- |
| footprint_jobs | 기관/상담/요청자, 상담별 idempotencyKey와 정규화 요청, 불변 입력 스냅샷/해시/공급자 출처, 실행 상태·attempt/maxAttempts·runAfter·lockToken/lockedUntil·dispatchState, 원본 결과/실패 코드, retryOf/확인 시각. 생성 입력과 종결 원본을 트리거로 보호 |
| footprint_job_events | 작업/시도별 CREATED·CLAIMED·DISPATCHED·RECOVERED·RETRY_SCHEDULED·FINISHED, 오류 코드·서버 시각. UPDATE 불가, 업무 역할 DELETE 불가 |
| footprint_synthetic_approvals | 운영자가 합성임을 확인한 기관/상담/version/fixture. 현재 개정과 일치해야 SYNTHETIC. 임상 승인 표가 아님 |
| footprint_runner_calls | 내부 호출 nonce·발급/수락 시각. 성공 인증 때 일회 소비,1일 지난 행 정리. 키/서명 원문 없음 |

마이그레이션 `20261014120000`·`20261014121000`·`20261014122000`으로 구조·함수·RLS·열별 GRANT와 cron 비활성 기본값을 관리합니다. outfoot_api는 필요한 조회/작업 생성/감사만 가능하고 lockToken/lockedUntil 조회·상태/원본 수정·합성 승인 수정은 불가합니다. outfoot_worker는 로그인/직접 테이블 접근 없이 선점·전송·완료·안전한 재시도·nonce 함수만 실행합니다. Data API 역할과 authenticator는 이 역할을 맡을 수 없습니다. 기관/현재 권한은 기존 서버 경계에서 검사합니다.

작업 생성은 상담 version을 올리지 않습니다. 같은 키/같은 정규화 요청은 원본 작업을 반환하고 다른 내용은409, 진행 작업은 상담당 하나입니다. 조회는 최신 입력의 해시를 비교하며 원본 상태를 변경하지 않습니다. 보완 계약은 별도로 유지하며 이번에 보완 저장 테이블/편집 기능은 추가하지 않았습니다.

## T13 AI 영구 저장 (2026-10-15)

마이그레이션 `20261015120000_t13_ai_jobs.sql`, `121000_t13_ai_scheduler.sql`, `122000_t13_response_fence.sql`이 AI 전용 저장소를 추가합니다. ai_jobs는 입력 스냅샷/전체 해시/요청자/키/출처/시도/임대/dispatchState/결과/검증/retryOf/확인 시각을 보존하고 종결 후 불변입니다. ai_job_events는 추가 전용 실행 이력, ai_job_responses는 job당 최대1개의 원시 문자열·파싱값·검증 결과입니다. raw는64KiB 상한, outfoot_api/outfoot_worker SELECT 권한이 없습니다. 결과 CAS 성공 뒤 같은 트랜잭션에서 raw를 넣어 실패 시 함께 롤백합니다.

ai_synthetic_approvals는 기관·상담·현재 version·fixture 승인으로 DB 운영자만 수정합니다. ai_runner_calls는90초 서명 nonce 일회 소비 표입니다. 업무 API는 필요한 열 조회/작업 생성만, outfoot_worker는 최소 security-definer 함수만 허용합니다. 직접 Data API 역할에 권한을 주지 않습니다. 감사 AI_JOB_REQUESTED/AI_JOB_RETRIED는 원문 없이 jobId/inputVersion/retryOf만 남깁니다. 개념 AiAnalysisRun은 이 AI 전용 표로 구현했으며 발도장 결과 표와 섞지 않습니다.
