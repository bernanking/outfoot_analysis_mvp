# M02B Node SQL·동일 출처 웹 로컬 실행

2026-10-16. 범위는 SQL 연결·제한 계정·트랜잭션/pool·health·Vue 정적 제공이다. 실제 인증/계정/세션 M03, 파일 객체 M04, Worker M05, Docker/복원 M06, Railway M07은 미구현이다. 기존 Supabase/Vite·자료·설정·미커밋 변경은 보존한다. 완료 판정과 최종 검사/정리는 아래 실행 기록을 따른다.

## 실행과 복구

[독립 PG 절차](25_POSTGRES_LOCAL.md)를 먼저 읽는다. 기존 DB에 이 경로를 적용하지 않는다.

```sh
npm run pg:up
npm run pg:map
npm run pg:prepare-api
npm run api:build
npm run web:build-node
APP_ENV=local AI_MODE=disabled ALLOWED_ORIGINS=http://127.0.0.1:5181 PORT=5181 OUTFOOT_DATABASE_CONFIG=.local/postgres-m02a/api-config.json OUTFOOT_WEB_ROOT=apps/web/dist/node npm run api:start
```

- localhost:5181로 실행 중인 다른 서비스가 있으면 사용하지 않는 별도 PORT/Origin을 정한다. 기본 bind는127.0.0.1, PORT0은 OS 배정이며 기존 서비스를 종료하지 않는다. 원격 bind·Docker는 M06이다.
- `pg:up`은 소유 표식/컨테이너/볼륨/system identifier를 검증하고 실제 재개 포트를 갱신한다. 이후 `pg:prepare-api`가 같은 대상을 다시 확인해 API 설정의 실제 포트를 반영한다. 과거 포트를 복사하지 않는다.
- `.local/postgres-m02a/api-config.json`은 API 전용 비밀 설정(0600, 소유 사용자)이다. 출력·Git·웹·로그에 넣지 않는다. 기존 `.env`·Supabase/PG* 설정으로 fallback하지 않는다. Node 서버는 Docker CLI를 실행하지 않는다.
- 전화번호 연결은 별도 `OUTFOOT_PHONE_ENCRYPTION_KEY`/`OUTFOOT_PHONE_LOOKUP_KEY`를 명시 주입할 때만 조립한다. 기존 키를 읽거나 교체하지 않았고 이번 검사는 매 실행 생성한 별도 합성 키만 사용한다. 키가 없어도 DB 연결이 가능하나 해당 서비스가 미구성이고 업무 readiness=false다. 실제 자료·키 이전은 별도 단계다.
- `OUTFOOT_WEB_ROOT`가 없으면 API만 제공한다. 지정한 웹 경로가 없거나 Node build marker가 아니면 시작 실패 후 pool을 닫는다. Vue/Supabase 주소로 대신 연결하지 않는다.
- 정상 종료: HTTP 수락 중단→진행 요청 최대5초→미완료 소켓 종료→pool 최대2초. SIGINT/SIGTERM 중복은 한 번 처리한다. 포트 충돌·웹 시작 실패에도 새 pool을 닫는다.
- 재현: `npm run pg:test-api`는 API/Vue Node 산출물이 필요하다. 이어 `npm run pg:test`를 **순차** 실행한다. M02A 검사는 public 업무 행이 비어 있어야 한다. 자기 합성 자료가 정리되지 않으면 임의 reset하지 말고 실패 원장을 확인한다.
- 종료 후 `npm run pg:stop`. 새 기준 DB·볼륨·private 재개 설정·API 계정은 보존하며 기존 Supabase/Vite는 중단하지 않는다. 앱·검사 중단 후 새 환경 사용을 멈추면 기존 업무 환경은 계속 유지된다.

## SQL 원본·역할·pool

`packages/server-adapters/src/postgres/stores.ts`는 기존 `supabase/functions/api/*Database.ts`의 순수 SQL factory를 그대로 재수출한다. Node/Deno가 같은 함수/잠금/DTO 매핑을 사용하며 업무 SQL을 복제하지 않는다. 옛 경로에 공통 소스가 남는 의존은 전환 중 명시적으로 유지한다. api-core에는 Node/driver/process/Buffer를 넣지 않는다. 웹·공용 코드의 server-adapters/driver import는 ESLint 검사로 막는다.

