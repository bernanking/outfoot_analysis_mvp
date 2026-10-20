# 기술 아키텍처 기준

## M06C 독립 복원 경계 · 2026-10-18

소유 확인된 M06A 원본과 두 독립 복원 대상은 PG system identifier·S3·network·volume·private 신원을 공유하지 않는다. API/Worker를 중지한 일관성 구간의 DB/Auth/파일/키를 별도 민감 산출물로 복원했다. 앱 시작과 준비/복원을 분리하고 복원 API 허용과 Worker 명시 재개를 나눈다. 기존 production 업무/health 코드는 바꾸지 않았다. [절차·증거·M06 완료와 원격 잔여](36_RESTORE_LOCAL.md). 아래 M06A/B/C 미완료 설명은 당시 기록이다.

## M06A Docker 실행 경계 · 2026-10-17

[Docker 로컬 구성](34_DOCKER_LOCAL.md)은 같은 출처 Vue production+Node API와 별도 Worker 이미지를 실행한다. build에 기존 순수 SQL 모듈을 포함하되 runtime에는 bundle/필수 의존성만 둔다. `tools/container-local`의 Docker/fixture/인증서/DDL 준비는 production import 금지다. 기존 api-core의 플랫폼 중립과 업무 상태 머신은 바꾸지 않는다.

호스트 bind 기본127.0.0.1을 유지하고 컨테이너에만 명시0.0.0.0을 사용한다. S3 internal HTTPS endpoint와 브라우저 publicEndpoint는 신뢰 서버 설정에서 각각 검증하고 서명 이전에 구분한다. DB는 verify-full과 전용 테스트 CA다. API는 별도 Worker 상태를 health에 추측해 넣지 않는다. M06B 전체 흐름·M06C 독립 복원·M07 실제 Railway는 미완료다. 아래 M05 이전의 Docker 미실행은 당시 기록이다.

## M05 Node Worker 연결 · 2026-10-17

새 환경은 같은 출처 웹/API와 별도 `apps/worker` 프로세스다. Worker는 제한 PostgreSQL 연결으로 기존 `runFootprintJob`/`runAiJob`과 순수 SQL store를 호출하며 HTTP 실행 경로·pg_cron/pg_net/Vault를 추가하지 않는다. 종류별 직렬 polling은 독립적으로 진행하며 공급자 호출은 DB 트랜잭션 밖이다. `.ts` exports는 production ESM 빌드에 포함한다. [주기·권한·종료·검증](33_NODE_WORKER_LOCAL.md).

API는 요청/조회/수동 재시도와 명시적 mock 설정만 조립한다. 별도 Worker 생존·마지막 poll을 API가 추측하지 않으며 `/ready`의 businessReady=false는 유지한다. 현재 mock은 검증된 v1/v2 스냅샷만 사용하고 이미지 바이트를 읽지 않는다. 실제 공급자·Railway·전체 Docker/복원은 후속이다. 아래 이전 단계의 미연결 설명은 해당 시점 기록이다.

## M04B Node Storage 조립 · 2026-10-17

`apps/api`가 선택적 OUTFOOT_STORAGE_CONFIG를 읽어 정식 S3/registry 어댑터와 기존 media 서비스를 조립한다. core는 Web Request/AbortSignal·Uint8Array 포트만 사용하며 SDK/Node/DB 드라이버는 서버 경계에 있다. 제한 Node 수신과 S3 호출 동안 DB 잠금을 유지하지 않고, 별도 verifier pool의 증거를 이후 READY 트랜잭션에 연결한다. 최종 객체와 DB의 커밋은 별개다. [흐름·잠금·실패 복구·pool](32_NODE_MEDIA_LOCAL.md).

Storage health는 등록 설정·제한 DB 역할·두 버킷 읽기 접근까지만 확인한다. readiness는 Worker 미연결로503/businessReady=false다. health-time 쓰기·DDL·bucket 생성·legacy fallback은 없다. 웹 CSP에는 신뢰 서버 설정의 S3 origin만 추가한다. 기존 Edge 진입점은 유지하며 아래 미연결 설명은 이전 단계 이력이다.

## M04A 서버 전용 S3 경계 · 2026-10-17

`packages/server-adapters/src/storage/s3.ts`만 SDK를 사용하고 기존 MediaObjectStorage/이미지 검증을 재사용한다. `tools/storage-local`이 별도 Docker 소유/대상·합성 fixture·Chrome harness를 관리하며 일반 어댑터에는 Docker 의존이 없다. core/웹의 SDK 및 production의 로컬 도구 import를 차단한다. `apps/api` 조립·Storage NOT_CONNECTED·businessReady=false는 유지한다. DB/Auth/pool·기존 Supabase 경로 변경 없음. 위치 registry와 안정 ref/schema/hash 연결은 M04B 설계만 작성했다. [구조·정확한 바이트·미연결 범위](31_S3_STORAGE_LOCAL.md).

## M03D archive 경계 · 2026-10-17

공용 계약·core 허용 DTO·기존 Node 관리자 조회만 확장했다. native 인증·세션/계정관리·D31 수집은 재사용한다. 별도 archive와 제한 수입 함수는 후속 migration0008/role0004이며 도구는 db/postgres/tools 전용이다. production에 파일 수입/PoC 경로를 넣지 않았다. [구조·전환 게이트](30_AUTH_ARCHIVE_LOCAL.md).

## M03C 계정관리 조립 경계

`api-core/modules/admin/transactionalAccounts.ts`는 기존 검증/잠금/정책과 런타임 중립 관리 포트를 사용한다. `server-adapters/src/auth/accounts.ts`가 공식 hashPassword를 잠금 밖에서 실행하고 같은 업무 postgres 연결의 제한 SQL 함수로 Auth/업무/감사를 원자 처리한다. `apps/api`가 이를 실제 Auth 구성 때만 주입한다. 기존 Supabase AccountStore는 공유 SQL helper 추출 외 동작을 유지한다. Auth pg/collector pool은 여전히 별개이며 SDK/Node/DB 모듈을 코어·웹에 넣지 않는다. [대응표·권한·검증](29_NODE_ACCOUNTS_LOCAL.md).

