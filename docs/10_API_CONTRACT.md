# API 계약 초안

## AI 종합분석 · 2026-12-01

같은 기관의 사용 중 직원은 `GET /consultations/:id/care-analysis`로 최신 실행과 저장 상태를 조회한다. 응답은 저장된 시술자 의견, 개정 번호, 저장 시각, 입력 일치 여부와 요청 가능 여부를 제공한다. 담당 시술자의 `POST /consultations/:id/care-analysis`는 `requestKey`와 `previousRunId`를 받는다. 사전질문 제출·방문 기록 완료·접근 권한을 검사하고 실행을 예약한 뒤 DB 트랜잭션 밖에서 OpenAI를 호출한다. 같은 요청 키 재전송은 새 호출을 만들지 않는다. 다른 탭에서 시작한 실행이 있거나 기준 실행이 달라졌으면 409를 반환한다. 전송 후 응답 유실 또는 서버 중단으로 실행 예약 후 3분이 지난 경우 결과 불명(OUTCOME_UNKNOWN)을 표시하며 시술자의 재분석 요청으로만 다음 실행을 시작한다.

`PUT /consultations/:id/care-analysis/opinion`은 최신 실행의 `runId`, `saveVersion`, `opinion`(최대 4,000자)을 받는다. 입력이나 실행이 바뀌었으면 409를 반환한다. 같은 개정·같은 의견의 직전 저장을 재전송하면 저장된 결과를 돌려준다. 인쇄 직전 웹이 현재 실행 ID·저장 개정·입력 일치 여부를 다시 조회한다. 저장소는 Node PostgreSQL 마이그레이션 `0021_care_analysis_runs.sql`을 사용한다.

## 방문상담 저장 · 2026-11-30

`PUT /consultations/:id/visit`은 방문 유형별 필수 기록으로 완료할 수 있다. 주의 응답이 있거나 방문에서 상담 유형을 추가해도 사전질문 재작성·문항별 확인·메모를 완료 조건에 넣지 않는다. 새 방문 기록은 `additionalAnswers`와 `confirmations`를 빈 객체로 보내며, 기존 기록을 편집할 때는 해당 유형의 저장된 이력을 유지한다. 주의 응답의 표시와 방문 기록 완료 여부는 독립적이다. 의료기관 우선·보류 선택 시 완료에 필요한 추가 필드는 진행 이유(`V10_REASON`)와 안전 안내(`V10_SAFETY`)다.

## 공개 질문지 수정 제출

이번 상담이 미제출 상태인 유효한 링크를 열었을 때, `initialAnswers`는 같은 기관·같은 고객의 이전 회차에서 가져온 편집 가능한 답변이다. 서버가 회차 번호와 질문지 버전을 확인한다. 이전 회차의 식별자·사진·동의·제출 개정은 전달하지 않는다. 이 값을 사용해 처음 제출할 때도 일반 첫 제출과 같은 본문을 보낸다.

`POST /public/questionnaire/open`은 사전질문 단계의 유효한 링크에 최신 제출이 있을 때 `revision: { version, answers }`를 추가한다. 수정 제출은 `POST /public/questionnaire/submit`에 새 `submissionKey`와 조회한 `expectedSubmissionVersion`을 보낸다. 저장된 버전이 달라지면 `409 VERSION_CONFLICT`, 동일 링크·키 재전송은 유효기간 내 기존 처리 결과와 `created=false`다. 고객 식별 정보는 응답에 포함하지 않는다. 새 링크의 유효 기간은 한국시간 발급 시각부터 달력 기준 1개월이다.

## UI Task23 3단계의 기존 계약 소비 · 2026-11-06

이번 단계는 웹 표시/초점/재시도 조건만 보완했으며 서버·공유 DTO·SQL·권한 변경은 없다. 기존 상담 검색 재시도는 마지막 요청 조건을 재사용하고 검색 원문을 URL에 넣지 않는다. 사진 순번은 UI 접근성 이름에만 쓰며 서버 ID/요청/감사에 새 필드를 추가하지 않는다. P12는 환자가 알고 있는 값이고 측정 DTO로 전환하지 않는다. 질문 정의 v1·제출 키/잠금·원답 보존은 그대로다.

Task9 단계 요약, Task16 작업함/queue 검색, Task21 GET /admin/attention의 현재 계약을 화면이 소비한다. 관리자 요약은 INACTIVE 직원(역할 무관)의 첫50건과 nextCursor 기반 하한 의미를 유지하고 전용 건수 조회를 추가하지 않는다. Task16 실제 SQL4/4 증거를 API/Auth 업무·환자 목록 페이지·경합/연결 장애 통과로 확대하지 않는다. Task23 4·5단계의 실제 환경 검수는 미실행이다.

## M06C 복원 후 API 검증 · 2026-10-18

공개 복원/수입 HTTP 경로와 새 업무 DTO는 추가하지 않는다. 복원 gate는 로컬 관리 도구 책임이며 기존 live/health/ready의 의미와 businessReady=false를 바꾸지 않는다. 복원된 기존 계정의 새 로그인·현재 권한·전화번호·파일·현재/이전 최종 DTO·삭제 이력·STALE 차단을 실제 Node API로 확인했다. 파일/키 누락을 정상 빈 자료로 바꾸지 않는다. [실제 검사와 기존 증거 구분](36_RESTORE_LOCAL.md).

## M06A 생존 확인과 컨테이너 연결

Node 전용 GET `/api/v1/live`는200 `{data:{alive:true,runtime:"node"}}`, no-store다. 의존성을 조회하지 않으며 컨테이너 내부 authority에서도 사용할 수 있다. 이 예외는 GET의 정확한 경로만 적용하며 `/me`, `/auth/*`, `/health`, `/ready`, 업무 쓰기의 고정 Origin/Host 검사에는 적용하지 않는다. 기존 오류 DTO/메서드/본문 제한은 유지한다. Docker healthcheck는 설정된 PORT의 live를 사용하고 `/ready`는503/businessReady=false 그대로다.

S3 서버 설정의 선택적 `publicEndpoint`는 브라우저 서명용 HTTPS 주소다. 기존 미설정 시 endpoint 사용과 호스트 loopback 예외는 유지한다. 웹/API DTO로 endpoint/key를 받지 않고 서명 뒤 주소를 바꾸지 않는다. Node 업로드/권한/READY/불변 참조 계약은 M04B 그대로다. [TLS/권한/검증](34_DOCKER_LOCAL.md).

## M05 Node 작업 실행 연결 · 2026-10-17

기존 발도장/AI 생성·조회·수동 재시도 DTO와 상태 코드는 유지하며 API 요청이 끝난 뒤 별도 Worker가 처리한다. Node API의 `FOOTPRINT_MOCK_ENABLED`/`AI_MOCK_ENABLED`는 기본false, 명시 설정과 서버 합성 승인만으로 mock을 허용한다. 실제 공급자 없음의 NOT_CONFIGURED와 저장된 mock의 CONFIG_BLOCKED를 구분한다. production mock은 거부한다.

새 실행 HTTP endpoint는 없다. 기존 `/internal/*-jobs/run`은 Node에서 직원·익명 모두 거부한다. Worker 시작만으로 `/ready`가 정상/전체 업무 준비가 되지 않으며 별도 프로세스 상태를 집계하지 않는다. 입력·결과의 MOCK·UNREVIEWED_DRAFT·CURRENT/STALE·UNKNOWN과 원본 재시도 이력을 유지한다. [실행·검증](33_NODE_WORKER_LOCAL.md).

## M04B Node 파일 전송 계약 · 2026-10-17

Node 전용 POST `/consultations/:id/media/transfer`는 `{mediaId,base64}`, POST `/public/questionnaire/media/transfer`는 `{token,mediaId,base64}`를 strict 계약으로 받는다(`/api/v1` 기준). 예약 응답 `transport?: NODE_JSON`은 Node일 때 명시한다. URL은 기존 응답 호환용이며 Node 웹은 자체 경로로만 전송한다. 원래 Supabase route table에는 전송 경로를 추가하지 않았다.

14MiB wire/10MiB 실제 디코딩/20초/동시2건 제한과 기존 쿠키·Origin/공개 body 토큰 경계를 적용한다. 전송 응답은 PENDING 파일이며 기존 complete API가 검증·READY를 확정한다. 크기/형식/체크섬 오류는400, 닫힌 예약/상태는 기존 오류 의미, 저장소/DB 장애는 오류로 반환하고 빈 파일·미저장으로 단정하지 않는다. 조회·동일 키 재확인도 현재 권한을 검사한다. 최종 signed GET은60초 이내다. [불변 참조·오류/복구·health 의미](32_NODE_MEDIA_LOCAL.md).

## M04A S3 포트 검사 · production API 변경 없음

S3 어댑터의 서버 전용 반환 타입은 기존 url/expiresAt 외 `method:PUT`, `headers:{if-none-match:*}`를 포함한다. 조건부 헤더가 실제 서명 대상이며 브라우저가 그대로 보내야 한다. **공용 media 응답·웹 업로드는 아직 변경하지 않았으므로 기존 경로에 바로 주입하지 않는다.** M04B에서 필요한 최소 DTO/전송 확장을 검증한다. URL2시간과 예약30분은 다른 의미다. MIME/checksum/10MiB는 완료 시 실제 바이트 검사이며 서명 PUT의 사전 크기 제한은 미충족이다. final 읽기는1~60초, 권한 판단은 향후 업무 API 책임이다. 현재 production 파일 경로·분석 참조 계약은 그대로다. [포트·오류·M04B 설계](31_S3_STORAGE_LOCAL.md).

## M03D 과거 감사 DTO · 2026-10-17

기존 관리자 audit/search에 AUTH_ARCHIVE source와 strict archive provenance DTO를 추가한다. cursor는 발생시각/내부 ID/source, 직접 원문 metadata/targetAuthId는 반환하지 않는다. 과거 coverage는 당시 사건 범위이고 native authenticationCoverage와 구분한다. 최근 로그인은 NODE_LOGIN_AUDIT만 유지한다. 공개 수입 API는 없다. [계약·HTTP 검증](30_AUTH_ARCHIVE_LOCAL.md).

## M03C Node 관리자 변경·조회 계약

기존 `/api/v1/admin/users` 및 사용자별 변경/`password-reset`/`provisioning` 경로를 재사용한다. Node 변경 요청에는 UUID `Idempotency-Key`가 필수다. 같은 기관·행위자·키/정규화 내용은 완료 결과 재전송, 다른 내용은409 REQUEST_KEY_REUSED이며 현재 관리자 권한을 다시 확인한다. 최초 credential 응답은 기존 문자열, 완료 replay는 `temporaryPassword:null, credentialDelivery:"NOT_REDELIVERABLE"`이다. UPDATE replay는 `replayed:true`로 현재 상태 재조회를 요구한다. 원래 Supabase는 키를 필수화하지 않는다.

`/admin/records/audit/search`와 `/admin/recent-logins`의 새 출처는 NODE_BETTER_AUTH/NODE_LOGIN_AUDIT다. audit cursor에 source를 포함해 시각/UUID 충돌을 구분한다. PASSWORD_FAILURES/UNVERIFIED는 D31 제한 범위이고 실패0건·상시 전달 보장이 아니다. 이벤트별 허용 DTO·현재 관리자 검사·발생 당시 기관을 유지한다. [세부 오류/재전송·검증](29_NODE_ACCOUNTS_LOCAL.md). 아래 M03B의 관리 미연결 설명은 당시 기록이다.

## M03B 같은 출처 인증 계약 · D33

- `POST /api/v1/auth/change-password`: 임시 비밀번호 상태인 현재 직원 본인의 변경. 같은 출처 HttpOnly 쿠키와 그 세션의 `x-outfoot-session`을 요구한다. JSON 본문은 `currentPassword`, `newPassword` 두 값이다. 새 비밀번호는 10~128자이며 현재 값과 달라야 한다.
- 성공 `200 {"data":{"ok":true}}`: 비밀번호 해시 변경·임시 표식 해제·모든 기존 세션 폐기·`USER_PASSWORD_CHANGED` 감사가 한 트랜잭션에서 끝난다. 새 비밀번호로 다시 로그인한다. 오류는 본문 오류 `400 VALIDATION_ERROR`, 기존 비밀번호 불일치 `400 INCORRECT_PASSWORD`, 세션 무효 `401 AUTH_INVALID`, 비활성 `403 ACCOUNT_DISABLED`, 임시 상태 아님 `409 INVALID_STATE`다. 비밀번호·해시는 응답과 감사에 포함하지 않는다.
- PostgreSQL `0015_staff_temporary_password_change.sql` 적용과 Node API/웹 재빌드가 필요하다.