`outfoot_api`는 NOLOGIN을 유지한다. 별도 `outfoot_api_connection`은 NOINHERIT·LOGIN이며 API 역할만 SET LOCAL ROLE 할 수 있다. superuser/BYPASSRLS/CREATEDB/CREATEROLE/replication·owner/Worker/Auth 전환·DDL 권한이 없다. 직접 연결에는 대상 identity/업무 migration ledger 읽기만 추가한다. 앱은 owner/bootstrap/migrator 비밀번호를 사용하지 않는다.

역할 DDL은 `db/postgres/role-migrations/0001_api_connection.sql`, 원장은 `outfoot_control.role_migrations`이다. 역할 생성 권한이 없는 기존 업무 migrator에 권한을 늘리지 않고, 대상 확인을 통과한 bootstrap 준비 도구가 advisory lock(17002,1)·트랜잭션·파일 SHA256으로 처리한다. 재실행은 원장/역할 권한을 확인하고 동일 비밀번호와 현재 포트를 사용한다. 암호는 SQL 파일에 없고 준비 도구가 별도 주입한다. 이미 적용한 업무0001/0002와 원본 Supabase 이력·checksum은 바꾸지 않았다. 준비 중 실패는 역할 DDL/원장을 rollback하며 private 파일이 먼저 생성됐다면 다음 준비가 같은 소유/identity를 확인해 재개한다. 앱 시작은 DDL·seed를 수행하지 않는다.

pool2, prepare=false, connect3초, statement5초, lock1초, idle-in-transaction5초, idle20초가 P73 로컬 구현 기본값이다. 각 업무 트랜잭션의 단일 연결에서 SET LOCAL ROLE을 사용하며 반환/예외/timeout 뒤 역할을 복원한다. 스토리지/Auth/공급자를 트랜잭션에 호출하지 않는다. 연결 끊김/COMMIT 응답 불명을 쓰기 미실행으로 단정하거나 자동 쓰기 재실행하지 않는다. 기존 요청 키로 조회/재전송할 책임은 유지한다.

**드라이버 장애 보완:** postgres3.4.9의 실제 연결 강제 종료에서 null socket 예외를 재현했다. [고정 버전·해시·upstream 근거·적용/제거 절차](../patches/postgres-3.4.9.md)의 작은 Node 보완을 root postinstall로 적용한다. API prebuild는 누락/변형을 거부하며 수정된 드라이버를 production JS에 포함한다. 단절된 트랜잭션의 늦은 query/commit이 새 연결에 실행되지 않도록 거부한다. 별도 드라이버/큐/인증 라이브러리는 도입하지 않았다.

TLS는 local-only+local+명시 loopback에서만 끈다. verify-full은 인증서 검증을 켜고 선택 CA를 허용한다. 전역 TLS 검증 해제 없음. **실제 TLS 서버/인증서·Railway 연결은 이번에 검증하지 않았다.**

## 상태 계약과 production 차단

`GET /api/v1/health`: 유효한 기본 API 설정이면200/ok=true는 생존 응답이다. 기존 integrations는 설정/주입 의미로 유지하고 선택적 `runtimeChecks`를 추가했다. 기존 Supabase/test 응답은 이 필드가 없어도 유효하다.

| 필드 | 의미 |
| --- | --- |
| database.state | NOT_CONFIGURED, CONFIG_INVALID, CONNECTED, UNAVAILABLE, TIMEOUT, PERMISSION_DENIED, SCHEMA_MISSING, TARGET_MISMATCH |
| database.checkedAt | 실제 확인 시각 또는 미구성 null. 과거 CONNECTED를 새 확인처럼 재사용하지 않음 |
| auth / storage | M02B는 NOT_CONNECTED |
| businessReady | M02B는 false. SELECT1/DB 연결 성공과 인증된 업무 준비를 구분 |