## M03B Node 인증 연결 · 2026-10-17

D33에 따라 `packages/server-adapters/src/auth`에 Better Auth1.7.10·pg Auth/collector pool을 두고 `apps/api/src/auth.ts`가 명시한 login/session/logout만 공개한다. `api-core`는 기존 StaffAuthenticator/StaffDirectory와 순수 현재 상태 검사를 재사용하며 SDK/Node를 포함하지 않는다. PoC·시험 헤더·가입/범용 관리자 경로는 production에 없다. 성공 감사는 DB session trigger, 제한 실패는 별도 collector다. 업무 API postgres pool과 Auth pg pool은 별도 트랜잭션이다. Node 웹은 같은 출처 쿠키를 사용하고 기존 Supabase 모드는 보존한다. Storage/Worker 미연결로 businessReady=false이며 Railway 배포를 뜻하지 않는다. [역할·pool·종료·검사](28_NODE_AUTH_LOCAL.md). 아래 M01~M03A 설명은 각 단계 당시 기록이다.

## D32 전환 목표와 현재 구현

2026-10-16: T16 로컬 완료 뒤 Railway 전환을 계획합니다. **기존 업무 실행은 Cloudflare 정적 설정·Supabase Edge/Auth/Storage/DB**이며 아래 구현 기록은 그 근거입니다. 목표는 Railway 웹(Vue 정적+Node API 같은 출처), 별도 상시 Worker, PostgreSQL, 비공개 S3 호환 Buckets입니다. 인증 구현은 Better Auth+DB 세션 후보를 M03에서 검증합니다. M01에서 업무 미연결 `apps/api` Node 진입점·production JS 빌드·HTTP/종료 검증만 추가했습니다. 이후 M02B에서 SQL/같은 출처 웹을 연결했고 Auth/파일/Worker는 미구현입니다.

M03A는 `tools/auth-poc`의 별도 PG/Node/Vue 진입점에서 후보 인증만 검증합니다. 공용 코어·실제 API·웹·Supabase 진입점의 PoC/후보 import를 ESLint로 금지하고 기존 production 산출물에는 포함하지 않습니다. [스키마/역할/풀·실험 결과·미연결 범위](27_AUTH_POC_LOCAL.md). 실제 인증 도구/정책 채택은 O15/P29 결정 후입니다.

`packages/api-core`의 Request/Response·업무 규칙·ports는 유지합니다. Node 전용 진입점은 `apps/api`/`apps/worker`, 공유하는 SQL/파일/인증 연결은 필요한 서버 어댑터에 두는 제안이며 웹에서 서버 모듈을 import하지 않습니다. 업무 DB 직접 브라우저 접근 금지, 현재 기관/직원/담당 권한 검사·불변 원본·동시성 조건을 유지합니다. M02A는 독립 PG17에 `db/postgres/migrations`와 원본 매핑·검증 도구를 추가했습니다. Node SQL 연결/정적 제공은 M02B 로컬 완료입니다([실행 구조](26_NODE_POSTGRES_LOCAL.md)).

D25·D29의 배포 플랫폼 부분만 D32로 대체하며 D29의 mock 중간 검수 우선은 유효합니다. 기존 Cloudflare 배포·Supabase 원격 함수 import/호스팅 훅 검증은 새 배포의 필수 경로가 아닙니다. 대응하는 Node 빌드·동일 출처 보안·인증 감사·Worker·파일 검증으로 재배정합니다. 기존 경로를 유지하는 동안의 회귀 검사는 계속합니다.