Node 정식 경로는 `/api/v1/auth/login` POST, `/api/v1/auth/session` GET, `/api/v1/auth/logout` POST다. login strict DTO는 P24 loginId/password, 응답은 `{data:{ok:true}}`와 HttpOnly cookie다. session은 null 또는 authUserId/sessionId/expiresAt/lastLoginAt/authenticationCoverage만 반환한다. 토큰·내부 인증 이메일·해시는 반환하지 않는다. logout의 선택 sessionId는 다른 새 세션을 지우지 않는 비교값이다. `/me`는 기존 DTO와 현재 업무 권한을 유지한다.

비밀번호·사용 불가/매핑 거부는 일반401, Auth/DB/필수 감사 장애는503이며 실패0건/익명 정상으로 바꾸지 않는다. 현재 인증 후 업무 상태 부족은 기존403이다. 미연결 Auth 설정은503, 비허용 Auth 경로404/메서드405, 잘못된 JSON·strict 필드400(4KiB), admission 제한429, 출처 거부403이다. 응답은 no-store이고 안전한 code/requestId만 오류에 남긴다. 실제 쿠키+서버 DB 확인 뒤 `x-outfoot-session` 비교만 허용하며 해당 헤더는 인증 수단이 아니다. 기존 Bearer 토큰을 Node에서 대체 인증으로 받지 않는다.

health의 Auth CONFIGURED는 실제 연결 검사 결과이며 Storage/Worker 또는 전체 업무 준비를 뜻하지 않는다. 기존 `/api/auth` 후보 경로는 채택하지 않았다. 관리자 계정관리·전체 audit/logins 조회는 M03 후속이며 0건으로 대체하지 않는다. [설정·Origin·CSRF·쿠키·검증](28_NODE_AUTH_LOCAL.md).

## D32 호출 경계 전환 · M01 HTTP 기반 / M02A 독립 DB

현행 기준 주소/직원 Bearer 인증/공개 링크·내부 실행 계약은 아래 기록대로 유지 중입니다. 목표는 Node 웹 서비스의 같은 출처 `/api/v1` 업무 API와 별도 인증 경로(`/api/auth` 후보)입니다. Zod 업무 DTO·오류/요청 ID·버전/idempotency·권한·입력 최신성 규칙은 보존합니다. 라우트별 migration 전후 계약 비교가 필요하며 URL만 바꿔 인증 전환을 완료하지 않습니다.

M03의 DB 세션 쿠키 후보는 CSRF·Origin·안전한 쿠키/프록시 검사와 매 요청의 현재 업무 사용자 확인을 요구합니다. 공개 질문지 토큰은 기존처럼 본문/fragment 경계를 유지하고 직원 인증 쿠키로 대체하지 않습니다. 관리자 Auth 기능은 업무 권한을 거친 서버 호출로 제한합니다. 과거 `source=AUTH_HOOK`는 보존하고 새 인증 사건은 실제 수집 출처로 버전된 허용 DTO를 정의합니다. D31 제한 범위·미확인 상태를 전체 성공/실패 수집 완료로 바꾸지 않습니다.