DB probe는 PG17/대상 nonce/system identifier/DB/로그인·역할 속성/멤버십, 필요한 migration checksum과 주요 표/열 읽기·helper EXECUTE를 확인한다. 전체 권한/모든 제약/업무 정확도를 health 한 번으로 보장하지 않으며 별도 SQL 통합 검사가 필요하다. 한 번에 probe 하나,3.5초 응답 제한으로 pool 지연을 TIMEOUT으로 표시한다. 초기 검증이 실패하면 업무 store를 조립하지 않으므로 설정/대상 복구 뒤 서버 재시작이 필요하다.

Node 전용 `GET /api/v1/ready`는 같은 확인 DTO, 현재503/no-store다. API 기본 환경 오류는 기존500 CONFIG_INVALID. 상태 응답에 DB URL/호스트/계정/키/SQL은 없다. Node 직원 경로는 실제 인증 주입이 없어500 CONFIG_INVALID, 내부 실행POST는403, 공개 질문지·파일 서비스도 미주입이다. 미구성 거부가 먼저이므로 해당 경로의 본문 검사는 HTTP 어댑터 테스트 전용 조립에서 별도 검증한다. production 설정/헤더로 대역 인증을 켜는 기능은 없다.

## 같은 출처 Vue

`apps/web/vite.node.config.ts`: envDir=false/envPrefix=[]·고정 VITE_PLATFORM=node·API=/api/v1, 별도 `dist/node`, sourcemap/publicDir 없음. UI 재설계 Task 5부터 공개 빌드 입력 `OUTFOOT_SYNTHETIC_ENVIRONMENT` 하나만 더 받아 정확히 `true`일 때만 검수 환경 띠를 켠다(미지정·그 밖의 값은 false, Docker 전달은 [M06A 기록](34_DOCKER_LOCAL.md)). 기존 Supabase `vite.config.ts`/SDK/세션 코드는 보존하지만 Node 모드의 staffAuth는 캐시/SDK 접근 전에 미연결 오류로 거부한다. 로그인 폼 대신 인증 미연결 안내를 표시한다. 기존 `.env`나 프로세스 VITE_*로 Supabase 설정을 끼워 넣지 못한다. 기존 웹 `npm run build`는 dist/node도 정리하므로 두 모드를 함께 검사할 때 기존 웹 빌드 뒤 Node 웹을 빌드한다.