[목표 그림·실제 파일별 전환 영향](24_RAILWAY_TRANSITION.md#목표-구성과-필요한-경계), [작업 계획](plans/2026-10-16-railway-migration.md), [AWS 최소 준비/미정](24_RAILWAY_TRANSITION.md#aws는-운영-이후의-판단-대상)을 따릅니다. AWS 구현·배포는 범위 밖입니다.

## M01 Node 실행 기반 · 2026-10-16

M01 별도 실행 경로: `apps/api/src/index.ts`가 환경·시그널을 처리하고 `server.ts`가 Node HTTP를 Web 표준 Request/Response로 변환해 기존 코어를 호출합니다. 업무 서비스 주입은 없으며 공개 health도 업무 준비 상태를 보장하지 않습니다. Node 전용 코드/어댑터를 공용 패키지·웹으로 가져오는 경로를 ESLint로 차단합니다. Vite Node 빌드는 공용 `.ts` exports만 묶어 `apps/api/dist/index.js`를 생성하며 기존 웹 빌드·Deno 경로는 유지합니다. [실행 방법](../README.md#node-api-실행-m01)·[P71/검증](24_RAILWAY_TRANSITION.md#m01-node-진입점-구현검증--2026-10-16).

## M02A DB 적용 기반 · 2026-10-16

새 PG 인스턴스는 기존 Supabase와 컨테이너/볼륨/포트를 분리합니다. bootstrap/migrator/NOLOGIN owner와 API·Worker·Auth 권한을 분리하고 원본 SQL의 업무 구조·잠금/불변성은 유지합니다. Auth 감사·Storage·scheduler 의존은 후속으로 이관하며 가짜 schema를 만들지 않습니다. 새 추가 runtime 확장 없이 plpgsql 기본과 PG 내장 UUID/SHA만 사용합니다. M02A 종료 당시 M02 IN_PROGRESS였고 현재 M02B까지 DONE입니다. [실제 구현·검증·M02B 책임](25_POSTGRES_LOCAL.md).

## M02B SQL·정적 제공

`composition.ts`가 확인된 제한 pool과 기존 코어 서비스를 조립하고, `static.ts`가 Node용 Vue 산출물만 제공합니다. 직원/공개 질문지/파일/내부 실행 인증 경로는 열지 않습니다. `server-adapters/postgres/stores.ts`는 기존 SQL 파일을 재수출해 Node/Deno의 업무 의미를 하나로 유지합니다. 기존 경로는 아직 공통 SQL의 원본 위치입니다. SQL driver·서버 모듈의 웹/코어 import는 정적·동적 경계 검사로 막습니다.

Node health의 DB 관측은 업무 readiness와 별도입니다. 무효/미확인 DB에는 서비스를 조립하지 않습니다. production은 실제 인증 없이 업무 성공을 만들지 않습니다. 역할/트랜잭션·보완 driver·정적 보안·남은 M03~M07 책임은 [실행 문서](26_NODE_POSTGRES_LOCAL.md)에 기록합니다. M01 아래 설명의 ‘서비스 미주입’은 당시 기록/현재 API 단독 모드 기준입니다.

## T16 현재 연결 · 2026-10-16

T16 계약은 packages/contracts/adminRecords, 업무 검증/감사 투영은 api-core/modules/adminRecords, PostgreSQL 호출은 functions/api/adminRecordsDatabase로 나눕니다. D31의 공식 PostgreSQL 비밀번호 훅만 Auth 실행 경계에 추가하고 제한 NOLOGIN 역할이 소유합니다. 기존 Auth 직접 로그인과 성공 감사 조회를 유지하며 프록시·새 큐 서버를 추가하지 않았습니다. Cloudflare 정적 웹, api-core 런타임 중립 경계를 유지합니다. 로컬 검증 도구는 기존 설치 Auth 이미지의 임시 인스턴스만 쓰고 정리합니다. 상태는 **DONE(로컬 구현·검증, D31 범위)**이며 [구현·API·검증·제한](23_ADMIN_RECORDS_LOCAL.md#d31-결정-후-종료-검증--2026-10-16)을 따릅니다. T16 종료 당시 다음 작업을 대기했으며, 현재 전환 M02 완료 뒤 M03은 대기합니다. 아래 과거 단계 기록은 당시 근거로 보존합니다.


T15(2026-10-16): `contracts/finalReports` → 런타임 중립 `api-core/modules/finalReports` → Edge `finalReportDatabase`로 분리했습니다. 확정은 현재 권한·전체 입력 재계산·불변 개정·상태/version·감사·재전송 응답을 단일 DB 트랜잭션에서 처리하고 외부 호출을 하지 않습니다. 직원→기관/환자→상담, worker 상담→작업 순서와 분석 입력 개정 분리는 [상세 절차](22_FINAL_REPORTS_LOCAL.md)를 따릅니다. Cloudflare 정적 웹/Supabase 구조와 기존 내부 인증·임대 경계를 유지합니다.

2026-10-02 사용자 결정 D25·D26으로 MVP 구성을 바꿨습니다. 2026-09-22의 Cloudflare Workers API·D1·R2 구성(D19 일부·D22·P10)은 아래 [이전 구성](#이전-구성-2026-09-22)에 기록으로 남깁니다. 라이브러리 버전은 호환성·라이선스를 확인해 루트 lockfile로 고정하고, PrimeVue·테마 버전은 [디자인 문서](07_DESIGN_SYSTEM.md)에 기록합니다. AWS 이전 경계는 [플랫폼 이전 문서](19_PLATFORM_MIGRATION.md)를 따릅니다. 2026-10-06 D29 당시 운영도 이 구성을 유지하고 AWS 구축은 하지 않기로 했습니다. 2026-10-16 D32가 플랫폼 방향을 Railway로 대체했으며 현재 전환 기준은 위 절을 따릅니다. 기존 런타임 중립 경계·플랫폼 의존 기록을 보존합니다.

## 현재 구현 구성 (D25·D29 당시 선택, 목표는 D32)

| 영역 | 선택 | 상태 | 이유 |
| --- | --- | --- | --- |
| 언어 | TypeScript ESM | 확정 D25 | 웹·서버·공용 계약 타입 일치 |
| 웹 | Vue 3, Vite, Vue Router, Pinia, PrimeVue + OUTFOOT 테마 | 확정 D25 | 기존 화면·테스트 유지 |
| 웹 배포 | Cloudflare Workers Static Assets, 정적 전용(`main` 없음) | 제안 P17 | 아래 [Cloudflare 정적 제공](#cloudflare-정적-제공) |
| 업무 API | Supabase Edge Functions(Deno) 함수 `api` 하나 | 확정 D25·제안 P18 | 서버 처리 경로 하나 |
| 서버 코어 | `packages/api-core` — 웹 표준 Request/Response, Zod, `jose`(JWT 검증, Web Crypto만 사용) | 제안 P18·P25 | Node.js 이전 시 재사용 |
| DB | Supabase PostgreSQL, SQL 마이그레이션 `supabase/migrations`. 함수는 직접 연결(`postgres` 패키지) + 서버 전용 역할 `outfoot_api` | 확정 D25·제안 P23 | RDS PostgreSQL로 이전 가능 |
| 직원 인증 | Supabase Auth(비밀번호), 업무 사용자와 명시적 매핑. 웹은 `@supabase/auth-js`만, 함수는 JWKS로 토큰 검증 후 업무 DB 현재 값 확인 | 확정 D25·제안 P20·P24~P26·보류 O13 | [인증](13_SECURITY_OPERATIONS.md#직원-인증과-계정-상태) |
| 파일 | Supabase Storage 비공개 버킷, 짧게 만료되는 서명 URL | 확정 D25 | S3로 이전 가능 |
| 비동기 작업 | DB 작업 테이블 + 원자적 선점 + 1분 주기 회수 | 제안 P21 | [작업 처리](#분석ai-작업-처리) |
| 검증 | Zod(공용 계약), Vitest, Node 내장 테스트(스크립트·경계 규칙), ESLint 경계 규칙, Deno 타입 검사 | 제안 | 실행환경별 호환 확인 |

초기 개발은 합성 데이터와 mock AI만 사용합니다(D23). 2026-10-06 D28·D29에 따라 실제 발도장·AI 분석 전에 로컬과 원격 중간 검수 환경(T18A)에서 합성 데이터·mock 분석 공급자로 업무 흐름을 검수하며, mock 공급자는 합성 데이터 환경에서만 켭니다(P35). 실제 공급자의 원격 검증은 중간 검수 뒤 같은 스테이징을 확장해 합니다(P36). 분석 모듈에 Python·OpenCV 서버가 필요한지는 샘플 실험 뒤 결정합니다(O01·O02).

```mermaid
flowchart LR
  B[브라우저 Vue SPA] -->|정적 파일| CF[Cloudflare Workers Static Assets]
  B -->|로그인·토큰 갱신| AUTH[Supabase Auth]
  B -->|/functions/v1/api/v1/*| FN[Edge Function api]
  FN --> CORE[packages/api-core 업무 규칙]
  FN -->|JWKS 공개키 조회| AUTH
  FN -->|직접 연결, 요청자 검사 후 outfoot_api 역할| DB[(Supabase PostgreSQL)]
  FN -->|서명 URL 발급| ST[Supabase Storage 비공개 버킷]
  B -->|서명 URL로 업로드·조회| ST
  CRON[pg_cron 1분] -->|작업 회수 호출| FN
  FN -.->|O06·O07 이후| AI[외부 AI 공급자]
```

브라우저는 업무 데이터를 Data API로 직접 읽고 쓰지 않습니다(P19). Supabase SDK는 웹에서 로그인·세션 갱신에만 쓰고(`@supabase/auth-js`, Data API·Storage 클라이언트 없음, T03), 업무 요청은 `apps/web/src/services`를 거쳐 직원 접근 토큰과 함께 함수로 보냅니다. Cloudflare에는 서버 처리 경로가 없습니다.

## 코드 경계

| 위치 | 담는 것 | 의존 가능 | 의존 금지 |
| --- | --- | --- | --- |
| `apps/api` | M01 Node HTTP 진입점·환경/로그/시그널·빌드, 업무 어댑터 미연결 | `@outfoot/api-core`, 계약, Node 내장 API, `@hono/node-server` | 업무 라우팅/규칙 복사, 웹에서 import, Supabase proxy/fallback, 임시 인증 |
| `apps/web` | 화면·라우터·스토어, `services/`(설정·HTTP·기능별 서비스) | `@outfoot/contracts`, Vue·PrimeVue, Supabase SDK(`services/` 안에서만, T03) | `@outfoot/api-core`, 함수 코드(패키지명·상대경로, 정적·재수출·일반 문자열·표현식 없는 템플릿 동적 import), 서버 비밀값 |
| `packages/contracts` | Zod 계약·enum, 응답 형식 | `zod` | 플랫폼 SDK |
| `packages/api-core` | 라우팅(경로별 접근 방식), 설정 검증, 업무 규칙(상태 전이·입력 검증·확정 조건, 직원 인증 판단), 플랫폼 경계 타입(`ports.ts`) | `@outfoot/contracts`, `zod`, `jose`(T03, Web Crypto·fetch만 쓰는 런타임 중립 JWT 라이브러리), 웹 표준 API | Supabase SDK, Node 내장 모듈(접두사 유무 무관), `npm:`·`jsr:`·URL import, 실행환경 진입점(`supabase/functions`) 상대경로 import, 동적 import, `Deno`·`process`·`EdgeRuntime`·`Bun`·`Buffer`·`require`·`__dirname` 등 플랫폼·Node 전용 전역과 `globalThis`·`self`·`window`·`global` 경유 접근 (ESLint로 차단, 재수출 포함, `scripts/eslint-boundaries.test.mjs`로 허용·차단 사례 확인). 전역 객체 접근은 로컬 규칙 `outfoot/no-platform-global-access`가 확인합니다: 타입 단언을 두 겹까지 벗긴 식별자의 실제 값 참조를 파서의 참조 해석(`reference.resolved`)으로 확인해, 코드 안의 값 선언(지역 매개변수·변수·import·바깥 함수 값)으로 해석되지 않는 실제 전역일 때만 점 표기의 속성 이름과 대괄호 안 문자열 리터럴을 검사합니다. 매개변수 기본값은 함수 본문의 같은 이름 선언을 가리키지 않으므로 전역으로 검사하고, `type`·`interface` 같은 타입 전용 선언은 런타임 전역을 가리지 않습니다. 같은 이름의 지역 객체(예: 매개변수 `window`)와 일반 객체의 `process` 같은 속성은 허용합니다. 린트는 흔한 유입 경로를 막는 장치이며 별칭 변수, 계산된 속성명(`globalThis[name]`, 대괄호 안 템플릿 문자열 포함), 세 겹 이상 단언, 웹의 문자열 조합·표현식이 든 동적 import 경로까지 증명하지 않음 |
| `supabase/functions/api` | 실행환경 연동: 환경변수 읽기, 로그, DB 연결(`database.ts`: `postgres` 패키지, `withApiRole`, 직원 조회·계정관리 쿼리), 토큰 검증 키 주소·발급자 설정(T03), Supabase Auth Admin API 호출(`authAdmin.ts`, T03 후속, 표준 fetch), 저장소 구현(후속) | `@outfoot/api-core`, Deno·`npm:` | 업무 규칙 재구현 |
| `supabase/migrations` | 테이블·인덱스·DB 함수·RLS·권한(GRANT) | SQL | 대시보드 수동 변경만으로 끝내기 |

- 함수는 `deno.json` import map으로 `@outfoot/api-core`·`@outfoot/contracts`를 상대 경로로 읽고 `zod`(`npm:zod@4.6.5`), `jose`(`npm:jose@6.2.12`), `postgres`(`npm:postgres@3.4.9`)를 고정합니다. 루트 lockfile의 해석 버전과 같게 맞춥니다. Deno lockfile은 끕니다(루트 npm lockfile 하나 원칙, Edge Runtime의 Deno 버전 차이).
- 공용 코드는 `zod`와 웹 표준 API만 씁니다. Node 전용·Deno 전용 패키지를 공용 코드에 넣지 않습니다. 새 의존성을 공용 코드에 넣을 때는 Node(Vitest)와 Deno(`npm run functions:check`) 양쪽에서 확인합니다.
- M01 경계 확장: `apps/api`·`@outfoot/api`·`@hono/node-server`는 코어/계약·웹 services 포함 화면에서 정적 import·재수출·동적 import로 가져오지 못합니다. 기존 전역/동적 경로 분석의 한계는 유지합니다.
- `supabase/functions` 밖 파일 import는 2026-10-02 로컬 Supabase(OrbStack)에서 `npm run functions:serve`로 실제 Edge Runtime 실행을 확인했습니다(AT-40 로컬). CLI는 함수의 import를 따라가 실제로 쓰는 `packages/api-core/src`의 4개 파일과 `packages/contracts/src/index.ts`만 컨테이너의 같은 경로에 연결했고, 실행 로그는 `supabase-edge-runtime-1.77.1 (compatible with Deno v2.1.4)`였습니다. 그 전에는 Deno 타입 검사·실행(2.9.6, 이후 2.1.4)으로만 확인했습니다. 고정된 Supabase CLI 2.119.0은 Edge Runtime `v1.77.1`(소스 기준 Deno 2.1.4)을 쓰므로 `npm run functions:check`도 Deno 2.1.4로 검사합니다. CLI를 올리면 Edge Runtime의 Deno 버전을 확인해 함께 맞춥니다. 원격 번들·배포(`functions deploy`)는 T18에서 따로 확인합니다. `_shared` 복사 구조는 쓰지 않습니다.
- 함수 앞 게이트웨이의 CORS(2026-10-02 재측정·문서 정정). 환경마다 근거가 다르므로 나눠 기록합니다.
  - 로컬 Supabase CLI(Kong): CLI가 만든 설정의 `functions-v1` 경로에 `cors` 플러그인이 기본값으로 붙어, 함수가 정한 `Access-Control-Allow-Origin`을 `*`로 덮고 OPTIONS 사전 요청을 함수에 넘기지 않고 200으로 답합니다(실행 확인).
  - 자체 호스팅 Docker 구성: 공식 저장소의 [kong.yml(커밋 3fc8af3, 2026-09-30)](https://github.com/supabase/supabase/blob/3fc8af387ec4dfb449510828a938e1f6e57a9575/docker/volumes/api/kong.yml)에도 같은 경로에 `cors` 플러그인이 있어 같은 동작이 예상되지만, 설정 파일을 읽은 근거일 뿐 실행하지 않았습니다. OUTFOOT는 자체 호스팅을 계획하지 않습니다.
  - Supabase 호스팅 Edge Functions: [공식 문서](https://supabase.com/docs/guides/functions/cors)는 "브라우저에서 호출하려면 CORS 사전 요청을 처리해야 하고, `withSupabase`를 쓰지 않으면 헤더를 직접 추가"하라고 안내할 뿐, 게이트웨이가 CORS 헤더를 붙이는지는 밝히지 않습니다. 실제 동작은 **미확인**이며 T18(AT-40 원격, 2026-10-06 D29로 T18A)에서 확인합니다. 이전 기록의 "공식 문서상 호스팅 게이트웨이는 CORS 헤더를 붙이지 않는다"는 원문에 없는 추론이어서 정정했습니다.
  - 함수 자체의 CORS는 같은 Supabase 네트워크에서 Edge Runtime에 직접 요청해 정책대로임을 확인했습니다(허용 출처 반사, 허용 출처 사전 요청 204, 비허용 출처 GET·OPTIONS 403). 비허용 출처의 실제 요청은 게이트웨이 경유에서도 함수가 403으로 거부하므로 데이터 보호 경계는 함수의 출처 검사와 이후 인증에 있습니다. 다만 게이트웨이가 `*`를 붙이는 환경에서는 브라우저가 그 403 응답(오류 형식만, 업무 데이터 없음)을 읽을 수 있습니다.

## Cloudflare 정적 제공

Workers Static Assets의 정적 전용 설정을 선택했습니다(P17). 근거(공식 문서, 2026-10-02 확인):

- 정적 자산 요청은 무료·무제한이며 Worker 요청 한도에 포함되지 않습니다.
- `main` 없이 `assets.directory`와 `not_found_handling: "single-page-application"`만 두면 파일이 없는 경로에 `index.html`을 200으로 돌려 SPA 직접 경로가 열립니다.
- 기존 Wrangler 설정·명령을 그대로 쓸 수 있고 Worker 스크립트가 없어 서버 처리 경로가 생기지 않습니다. Pages도 지원되지만 Pages Functions를 쓰지 않을 이유를 따로 관리해야 해 택하지 않았습니다.

설정은 `apps/web/wrangler.jsonc`(`dist/client` 제공)이고 명령은 `npm run cf:preview`(로컬), `npm run cf:deploy --workspace @outfoot/web`(원격, O08·승인 후)입니다. 두 명령 모두 먼저 웹 빌드(타입 검사, Vite 빌드, 번들·웹 환경변수 비밀값 검사)를 실행하고, 하나라도 실패하면 Wrangler 단계로 넘어가지 않습니다. 두 명령은 `-c wrangler.jsonc`로 설정 파일을 명시해, 이전 Cloudflare Vite 플러그인이 남길 수 있는 `.wrangler/deploy/config.json` 리다이렉트(옛 Worker를 가리킴)를 무시합니다.

## 분석·AI 작업 처리

Edge Functions 공식 제한(2026-10-02 확인): 요청당 CPU 2초, 메모리 256MB, 벽시계 150초(무료)·400초(유료), 응답 전 유휴 150초. `EdgeRuntime.waitUntil` 백그라운드 작업도 같은 제한 안에서 끝나지 않으면 중단되며 완료가 보장되지 않습니다. 따라서 무거운 이미지 처리와 긴 AI 호출을 요청 처리 안에서 끝내는 설계를 하지 않습니다.

MVP 기본 방식(P21 구현 제안, T10A에서 구현·검증. 고객 확정 사항 아님):

1. **요청과 조회 분리**: 분석 요청 API는 입력 스냅샷 해시·입력 버전·요청자·`idempotencyKey`(상담·종류·입력 버전 기준)를 담은 작업 행을 만들고 작업 ID를 돌려줍니다. 같은 키의 중복 요청은 기존 작업을 돌려줍니다. 결과는 별도 조회 API로 봅니다.
2. **상태 저장**: `QUEUED → RUNNING → SUCCEEDED | FAILED | NOT_CONFIGURED | OUTCOME_UNKNOWN`, 결과의 값별 상태(`MEASURED`·`NOT_PROVIDED`·`NOT_MEASURABLE` 등)는 성공과 구분합니다.
3. **실행 주체와 경로**: 실행기는 함수 `api`의 내부 작업 경로이며, Supabase pg_cron이 1분마다 pg_net으로 호출합니다(호출 키는 Vault에 보관). 요청 직후 한 번 바로 실행을 시도할 수는 있지만 그것만으로 완료를 보장한다고 보지 않습니다.
4. **원자적 선점**: DB 함수가 `FOR UPDATE SKIP LOCKED`로 한 건을 골라 `RUNNING`, 새 `lockToken`, `lockedUntil`(임대 만료), `attempt + 1`을 한 번에 기록합니다. 중단 회수로 다시 선점하는 경우도 `attempt`가 늘어나며 같은 상한을 적용합니다.
5. **외부 전송 단계 기록**: 외부 공급자(AI 등)를 부르는 작업은 `dispatchState`를 둡니다(`NOT_SENT → SENDING → RESPONSE_STORED`). 전송 직전에 한 번의 갱신으로 소유권·임대를 확인하면서 `SENDING`·`dispatchedAt`을 기록하고(`WHERE id = ? AND lockToken = ? AND status = 'RUNNING' AND lockedUntil > now()`), 이 갱신이 커밋된 경우에만 외부 요청을 보냅니다. 응답은 검증된 분석 원본을 같은 소유권 조건으로 저장하며 `RESPONSE_STORED`와 결과 상태를 기록합니다.
6. **중단 회수**: 임대가 지난 `RUNNING` 작업은 다음 주기에 회수합니다.
   - `NOT_SENT`(외부 전송 전 중단, 또는 외부 호출이 없는 작업): 다시 선점해 실행합니다.
   - `SENDING`(전송됐을 가능성 있음. 전송 직후 중단, 응답 수신 후 DB 저장 전 중단 모두 여기에 남음): 공급자의 중복 방지(같은 요청 키 재전송 시 원 결과를 돌려준다는 공식 보장)나 요청 ID로 결과를 조회하는 기능이 공식 문서로 확인된 경우에만 그 방법으로 확인합니다. 확인할 수 없으면 `OUTCOME_UNKNOWN`으로 바꾸고 자동으로 다시 부르지 않습니다.
   - 늦게 끝난 이전 실행의 결과 저장은 `lockToken`이 달라 반영되지 않습니다. 임대 토큰은 **DB 결과 덮어쓰기를 막는 수단일 뿐 외부 중복 호출·중복 과금을 막지 못합니다.**
7. **재시도 상한**: 일시 오류(전송 전 확인된 실패, 공급자가 명시적으로 거절한 요청 등)만 재시도하고 `runAfter`를 늘려 간격을 둡니다. T10A/P52는 최초 실행 포함 최대3회, 두 번의 재시도 대기는60초·300초이며 중단 회수로 인한 재선점도 횟수에 포함합니다. 초과 시 `FAILED`. 입력 부족·미구성·형식 오류는 재시도하지 않습니다.
8. **중복 제출과 수동 재시도 구분**: 같은 `idempotencyKey`(상담·종류·입력 버전)로 들어온 요청은 새 작업을 만들지 않고 기존 작업을 돌려줍니다. `OUTCOME_UNKNOWN`·`FAILED` 뒤 담당자가 비용 중복 가능성을 확인하고 다시 실행하는 것은 수동 재시도로, 새 시도 번호를 포함한 새 키와 `retryOf`(이전 작업), 확인한 사람·시각을 남깁니다(감사 기록).
9. **오래된 결과**: 결과의 입력 버전이 현재 상담 입력 버전과 다르면 `STALE`로 계산하고 최종확정에 쓰지 못합니다.
10. **외부 AI 중복 과금**: 공급자가 같은 요청 키로 중복 실행을 막는지 공급자 선택(O06) 때 공식 문서로 확인합니다. 확인 전에는 지원하지 않는다고 가정합니다. "정확히 한 번 실행"을 보장한다고 표현하지 않습니다.
11. **무거운 분석 분리 경계**: 발도장 분석 실행부는 같은 작업 테이블을 선점·보고하는 계약(`analyze(input) -> normalizedResult`, [발도장 문서](11_FOOTPRINT_ANALYSIS.md))으로 두어, OpenCV 등이 필요하면 외부 실행 서버(추후 Node·Python 프로세스)가 같은 DB 함수로 작업을 가져가게 합니다.

별도 큐 서버는 부하 근거가 생기기 전에는 두지 않습니다. pg_cron·pg_net·Vault는 Supabase 확장 기능이므로 [플랫폼 의존 기록](19_PLATFORM_MIGRATION.md#supabase-전용-기능과-대체)에 사용 여부와 필요한 이유를 기록하고, 이미 적은 대체 방법은 참고로 보존합니다(2026-10-06 D29 검토 보완: AWS 대체 방법을 새로 조사·구현하지 않음).

## 모듈 경계

업무 모듈은 `packages/api-core/src/modules/<이름>`에 두고(T03에서 `auth`부터 생성), 저장소·인증·파일 구현은 진입점에서 주입합니다.

- `auth`(T03 1단계 구현): Bearer 토큰 추출, JWKS 기반 접근 토큰 검증(`accessToken.ts`), 업무 사용자 매핑과 역할·기관·활성 상태 확인(`staffAuthenticator.ts`), `/me` 응답. 경로 표(`app.ts` `apiRoutes`)는 경로마다 `public`·`staff`·`questionnaire`·`internal` 접근 방식을 반드시 지정하고, `staff` 경로는 인증을 통과해야 처리기가 실행되며 `roles`로 업무 DB 현재 역할을 제한합니다
- `patients`(T05 구현): 환자 검색·등록·수정·전화번호 중복 후보·상담 회차 조회(`patients.ts`, 경로 `routes.ts`), 전화번호 암호화·조회 해시(`phoneProtection.ts`, 웹 표준 WebCrypto만 사용). DB 쿼리는 `PatientStore` 경계로 진입점(`supabase/functions/api/database.ts`)이 구현하고, 키는 진입점이 함수 비밀값에서 읽어 주입합니다(P31~P34).
- `consultations`(T06 구현): 상담 접수·목록·상세·담당자 변경·질문지 링크 발급·폐기(`consultations.ts`, 경로 `routes.ts`), 권한·단계·링크 상태 판단(`access.ts`), 질문지 토큰 생성·해시(`questionnaireToken.ts`, 웹 표준 WebCrypto만). DB 쿼리는 `ConsultationStore` 경계로 진입점이 구현합니다(P37~P39). 본문 검사·목록 커서는 환자와 함께 `modules/shared`를 씁니다
- `questionnaires`(T07 구현): 공개 질문지 상태 확인·원자적 제출(`publicQuestionnaire.ts`, 경로 `routes.ts`, 접근 방식 `questionnaire` — 직원 인증 없이 본문의 토큰으로 처리기가 확인). 질문 정의·분기·검증은 런타임 의존 없는 `packages/questionnaire-definitions`(웹·서버 공용)에 두고, DB 쿼리는 `PublicQuestionnaireStore` 경계로 진입점이 구현합니다(P40~P42)
- `media`: 파일 메타데이터, 업로드·다운로드 권한
- `footprints`: 분석 요청·결과·시술자 보완, 공급자 계약. **T10(2026-10-14)**은 `modules/footprints`의 입력 투영·SHA-256 해시·출력 검증·mock/미구성 공급자·보완 참조 검증만 구현합니다. `analyzeFootprint`는 공급자를 한 번 부르는 런타임 중립 함수이며 작업 실행기·HTTP 경로·DB 저장이 아닙니다. 입력/출력 Zod 계약은 `packages/contracts/src/footprints.ts`, 재현 사례는 core의 `fixtures.ts`에 둡니다. 웹은 공통 계약만 가져오고 core나 fixture를 번들에 넣지 않습니다. T10A에서 인증·현재 권한·동일 DB 스냅샷 조회·작업 저장·실행·조회 경로를 연결합니다.
- `ai-analysis`: 지식 버전·요청 스냅샷·구조화 출력·오래됨 처리
- `jobs`: 작업 선점·회수·재시도
- `reports`: 최종본과 고객 안내 인쇄 데이터
- `users`: 관리자 계정관리. **T03 후속 구현(모듈 폴더 `admin`)**: 업무 규칙 `accounts.ts`(트랜잭션 안 요청자 재확인·본인 변경 금지·예약→생성→활성화·ban 동기화·부분 실패 처리), 경로 `routes.ts`(모두 ADMIN), 임시 비밀번호 `temporaryPassword.ts`. DB·인증 서버 연산은 `ports.ts`의 `AccountStore`·`AccountTransaction`·`AuthAdmin` 경계로만 의존
- `audit`: 중요 변경 기록(T03 후속에서 계정관리 작업만 `AccountTransaction.appendAudit`으로 기록, 조회·다른 대상은 T16)

## 환경

로컬·스테이징·운영은 Supabase 프로젝트와 비밀값을 분리합니다(2026-10-06 D29: 원격 스테이징 = 중간 검수 환경 T18A로 ④~⑤ 동안 합성 데이터·mock 분석 전용, ⑥에서 실제 공급자 검증용으로 확장(P36), 운영 = T18B). 환경변수 예시는 웹 공개값 `.env.example`(VITE_*), 함수 비밀값 `supabase/functions/.env.example`에 두고 실제 값은 Git에 넣지 않습니다. 함수에는 `SUPABASE_URL`·키·`SUPABASE_DB_URL`이 자동 주입되며 `SUPABASE_` 접두사 이름은 직접 만들 수 없습니다. T03부터 함수는 `SUPABASE_URL`(JWKS 주소 `…/auth/v1/.well-known/jwks.json`)·`SUPABASE_DB_URL`(직접 연결)과 함수 비밀값 `AUTH_JWT_ISSUER`(토큰 발급자. 로컬은 함수 안의 내부 주소와 공개 주소가 달라 `http://127.0.0.1:54321/auth/v1`로 따로 둠)를 읽고, 하나라도 없거나 형식이 틀리면 변수 이름만 로그에 남기고 직원 경로를 `CONFIG_INVALID`로 답합니다. 웹은 `VITE_SUPABASE_URL`·`VITE_SUPABASE_PUBLISHABLE_KEY`(공개 키만, secret·service_role 형식은 설정 단계에서 거부)·`VITE_AUTH_EMAIL_DOMAIN`을 씁니다. 웹 빌드는 `scripts/check-web-bundle.mjs`로 번들과 `VITE_` 환경변수를 검사합니다. 형식이 알려진 비밀값(Supabase `sb_secret_` 키, role이 `service_role`인 JWT, `sk-` 형식 키, DB 접속 문자열, 개인 키)과 비밀값으로 보이는 `VITE_` 이름만 찾을 수 있고, 형식이 없는 값은 찾지 못합니다. 공개 키(`sb_publishable_`, role이 `anon`인 JWT)는 허용합니다. 타입 선언(`env.d.ts`)은 오타를 줄이는 장치일 뿐 유출 방지 장치가 아닙니다.

로컬 Supabase(`npx supabase start`, `npm run functions:serve`)는 컨테이너 런타임(OrbStack·Docker Desktop·Rancher Desktop·Podman·Colima 중 하나)이 필요합니다. 실행 순서는 README를 따릅니다. 운영 배포 전에 Cloudflare·Supabase 계정·도메인 소유자, 요금제·월 예산, 데이터 리전·보관 요구, 복구 목표를 확인합니다(O08). 2026-10-06 D29: 계정·도메인 소유자, 요금제·월 예산, 데이터 리전, 운영담당자는 원격 중간 검수 환경 배포(T18A) 전, 보관 요구(O07)·복구 목표·트래픽은 운영 전환(T18B) 전에 확인합니다.

## 기술 게이트

발도장 샘플을 받으면 `experiments/footprint-*`에서 작은 실험을 합니다. 동일 샘플·기준값으로 OpenCV, OpenAI API, 병행 방식의 측정 가능성·실패율·비용을 비교하고 선택 기록을 갱신한 후 프로덕션 어댑터를 구현합니다. 2026-10-06 D28·D29에 따라 이 실험(T11)은 원격 중간 검수 의견 반영 뒤(⑥) 진행합니다.

## 이전 구성 (2026-09-22)

2026-09-22에는 Vue 정적 자산을 Workers Assets로, `/api/v1`을 `apps/api`의 Worker로 처리하고, 업무 데이터는 D1, 이미지는 R2, 장기 작업은 D1 작업 테이블과 Queues 검토로 계획했습니다. 실제 구현은 상태 확인·합성 데모 경로 두 개뿐이었고 원격 자원은 만들지 않았습니다. 2026-10-02 T01A에서 `apps/api`, Cloudflare Vite 플러그인, D1·R2 바인딩, 데모 API를 제거했습니다.

T08(2026-10-08)은 같은 직원 API/DB 경계에 work 조회·visit 저장을 추가하며 `@outfoot/questionnaire-definitions`의 순수 방문 정의·검증을 웹과 core가 공유합니다. 원답 조회/불변 방문 개정 SQL은 Edge 어댑터에만 있고 신규 플랫폼·외부 API·인프라는 추가하지 않습니다.

### T09 파일 연결 (2026-10-13)

웹 services/media → 업무 API(현재 기관/담당/공개 링크 검사) → 직접 DB(outfoot_api)와 Storage REST(서버 키). 업로드는 허용된 quarantine 서명URL로 브라우저가 직접 전송, 완료 API가 실제 바이트를 검사해 별도 불변 final객체와 메타데이터를 연결합니다. Cloudflare 업무 API/프록시는 추가하지 않습니다. Signed URL 로그 설정과 부분 실패/원본 보존은 보안 문서의 T09 항목을 따릅니다.

## T10A 로컬 구현 (2026-10-14~15, P52~P54)

`footprints/jobs.ts`는 직원→상담 잠금 안에서 T09 조회 연산을 같은 트랜잭션으로 사용하고 T10 스냅샷/해시를 만듭니다. 요청·조회·실행은 분리하며 원답/방문/파일을 바꾸거나 상담 단계를 자동 진행하지 않습니다. `worker.ts`는 선점 커밋→전송 단계 커밋→mock 호출→검증 결과 저장 순서입니다. 호출 중 DB 트랜잭션·행 잠금은 없습니다. SQL과 Supabase 환경 설정은 `functions/api/footprintDatabase.ts`·진입점에만 둡니다. 별도 공통 큐 프레임워크는 추가하지 않았습니다.

실제 경로는 `/internal/footprint-jobs/run`이며 일반 `/internal/jobs/run`은 미구현입니다. HMAC 서명·일회 nonce로 보호하고 pg_cron/pg_net/Vault를 로컬에서 연결했습니다. NONE 공급자는 외부 전송이 없어 NOT_SENT에서 미구성 결과를 저장합니다. MOCK 호출은 외부 전송을 가정한 SENDING 경계를 검증합니다. 요청자·기관·담당·상담 상태를 전송 직전 다시 확인하고, 이미 전송한 작업의 권한 변경은 외부 호출 취소를 보장하지 않습니다. 조회 CURRENT/STALE은 원본 실행 상태와 별개입니다.

임대120초·최초 포함3회·60/300초 대기·주기1분은 구현 제안입니다. 임대 연장/장시간 공급자 지원은 없습니다. 원격 제한·부하·회복 시간은 T17/T18A, 실제 공급자 확인/중복 방지는 T12/T14에서 검증합니다. [로컬 절차와 서명 경계](20_FOOTPRINT_JOBS_LOCAL.md)를 따릅니다.

## T13 AI 실행 연결 (2026-10-15)

AI 입력 구성·근거 검증·mock·작업 서비스/worker는 런타임 중립 core, SQL/환경/서명 스케줄러는 Supabase 경계입니다. 기존 발도장 입력 조회를 같은 tx에서 재사용하고 AI 작업/응답은 별도 표에 저장합니다. HMAC 검증 함수는 허용 목적 footprint-run-v1/ai-run-v1만 공유하며 AI는 별도 키/nonce/cron/내부 인증을 사용합니다. 전송 기록 커밋→공급자→검증/원본 저장을 분리하고 호출 중 행 잠금을 유지하지 않습니다.

AI도 임대120초·최초/회수 재선점 포함3회·60/300초 안전 재시도입니다. 별도1분 cron은 비활성으로 설치하며 발도장과 각각 최대5개 실행합니다. production에서 mock은 금지하고 실제 공급자가 없으면 NONE/NOT_CONFIGURED입니다. Cloudflare 정적 웹·단일 저장소·기존 패키지를 유지하며 새 런타임/큐/SDK/패키지는 추가하지 않았습니다.
