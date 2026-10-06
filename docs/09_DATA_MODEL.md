# 데이터베이스 설계 기준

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
| QuestionnaireSubmission | consultationId, definitionVersion, consentVersion, sourcePayload, submittedAt |
| QuestionnaireAnswer | submissionId, questionId, originalValue. 제출 후 불변 |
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

`questionnaire_definition`은 MVP에서 DB 편집 화면이 필요하지 않습니다. 코드 JSON 파일의 버전을 제출 스냅샷에 저장합니다.

## 값과 상태

- 역할: `PRACTITIONER`, `ADMIN`.
- 관심유형: `NAIL`, `PAIN_INSOLE` 복수값.
- 방향: `LEFT`, `RIGHT`; 발가락 번호 1~5. 여러 발은 행 또는 명시적 배열로 저장합니다.
- 결론: `CARE_PLANNED`, `NEEDS_MORE_INFO`, `REFER_MEDICAL`, `ON_HOLD` 제안.
- 외부작업: `QUEUED`, `RUNNING`, `SUCCEEDED`, `FAILED`, `NOT_CONFIGURED`, `OUTCOME_UNKNOWN`(외부 호출 성공 여부 불명, 자동 재호출 안 함), `STALE`.
- 측정값 상태: `MEASURED`, `ESTIMATED`, `NOT_PROVIDED`, `NOT_MEASURABLE`, `NOT_APPLICABLE`.

DB의 null만으로 상태를 추측하지 않습니다. 0은 실제 값일 때만 저장합니다.

## 불변·개정 정책

제출된 환자 원답, 분석 실행 입력 스냅샷, AI 원본, 확정 리포트 개정은 불변입니다. 정정은 새 확인값·실행·개정을 만듭니다. 상담 입력이 바뀌면 그 이전 입력 해시를 사용한 분석을 `STALE`로 계산합니다.

삭제는 관리자만 수행하며 상담을 논리삭제하고 사유·행위자를 기록합니다. 실제 개인정보 파기는 보유정책 O07에 따라 별도 작업으로 처리합니다. 관리자 삭제 버튼이 즉시 모든 백업에서 지우는 것처럼 표시하지 않습니다.

## 사용자 ID 매핑

업무 사용자 ID(`User.id`)와 인증 사용자 ID(`User.authUserId`, 현재 Supabase `auth.users.id`)를 분리합니다. 업무 테이블의 작성자·담당자·확정자·감사 행위자는 업무 사용자 ID를 참조합니다. 인증 체계를 바꾸거나 AWS로 옮길 때 `authUserId`만 다시 연결하면 업무 이력은 그대로 남습니다. 이식성을 위해 업무 테이블에서 Supabase 전용 `auth` 스키마로 외래키를 걸지 않고, 매핑 일치는 서버 처리와 정기 점검으로 확인합니다.

## PostgreSQL·Supabase 사용 원칙

- 테이블·인덱스·제약·DB 함수·트리거·RLS 정책·GRANT는 모두 `supabase/migrations`의 SQL로 관리합니다. 대시보드에서만 바꾼 설정을 남기지 않습니다.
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

- 회차 번호는 삭제되지 않은 상담 사이에서만 유일합니다(부분 유일 인덱스). 삭제 후 번호 재사용 여부는 T06에서 정하며 이 제약은 두 정책을 모두 허용합니다.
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
- 조회: 목록은 최근 등록순 커서(등록 시각을 마이크로초까지 담은 값 + ID), 이름은 부분 일치(LIKE 특수문자 이스케이프), 전화번호는 조회 해시 완전 일치입니다. 목록·후보 행의 최근 상담·회차 수·최근 담당자는 삭제되지 않은 상담 기준입니다. 환자 상세의 회차는 삭제되지 않은 상담만, 회차 내림차순입니다.
- 검사: `npm run db:test`(pgTAP 164개 = 기존 124(T03 권한 표를 T05 권한까지 반영해 갱신) + T05 40: 값 제약·평문/형식 밖 번호 거부·감사 대상과 개인정보 키 거부·서버 역할 열 권한·정책·잠금 함수 실행·버전 불일치 0행·삭제 환자 수정 0행·기관/삭제 상태 변경·삭제 거부), `npm run db:check-access`(Data API 156건 차단·허용 0, 새 테이블 없음). 마이그레이션은 로컬 DB에 `supabase migration up`으로 적용했고(초기화 없음, 기관 1·직원 4·환자 5·상담 7·상담 유형 8·인증 사용자 4·감사 0 보존), 같은 Postgres의 일회용 빈 데이터베이스에 마이그레이션 5개와 seed를 차례로 적용한 뒤 pgTAP 164개가 모두 통과하는 것을 확인하고 그 데이터베이스를 지웠습니다(2026-10-05).

## 개인정보

전화번호는 표시용 암호문과 중복검색용 정규화 해시를 분리하는 방식을 제안합니다(T05에서 P31로 구현, 위 "환자 데이터"). AI 요청에는 이름·전화·고객번호·생년 등 직접 식별정보를 넣지 않습니다. 이미지 저장 키에 환자 이름을 사용하지 않습니다.