M05 이후 작업 실행은 비공개 Worker에서 호출하고 기존 HMAC/nonce 내부 경로를 무인증 Node URL로 옮기지 않습니다. M01의 health는 미연결 설정을 표시하며 생존과 준비 상태를 구분합니다. 정적 SPA fallback은 `/api/*` 오류를 가리지 않아야 합니다. [전환 영향](24_RAILWAY_TRANSITION.md#현재-구현과-전환-영향)·[인증 게이트](24_RAILWAY_TRANSITION.md#인증-후보와-선택-전-검증).

## M01 Node 실행 상태 (업무 미연결)

별도 loopback 기준 주소 `http://127.0.0.1:5181/api/v1`입니다. 공유 `ApiRuntime`은 `supabase-edge | node | test`이고 기존 health 필드/오류 DTO는 유지합니다. 유효한 기본 설정에서 `GET /health`의 `data.runtime=node`, `auth/database/storage=NOT_CONNECTED`입니다. `ok:true`와 AI 모드 값은 응답/설정의 의미이며 실제 연결·업무 준비·공급자 성공이 아닙니다.

설정 누락/형식 오류는 기존 CORS 검사 순서에 따라 500 CONFIG_INVALID입니다. 직원 경로/공개 질문지·파일 등은 서비스 미연결로 거부하고, `POST /internal/{ai-jobs,footprint-jobs}/run`은 인증 처리기를 주입하지 않아 403 FORBIDDEN입니다. Node는 기존 Supabase로 proxy/fallback하지 않습니다. 404/405/Allow·본문 제한·서버 생성 requestId·no-store를 보존합니다. HTTP 변환/파싱 오류도 400 VALIDATION_ERROR 또는 500 INTERNAL_ERROR DTO이며 입력·예외 원문을 내보내지 않습니다. 본문 검사 전 미연결 거부가 우선인 기존 업무 경로를 테스트 편의로 열지 않습니다. [P71/실제 HTTP 검증](24_RAILWAY_TRANSITION.md#m01-node-진입점-구현검증--2026-10-16).

M02A는 SQL 기반만 추가했으며 위 Node health/미연결 거부 동작은 바꾸지 않았습니다. 새 DB의 admin_records audit/logins는 M03 전까지 SQLSTATE0A000 AUTH_NOT_CONNECTED이며 HTTP에 연결하지 않았습니다. 이후 M02B는 DB 연결 확인과 인증/업무 readiness를 분리했으며 기존 오류 DTO를 유지합니다. [DB 경계](25_POSTGRES_LOCAL.md).

## M02B Node 관측/준비 상태

`GET /api/v1/health`는 기본 설정 유효 시200 liveness이며 선택적 `data.runtimeChecks`를 추가합니다. database는 `{state,checkedAt}`으로 실제 identity/역할/schema·권한 probe를 보고하고 미설정/무효/연결/장애/timeout/권한/schema/대상 불일치를 구분합니다. auth/storage는 NOT_CONNECTED, businessReady=false입니다. 기존 integrations=CONFIGURED는 설정 존재 의미로 실제 연결 성공과 구분합니다. 기본 설정 오류는 기존500 CONFIG_INVALID입니다.

Node 전용 `GET /api/v1/ready`는 `{data:runtimeChecks}`, 현재503/no-store입니다. 기존 Supabase/test health의 필수 필드는 바꾸지 않았습니다. 직원 인증 미구성500·내부 실행403·공개/파일 미주입을 유지하며 테스트 principal은 production에 없습니다. 정적 fallback은 API404/405/오류를 덮지 않습니다. 자세한 상태값/제한은 [실행 계약](26_NODE_POSTGRES_LOCAL.md#상태-계약과-production-차단)을 따릅니다.

## T16 현재 연결 · 2026-10-16

T16 POST /admin/records/consultations/search, /admin/records/audit/search, /admin/records/consultations/:id/history, GET /admin/recent-logins와 DELETE /consultations/:id를 연결했습니다. 삭제 본문은 version/idempotencyKey/reason, 조회는 허용 DTO와 시각+UUID cursor입니다. 같은 키 최초 응답 재생에도 현재 ADMIN 권한을 확인하고 다른 요청409 REQUEST_KEY_REUSED, 이미 삭제된 다른 키409 INVALID_STATE입니다. history itemId/visitVersion은 지정 상담 소속과 현재 관리자 권한 아래 정확한 개정을 반환합니다.

D31 감사 응답의 `authenticationCoverage=PASSWORD_FAILURES`는 제한된 비밀번호 실패 조회 범위입니다. `passwordFailureCollection={runtimeStatus:UNVERIFIED,lastCollectedAt:null|ISO시각}`를 필수로 동반합니다. 현재 훅 활성/건강 상태를 주장하지 않으며 SUCCESS_ONLY 응답에는 이 필드가 없습니다. LOGIN_FAILED는 source=AUTH_HOOK/result=FAILED/actorType=UNVERIFIED, actorId/actorName/consultationId=null, entityType=APP_USER·entityId=대상 업무 사용자입니다. 허용 요약은 고정 reason=PASSWORD_MISMATCH와 collectedAt뿐입니다. 수집 RPC는 업무 API로 공개하지 않으며 최근 로그인은 기존 Auth login 성공 근거만 사용합니다. 상태는 **DONE(로컬 구현·검증, D31 범위)**이며 [구현·API·검증·제한](23_ADMIN_RECORDS_LOCAL.md#d31-결정-후-종료-검증--2026-10-16)을 따릅니다. T16 종료 당시 다음 작업을 대기했으며, 현재 전환 M02 완료 뒤 M03은 대기합니다. 아래 과거 단계 기록은 당시 근거로 보존합니다.


T15 로컬 API(2026-10-16): `GET /consultations/:id/final-reports`, `PUT /consultations/:id/final-report-draft`, `POST /consultations/:id/final-reports`, `GET /consultations/:id/print-view`, `GET /consultations/:id/print-view/:revisionId`를 연결했습니다. 요청에 idempotencyKey·version·draftVersion·baseRevisionId, 확정에 reviewed=true가 필요하며 확정 본문에 편집 내용을 주입할 수 없습니다. 동일 요청 재전송은 기존 응답, 내용 재사용/CAS 충돌은409, 권한은 현재 DB로 재검사합니다. 클라이언트 hash/dataOrigin/확정자/시각을 신뢰하지 않습니다. 인쇄는 고객 전용 strict DTO입니다. [계약·상태·권한 상세](22_FINAL_REPORTS_LOCAL.md).

업무 API는 Supabase Edge Function `api` 하나가 처리하며(D25·P18) 기준 주소는 `<SUPABASE_URL>/functions/v1/api/v1`입니다(웹 설정 `VITE_API_BASE_URL`). 아래 경로는 이 기준 주소 뒤에 붙습니다. JSON 응답은 `{ data, meta }`, 오류는 `{ error: { code, message, fieldErrors?, requestId } }` 형태이며 공용 Zod 계약(`packages/contracts`)으로 서버·웹이 함께 검증합니다. 목록은 cursor 또는 page 기반 중 하나로 초기 구현에서 통일합니다(T05에서 커서 방식으로 정함, P32).

현재 구현은 `GET /health`(공개), `GET /me`·관리자·환자·상담·원답/방문(T03~T08, 직원), 공개 질문지 open/submit(T07, 링크 토큰), T09 직원 파일·공개 질문지 파일 경로와 T10A 발도장 및 T13 AI 작업 생성/조회·내부 실행 경로입니다(아래 각 절). 상태 확인의 인증·DB·Storage `CONFIGURED`는 필요한 설정이 주입됐다는 뜻이며 실연결 점검은 아닙니다. Storage는 로그 보호 설정까지 확인돼야 CONFIGURED이고 그렇지 않으면 NOT_CONNECTED, AI는 mock/disabled입니다. T13 AI mock·T15 최종확정·T16 관리자 경로도 위 구현 기록대로 연결돼 있습니다. 실제 AI·시술자 보완 편집 등 미구현 범위는 작업표를 따릅니다.

### GET /me (T03 1단계 구현)

요청한 직원 자신과 소속 기관만 돌려줍니다. 역할·상태는 업무 DB 현재 값이며, 인증 사용자 ID(`authUserId`)는 내보내지 않습니다(`meResponseSchema`).

```json
{ "data": {
  "user": { "id": "<업무 사용자 ID>", "loginId": "practitioner.kim", "displayName": "시술자 김", "role": "PRACTITIONER", "status": "ACTIVE", "passwordChangeRequired": false },
  "organization": { "id": "<기관 ID>", "name": "OUTFOOT 합성 기관" }
} }
```

| 상황 | 응답 |
| --- | --- |
| 정상(사용자·기관 활성) | 200, 위 형식. `status`는 항상 `ACTIVE` |
| `Authorization` 없음·Bearer 형식 아님·서명/만료/발급자/대상 검증 실패·업무 사용자 미연결 | 401 `AUTH_INVALID`, `WWW-Authenticate: Bearer` |
| 업무 사용자 또는 기관 비활성 | 403 `ACCOUNT_DISABLED` |
| 함수에 직원 인증 설정(`SUPABASE_URL`·`SUPABASE_DB_URL`·`AUTH_JWT_ISSUER`)이 없음 | 500 `CONFIG_INVALID` |
| 검증 키(JWKS)·업무 DB 조회 자체 실패 | 500 `INTERNAL_ERROR`(로그아웃 사유로 쓰지 않음) |

`passwordChangeRequired`는 값만 전달하며 강제 변경 방식은 O13 전이라 화면에서 강제하지 않습니다.

### 관리자 계정관리 (T03 후속 구현, 구현 제안 P28~P30)

공용 계약: `packages/contracts`의 `adminUserPaths`·`adminUserSchema`·`adminUserListResponseSchema`·`adminUserCreateRequestSchema`·`adminUserUpdateRequestSchema`·`adminPasswordResetRequestSchema`·`adminUserMutationResponseSchema`·`adminUserCredentialResponseSchema`·`adminProvisioningCancelResponseSchema`. 서버 규칙: `packages/api-core/src/modules/admin`.

- 권한: 모든 경로는 직원 인증 후 업무 DB 현재 역할 `ADMIN`만 처리합니다(경로 표 `roles: ["ADMIN"]`, 시술자 `403 FORBIDDEN`, 사용자·기관 비활성·생성 미완료 `403 ACCOUNT_DISABLED`). 변경 경로는 트랜잭션 안에서 요청자·대상 행을 잠근 뒤 요청자의 기관·사용 상태·ADMIN을 다시 확인합니다. 대상 기관은 요청자의 업무 DB 기관이며, 본문의 기관 ID·정의하지 않은 항목은 `400 VALIDATION_ERROR`로 거부합니다(JWT 역할 클레임·본문 역할은 권한 근거가 아님). 다른 기관 사용자·없는 ID·UUID가 아닌 ID는 `404 NOT_FOUND`입니다.
- 응답의 사용자(`AdminUser`): `id`(업무 사용자 ID), `loginId`, `displayName`, `role`, `status`(`PENDING`·`ACTIVE`·`INACTIVE`), `passwordChangeRequired`, `authSyncRequired`, `version`, `createdAt`. 인증 사용자 ID 등 내부 식별자는 담지 않습니다. 최근 로그인 시각은 아직 제공하지 않습니다.
- 임시 비밀번호(`temporaryPassword`)는 생성·초기화·생성 이어서 하기 응답에 한 번만 담기고 다시 조회할 수 없습니다. 서버는 저장·기록하지 않으며 응답은 `cache-control: no-store`입니다.

| 메서드·경로 | 요청 본문 | 성공 응답 `data` | 주요 오류 |
| --- | --- | --- | --- |
| GET `/admin/users` | 없음 | `{ users: AdminUser[] }` 요청자 기관만(생성일·아이디 순) | 401·403 |
| POST `/admin/users` | `{ loginId, displayName, role }` — `loginId`는 서버가 공용 규칙(P24)으로 정규화 후 검사, `displayName` 1~40자(앞뒤 공백 제거) | 201 `{ user, temporaryPassword }` | 400 `VALIDATION_ERROR`(`fieldErrors`), 409 `LOGIN_ID_TAKEN`(기관과 관계없이 전역 유일), 409 `ACCOUNT_PROVISIONING_INCOMPLETE`(같은 아이디의 끝나지 않은 예약), 409 `AUTH_ACCOUNT_CONFLICT`(인증 서버가 `email_exists`이고 예약 ID를 다시 조회해 사용자가 없을 때 = 다른 사용자가 이메일 보유 → 그 사용자를 연결·수정·삭제하지 않고 예약 취소. 예약 ID의 사용자가 이 예약이 만든 것이면 충돌이 아니라 복구해 201, 소유 확인 불가면 409이고 예약 유지), 502 `ACCOUNT_PROVISIONING_INCOMPLETE`(인증 서버 결과 불명 → `PENDING` 예약 남음) |
| PATCH `/admin/users/:id` | `{ version, status }` 또는 `{ version, role }`(둘 중 하나만, `status`는 `ACTIVE`·`INACTIVE`) | `{ user, changed, authSync }` — `authSync`: `APPLIED`(현재 업무 DB 상태에 맞춰 인증 서버 로그인 차단·해제 반영), `FAILED`(업무 DB는 저장, 인증 서버 반영 여부 미확인: 요청 전 실패이거나 적용 뒤 응답 유실일 수 있음 → `user.authSyncRequired=true`. 이때 `user`는 이 요청이 저장한 값이며 동기화 실패 때 최신 상태를 다시 읽지 않으므로, 그사이 다른 관리자의 변경이 있었다면 과거 값임. 클라이언트는 이 값을 현재 상태로 쓰지 말고 `GET /admin/users`로 다시 확인), `NOT_REQUIRED`(역할 변경·이미 맞춰짐). 동기화는 커밋 뒤 행을 다시 잠그고 그때의 현재 상태로 하므로, 그사이 다른 관리자가 바꿨다면 응답 `user.status`가 요청값과 다를 수 있습니다(화면은 응답 상태로 안내). 이미 같은 값이면 `changed=false`(버전 무관, 감사 기록 없음)이고 상태 요청이면 남은 동기화만 다시 함 | 400, 404, 409 `VERSION_CONFLICT`, 409 `SELF_CHANGE_NOT_ALLOWED`(본인), 409 `INVALID_STATE`(`PENDING` 대상) |
| POST `/admin/users/:id/password-reset` | `{ version }` | `{ user, temporaryPassword }` — `passwordChangeRequired=true`, `version` +1 | 409 `VERSION_CONFLICT`(두 번 누름·동시 초기화는 하나만 성공), 409 `SELF_CHANGE_NOT_ALLOWED`, 409 `INVALID_STATE`(`PENDING`·인증 미연결), 502 `PASSWORD_RESET_FAILED`(결과 불명: 이전 비밀번호가 바뀌었을 수 있고 새 값은 누구에게도 전달되지 않음 → 다시 초기화) |
| POST `/admin/users/:id/provisioning` | 없음 | `{ user, temporaryPassword }` — 예약한 인증 사용자 ID로 확인해 있으면(이 예약이 만든 것: 이메일·`app_metadata.outfoot_app_user_id` 일치) 새 임시 비밀번호 설정, 없으면 생성 후 `ACTIVE`. 생성이 `email_exists`면 예약 ID를 다시 조회해 위와 같이 판단(조회 사이에 이전 생성 요청이 늦게 끝난 경우 복구) | 409 `INVALID_STATE`(예약 아님), 409 `AUTH_ACCOUNT_CONFLICT`, 502 `ACCOUNT_PROVISIONING_INCOMPLETE` |
| DELETE `/admin/users/:id/provisioning` | 없음 | `{ id, cancelled: true }` — 이 예약이 만든 인증 사용자만 지우고 예약 행 삭제 | 409 `INVALID_STATE`(사용한 계정은 취소 불가, 사용 중지로 처리), 409 `AUTH_ACCOUNT_CONFLICT`, 502 `AUTH_ADMIN_FAILED`(예약 그대로) |

- 고객 검색 응답은 저장 주소를 읽을 수 있을 때 국내·해외 구분(`residence`)만 추가합니다. 실제 주소와 국가는 단일 고객 상세에서 확인합니다.
- 중복 제출·재시도: 생성은 로그인 아이디 전역 유일로 한 건만 만들어집니다. 응답을 받지 못한 생성을 같은 아이디로 다시 보내면 409이며(중복 계정 없음), 임시 비밀번호는 전달되지 않았으므로 목록에서 확인한 뒤 비밀번호 초기화로 새로 발급합니다. 상태·역할 변경은 같은 요청을 다시 보내도 안전합니다(같은 값이면 변경 없음). 비밀번호 초기화는 `version`으로 한 번만 성공합니다. 별도 `Idempotency-Key`는 쓰지 않습니다(임시 비밀번호를 재전송용으로 보관하지 않기 위해).
- 웹 연결: `/patients`에서 고객을 검색하고 `/patients/new`에서 등록하며 `/patients/:patientId/edit`에서 정보를 수정합니다. 웹의 기존 상세 주소는 수정 화면으로 연결합니다. 상담 접수 화면은 회차 API로 다음 회차를 확인하며, 고객별 상담 이력은 상담현황에서 검색합니다.

### 관리 확인 필요 요약 · UI Task21 (2026-11-05)

`GET /api/v1/admin/attention`은 본문 없는 관리자 전용 조회다(아래 경로 표는 `/api/v1` 생략). 공유 계약은 `adminAttentionSchema`·`AdminAttention`, 웹 함수는 `getAdminAttention()`이다. 기존 `requestData`의 플랫폼별 인증·오류 처리와 응답 검증을 재사용한다. 관리자 화면과 홈 카드 연결은 Task22이며 Task18의 카드 숨김을 유지한다.

- 공통 직원 인증에서 현재 업무 사용자·기관의 활성 상태와 현재 역할을 확인하고 경로의 `roles: ["ADMIN"]`으로 제한한다. 미인증은 `401 AUTH_INVALID`, 시술자는 `403 FORBIDDEN`, 사용 중지·생성 미완료 직원/비활성 기관은 `403 ACCOUNT_DISABLED`다. 요약 함수도 ADMIN 여부를 검사한다. 요청자가 기관/직원 범위를 지정하는 입력은 없으며 URL 쿼리는 조회 조건으로 사용하지 않는다.
- `accountAdmin.list(principal)`의 `{ users }`에서 `authSyncRequired === true`인 계정을 역할·상태와 관계없이 센다. 그중 `INACTIVE` 직원(역할 무관)을 `consultations.search(principal, { assignee: user.id, status: "OPEN", limit: 50 })`로 조회하고 `{ data, logDetail }`의 `data`를 사용한다. ACTIVE/PENDING은 조회하지 않는다. 두 기존 조회는 인증 주체의 기관으로 범위를 제한한다. 별도 SQL 집계·마이그레이션·상태 변경·인증 동기화·재배정은 없다.
- 2026-11-05 사용자 A안에 따라 진행 상담을 맡은 뒤 ADMIN으로 역할이 바뀌고 사용 중지된 직원도 알림에 포함한다. 이는 조회 대상 확대이며 P37의 접수 시 관리자 담당 불가·기존 역할 변경 정책·재배정 동작은 바꾸지 않는다.
- 성공은 `200 { data: AdminAttention }`, `Cache-Control: no-store`다. data와 각 직원 객체는 strict이며 userId는 UUID, displayName은 비어 있지 않은 문자열, authSyncRequired는 음수가 아닌 정수, openConsultations는 **1~50 정수**, atLeast는 boolean이다. 로그인 ID·인증 ID·환자 정보·상담 상세·내부 로그는 요약에 포함하지 않는다.

```json
{
  "data": {
    "authSyncRequired": 1,
    "inactiveAssignees": [
      {
        "userId": "00000000-0000-4000-8000-000000000011",
        "displayName": "합성 시술자",
        "openConsultations": 50,
        "atLeast": true
      }
    ]
  }
}
```

`openConsultations`는 첫 페이지 길이(1~50)이며 0건인 직원은 제외한다. `atLeast`는 `nextCursor !== null`이다. 정확히50건인 마지막 페이지는 `false`, 다음 페이지가 있는50건은 `true`로 구분한다. 후자는 전체 정확한 건수를 뜻하지 않으며 화면 연결 시 “50건 이상”처럼 하한으로 표시해야 한다. 빈 계정 목록은 `{ authSyncRequired: 0, inactiveAssignees: [] }`다. 서버가 0/51 등 계약 밖 건수를 포함한 요약을 만들면 최종 스키마 parse가 실패해 공통 처리의 `500 INTERNAL_ERROR`가 된다. 정상적인 검색0건은 항목을 제외하므로 이 오류에 해당하지 않는다. 웹은 계약 밖 응답을 `INVALID_RESPONSE`로 거부한다.

계정 조회1회와 해당 사용 중지 직원별 조회1회를 목록 순서대로 순차 수행한다. 직원 수에 비례해 지연될 수 있고, 여러 조회를 묶는 트랜잭션/동일 시점 보장은 없어 중간 상태 변경은 다음 조회에서 다시 확인해야 한다. 기존 공통 인증을 재사용하되 각 읽기 함수가 현재 역할·활성 상태를 새로 인증하는 것으로 해석하지 않는다. 서비스 미구성은 `500 CONFIG_INVALID`; 하위 조회의 기존 오류는 전파하며 예상 밖 예외는 공통 처리의 `500 INTERNAL_ERROR`다. 장애를 0건/부분 성공으로 바꾸지 않고 후속 직원 조회도 중단한다. 실제 DB/Auth 통합은 이번 대역 기반 로컬 검사와 별개다.

기존 상담 검색은 첫 페이지의 상세 DTO까지 구성한다. 건수만 필요해도 사용 중지 직원1명당 최대50건의 환자 전화번호를, 암호화된 값이 있는 경우 복호화하고 마스킹한다. 이 전화번호 값(원문·마스킹 결과)은 요약 응답과 요약 경로 로그에 포함하지 않는다. 기존 `PatientPhoneUnreadable`은 검색에서 `UNREADABLE`로 분류되어 건수에 포함되지만, 이 분류 밖의 복호화 예외는 검색 실패로 전파되어 요약 전체가 오류가 된다. 전용 건수 조회로 바꿀지는 Task22 또는 성능 검토의 후속 판단 사항이며 이번에는 새 SQL/집계 함수·복호화 정책을 추가하거나 변경하지 않는다.

### 환자 (T05 구현, 구현 제안 P31~P34)

공용 계약: `packages/contracts`의 `patientPaths`·`patientSearchRequestSchema`·`patientSearchResponseSchema`·`patientCreateRequestSchema`·`patientUpdateRequestSchema`·`patientResponseSchema`·`patientMutationResponseSchema`·`patientConsultationsResponseSchema`와 전화번호 규칙(`normalizePatientPhone`·`formatPatientPhone`·`maskPatientPhone`). 서버 규칙: `packages/api-core/src/modules/patients`.

- 권한: 모든 경로는 직원 인증 후 업무 DB 현재 상태가 사용 중인 직원(시술자·관리자 모두, docs/03 권한표)만 처리합니다(경로 표에 역할 제한 없음). 대상은 요청자의 업무 DB 기관으로 한정하며 본문의 기관 ID·정의하지 않은 항목은 `400 VALIDATION_ERROR`입니다. 다른 기관 환자·없는 ID·UUID가 아닌 ID·논리삭제된 환자는 `404 NOT_FOUND`입니다. 역할을 관리자 → 시술자로 바꾼 직후에도 같은 접근 토큰으로 계속 쓸 수 있습니다(AT-24). 쓰기는 트랜잭션 안에서 요청자를 다시 확인해 사용 중지·기관 비활성이면 `403 ACCOUNT_DISABLED`입니다. 직원 사용 중지는 진행 중인 쓰기와 직렬화되지만 기관 비활성화는 잠그지 않아, 기관 상태 확인을 이미 통과한 진행 중 요청들은 비활성화 커밋 뒤에도 반영될 수 있습니다(동시에 진행 중인 요청 수만큼, 코드에 건수 상한 없음. 관찰은 한 건만 시험). 비활성화 커밋 뒤에 시작한 요청은 인증 단계에서 거부합니다(docs/13). 2026-10-05 재검토 보완: 이전 문구 "진행 중이던 쓰기 1건"은 관찰한 시험 건수였고 보장 상한이 아니어서 정정했습니다.
- 전화번호: 국내 번호는 하이픈 없이 입력해도 기존 국내 번호로 정규화합니다. 해외 번호는 `+국가번호`를 포함한 전체 번호를 전송하며 전화번호 검색에도 전체 번호를 사용합니다. 목록·중복 후보의 `phone`은 `{ status: "AVAILABLE", masked }`·`NOT_PROVIDED`·`UNREADABLE`, 상세는 `AVAILABLE`일 때 `number`(표시 형식 전체 번호)를 더합니다. 모든 응답은 `cache-control: no-store`입니다.
- 주소(Node/PostgreSQL): 등록 시 `address`는 선택입니다. 국내(`residence: "DOMESTIC"`)는 기본주소와 선택 우편번호(숫자 5자리)·상세주소, 해외(`"OVERSEAS"`)는 국가 코드·도로명과 번지·도시와 선택 건물과 호수·광역지역·우편번호를 받습니다. 값은 기관 내 단일 고객 상세 응답에만 포함합니다. 기본정보 수정에서 주소를 변경하거나 삭제할 수 있으며 주소 변경도 버전 확인과 감사 기록을 거칩니다.
- 서버 설정(전화번호 보호 키·DB)이 없으면 인증 뒤 `500 CONFIG_INVALID`이며 평문으로 저장하지 않습니다.

| 메서드·경로 | 요청 본문 | 성공 응답 `data` | 주요 오류 |
| --- | --- | --- | --- |
| POST `/patients/search` | `{ query?, cursor?, limit? }` — `query`는 60자 이하. 비면 전체, 전화번호는 전체 또는 뒤 네 자리 일치, 그 밖은 이름 부분 일치. `limit` 1~50(기본 20) | `{ mode: "ALL" \| "NAME" \| "PHONE", patients: PatientSummary[], nextCursor }` 최근 등록순. `PatientSummary` = `id, name, phone(마스킹), residence?, sex, birthYear, ageAtRegistration, createdAt, lastConsultationAt, consultationCount, lastPractitionerName` | 400 `VALIDATION_ERROR`(전체 번호나 숫자 네 자리 형식이 아니면 `fieldErrors.query`, 변조 커서는 `fieldErrors.cursor`) |
| POST `/patients` | `{ name, phone, address?, sex?, birthYear?, ageAtRegistration?, acknowledgedDuplicateIds? }` — 이름 1~50자, 전화번호 필수, 성별 `FEMALE`·`MALE`·`UNDISCLOSED`·null, 출생연도(1900~올해)와 등록 시 나이(0~150)는 하나만 | 201 `{ patient: PatientDetail }` (`id, name, phone(마스킹·전체), address?, sex, birthYear, ageAtRegistration, version, createdAt, updatedAt`) | 400, 409 `PATIENT_DUPLICATE_CANDIDATES`(같은 기관 같은 번호 후보가 있고 `acknowledgedDuplicateIds`가 후보를 모두 포함하지 않음 → 저장 안 함, 오류 객체의 `duplicateCandidates`에 후보 `PatientSummary[]`(최근 등록순 최대 50명)와 `duplicateCandidateTotal`(후보 전체 수). 전체가 50명을 넘으면 확인 목록(최대 50개)과 관계없이 저장하지 않음) |
| GET `/patients/:patientId` | 없음 | `{ patient: PatientDetail }` | 404 |
| PATCH `/patients/:patientId` | `{ version, name, phone, address?, sex, birthYear, ageAtRegistration, acknowledgedDuplicateIds? }` — 수정할 전체 값(비울 값은 null, 주소 생략은 유지, 주소 null은 삭제) | `{ patient, changed }` — 값이 모두 같고 저장된 번호를 읽을 수 있으면 버전과 관계없이 `changed=false`(감사 없음, 재전송 안전), 바뀌면 `version` +1. 저장된 암호문을 읽을 수 없는 환자에 같은 번호를 다시 보내면 복구 변경(`changed=true`, 버전 확인·재암호화·감사) | 400, 404, 409 `VERSION_CONFLICT`(다른 값인데 버전이 다름 → 저장 안 함, 다시 조회), 409 `PATIENT_DUPLICATE_CANDIDATES`(전화번호를 다른 환자와 같은 번호로 바꿀 때, 자기 자신 제외, 등록과 같은 50명 판정) |
| GET `/patients/:patientId/consultations` | 없음 | `{ consultations: [{ id, sequence, status, finalDecision, createdAt, practitioner: { id, displayName }, concernTypes: { patientSelected, practitionerConfirmed }, canEdit }], nextSequence }` 삭제되지 않은 회차만, 회차 내림차순. T06에서 `canEdit`(요청자가 수정할 수 있는지, 서버 판단)과 `nextSequence`(삭제된 회차 포함 최대 + 1, 접수 확인값)를 더함 | 404 |

- 중복 제출·재시도: 응답을 받지 못한 등록을 같은 정보로 다시 보내면, 앞 요청이 저장됐다면 같은 번호 후보로 돌아오므로 중복 등록을 사용자가 알아챌 수 있습니다(별도 `Idempotency-Key` 없음). 수정 재전송은 값이 같으면 변경 없이 성공합니다.
- 웹 연결: `apps/web/src/services/patients.ts` → `/patients`·`/patients/new`·`/patients/:patientId` 화면(`components/patients/*`). 상담 접수·상담 작업 화면은 아직 합성 시안이라 환자 상세의 회차에서 열지 않습니다(T06~T08). (2026-10-06 T06: 회차에서는 실제 접수 상세를 열고, 상담 작업 화면은 T07~T08까지 열지 않습니다.)

### 공개 질문지 (T07 구현, 구현 제안 P40~P42)

공용 계약: `packages/contracts`의 `publicQuestionnairePaths`·`publicQuestionnaireOpenRequestSchema`·`publicQuestionnaireOpenResponseSchema`·`publicQuestionnaireSubmitRequestSchema`·`publicQuestionnaireSubmitResponseSchema`·`publicQuestionnaireSubmitMaxBytes`, 질문 정의는 `packages/questionnaire-definitions`. 직원 인증(Authorization)은 읽지 않으며 직원 권한을 주지 않습니다. 응답은 `no-store`이고 로그에는 경로 이름·결과 분류만 남습니다(토큰·답변 없음).

| 메서드·경로 | 본문 | 성공 | 주요 오류 |
| --- | --- | --- | --- |
| POST `/public/questionnaire/open` | `{ token }` | `{ state, definitionVersion, expiresAt, submittedAt, revokeReason, initialAnswers?, revision? }`. `OPEN`과 `SUBMITTED`에서 유효 기간과 정의 버전을 제공한다. 저장된 답변을 수정할 수 있으면 `revision: { version, answers }`를 포함한다. `EXPIRED`, `REVOKED`, `CLOSED`에는 답변을 포함하지 않는다. | 404(잘못된 토큰 또는 삭제 상담), 400(본문 형식) |
| POST `/public/questionnaire/submit` | `{ token, submissionKey, definitionVersion, answers, mediaIds?, expectedSubmissionVersion?, revisionMediaIds? }`, 최대 64KB | 새 요청은 201 `{ submittedAt, created: true }`, 같은 링크와 키의 재전송은 200 `{ submittedAt, created: false }` | 400 `VALIDATION_ERROR`, 404, 409 `VERSION_CONFLICT`·`QUESTIONNAIRE_ALREADY_SUBMITTED`(기존 제출의 버전 없이 제출)·`QUESTIONNAIRE_EXPIRED`·`QUESTIONNAIRE_REVOKED`·`QUESTIONNAIRE_CLOSED`·`QUESTIONNAIRE_VERSION_MISMATCH`·`QUESTIONNAIRE_CONCERN_CONFLICT` |

- 상담 행을 배타 잠금한 뒤 유효기간·폐기·단계·활성 기관을 확인하고, 같은 링크와 요청 키의 처리 기록을 조회한다. 새 수정 요청은 답변 개정 번호가 맞을 때 저장된 답변을 갱신한다. 최초 제출은 기존 고객 선택 유형과 C01 집합을 비교하고, 사진을 제출에 연결할 수 있다. 유효한 링크에서 현재 개정 번호와 함께 `revisionMediaIds`를 보내면 첨부 목록을 갱신한다. 목록을 생략한 이전 클라이언트는 기존 첨부를 유지하고, 빈 배열은 첨부를 모두 제외한다. 새 첨부는 현 링크의 등록 완료 사진, 기존 첨부는 같은 상담의 현재 제출 사진만 허용한다. 답변·첨부·요청 기록·링크 제출 상태·감사는 같은 트랜잭션에서 저장한다.
- 답 검증: 같은 버전의 공유 정의로 알 수 없는 문항·형식·보이지 않는 조건부 답·허용되지 않은 값·`없음` 동시 선택·필수 미응답을 거부하고, 문자열은 앞뒤 공백을 지우며 다중 선택은 정의 순서로 저장합니다(P41).
- 웹 연결: `apps/web/src/services/publicQuestionnaire.ts` → `/q#<토큰>` 화면(`components/questionnaire/PublicQuestionnaire.vue`). 웹은 조각에서 토큰을 읽어 메모리에만 두고(저장소·주소 쿼리에 넣지 않음), 결과를 모르는 제출은 같은 키·같은 답으로 다시 확인합니다. 2026-10-08 보완: 재확인의 설정·본문 검증·출처·404 등 오류는 이전 저장 여부를 증명하지 않으므로 결과 불명과 답 잠금을 유지합니다. 성공 및 질문지 제출됨·만료·폐기·닫힘·버전 불일치의 상태 안내는 유지합니다. 최초 유형 충돌은 답을 고정하지 않고 미제출·기관 문의를 안내합니다.

### 상담 접수·질문지 링크 (T06 구현, 구현 제안 P37~P39)

공용 계약: `packages/contracts`의 `consultationPaths`·`consultationCreateRequestSchema`·`consultationCreateResponseSchema`·`consultationResponseSchema`·`consultationUpdateRequestSchema`·`consultationMutationResponseSchema`·`consultationSearchRequestSchema`·`consultationSearchResponseSchema`·`consultationAssigneesResponseSchema`·`questionnaireLinkIssueRequestSchema`·`questionnaireLinkIssueResponseSchema`·`questionnaireLinkRevokeResponseSchema`·`questionnaireLinkSummarySchema`와 `questionnaireLinkPath`·`questionnaireLinkTtlMonths`(한국시간 달력 기준 1개월). 서버 규칙: `packages/api-core/src/modules/consultations`.

- 권한: 모든 경로는 직원 인증 후 업무 DB 현재 상태가 사용 중인 직원만 처리하고 대상은 요청자의 업무 DB 기관입니다(본문의 기관 ID·역할·단계 등 정의하지 않은 항목은 `400 VALIDATION_ERROR`). 다른 기관 상담·환자·담당자, 없는 ID, UUID가 아닌 ID, 논리삭제된 상담은 `404 NOT_FOUND`이고 다른 기관 직원을 담당자로 보내면 존재를 드러내지 않고 `400`입니다. 상담 입력 수정(링크 발급·폐기)은 관리자 또는 담당 시술자만이며 그 밖의 시술자는 `403 FORBIDDEN`, 담당자 변경은 경로 표에서 ADMIN만 들어오고 트랜잭션 안에서 현재 역할을 다시 확인합니다. 역할을 관리자 → 시술자로 바꾼 직후 같은 접근 토큰으로 조회와 본인 담당 상담의 링크 관리는 계속되고 남의 상담·담당자 변경은 거부됩니다(AT-24). 쓰기는 트랜잭션 안에서 요청자를 다시 확인해 사용 중지·기관 비활성이면 `403 ACCOUNT_DISABLED`입니다(기관 비활성화 직렬화 한계는 환자와 같음).
- 응답의 상담(`ConsultationDetail`): `id, sequence, status, finalDecision, version, createdAt, updatedAt, patient { id, name, phone(마스킹) }, practitioner { id, displayName, role, status }, concernTypes, questionnaireLink(가장 최근 링크 요약 또는 null), permissions { canEdit, canManageLink, canReassign }`. 링크 요약은 `id, state(ACTIVE·EXPIRED·REVOKED·SUBMITTED), issuedAt, expiresAt, revokedAt, revokeReason, submittedAt, issuedBy`이며 토큰 원문·해시는 담지 않습니다. 모든 응답은 `cache-control: no-store`입니다.

| 메서드·경로 | 요청 본문 | 성공 응답 `data` | 주요 오류 |
| --- | --- | --- | --- |
| POST `/consultations/search` | `{ query?, queryMode?, status?, assignee?, concernType?, safety?, queue?, cursor?, limit? }` — `query`는 고객 이름 일부 또는 전화번호 전체·뒤 네 자리. `queryMode: "NAME"`은 고객 이름만 부분 일치로 조회한다. `status`는 `ALL`·`OPEN`(종결 전)·`CLOSED`·표시 단계(`INTAKE`·`QUESTIONNAIRE`·`VISIT`·`FOOTPRINT`·`ANALYSIS`)·기존 저장 상태, `assignee`는 `ALL`·`MINE`·담당자 ID, `queue`는 아래 상태 묶음 5종 중 하나, `limit` 1~50(기본 20) | `{ mode, consultations: [{ id, sequence, status, finalDecision, createdAt, updatedAt, patient, practitioner, concernTypes, questionnaireLink: { state, expiresAt } \| null, canEdit }], nextCursor }` 최근 접수순 | 400(`fieldErrors.query`·`queryMode`·`cursor`·`queue` 등) |
| POST `/consultations/queue-summary` | `{ scope: "MINE" \| "ORGANIZATION" }`만 허용 | `{ scope, counts: { LINK_NEEDED, AWAITING_QUESTIONNAIRE, READY_FOR_VISIT, IN_VISIT, ANALYSIS_REVIEW }, total }` — 다섯 건수 모두 정수·0 이상, `total`은 합계 | 400 `VALIDATION_ERROR`, 401 `AUTH_INVALID`, 403 `ACCOUNT_DISABLED`; 조회 실패는 5xx이며 0건 성공으로 바꾸지 않음 |
| POST `/patients/:patientId/consultations` | `{ practitionerId?, expectedSequence, requestKey }` — 시술자만 접수 가능. `practitionerId`는 생략 또는 본인 ID, 담당자는 로그인한 시술자 | 201 `{ consultation, created: true }`, 같은 요청(같은 `requestKey`·환자·최초 담당자·`expectedSequence`) 재전송은 200 `{ consultation, created: false }`(처음 만든 상담의 현재 값, 그사이 담당자가 바뀌었어도) | 400(`fieldErrors.practitionerId` 등), 403 `FORBIDDEN`(관리자 접수 또는 시술자의 타인 지정), 404(환자), 409 `SEQUENCE_CONFLICT`(다음 회차가 바뀜, 이 키의 상담 없음), 409 `REQUEST_KEY_REUSED`(같은 키를 다른 환자·최초 담당자·회차로 보냄, 또는 그 키의 상담이 논리삭제됨 — 새 회차를 만들지 않음) |
| GET `/consultations/:consultationId` | 없음 | `{ consultation }` | 404 |
| PATCH `/consultations/:consultationId` | `{ version, practitionerId }` (관리자) | `{ consultation, changed }` — 같은 담당자면 버전과 관계없이 `changed=false` | 400(사용 중 시술자 아님), 403, 404, 409 `VERSION_CONFLICT`, 409 `INVALID_STATE`(종결) |
| POST `/consultations/:consultationId/questionnaire-links` | `{ expectedOpenLinkId }` — 화면이 본 열린 링크(사용 가능·만료) ID 또는 null | 201 `{ consultation, token }` — 웹은 43자 토큰으로 `현재 출처 + /q#<토큰>`을 만듦 | 403, 404, 409 `VERSION_CONFLICT`(열린 링크가 화면과 다름: 다른 직원이 먼저 발급·폐기했거나 이전 요청이 응답을 잃고 처리됨 → 아무것도 바꾸지 않음), 409 `INVALID_STATE`(접수·사전질문 단계가 아님, 제출된 링크 있음) |
| GET `/consultations/:consultationId/questionnaire-links/:linkId/token` | 없음 | Node API에서 담당 시술자 또는 같은 기관 관리자가 최신 유효 링크를 조회하면 `{ token }`. 사전질문 단계에서는 전달용으로, 방문상담 이후에는 이미 제출한 링크만 접수 기록 표시용으로 복원한다. 만료·폐기됐거나 일치하지 않는 링크, 이전 방식의 토큰은 `{ token: null }`. `cache-control: no-store` | 403, 404 |
| POST `/consultations/:consultationId/questionnaire-links/:linkId/revoke` | `{}` | `{ consultation, changed }` — 이미 폐기된 링크는 `changed=false` | 403, 404, 409 `INVALID_STATE`(제출된 링크) |
| GET `/consultation-assignees` | 없음 | `{ assignees: [{ id, displayName }] }` 기관 내 사용 중 시술자(이름순) | 401·403 |

상담 목록 행의 `progressStage`는 화면 필터·표시·상세 이동에 같은 값을 사용한다. `IN_VISIT` 상담은 최신 방문 기록이 작성 중이면 `VISIT`, 완료이면 `FOOTPRINT`, 완료 후 AI 요청 이력이 있으면 `ANALYSIS`로 표시한다. `ANALYSIS_REVIEW`·`FINALIZED`도 `ANALYSIS`다. 저장 상태 `status`와 `IN_VISIT` 검색은 기존 의미를 유지한다. 표시 단계 필터는 커서 페이지 제한 전에 적용한다.

- 중복 제출·재시도: 접수는 같은 `requestKey`로 다시 보내면 안전합니다(새 회차 없음). 같은 요청인지는 최초 접수 정보(환자·최초 담당자·`expectedSequence`)로 판정합니다(2026-10-06 검토 보완). 서버는 현재 요청자 확인(사용 중·역할)과 입력 조건(시술자의 타인 지정과 관리자 접수는 403)·환자 확인(404)을 먼저 하고, 그 뒤 같은 키를 찾으며, 키가 없을 때만 회차를 확인합니다. `SEQUENCE_CONFLICT`는 키 조회 뒤에만 나므로 그 키의 상담이 없다는 뜻이지만, 400(담당자 관련 포함)·403·404는 키 조회 전에 날 수 있어 그것만으로 이전 요청의 저장 여부를 단정할 수 없습니다(예: 담당자 없이 접수한 시술자가 관리자로 승격된 뒤 같은 요청을 다시 보내면 기존 상담이 있어도 403 `FORBIDDEN`). 2026-10-07 재검토 보완: 이전 문장("`SEQUENCE_CONFLICT`·담당자 400은 그 키의 상담이 없다는 뜻")은 담당자 관련 400 전체를 일반화한 잘못된 설명이라 정정했습니다. 화면은 결과를 모르는 실패(응답 유실·5xx) 뒤 보낸 값(환자·회차·키)을 고정해 같은 값으로 다시 확인하고, 회차 충돌 뒤에는 새 키를 만들며, `REQUEST_KEY_REUSED` 뒤에는 "미접수"로 단정하지 않고 회차를 다시 보여 준 뒤 사용자가 새 접수를 시작할 때만 새 키를 만듭니다. 다시 확인한 요청이 거부되면 `SEQUENCE_CONFLICT`·`REQUEST_KEY_REUSED`를 뺀 오류(키 조회 전일 수 있는 400·403·404 등, 예: 관리자로 승격된 뒤 403·환자 삭제 404)는 이전 결과를 여전히 모름("접수 결과를 아직 확인하지 못했습니다")으로 안내하고 같은 요청을 고정해 둡니다. 접수 처리 중 같은 화면에서 환자(`patientId` 쿼리)만 바뀌는 이동도 처리 중 확인을 거치며, 이동을 허용하면 그 요청의 늦은 응답(성공·`SEQUENCE_CONFLICT`·`REQUEST_KEY_REUSED`·결과 불명)은 새 환자의 화면·요청 키·회차·담당자·목적지를 바꾸지 않고 원래 환자에 묶인 알림으로만 보여 줍니다(2026-10-07 재검토 보완). 링크 발급은 `expectedOpenLinkId`로 한 번만 성공하며, 응답을 잃은 발급을 같은 값으로 다시 보내면 409로 알려 화면이 현재 상태를 다시 읽습니다(원문은 다시 받을 수 없으므로 재발급). 담당자 변경·폐기는 같은 요청을 다시 보내도 변경이 겹치지 않습니다.
- 단계: T06에서 바뀌는 단계는 첫 링크 발급 때 접수 → 사전질문뿐입니다. 단계를 직접 바꾸는 경로는 없고 DB 트리거도 그 밖의 전이를 막습니다(T07·T08·T15).
- 웹 연결: `apps/web/src/services/consultations.ts` → `/consultations`(목록)·`/consultations/new`(신규 접수)·`/consultations/:consultationId/intake`(접수 상세) 화면(`components/consultations/*`). 상담 작업 화면(`/consultations/:id/questionnaire` 등)은 아직 합성 시안입니다(T07~).

## 인증과 호출 경로

- 직원 경로: 브라우저가 Supabase Auth로 로그인해 받은 접근 토큰을 `Authorization: Bearer`로 보냅니다. 함수는 비대칭 서명(ES256·RS256)을 JWKS 공개키로 검증하고 만료·발급자·대상(`authenticated`)·`sub`를 확인한 뒤(P25) `authUserId`로 업무 사용자를 조회해 현재 활성·역할·기관을 확인합니다(JWT 역할 클레임을 쓰지 않음). 미매핑은 `AUTH_INVALID`(401), 사용자·기관 비활성은 `ACCOUNT_DISABLED`(403), 경로에 필요한 역할이 아니면 `FORBIDDEN`(403).
- 공개 질문지 경로(`/public/...`): 직원 토큰을 받지 않고 질문지 토큰의 해시로 상담을 찾습니다. 그 상담의 질문지·허용된 사진 업로드만 다룹니다. 환자에게 주는 웹 링크는 T06에서 `/q#<토큰>`(URL 조각, P39)으로 정했고, T07(2026-10-07, P40)에서 공개 API는 토큰을 JSON 본문으로 받도록 정했습니다(경로·쿼리에 없음, 로컬 게이트웨이 로그에서 토큰 0건 확인 — 원격 확인은 T17·T18A, [보안](13_SECURITY_OPERATIONS.md#공개-질문지-링크)). 경로 표는 접근 방식 `questionnaire`로 따로 관리합니다.
- 내부 작업 경로(`/internal/footprint-jobs/run`): pg_cron이 호출하며 서버 비밀값의 HMAC 서명·유효시각·일회 nonce를 확인합니다. 키 원문과 브라우저 출처를 받지 않습니다(T10A/P53).
- 함수 게이트웨이의 JWT 검사는 끄고(`verify_jwt = false`) 위 세 가지를 경로별로 검사합니다. 검사 없는 경로를 추가하지 않습니다. `packages/api-core`의 경로 표(`apiRoutes`)는 경로마다 접근 방식(`public`·`staff`, 이후 질문지 토큰·내부 작업)을 반드시 정하고, 테스트가 공개 경로 목록이 `health` 하나인지, 모든 직원 경로가 토큰 없이·무효 토큰으로 처리기 실행 전에 401이 되는지, `/admin`으로 시작하는 경로가 모두 ADMIN 전용이며 시술자·비활성·생성 미완료 사용자·비활성 기관 요청에서 처리기가 실행되지 않는지(본문에 ADMIN 역할·다른 기관 ID를 넣어도) 확인합니다.
- 브라우저 요청은 함수 비밀값 `ALLOWED_ORIGINS`에 등록한 출처만 받습니다(CORS). API 자체 OPTIONS 응답은 GET·POST·PUT·PATCH·DELETE·OPTIONS를 허용합니다(2026-10-13 PUT 누락 보완). 등록 경로의 메서드가 허용 목록에서 빠지지 않는지 테스트하며 실제 요청 인증은 그대로입니다. 로컬 Kong의 사전 요청 처리와 별개이고 원격 게이트웨이 확인은 T18A입니다.

### UI Task 16 — 작업함 묶음·건수 (2026-10-30)

`workQueueSummaryRequestSchema`·`workQueueSummarySchema`·`workQueueKeySchema`와 기존 검색의 선택 필드 `queue`를 사용합니다. 요청/응답은 strict이며, 요약은 `scope` 외의 기관·담당자·검색 조건을 받지 않습니다. 응답은 5개 키 모두 필수이고 추가 키·잘못된 합계도 거부합니다. 없는 묶음은 0으로 채웁니다. 경로는 POST이지만 읽기만 하며 `cache-control: no-store`입니다.

ADMIN/PRACTITIONER 모두 기존 인증의 **현재 활성 사용자·활성 기관** 검사를 거칩니다. 기관은 인증된 업무 사용자의 기관으로 고정하며 `MINE`은 요청자 `appUserId` 담당, `ORGANIZATION`은 같은 기관 전체입니다. 다른 기관·논리삭제·`FINALIZED` 상담은 집계와 `queue` 검색에서 제외합니다. 읽기 범위를 변경/최종확정 권한으로 사용하지 않으며 D30·O11·P38, 담당자 배정과 원본·개정은 바뀌지 않습니다.

| 조건(위에서 먼저 일치한 조건 적용) | 묶음 |
| --- | --- |
| `FINALIZED` | 제외 (`workQueueOf`는 null) |
| `ANALYSIS_REVIEW` | `ANALYSIS_REVIEW` |
| `IN_VISIT` | `IN_VISIT` |
| `QUESTIONNAIRE` + 최근 링크 `SUBMITTED` | `READY_FOR_VISIT` |
| `QUESTIONNAIRE` + 최근 링크 `ACTIVE` | `AWAITING_QUESTIONNAIRE` |
| 나머지 종결 전 상태(링크 없음·만료·폐기 포함) | `LINK_NEEDED` |

최근 링크는 기존 검색과 같은 lateral 조각으로 `created_at desc, id desc limit 1`을 고릅니다. 링크 상태는 `questionnaireLinkState()`와 같은 **제출 > 폐기 > 만료 > 활성**이며 만료는 `expires_at <= clock_timestamp()`입니다. 새 링크가 폐기/만료되어도 과거 제출/활성 링크로 되돌아가지 않습니다. 작업함은 다음 행동을 찾기 위한 표시용 묶음이며 임상 우선순위나 실행 허가가 아닙니다.

검색의 `queue`는 기존 조건과 AND로 결합하고 페이지 제한 전에 적용합니다. 기존 `created_at desc, id desc` 정렬, 정밀 시각+ID 커서, 응답 DTO, 담당자/검색/유형/주의 조건을 유지합니다. `queue`를 생략하면 종결도 조회하던 기존 검색과 같으며, `status: CLOSED`와 `queue`를 함께 주면 결과는 없습니다. 요약은 필터 없는 해당 scope 전체의 합계라 추가 검색 조건이 있는 목록 건수와 같다는 보장은 없습니다. 별도 요청 사이 변경이나 링크 만료로 요약과 목록이 달라질 수 있습니다.

구현: 공유 SQL 원본 `supabase/functions/api/database.ts`와 기존 Node 재수출·`withApiRole`만 사용합니다. GRANT/역할/migration 변경 없음. 웹은 `getWorkQueueSummary(scope)` 서비스만 추가했고 홈/메뉴 연결은 Task18입니다. **계약·서비스/handler·SQL 생성·회귀 검사까지 확인했으며 실제 PostgreSQL 실행/권한·정리 검증은 미실행**입니다. 중지된 M02A 대상과 재실행 조건은 [Task16 실행 기록](plans/2026-10-16-ui-flow-layout-redesign-plan.md#task-16-실행-기록--2026-10-30-codex)을 따릅니다.

## 주요 엔드포인트

| 메서드·경로 | 용도 | 권한 |
| --- | --- | --- |
| (Supabase Auth) 로그인·로그아웃·토큰 갱신 | 아이디를 내부 인증 이메일로 바꿔 Supabase Auth에 직접 요청(P20·O13). 업무 API 경로 아님 | 공개/로그인 |
| GET `/me` | 현재 업무 사용자(이름·역할·기관·상태·비밀번호 변경 필요 여부) | 직원(구현됨, T03 1단계) |
| GET `/health` | 서버 골격 상태. 인증·DB는 설정 여부(`CONFIGURED`·`NOT_CONNECTED`)만, 실연결 점검 아님 | 공개(구현됨) |
| GET `/admin/attention` | 인증 동기화 확인 계정 수·사용 중지 직원(역할 무관)의 진행 상담 첫 페이지 요약(조회만, UI Task21) | 현재 활성 관리자·현재 기관만 |
| POST `/patients/search`, POST `/patients` | 검색(본문, T05에서 `GET /patients` 초안 대체)·등록 | 직원(구현됨, T05) |
| GET·PATCH `/patients/:id` | 상세·수정 | 직원(구현됨, T05) |
| GET·POST `/patients/:id/consultations` | 회차 조회(구현됨, T05)·생성(구현됨, T06) | 직원(생성 담당자 지정은 관리자) |
| POST `/consultations/search`, GET `/consultation-assignees` | 기관 내 상담 목록·담당자 후보(구현됨, T06) | 직원 |
| POST `/consultations/queue-summary` | 작업함 5묶음의 MINE/ORGANIZATION 건수(구현됨, UI Task16; 실제 DB 검사 대기) | 현재 활성 관리자·시술자, 요청자 기관만 |
| GET·PATCH `/consultations/:id` | 상담 조회·담당자 변경(구현됨, T06). 상담 작업 입력 저장은 T08에서 별도 정함 | 조회 권한/담당자 변경은 관리자 |
| DELETE `/consultations/:id` | 사유 있는 논리삭제 | 관리자, 진행 중 상담의 현재 담당 시술자 |
| POST `/consultations/:id/questionnaire-links`, POST `/consultations/:id/questionnaire-links/:linkId/revoke` | 링크 발급·재발급·폐기(구현됨, T06) | 담당자·관리자 |
| POST `/public/questionnaire/open` | 링크 상태·질문지 버전·작성 가능한 이전 회차 초깃값 또는 이번 제출 개정. 토큰은 본문으로 전달 | 링크 |
| POST `/public/questionnaire/submit` | 원자적 제출(구현됨, T07, 같은 제출 키 재전송은 처음 결과) | 링크 |
| POST `/consultations/:id/media/upload-request` | 권한·형식·크기 확인 후 서버가 정한 객체 경로의 서명 업로드 URL 발급 | 허용된 주체 |
| POST `/consultations/:id/media/complete` | 객체 존재·크기·형식·해시 확인 후 `READY` | 허용된 주체 |
| GET `/media/:id/download` | 권한 확인 후 짧게 만료되는 서명 조회 URL 발급(저장하지 않음) | 직원 |
| POST `/public/questionnaire/media/upload-request`(초안, T09) | 질문지 허용 유형 사진만 업로드 URL 발급(토큰은 본문, P40 기준) | 링크 |
| POST `/consultations/:id/footprint-analyses` | 발도장 분석 작업 생성 | 담당자·관리자 |
| GET `/footprint-analyses/:id` | 상태·결과(요청과 조회 분리) | 직원 |
| POST `/footprint-analyses/:id/overrides` | 시술자 보완 | 담당자·관리자 |
| POST `/consultations/:id/ai-jobs` | AI SUMMARY_ONLY 검토 초안 작업 생성(구현됨, T13) | 담당자·관리자 |
| GET `/consultations/:id/ai-jobs`, GET `/consultations/:id/ai-jobs/:jobId` | 상태·검증된 초안·이력·현재성(구현됨, T13, raw 비공개) | 직원 |
| POST `/consultations/:id/final-reports` | 최종본 확정·개정 | 담당 시술자, 관리자 여부 보류 |
| GET `/consultations/:id/print-view` | 확정 고객안내 | 직원 |
| GET·POST `/admin/users`, PATCH `/admin/users/:id`, POST `/admin/users/:id/password-reset`, POST·DELETE `/admin/users/:id/provisioning` | 계정관리. 함수가 업무 DB로 관리자 권한을 확인한 뒤 Supabase Auth Admin API 호출(위 "관리자 계정관리") | 관리자(구현됨, T03 후속) |
| POST `/internal/footprint-jobs/run` | 발도장 작업 선점·실행·회수, 아래 T10A 계약 | 내부(HMAC 서명, 구현됨) |

## 동시성·중복 방지

PATCH 요청은 `If-Match` 또는 body `version`을 보내고 불일치 시 `409 VERSION_CONFLICT`를 반환합니다. 질문지 제출은 본문의 `submissionKey`(T07, P42: 같은 키 재전송은 처음 결과, 상담마다 제출 1회), T10A 발도장 실행은 본문의 `idempotencyKey`를 사용합니다(헤더 방식은 미구현). 업로드 완료는 checksum과 저장 객체 상태를 확인한 뒤 MediaAsset을 `READY`로 바꿉니다. 분석·AI 작업의 선점·재시도·중단 회수·외부 호출 결과 불명 처리는 [아키텍처](08_ARCHITECTURE.md#분석ai-작업-처리)를 따릅니다. 최종확정은 권한·입력 버전 비교·확정본 생성·감사 기록을 한 트랜잭션으로 처리합니다.

## 발도장 어댑터 계약 (T10, 2026-10-14, P49~P51 구현 제안)

공통 계약은 `packages/contracts/src/footprints.ts`, 실행환경 중립 구현은 `packages/api-core/src/modules/footprints`입니다. T10 당시 HTTP 경로는 없었으며 T10A 생성/조회는 아래 `footprint-jobs` 경로로 구현했습니다. 기존 발도장 분석/보완 후보 경로와 별칭은 미구현입니다. T10A 이후 현재 권한·입력 조회·영구 저장과 연결하며, 아래 코어 함수 호출을 실제 API 성공으로 기록하지 않습니다.

| 계약/함수 | 내용 |
| --- | --- |
| `footprintInputSnapshotSchema` | `footprint-input-v1`. 기관·상담 ID/version, 합성 출처, 원답 ID/정의 버전, 방문 개정/완성 상태/확인 유형, LEFT/RIGHT 제공 상태·슬롯 개정, READY FOOTPRINT의 final 안정 참조·체크섬·version·형식·크기·치수·품질 개정. URL/이름/전화번호 필드는 받지 않음 |
| `buildFootprintSnapshot(source)` | 같은 DB 스냅샷에서 권한 확인 후 읽은 T09 행을 투영. PENDING·교체·제거 파일 제외, 좌우 중복/미지정·다른 기관/상담·중복 슬롯 거부. FILE이 있으면 이전 미제공 사유를 가리되 슬롯 개정은 보존 |
| `prepareFootprintInput(snapshot)` | strict 검증·정규화 후 별도 복사본을 깊게 동결하고 SHA-256 `inputSnapshotHash` 반환. 객체 키 사전순·confirmedTypes 집합 정렬, 그 외 배열은 순서 보존 |
| `FootprintProvider.analyze(input, analyzedAt)` | 준비된 입력과 실행시각을 받아 비신뢰 결과 반환. 실제 공급자 구현 없음 |
| `analyzeFootprint(provider, snapshot, analyzedAt)` | 입력 준비 → 한 번 호출 → 결과 schema/해시/출처/실행시각/좌우 파일/품질/근거 재검증. 작업 테이블·선점·재시도 없음 |
| `footprintCurrentness(result, currentSnapshot)` | 현재 해시와 다르면 STALE, 같으면 CURRENT. 원본 실행 상태를 변경하거나 확정을 허용하는 함수가 아님 |
| `footprintOverrideSchema` / `validateFootprintOverride(reference, raw)` | 원본 analysisId·입력 해시·별도 개정·좌우·기록자/시각·이유·관찰/실측을 검증. 원본 병합·덮어쓰기 없음. 권한·채번·DB 보존은 후속 작업 |

작업 상태는 `QUEUED/RUNNING/SUCCEEDED/FAILED/NOT_CONFIGURED/OUTCOME_UNKNOWN`, 현재성은 `CURRENT/STALE`입니다. 제공 상태(FILE/NOT_PROVIDED/CAPTURE_UNAVAILABLE), 품질(NEEDS_REVIEW/USABLE/UNUSABLE), 좌우 결과(SUCCEEDED/NOT_PROVIDED/NOT_MEASURABLE), 값별 상태(MEASURED/ESTIMATED/NOT_PROVIDED/NOT_MEASURABLE/NOT_APPLICABLE)를 섞지 않습니다. 숫자가 있는 항목은 유한한 비음수·단위·방법을 요구하고, 값이 없는 상태는 null과 사유를 요구합니다. 후보 필드는 길이/폭(mm)·접촉면적(mm2)이며 지원 항목·허용오차 확정이 아닙니다. 압력·점수·정상 판정 필드는 없습니다.

결과 `footprint-result-v1`은 `inputSnapshotHash`, `status`, `provenance`, `analyzedAt`, `error`, 좌우 `feet`, 미구성 `screening`을 포함합니다. 출처는 NONE/NOT_CONFIGURED, MOCK/MOCK(providerVersion·fixtureId 필수), REAL/후보 공급자를 구분합니다. REAL 계약 공간은 T11·T12 이후 확장용이며 실제 호출 구현은 없습니다. 실패·미구성·결과 불명에는 feet를 넣을 수 없고, mock 결과에는 숫자를 넣을 수 없습니다. 정상 mock도 항목별 NOT_MEASURABLE/null이며 임상 판정은 NOT_CONFIGURED/빈 labels입니다.

`createMockFootprintProvider`는 `{appEnv: local|staging, syntheticDataOnly: true, scenario}`만 받습니다. 입력의 `dataOrigin`도 SYNTHETIC이어야 하며 UNVERIFIED는 거부합니다. 이 값들은 클라이언트 자기 선언이나 임상 데이터 탐지 수단이 아닙니다. T10A가 신뢰할 수 있는 서버 환경·자료 출처를 확인해 주입해야 합니다. fixture는 SUCCESS·INPUT_INCOMPLETE·NOT_CONFIGURED·FAILED·OUTCOME_UNKNOWN 5종이며 실제 Storage 객체를 만들거나 이미지를 읽지 않습니다. 내부 ContractError는 고정 코드만 포함하며 현재 HTTP 오류코드의 추가가 아닙니다. 분류되지 않은 공급자 예외는 원문을 노출하지 않고 OUTCOME_UNKNOWN/retryable=false, 출력 위반은 PROVIDER_OUTPUT_INVALID로 거부합니다.

## 오류코드 예시

`AUTH_INVALID`, `ACCOUNT_DISABLED`, `FORBIDDEN`, `ORIGIN_NOT_ALLOWED`, `METHOD_NOT_ALLOWED`, `CONFIG_INVALID`, `INTERNAL_ERROR`, `NOT_FOUND`, `VALIDATION_ERROR`, `VERSION_CONFLICT`, `LINK_EXPIRED`, `LINK_REVOKED`, `ALREADY_SUBMITTED`, `MEDIA_TOO_LARGE`, `MEDIA_INVALID`, `ANALYSIS_NOT_CONFIGURED`, `ANALYSIS_INPUT_INCOMPLETE`, `ANALYSIS_FAILED`, `AI_OUTPUT_INVALID`, `AI_OUTCOME_UNKNOWN`, `RESULT_STALE`, `RATE_LIMITED`. 현재 계약에 구현된 코드는 `AUTH_INVALID`, `ACCOUNT_DISABLED`, `FORBIDDEN`(T03 1단계), `NOT_FOUND`, `METHOD_NOT_ALLOWED`, `ORIGIN_NOT_ALLOWED`, `CONFIG_INVALID`, `INTERNAL_ERROR`, 그리고 계정관리용 `VALIDATION_ERROR`, `VERSION_CONFLICT`, `LOGIN_ID_TAKEN`, `ACCOUNT_PROVISIONING_INCOMPLETE`, `AUTH_ACCOUNT_CONFLICT`, `SELF_CHANGE_NOT_ALLOWED`, `INVALID_STATE`, `PASSWORD_RESET_FAILED`, `AUTH_ADMIN_FAILED`(T03 후속), 환자용 `PATIENT_DUPLICATE_CANDIDATES`(T05, 오류 객체에 `duplicateCandidates`), 상담용 `SEQUENCE_CONFLICT`·`REQUEST_KEY_REUSED`(T06)입니다. `FORBIDDEN`은 T06부터 담당 외 상담 수정 거부에도 씁니다. `VALIDATION_ERROR`는 입력값 원문 없이 항목별 안내(`fieldErrors`)를 담습니다. `FORBIDDEN`은 실제 관리자 경로(계정관리)에서 쓰입니다. 경로 표는 경로마다 `path`(`:이름` 부분 허용)·`method`를 두며, 같은 경로의 다른 방식은 `405`와 `Allow`로 답합니다.

모든 오류 메시지는 개인정보·내부 프롬프트·공급자 키·스택트레이스를 노출하지 않습니다. 실제 OpenAPI 파일은 `packages/contracts/openapi.yaml`에서 관리합니다.

## 상담 작업·방문 기록 (T08, P43~P45 구현 제안)

| 경로 | 요청·응답 | 조건 |
| --- | --- | --- |
| `GET /consultations/:id/work` | consultation(마스킹 번호·담당·현재 권한), submission(id·definitionVersion·answers·submittedAt 또는 null), visit(최신 개정 또는 null), permissions.canSave, safetyFlags | 직원 인증·같은 기관. 원답 버전 미지원은 다른 버전으로 해석하지 않으며 저장 불가 |
| `PUT /consultations/:id/visit` | version(상담 version), completionState(DRAFT/COMPLETE), confirmedTypes, fields, additionalAnswers, confirmations. 응답 `{work, changed}` | 128KiB 상한, 정의하지 않은 기관·기록자·확인자·시각 거부. 같은 기관 관리자·담당자, 제출 존재, 허용 단계 |

- version이 오래됐고 내용도 다르면 409 VERSION_CONFLICT. 최신 저장 내용과 같으면 현재 권한·단계 재검사 뒤 changed=false(버전이 오래돼도 추가 저장 없음). 요청 식별자로 과거 모든 저장 성공 여부를 증명하는 API는 아니며, 그 뒤 다른 수정이 있으면 같은 재전송도 충돌할 수 있습니다. 결과 불명에서는 같은 입력·버전을 유지하거나 최신값을 조회해 명시적으로 새 편집을 시작합니다.
- 본문의 확인값은 `{status: UNCONFIRMED|CONFIRMED, value?, reason, note}`이며 응답/DB는 confirmedBy·confirmedAt를 서버에서 더합니다. 입력 형식 오류는 400(항목별 fieldErrors), 담당 외 403, 타기관/없는 상담 404, 미제출·종결·미지원 버전·허용하지 않은 단계는 409 INVALID_STATE입니다. 문항 정정 이유/메모는 각 1000자, 방문 장문은 2000자 상한입니다. 오류·로그에는 답변 원문을 넣지 않습니다.
- 안전 후보는 출처 문항·해당 응답·저장된 확인 상태/메모를 보여주며 진단·위험점수는 없습니다. 원답 후보는 정정해도 삭제하지 않고 새 확인값·추가 유형의 후보도 합칩니다. 원답·추가 답·방문 입력은 별개입니다.
- `POST /consultations/search`에 concernType(ALL/NAIL/PAIN_INSOLE)·safety(ALL/NONE/UNREVIEWED/REVIEWED/UNAVAILABLE)를 추가했습니다. 유형은 최신 확인 유형 우선, 주의 NONE은 지원되는 제출의 후보 0개, UNREVIEWED는 미확인 후보 있음, REVIEWED는 후보가 있고 모두 확인, UNAVAILABLE은 미제출/미지원 버전입니다. 목록·환자 회차의 safetyFlagCount/unreviewedSafetyFlagCount는 이 기준의 건수(null은 판정 불가)이며 필터는 서버 SQL에서 페이지 제한 전에 적용합니다.

## 상담 단계 요약 · UI Task 9 (2026-10-26)

`GET /api/v1/consultations/:id/steps`는 현재 직원 인증을 거친 읽기 전용 경로다. UUID를 검사하고 기존 media/footprintJobs/aiJobs/finalReports의 `list(principal, id)`를 조합한다. 각 서비스의 기관·현재 권한·삭제 검사를 재사용하며, 401/403/404를 부분 성공으로 감추지 않는다. SQL·쓰기·분석 실행·다운로드 URL 발급을 추가하지 않는다.

응답은 `{data: WorkStepSummary}`이고 계약은 `packages/contracts/src/workSteps.ts`다.

| 항목 | 값·의미 |
| --- | --- |
| capture | null 또는 `{left, right, photoCount, needsQualityCheck}`. 좌우는 FILE/NOT_PROVIDED/CAPTURE_UNAVAILABLE. 건수는 READY인 STAFF 파일만 세며 환자 질문지 사진은 제외한다. photoCount는 발도장을 제외하고, needsQualityCheck는 NEEDS_REVIEW 파일 수다. |
| footprint·ai | 각각 null 또는 NONE/NOT_CONFIGURED/RUNNING/SUCCEEDED_CURRENT/SUCCEEDED_CHANGED/FAILED/UNKNOWN. 최신 작업 기준이며 QUEUED도 RUNNING, OUTCOME_UNKNOWN은 UNKNOWN으로 요약한다. |
| result | null 또는 `{state: NONE/DRAFT/FINALIZED, revision: 양의 정수 또는 null, inputCurrentness: CURRENT/STALE/null}`. 현재 확정 개정의 `basis.inputHash`와 기존 `currentInputHash` 비교 결과만 전달하며 해시는 노출하지 않는다. 미작성/초안은 개정 번호·최신성 모두 null. 현재 확정 개정을 찾지 못하면 result 전체가 null이다. |

부분 미구성·일반 조회 장애는 해당 항목 null(확인 불가), 정상 조회의 작업 없음은 NONE이다. 네 서비스가 모두 미구성이면 503 CONFIG_INVALID, 구성된 서비스가 있지만 모든 조회가 실패하면 503 INTERNAL_ERROR다(2026-10-27 검토 F8). 어느 조회에서도 상담 존재를 확인할 수 없으면 존재/부재를 단정하지 않으며 200 전부 null로 숨기지 않는다. 하나라도 발생한 401/403/404는 그대로 전달한다.

요청 로그에는 `workspace:steps_unconfigured`(503 CONFIG_INVALID), `workspace:steps_unavailable`(503 INTERNAL_ERROR), `workspace:steps_partial`(200이지만 일부 항목 null)의 고정 분류만 추가한다(같은 날 후속 N4). 부분 미확인은 서비스 미구성·조회 실패·확정 개정 누락 등을 포괄하며 개별 원인을 추정하지 않는다. 분류는 응답 DTO에 포함하지 않는다. Node 로그는 `workspace.steps` 경로·HTTP 상태·오류 코드·위 세 문자열이 맞을 때만 detail을 허용하며 다른 detail은 계속 제외한다.

원시 오류·원답·분석 결과를 반환하지 않는다. 네 조회를 하나의 DB snapshot으로 만들지는 않으며, 이 요약은 단계 안내용이다. `inputCurrentness`도 조회 시점의 입력 일치 표시이지 수정·최종확정의 권한/최신성 판단을 대신하지 않는다. 저장·확정 API는 기존대로 현재 상태를 다시 검사한다. 로컬 계약/서비스 대역과 API handler 검증을 수행했고 실제 DB/Auth/화면 통합은 UI Task 23에서 확인한다.

## T09 비공개 파일 API (2026-10-13, 구현 제안)

| 경로 | 접근·동작 |
| --- | --- |
| GET /consultations/:id/media | 같은 기관 현재 직원. 공개 사진은 제출 연결 뒤에만 표시, 직원 파일/좌우 슬롯·수정 가능 여부 |
| POST /consultations/:id/media/upload-request | 관리자/현재 담당자. requestKey·mediaType·laterality·toeNumber·sizeBytes·mimeType·checksum·replaceAssetId. 경로/파일명/기관 입력 거부 |
| POST /consultations/:id/media/complete | mediaId. 실제 바이트 검증·final 저장 후 현재 권한 재확인·READY/교체/감사 |
| GET /media/:id/download | 같은 기관의 현재 사용 중 직원(담당 외 포함, D30). 조회 가능한 READY 파일에만 짧은 서명 URL 발급, 만료 URL은 DB에 저장하지 않음 |
| DELETE /media/:id | version 확인 후 논리제거, 원본 객체 보존. 제출 사진은 불가 |
| PATCH /media/:id/assessment | 품질·사유·version, 서버 기록자/시각으로 새 개정 |
| PUT /consultations/:id/media/slots/:side | 좌우별 파일 없음/촬영 불가·사유·version. 파일이 있으면 먼저 명시적 제거 필요 |
| POST /public/questionnaire/media/list·upload-request·complete·download·remove | 직원 인증 미사용, 매 요청 본문 token으로 OPEN 링크 확인. 그 링크의 사진만. FOOTPRINT 금지, 환자/상담 정보·직원 사진 비공개 |

직원 조회/변경 권한은 D30 A안으로 확정했고 나머지 P46~P48 세부사항은 제안입니다. 역할 강등·담당 변경으로 변경 권한을 잃어도 같은 기관 활성 직원의 원본 조회는 유지합니다. 종결 상담은 조회 전용, 삭제 상담은404, 직원/기관 비활성은 새 URL 발급 거부입니다. 공개 링크 범위·미제출 공개 사진 비공개·제출 원본 보호는 그대로입니다.

직원의 발·발톱 사진은 상담별 최대 5장이다. 새 예약 시 유효한 직원 사진 예약과 등록 사진을 함께 세며, 고객 제출 사진과 좌우 발도장은 이 5장에서 제외한다. 상담 전체 파일 한도는 20개다. 기존 사진은 조회·삭제할 수 있다.

로컬 Node API에서 직원 또는 공개 사진 다운로드 경로에 `Accept: image/*`를 보내면 기존 사진 조회 권한을 확인한 뒤 같은 출처로 이미지 본문을 반환합니다. 서버가 지정된 저장소 인증서를 검증하고 JPEG·PNG·WebP와 10MiB 상한을 적용합니다. 응답은 캐시하지 않습니다. 기존 JSON 서명 URL 응답도 유지합니다.

발톱이 포함된 상담은 공개 최초 제출의 `mediaIds` 또는 재제출의 `revisionMediaIds`로 중복 없이 최대 5장의 사진을 연결합니다. 유효한 편집 링크의 새 READY 사진과 기존 제출에 연결된 사진을 선택할 수 있습니다. 수정 중인 새 사진은 재제출 전까지 직원의 첨부 목록에 나타나지 않으며, 빠진 기존 파일의 저장 객체는 보존합니다. 발도장은 직원 경로로 올립니다. 같은 제출 키 재전송은 이전 결과를 반환하며 첨부/원답을 다시 쓰지 않습니다. 입력 오류·파일 검증 실패(400 MEDIA_INVALID_FILE), 개수 상한(MEDIA_LIMIT_REACHED), 예약 만료(MEDIA_UPLOAD_EXPIRED), 링크 만료/폐기·상태409, 권한403, 타기관/미노출대상404를 구분합니다. no-store 응답이며 rawStorage오류/토큰/서명URL은 로그detail에 넣지 않습니다. 서명 뒤 권한을 재확인하지만 최종 확인과 네트워크 전달은 원자적이지 않으며 이미 전달된 URL은 TTL까지 유효합니다(P48).

2026-10-13 검토 보완: 품질·슬롯의 선택 `reason`은 빈 문자열·공백·null·생략을 null로 통일하며, 그 외 값은 trim 후 최대500자입니다. UNUSABLE·CAPTURE_UNAVAILABLE은 정규화 뒤 비어 있으면400 `VALIDATION_ERROR`입니다. DB의 비어 있지 않은 사유 CHECK는 유지합니다. 정규화한 값이 최신 저장값과 같으면 이전 버전의 재전송도 기존 개정 반환(감사/상담 version 추가 없음), 다른 값이면 기존 version 충돌 검사를 적용합니다. 웹은 목록 조회 중 같은 파일 확인/재전송을 막고 변경 성공 뒤 새 목록 확인까지 공개 제출을 차단합니다. 조회 실패 때 완료 파일·같은 요청/선택 파일은 해당 단계에 맞춰 보존하며, 과거 목록을 변경 후 확인으로 쓰지 않습니다.

## T10A 발도장 작업 API (2026-10-14~15)

공통 계약은 `packages/contracts/src/footprintJobs.ts`. 모든 성공 응답은 기존 `{data}` 봉투를 사용합니다.

| 경로 | 요청·응답 |
| --- | --- |
| POST /consultations/:consultationId/footprint-jobs | `{idempotencyKey: UUID, version, retryOf?: UUID|null, acknowledgeDuplicate?: boolean}`. 생성202/같은 요청200, `{created, job}`. 스냅샷·해시·dataOrigin·공급자 자기 선언은400 |
| GET /consultations/:consultationId/footprint-jobs | `{version, canRequest, mockEligible, jobs}`. 최신20개, 각 작업의 결과·시도 이벤트·조회 시점 CURRENT/STALE |
| GET /consultations/:consultationId/footprint-jobs/:jobId | 같은 응답 형태의 jobs 한 건. 다른 상담/기관 작업은404 |
| POST /internal/footprint-jobs/run | `x-outfoot-job-time`·`x-outfoot-job-nonce`·`x-outfoot-job-signature`. 서명 인증 뒤 최대5개 순차 실행, `{processed}`만 반환. 직원/익명/잘못된 서명/재사용/Origin은403 |

조회는 같은 기관 활성 직원, 생성·수동 재시도는 관리자/현재 담당자이며 종결은 조회만, 삭제는404입니다. 사용자/기관 비활성403, version 불일치409 VERSION_CONFLICT, 같은 키 다른 내용409 REQUEST_KEY_REUSED, 진행 작업 중 새 요청·잘못된 retryOf·최신 실패/불명 뒤 확인 없는 일반 요청은409 INVALID_STATE입니다. 같은 키의 재전송은 현재 권한 확인 뒤 키를 먼저 찾아 입력이 바뀌어도 기존 작업과 STALE을 반환합니다. 임상 실행 허용 조건은 이 기술 권한과 별개입니다.

수동 재시도는 retryOf와 acknowledgeDuplicate=true가 함께 필요하며 새 작업·서버 요청자/확인 시각·FOOTPRINT_JOB_RETRIED 감사를 남깁니다. 입력은 현재 버전으로 새로 수집하고 이전 작업/결과를 보존합니다. 결과·입력 해시·출처·오류의 일치 여부를 Zod로 검증합니다. 원본 스냅샷, 임대 토큰, 서명 URL은 직원 응답에 포함하지 않습니다. 일시 준비 실패는 제한 재시도, 잘못된 출력은 FAILED/PROVIDER_OUTPUT_INVALID(원문 미저장), 전송 이후 불명은 OUTCOME_UNKNOWN이며 자동 재호출하지 않습니다.

## T13 AI 작업 API (2026-10-15)

공통 ai-input-v1/ai-draft-v1/ai-result-v1 및 작업 DTO는 contracts/ai.ts입니다. 상태 SUCCEEDED는 검토 초안의 구조 처리 성공이며 임상/최종 승인이 아닙니다.

| 경로 | 계약 |
| --- | --- |
| POST /consultations/:id/ai-jobs | {idempotencyKey, version, mode?: SUMMARY_ONLY, retryOf?, acknowledgeDuplicate?}. 새 작업202·동일 요청200 {created,job}. 서버 입력/출처/프롬프트/발도장 참조 자기 선언과 CARE_SUPPORT는400 |
| GET /consultations/:id/ai-jobs | {version,canRequest,mockEligible,jobs}. 최근20건과 조회 시점 CURRENT/STALE, 검증된 draft/검증 이유/실행 이력 |
| GET /consultations/:id/ai-jobs/:jobId | 동일 형태의 jobs 한 건. 타기관/다른 상담 작업404 |
| POST /internal/ai-jobs/run | AI 전용 HMAC 시각/nonce/서명, 최대5개 순차 실행, {processed}만 반환. Origin/직원/익명/잘못된 서명/재사용403 |

현재 직원/기관과 관리자·담당 권한, 종결/삭제, version/idempotency/retryOf 정책은 T10A와 같습니다. 키 내용 충돌409 REQUEST_KEY_REUSED, 최신 version 불일치409 VERSION_CONFLICT, 진행 작업 중 새 요청이나 실패/UNKNOWN 뒤 확인 없는 새 요청409 INVALID_STATE입니다. 세부 입력·근거·검증 정책은 [AI 문서](12_AI_ANALYSIS.md#t13-로컬-구현-계약-2026-10-15-p55p58)를 따릅니다. 직원 DTO에는 입력 원문·원시 응답·임대 토큰이 없습니다. 안전 거부는 FAILED/SAFETY_REFUSAL, 잘못된 출력은 FAILED/PROVIDER_OUTPUT_INVALID, 결과 불명은 OUTCOME_UNKNOWN입니다. 원시 응답은 제한된 별도 표에 보존할 수 있으나 검증되지 않은 draft는 응답하지 않습니다.