정적 제공은 실제 Vue route allowlist만 SPA fallback한다. /api 및 /api/*의 오류, 없는 자산, 비허용 메서드가 HTML200이 되지 않는다. GET/HEAD, MIME/nosniff, HTML no-store, hash 자산 immutable, 그 밖 자산 재검증 캐시. API는 기존 no-store. raw URL 인코딩/이중 인코딩·dotfile·상위 경로·소스/map·디렉터리·루트 밖 symlink를 차단한다. self CSP/script/connect, 프레임 금지·referrer 비전송. 정적 build directory는 배포자가 소유한 신뢰 파일이며 실행 중 변경/사용자 업로드를 허용하는 저장소가 아니다.

## 저장소별 구현·이번 검증·미연결

| 저장소 | 실제 새 DB의 제한 API 로그인에서 확인 | 미연결/후속 |
| --- | --- | --- |
| StaffDirectory/AccountStore | auth ID mapping·현재 역할/활성·기관별 목록·날짜/null | 실제 토큰/세션, 계정 provision/ban/reset/감사 M03. 목록 성공을 Auth 구현으로 취급하지 않음 |
| PatientStore | 합성 phone bytea 암복호화/조회 hash·기관 분리·중복 후보·비활성 거부 | 실제 보호 키/자료 이전 |
| Consultation/PublicQuestionnaireStore | 회차·동시 같은키·키 충돌·담당 거부·공개 제출 동시 replay·배열/원답 JSON 보존·삭제 회차 비재사용 | production 공개/직원 HTTP 인증 흐름 M03/M06 |
| VisitStore | version 충돌·불변 개정·0/null/배열·원답/확인 분리 | 실제 임상 승인·운영 정책 |
| MediaStore | 좌측 READY **메타데이터 fixture**·품질 개정·우측 촬영불가 슬롯·legacy 안정 참조/기관 범위 | 이미지 바이트 검사·객체 IO/URL/정리 M04. 실제 Storage 성공 아님 |
| Footprint/AiJobStore | 서버 snapshot/해시·MOCK 출처·요청키·NOT_SENT·STALE·명시 재시도/retryOf·원본 변경 거부 | Worker/공급자/예약 M05. FAILED는 제한된 합성 중단 주입, 분석 실행 없음 |
| FinalReportStore | 별도 초안/중복키·최신 입력 변화 거부·감사 실패 전부 rollback·담당만 확정·불변 개정·이전 인쇄 DTO | 실제 AI 성공/일반 케어 임상 승인/새 인증 UI 흐름 아님 |
| AdminRecordsStore | 검색/이력·현재 ADMIN/타기관·삭제키/replay·원본/감사 보존·삭제 뒤 일반 접근 거부 | audit/logins는0A000 AUTH_NOT_CONNECTED, 빈 성공/실패0건으로 대체하지 않음. M03 수집/최근 로그인 |

Node/Deno 실제 동일 SQL projection 비교는 UUID/Date/JSONB/배열/null/phone bytea·파일 참조·AI snapshot을 해시로 대조하며 원문은 출력하지 않는다. Deno는 read-only 제한 계정으로만 실행한다. 이는 새 Auth·Deno Edge 전체 E2E나 Storage 검증이 아니다.

## 검증 기록과 완료 판정

**2026-10-16 M02B DONE, M02 DONE(로컬 전환 기반). 다음 M03은 대기한다.** 아래는 이번에 실행한 결과다. 이전 M02A 전체1,134·M01/T16의 과거 수치를 이번 성공으로 대신하지 않으며 부분 재검사도 중복 합산하지 않는다.

| 이번 검사 | 결과와 증거 범위 |
| --- | --- |
| `npm test` | 1,154건 통과: Node40, 웹492, api-core326, contracts99, questionnaire34, server-adapters4, scripts151, DB 도구 단위8. 실제 DB 검사와 별도 집계 |
| `npm run pg:test` | 새 PG17.11에서 M02A SQL45시나리오 회귀 통과. driver 보완 후 다시 실행했으며 기존 Supabase pgTAP 결과가 아님 |
| `npm run pg:test-api`의 실제 검사 진입점 | `node --experimental-transform-types --no-warnings db/postgres/tools/check-api-local.ts` 최종25시나리오 + 기본 역할/pool/연결 정리3검사 통과. 제한 API 계정의 실제 SQL·코어, 실패 주입, production HTTP/종료를 구분해 출력 |
| 실제 Node/Deno 동일 SQL | Deno2.1.4의 제한 계정 read-only projection과 Node 결과 해시 일치. 해당 검사는 위25개에 포함하며 추가 합산하지 않음 |
| 타입·린트 | `npm run typecheck`, `npm run lint` 통과. api-core/웹의 서버 어댑터·driver import 금지 회귀 포함 |
| production 산출물 | 기존 웹 `npm run build`, 별도 `npm run web:build-node`, `npm run api:build` 및 두 웹 번들 비밀값 검사 통과. Node JS+Vue를 실제 실행해 API/자산/SPA·SIGINT/SIGTERM·포트 충돌/시작 실패·DB 지연/단절/권한/스키마를 검사 |
| Node 웹 설정 격리 | 합성 VITE 플랫폼/API/Auth 값을 외부 환경에 주입해도 Node 설정이 고정되며 산출물에 해당 canary가 없음. 실제 자격증명을 사용한 검사가 아님 |
| 기존 Deno 호환 | `npm run functions:check`와 새 SQL projection helper의 Deno check 통과. 기존 Edge 전체 HTTP 통합은 별도 미실행 |
| 실제 Chrome | production `/login` 안내·로그인 폼 없음, 새로고침, `/patients` 직접 진입 후 로그인 안내로 이동 확인. 이번 탭만 닫음. 실제 로그인/인증 업무 흐름·인쇄·전체 브라우저 검수 아님 |
| 변경 확인 | `git diff --check` 통과, 관련18문서 로컬 링크260개 대상 존재·작업 상태 대조, Supabase 원본 변경 없음. `npm run pg:map` 원본26파일/442문장 매핑 일치 |

초기 실패는 최종 성공과 구분한다. 실제 backend 단절에서 드라이버의 null socket 프로세스 종료를 관찰했고 위 보완 후 production artifact의 단절·재연결과 종료된 transaction의 늦은 query/commit 거부를 재검증했다. 초기 fixture 기대값/형식·타입·린트 문제도 수정 후 해당 검사와 최종 회귀를 통과했다. sandbox가 Docker/프로세스 접근을 막은 경우 승인된 범위에서 재실행했으며 접근 실패를 검사 통과로 집계하지 않았다. 웹의 큰 chunk 경고는 남아 있지만 빌드 실패는 아니다.

**미실행:** 기존 Supabase DB를 변경하는 pgTAP/Data API·Auth/Storage·T15/AI/발도장 Edge 통합은 이번에 실행하지 않았다. 원본 SQL·마이그레이션·기존 진입점은 변경하지 않았고 새 표준 PG/제한 계정에서 해당 코어/SQL 범위를 재검사했다. 실제 인증·세션·Storage 객체·Worker/cron·외부 공급자·TLS·Railway·전체 백업 복원은 해당 후속 단계의 책임이다. 기존 Data API가 없는 것을 접근 차단 통과로 세지 않는다. 합성 principal/메타데이터·실패 주입을 실제 인증·파일 검증·분석 성공으로 보고하지 않는다.

## 종료 상태

- 대상 확인을 거친 새 DB: public 업무표24개의 행 합계0, 업무 migration2·role migration1. API/Deno 검사 연결0, 발도장/AI QUEUED·RUNNING 각각0, 실패 주입 제약0을 확인했다.
- 이번 production 검증 서버는 정상 종료했고 검증용 임시 디렉터리는 남지 않았다. 개별 검사의 임시 설정도 정리됐다. 비밀값 없는 검사 로그는 임시 디렉터리에만 남겼고 문서에는 결과만 기록했다.
- `outfoot-m02a-ce08ca6e`는 중지했다. 기준 스키마·볼륨·API 연결 계정·재개 설정은 후속 사용을 위해 보존했다. private 설정/비밀 파일은0600·symlink 아님을 확인했다. 이번 포트32778은 기록용이며 재개 때 `pg:up`/`pg:prepare-api`로 다시 확인한다.
- 기존 Supabase·Vite 프로세스는 유지했다. 기존 DB의 read-only 종료 집계에서 cron 활성0, 발도장/AI QUEUED·RUNNING 각각0이었다. 기존 자료·계정·파일·설정·원격 자원은 변경하지 않았다. 커밋·푸시는 하지 않았다.

## 남은 책임

M03: 인증 라이브러리/O15·P29·계정 운영/세션·현재 기관/역할 HTTP 증명, AuthAdmin·D31 동등 감사/최근 로그인, Node login UI 연결. 현행 업무 규칙은 바꾸지 않는다. M04: legacy provider/path를 보존하는 실제 객체 resolver/검증/서명 URL. M05: Worker·예약·임대 회수와 SENDING 결과 불명. M06/M07: 실제 TLS·장시간/부하·복원·컨테이너/프록시·운영 종료와 COMMIT 응답 유실 리허설. 기존 기관 상태 경합의 알려진 한계도 그대로 이관한다. 원격 자료/계정/파일 존재는 미확인이며 이번에 조회/이전하지 않았다.

공식 참고: [Postgres.js 연결/트랜잭션/종료](https://github.com/porsager/postgres), [PG17 SET ROLE](https://www.postgresql.org/docs/17/sql-set-role.html), [PG17 CREATE ROLE](https://www.postgresql.org/docs/17/sql-createrole.html), [Vite env/mode](https://vite.dev/guide/env-and-mode), [Vite envDir/envPrefix](https://vite.dev/config/shared-options). 세부 timeout/pool/patch는 사용자 운영 승인과 다른 P73 기술 구현 선택이다.
