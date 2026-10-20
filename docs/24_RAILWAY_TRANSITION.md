# Railway 전환 기준·영향 분석

## M06C 및 M06 로컬 완료 · 2026-10-18

**M06C DONE, M06 DONE — 로컬 통합·Docker·독립 복원 검증 범위.** [이번 복원·API/Worker/Chrome·오류/키/권한·시간·정리와 RM/AT 대조](36_RESTORE_LOCAL.md), [계획](plans/2026-10-18-m06c.md). 전체1,239·복원API10·Worker9·Chrome9·보강4·안전7·현재이미지3을 각각 확인했다. 소유 자료/객체/실패주입0, 원본/복원 두 대상의 각5서비스exit0·각6볼륨/private 설정 보존, 민감 백업 사본 정리 완료다.

M06A Docker/대표 연결, M06B 전체 업무/인쇄/중단/지속은 기존 증거로 유지하고 이번 결과로 재사용하지 않는다. RM-07의 로컬 독립 복원만 확인했으며 최종 동기화/도메인/원격/운영 복귀 전체 통과가 아니다. M07/T18A 원격/보안/운영/복원·별도 배포 승인, T17/T04B 원격/고객 검수, 실제 inventory·계정 A/B/매핑/세션 선택, M08/T18B 실제 전환·새 쓰기 복귀, O07/O08/O13/O15/O16·실제 분석은 미완료 게이트다. M07은 시작하지 않는다. 아래 이전 단계의 당시 상태와 수치는 이력이다.

## M06B 현재 상태 · 2026-10-18

M06B **DONE — 로컬 컨테이너 전체 합성 검증 범위**. [실제 API/브라우저/4+4페이지 인쇄·중단·30분 조건·정리·한계](35_CONTAINER_E2E_LOCAL.md)를 확인했다. M06A/B가 완료됐지만 독립 DB/Auth/파일/합성 키 복원인 M06C는 TODO여서 부모M06은IN_PROGRESS다. 원래 완료 조건과 M07/T18A·M08/T18B의 승인 게이트는 유지한다. M06C는 시작하지 않고 대기한다. 아래 단계 상태는 당시 이력이다.

## M06A 현재 상태 · 2026-10-17

M06을 M06A Docker 실행/대표 연결, M06B 전체 합성 업무·브라우저·복수/장시간, M06C 독립 DB/Auth/파일/합성 키 복원·종합 판정으로 나눈다. 원래 완료 조건은 삭제하지 않는다. M06A는 DONE — 로컬 Docker 실행 기반 범위이며 M06 부모 IN_PROGRESS, M06B/C TODO다. [구현/증거/재현/승인 게이트](34_DOCKER_LOCAL.md), [작은 실행 계획](plans/2026-10-17-m06a.md). 아래 M05의 M06 대기는 당시 기록이다. M07/M08 실제 Railway·O13/O16·운영/실자료 승인을 활성화하지 않는다.

## M05 현재 상태 · 2026-10-17

M05는 **DONE — 로컬 Worker 전환 범위**다. 별도 production Node Worker·제한 연결 역할·두 큐 polling·실제 OS A/B/C 중단/임대 대기·DB 응답 단절·최종확정/삭제·v1/v2/hash·직원 화면을 검증했다. [이번65/Chrome9와 회귀·정리·제한](33_NODE_WORKER_LOCAL.md)을 따른다. 기존 Supabase 실행 경로를 변경하지 않았으며 현재 cron 상태는 미확인이다.

다음은 M06 전체 합성 흐름/애플리케이션 Docker/장시간·DB/파일/키 복원이며 아직 시작하지 않는다. M07 실제 Railway/TLS/운영 설정·M08 inventory/이전/최종 동기화/단일 실행 주체/새 쓰기 복귀·O16은 그대로 미완료다. 이번 S3 stop137은 정상 종료/내구성 증거가 아니다. 아래 M04B 종료의 M05 미착수 문구는 당시 기록이다.

## M04B 반영 · 로컬 파일 전환 완료

M04B와 M04는 **DONE — 로컬 파일 전환 범위**다. [실행·검증·원래 조건의 후속 게이트](32_NODE_MEDIA_LOCAL.md)를 따른다. 실제 Node media/공개 링크·검증 위치 registry·v1/v2 참조·READY/감사·웹을 연결했고, P78의 과대 서명 PUT 문제는 제한 Node 전송으로 해결했다. Worker·실제 Railway 지원·O16·실자료 이전은 완료하지 않았다. M05는 resolver/현재 권한/삭제·전체 hash·불변 원본을 인계받으며 이번에는 시작하지 않는다. 아래 M04A 이전 기록은 보존한다.

## M04A 반영 · 로컬 저장소만 완료

M04A DONE, 부모 M04 IN_PROGRESS. 서버 전용 AWS SDK3.1152.0·소유 확인된 SeaweedFS4.48에서 검증 바이트/조건부 쓰기·서명/CORS·복구를 확인했다. [현재 공식 제약·검사·P69/M04B 설계](31_S3_STORAGE_LOCAL.md)를 따른다. production Storage·위치 registry·업무/공개 파일 API는 미연결이다. 기존 M03/D34 완료와 운영/실제 이전 게이트는 유지하며 M04B는 대기한다.

이번 확인한 Railway 문서는 private/presigned/CORS·일반 S3 API와 virtual-hosted 주소를 안내한다. 조건부 Put/checksum의 정확한 동작은 실제 미검증으로 M07에 남긴다. Object Versioning/Lock/Lifecycle/SSE API 미지원과 저장매체 at-rest 보장 여부를 구분하고 O16을 임의 확정하지 않는다. 과대 presigned PUT은 완료 검사에서만 차단되므로 기존 ingress 제한 미충족/자원 관리도 후속 게이트다. 아래 과거 기록의 플랫폼 기능 조사는 각 작성 시점의 근거이며 현재 대조는 위 링크를 따른다.

## M03D 현재 단계 · 2026-10-17

[M03D 합성 archive·매핑/전환 계획](30_AUTH_ARCHIVE_LOCAL.md)을 구현·검증해 M03D DONE, M03 **DONE — 로컬 인증 전환 범위**다(D34). M03A~D의 로컬 증거와 M06/M07 운영/복원·M07/M08 전 inventory/A·B/mapping·M08 실제 이전/전환·O13/O07 게이트를 분리한다. 실제 계정/과거 감사를 읽거나 이전하지 않았고 원격 자료는 미확인이다. M04는 현재 인증·D30 권한·불변 파일 참조/분석 hash 보존을 선행으로 착수 가능하지만 이번에는 대기한다. 후속 운영 게이트를 M04의 역방향 선행조건으로 만들지 않는다.

아래 M03C/B/A의 현재/미구현 표시는 해당 단계 당시 기록이며 최신 완료 판정은 위와 [작업표](15_TASKS.md)를 따른다.

## M03C 현재 단계

[관리자 계정·감사 연결](29_NODE_ACCOUNTS_LOCAL.md)과 [실행 계획](plans/2026-10-17-m03c.md)을 추가했다. M03C는 로컬 DONE이며 생성/PENDING 복구·폐기/상태/역할·감사 조회/최근 로그인까지 실제 Auth/PG/HTTP·Chrome으로 검증했다. 부모 M03은 과거 감사 archive 구현·chosen mapping/운영 게이트가 남아 IN_PROGRESS다. O13·운영 세션/rate-limit·실제 이전 승인을 제외하거나 확정하지 않는다. M04는 기존 M03 선행조건 정리 뒤 별도 요청에서 진행하며 이번에는 대기한다. 아래 M03B와 M03A 설명/검증 수치는 당시 기록이다. Railway는 미배포다.

## M03B 당시 단계 · D33

[M03B 정식 Node 인증](28_NODE_AUTH_LOCAL.md)의 로컬 연결·검증을 완료했다. M03A의 미승인 문구와 아래 후보 비교는 당시 근거이며, 현재 Better Auth1.7.10·DB 세션·폐기·감사 장애 방침은 D33 승인이다. 이전 계정과 실자료 이전은 승인하지 않았다. 전체 M03은 관리자 계정관리/PENDING/전체 감사 조회/업무 경합이 남아 IN_PROGRESS다. M04~M08은 시작하지 않는다.

작성: 2026-10-16 · 상태: M00·M01·M02 로컬 완료, M03 IN_PROGRESS(M03A DONE, D33 승인·M03B 로컬 DONE). Railway 미배포. 기준 커밋 `a94d35d` 뒤 미커밋 변경을 보존했습니다. [D32 결정](02_DECISIONS.md#d32-railway-전환-결정--2026-10-16), [실행 계획](plans/2026-10-16-railway-migration.md), [작업표](15_TASKS.md#railway-전환-작업--d32)를 함께 읽습니다.

## M03A 후보 실험 · 2026-10-17

[격리 PoC 결과·결정안](27_AUTH_POC_LOCAL.md)과 [실행 계획](plans/2026-10-16-m03a.md)을 추가했습니다. Better Auth1.7.10+pg8.23.1의 실제 합성 인증/세션/감사·Vue client를 기존과 다른 PG에서 검사했고 채택은 O15에 남깁니다. ban/reset의 세션 효과 차이(P29), 분리 성공 감사의 중단 공백과 원자 저장 대안, PENDING 부분 생성 복구 책임을 확인했습니다. 기존 production Auth/health·M02A baseline은 바꾸지 않았습니다. 실제 계정 A/B 이전은 inventory 뒤 결정하며 원격 자료는 미확인입니다. M03 전체는 진행 중이고 다음 실제 연결은 새 요청까지 대기합니다.

## 결정·추천·미확인 구분

- **사용자 결정 D32**: T16 완료 후 Cloudflare + Supabase에서 Railway + PostgreSQL로 전환합니다. DB뿐 아니라 Auth·Storage·Edge Functions도 대체하는 방향이며 배포·운영 통합이 목적입니다. Railway 운영 경험을 쌓은 뒤 AWS 여부·시점을 검토합니다. AWS 구축·이중 배포·범용 플랫폼 프레임워크는 만들지 않습니다.
- **기술 추천 P67~P70**: 웹/API 같은 출처, 별도 상시 Worker, 표준 PostgreSQL, 비공개 S3 호환 Buckets를 기본안으로 검증합니다. Better Auth1.7.10은 이후 D33으로 채택했고 실제 계정 이전 방식은 미확정입니다. Node 어댑터는 M01/P71, 새 DB 적용 경로는 M02A/P72로 채택·검증했습니다.
- **유지**: TypeScript·단일 저장소·루트 npm lockfile, api-core 런타임 중립성, D29의 mock 중간 검수 우선 순서, D30 파일 권한, D31 제한된 인증 실패 감사, 원본 불변성. 임상·동의·보존·계정 운영·UI 제안의 확정 상태는 바꾸지 않습니다.
- **M00 범위(과거)**: 문서와 읽기 전용 조사만 수행했습니다. **M01 범위(과거)**: Node 진입점·runtime 계약·빌드/테스트·필요한 패키지와 문서만 추가했습니다. 기존 Supabase·Cloudflare 소스, DB·설정·자료·배포는 그대로입니다. 배포·유료 호출 승인이 아닙니다.

**이번 M02A 범위:** 독립 PostgreSQL 적용·원본 매핑·권한·SQL/복구 검사만이며 [완료 결과](#m02a-postgresql-적용-기반--2026-10-16)를 따릅니다.

## M01 Node 진입점 구현·검증 · 2026-10-16

**DONE(로컬 실행 기반만). 당시 다음 M02를 대기했고, 현재는 M03A·M03B까지 완료했고 M03 후속을 대기합니다.** `apps/api`가 `createApiHandler`를 그대로 실행합니다. 라우트·업무 규칙은 복사하지 않았고 코어 구현은 변경하지 않았습니다. 공용 `ApiRuntime`에 `node`를 추가하고 기존 `supabase-edge`/`test`를 유지했습니다. 기존 웹은 계속 Supabase API를 사용합니다.

### 기술 선택 P71 — 운영 정책 확정 아님

- `@hono/node-server` **2.1.5**의 `getRequestListener`로 Node HTTP ↔ Fetch를 변환합니다. MIT, Node >=20, 일반 dependencies 없음. 필수 peer `hono` **4.13.13**(MIT, Node >=16.9.0)이 lockfile에 함께 설치되며 Hono 업무 라우터·WebSocket 서버는 만들지 않았습니다. `overrideGlobalObjects:false`, `autoCleanupIncoming:true`, 원문을 기록하지 않는 어댑터 오류 처리기를 사용합니다. 공식 설명·라이선스와 설치된 패키지/전이 의존성을 대조했습니다. [어댑터 공식 문서](https://github.com/honojs/node-server), [Hono MIT](https://github.com/honojs/hono/blob/main/LICENSE).
- 기존 **Vite 8.3.0(MIT)**의 Node SSR 빌드 모드만 재사용합니다. 웹 SSR·정적 제공 기능을 추가한 것이 아닙니다. `ssr.noExternal`로 세 공용 workspace의 `.ts` exports를 JavaScript에 묶고 Node builtins·일반 JS 패키지는 외부 import로 둡니다. `envDir:false`로 기존 `.env` 파일을 읽지 않고 환경값은 실행 시 주입합니다. 기존 공용 exports/TS 설정/Deno import map은 그대로입니다. [production SSR 빌드](https://vite.dev/guide/ssr.html#building-for-production), [noExternal](https://vite.dev/config/ssr-options.html#ssr-noexternal), [envDir](https://vite.dev/config/shared-options.html#envdir).
- 타입 전용 `@types/node` **24.13.6**, 전이 `undici-types` **7.18.2**는 MIT이며 실제 런타임 라이브러리가 아닙니다. 기존 TS **6.0.3**, Vitest **5.0.1**, Node **24.15.0**에서 확인했습니다. 루트 lockfile 1개를 유지합니다. engines는 루트의 `^22.22.2 || ^24.15.0 || >=26.0.0`을 따르되 **이번 실제 실행은 24.15.0만** 검사했습니다.
- loopback **127.0.0.1**, 기본 PORT **5181**, `PORT=0`은 검사용 임시 포트입니다. 숫자 형식/범위를 검사하며 포트 충돌은 `PORT_IN_USE`·종료 1입니다. 요청 30초·헤더 10초·keep-alive 5초는 로컬 진입점 기본값이며 운영 SLA가 아닙니다. SIGINT/SIGTERM은 새 연결을 중단하고 진행 요청을 기다리며 5초 뒤 미종료 HTTP 연결을 끊습니다. [Node close/closeAllConnections](https://nodejs.org/docs/latest-v24.x/api/http.html#servercloseallconnections). 새 DB 연결 풀/Worker 종료는 아직 없습니다.

### 미연결 상태와 호출 경계

`GET /api/v1/health`는 유효한 `APP_ENV`, `AI_MODE`, `ALLOWED_ORIGINS`에서 200/`runtime:node`를 반환하고 Auth·DB·Storage는 모두 **NOT_CONNECTED**입니다. `ok:true`는 코어 응답/기본 설정 확인이며 업무 준비 완료가 아닙니다. 시작 로그도 `businessReady:false`입니다. `AI_MODE`는 설정값일 뿐 공급자 주입·실행 증거가 아닙니다. 누락/잘못된 설정은 health도 500 CONFIG_INVALID(기존 CORS 거부 순서 유지)입니다.

직원·공개 질문지 등 미연결 업무는 기존 500 CONFIG_INVALID, 내부 AI/발도장 POST 실행은 403 FORBIDDEN입니다. 인증을 주입하지 않았으므로 직원 요청의 500을 실제 인증 검증 성공/실패로 집계하지 않습니다. 404/405/Allow·CORS·오류 DTO·요청 ID/no-store를 유지하고 DB/Storage/기존 Supabase로 proxy/fallback하지 않습니다. JSON 본문 검증은 코어의 기본 16 KiB 및 경로별 상한을 유지합니다. content-length 검사와 읽기 후 실제 UTF-8 바이트 검사이며 새로운 스트리밍 메모리 상한을 구현한 것은 아닙니다.

요청 로그는 서버 생성 requestId·허용 메서드·등록 route 이름·status/code만 남깁니다. URL/쿼리/본문/헤더/환경값/오류 message·stack·core detail은 내보내지 않습니다. HTTP 변환/파싱 실패도 안전한 오류 DTO를 사용합니다. 현재 JSON/미연결 응답 범위를 검증했으며 파일 스트리밍 등 후속 어댑터 응답은 해당 작업에서 별도 검증합니다.

### 이번 실행 결과와 정리

| 검사 | 결과·범위 |
| --- | --- |
| `npm test` | **1,126 통과** = Node31 + 웹490 + api-core325 + 계약98 + 질문지34 + 스크립트148. 이전 T16 1,091과 구분하며 개별 재실행을 합산하지 않음 |
| Node31 | 실제 loopback HTTP19(health·미연결 거부·내부 거부·경로/메서드/CORS·설정/로그·본문·포트·종료) + PORT 검증 단위7 + production 프로세스5. 본문 파서는 테스트 전용 경로로 코어를 호출하며 인증 대역/업무 성공 경로는 production에 없음 |
| production5 | `dist/index.js`를 `node --no-experimental-strip-types`로 시작. SIGINT/SIGTERM 각각 HTTP·미완료 소켓·종료0·포트 폐쇄, 포트 충돌, 잘못된 PORT, 실행 시 잘못된 APP_ENV. stdout/stderr 합성 canary 미노출 |
| `npm run api:build` | TS 검사 + Node용 JS 생성 성공. `dist/index.js` 123.48 kB, runtime import는 Node/어댑터/Zod JS이며 공용 `.ts` runtime import 없음. 웹 빌드와 별도 |
| 타입·린트 | 모든 workspace `npm run typecheck`, `npm run lint` 통과. 새 Node 진입점/어댑터를 웹·공용 코드에서 import하지 못하게 실제 ESLint 사례 검증 |
| `npm run build` | 기존 Vue 웹 빌드 및 비밀값 검사3파일 통과. 기존 500 kB 초과 청크 경고 유지 |
| `npm run functions:check` | 기존 Deno2.1.4 진입점 타입 검사 통과. Edge 업무 통합 재실행은 아님 |
| 문서/변경 검사 | M01 관련 새 내부 링크10곳/anchor·상태/의존성 대조, 새 소스 공백 및 `git diff --check` 통과. `supabase`, `apps/web`, `packages/api-core` 제품 소스 diff 없음 |

처음 runtime/경계 검사는 변경 전 실패했고 구현 뒤 통과했습니다. HTTP 검사 최초 샌드박스 EPERM은 실행 제한으로, 허용된 로컬 실행으로 재검사했습니다. 테스트의 공개 질문지 URL 오기 1건을 기존 계약(`/public/questionnaire/open`)에 맞춰 수정한 뒤 전체 검사를 통과했습니다. 최종 검토에서 짧은 상대경로 `api/src`·`api/dist`의 경계 누락을 실패 사례로 확인해 보완하고 전체/린트를 재검사했습니다. 이전 T16 검증 결과를 이번 결과로 재사용하지 않았습니다.

**미실행:** DB migration/seed/pgTAP/Data API·Auth/업무 API/AI/발도장 통합·cron/브라우저·Node22/26·Railway/원격·실제 공급자 호출. DB·업무 구현·기존 환경을 바꾸지 않는 M01 범위이며 해당 검사를 완료로 처리하지 않습니다. 기존 Supabase/Vite 프로세스·계정·파일·비밀 설정을 유지하고 검증용 Node 자식은 종료/포트 폐쇄를 검사했습니다. 합성 DB 자료·임시 자격증명/환경 파일은 생성하지 않았습니다. 종료 확인에서 기존 Vite 로그인·Supabase health 모두 HTTP200을 유지했습니다. 검사 로그는 결과를 문서에 남긴 뒤 정리하고 빌드 산출물은 gitignore된 dist에 유지합니다.

**M02 인계:** 기존 migration 이력 보존 + 표준 PG baseline/매핑, SQL 어댑터·최소권한/트랜잭션·pool 종료, 같은 출처 Vue 정적 제공과 `/api/*` 오류가 SPA fallback에 가려지지 않는 경계를 구현/검증합니다. M03 이전 인증 미연결 경로를 임시 관리자/DB 우회로 열지 않습니다. M02와 배포는 이번에 시작하지 않습니다. [실행 명령](../README.md#node-api-실행-m01), [단계 계획](plans/2026-10-16-railway-migration.md#m02--새-postgresql-적용-경로와-서버-어댑터).

## T16 완료 확인과 현재 환경

| 확인 대상 | 확인 결과와 근거 |
| --- | --- |
| 작업 상태 | `15_TASKS.md` T16 DONE, `23_ADMIN_RECORDS_LOCAL.md` D31 종료, `14_ACCEPTANCE_TESTS.md` 종료 범위, `02_DECISIONS.md` D31이 일치 |
| 구현 이력 | `a94d35d`에 T10~T16 코드·검사·마이그레이션·문서 포함. 직전 `cefdcdc`는 T09 종료. 착수 시 Git 변경 없음 |
| 기존 종료 검증 | 전체 1,091, pgTAP 674, Data API/RPC 차단 924, 실제 Auth 35, T16 통합 116, 계정관리 46 통과·선택 장애 1건 미실행. 이번 재실행 수치가 아님 |
| 증거 대조 | 로컬 종료 로그 `outfoot-t16-close-{test,db,access,auth,records,accounts}.log`와 Chrome 실패 감사 증거 이미지 존재·집계 확인. 임시 로그는 영구 보관 보장이 없으므로 저장소의 종료 기록·검사 소스도 함께 근거로 사용 |
| 완료의 한계 | D31 A안인 대상 계정 확인 후 비밀번호 불일치만 수집. 전체 실패 수집·임상·운영 승인 아님. 현재 로컬 Auth v2.197.0 컨테이너의 훅 미설정/비활성을 값 노출 없이 확인했고 설정 파일은 다음 재기동용. 동일 이미지의 격리 Auth에서 실제 실패·롤백 뒤 보존을 검증한 기록. 현재 연속 수집을 완료로 주장하지 않음 |
| 이번 로컬 DB 조회 | PostgreSQL 17.11. 업무 사용자 5·인증 사용자 5·환자 6·상담 8행 존재. 행 내용·식별자는 출력하지 않음. 기존 관리자 설정이 변경된 로컬 자료를 seed로 덮어쓰지 않음 |
| 파일·작업 | `storage.objects` 메타데이터 0행만 확인. 실제 객체 저장소 전체·고아 파일이 없다는 증거는 아님. 활성 cron 0, 발도장·AI QUEUED/RUNNING 각각 0 |
| 로컬 실행 | 기존 Vite·Supabase API와 스택을 보존. 이번 작업에서 시작·종료·재설정하지 않음 |
| 원격 | Cloudflare·Supabase·Railway의 실제 자원, 계정, 데이터, 객체, 백업, 도메인 연결은 **미확인**. 저장소나 로컬 상태만으로 원격 데이터 없음으로 판단하지 않음 |

따라서 **T16은 승인된 로컬 완료 범위로 유지하고 Railway 전환의 문서 작업을 진행**합니다. 기존 테스트를 Railway 통과로 옮기지 않습니다. 상세 과거 증거·미실행 검사는 [T16 종료 기록](23_ADMIN_RECORDS_LOCAL.md#d31-결정-후-종료-검증--2026-10-16)에 보존합니다.

## 목표 구성과 필요한 경계

```mermaid
flowchart LR
  B[Vue 브라우저] -->|같은 출처 HTTPS| W[Railway 웹: 정적 파일 + Node API]
  W --> C[런타임 중립 api-core]
  W --> A[인증 구현: Better Auth 1.7.10 (D33)]
  A --> DB[(Railway PostgreSQL)]
  C -->|서버 어댑터·최소 권한| DB
  WK[Railway 상시 Worker] --> C
  WK -->|선점·임대·결과 저장| DB
  W -->|권한 확인·서명| S[Railway 비공개 S3 Buckets]
  B -->|범위·기한 제한 URL| S
  WK -->|현재 합성 mock만| P[분석 공급자 경계]
```

웹/API와 Worker는 같은 코드·릴리스를 사용할 수 있지만 별도 프로세스·DB 자격·상태 점검을 둡니다. 브라우저에는 DB 접속·S3 자격·인증 서버 키를 주지 않습니다. 애플리케이션 로컬 디스크는 빌드 자산과 제한된 임시 처리만 허용하며 파일·세션·작업의 영구 저장소로 쓰지 않습니다. DB 볼륨은 PostgreSQL 서비스의 데이터 디스크이며 웹/Worker의 파일 저장소가 아닙니다.

Railway PostgreSQL은 공식 PostgreSQL 기반 이미지를 사용합니다. 확장·버전·역할 지원과 운영 책임은 대상 이미지/플랜에서 다시 확인합니다. 기본 설정만으로 HA·백업·복구가 완성됐다고 보지 않습니다. 볼륨 사용 서비스는 복제·배포 중단 제약이 있으므로 웹/Worker에 영구 볼륨을 붙여 해결하지 않습니다. [PostgreSQL](https://docs.railway.com/databases/postgresql), [DB 운영 범위](https://docs.railway.com/databases), [볼륨 제약](https://docs.railway.com/volumes/reference).

## 현재 구현과 전환 영향

| 영역·실제 파일 | 유지할 것 | 대체·재검증할 것 |
| --- | --- | --- |
| `supabase/functions/api/index.ts`, `deno.json` | `createApiHandler`의 Request/Response, 서비스 조립 | M01에서 `apps/api`의 Node 진입점·JS 빌드·종료와 `ApiRuntime=node` 추가 완료. 서비스 조립/DB·Auth·파일 전환은 후속이며 기존 Deno 진입점 보존 |
| `packages/api-core/src/{app,ports,config}.ts`, `modules/*` | 업무 규칙·주입 포트·오류 DTO·로그 허용 필드 | Node/인증 SDK를 코어에 넣지 않음. 실제 권한과 데이터 경계를 어댑터로 연결 |
| `apps/web/src/services/{auth,api}.ts` 및 기능 서비스 | 늦은 응답·세션 세대·상담별 요청 키·명시적 저장 UX | auth-js 직접 로그인/토큰 갱신 → 같은 출처 인증, 쿠키·CSRF·로그아웃·복수 탭 회귀. 외부 API URL fallback 제거 시점 명시 |
| `supabase/functions/api/{database,*Database}.ts` | SQL·잠금 순서·트랜잭션·outfoot_api/outfoot_worker 역할 | 플랫폼 중립 SQL을 Node 서버 어댑터로 이동. 실행 역할과 소유자·migration 역할 분리, pool 크기/SSL/연결 종료 검증 |
| `authAdmin.ts`, `modules/admin/accounts.ts` | 직원 PENDING→인증 생성→ACTIVE, 동기화 실패 표시, 업무 감사 | 생성·조회·비밀번호 초기화·ban·세션 폐기 어댑터, 인증 고유 ID 매핑·실패 보상. Auth 관리 API 그대로 공개 금지 |
| T16 관리자 DB 함수·비밀번호 훅 | 불변 감사 DTO·미확인 행위자/대상 구분·최근 로그인 의미 | `auth.audit_log_entries` 조회·supabase_auth_admin·Auth 훅의 별도 저장을 대체. 인증 DB 교체만으로 감사가 이어지지 않음 |
| `mediaStorage.ts`, `modules/media/*`, contracts | 격리→서버 검증→별도 최종 객체·권한 확인 | S3 서명·CORS·범위·길이·검사한 바이트 확정·조건부 쓰기·정리. Storage REST/service_role 대체 |
| `modules/{footprints,ai}/worker.ts`, 작업 DB 함수 | 선점·임대·입력 해시·fencing·결과 불명 | pg_cron/pg_net/Vault→상시 Worker. 기존 HMAC/nonce 보호를 철거 전에 유지 |
| `phoneProtection.ts` | AES-256-GCM·기관/환자 AAD·HMAC 조회·형식 | 같은 암호화/조회 키의 안전한 주입·보관·복원. 임의 재생성 금지 |
| `apps/web/wrangler.jsonc`, Supabase CLI·검사 scripts | 기존 환경과 재현 증거 | M06 이후 Docker 실행·검사 명령 추가, M07 Railway 설정. 기존 파일은 전환 검증 전 삭제하지 않음 |

## 인증 후보와 선택 전 검증

이 절은 M00 당시 제안 기록이다. 현재 채택과 검증 결과는 D33/M03B를 따른다.

**Better Auth + PostgreSQL 저장 세션을 우선 추천**합니다. TypeScript·Vue 클라이언트·표준 Request/Response 통합이 현재 코드와 맞으며 별도 인증 운영 서비스를 추가하지 않는 방향입니다. 이는 적합성 추론이며 이 저장소의 TS 6·Vitest 5·Node 24.15.0 조합에서 설치/실행 호환성을 확인한 결과는 아닙니다. [설치·통합](https://better-auth.com/docs/installation), [PostgreSQL 어댑터](https://better-auth.com/docs/adapters/postgresql), [공식 저장소·MIT](https://github.com/better-auth/better-auth).

| 후보 | 판단 | 채택 전 확인 |
| --- | --- | --- |
| Better Auth 내장형 | 권장 PoC. 라이브러리 core MIT, PostgreSQL 공식 예시는 `pg` 사용 | 기존 `postgres` 드라이버와 별개 의존/연결 풀, Node/TS/Vue 호환·취약점·전이 의존 라이선스, 생성 SQL 검토, 정확한 버전 고정 |
| Supabase 자체 호스팅 유지 | 단계 중 기존 기준 환경으로만 활용 가능. 최종 대체 목표와는 맞지 않음 | Auth/Storage/게이트웨이 운영을 계속 떠안으므로 Railway로 컨테이너만 옮긴 것을 완료로 처리하지 않음 |
| 비밀번호·세션 직접 구현 | 비추천 | 인증 오류·세션·CSRF·감사·보안 업데이트를 자체 유지해야 하므로 작은 라이브러리 검증을 먼저 함 |

추천 설계와 검증 게이트(M03):

1. 아이디 규칙 P24(NFKC/trim/소문자·3~32자·구분자 제한)를 유지합니다. username 플러그인의 기본 규칙을 그대로 사용하지 않고 계약과 같은 정규화·검증을 적용합니다. O13을 이메일 로그인·공개 가입 승인으로 바꾸지 않습니다. 공개 가입·사회 로그인·메일 재설정은 열지 않습니다. [username 설정](https://better-auth.com/docs/plugins/username).
2. 세션은 서버 DB에서 확인하고 HttpOnly·Secure·SameSite 쿠키, Origin/CSRF 검사, 허용 프록시/Host 검증을 둡니다. 즉시 폐기 보장을 위해 **cookieCache 비활성**을 제안합니다. 현재 직원/기관 상태·역할·담당자는 매 요청 및 변경 트랜잭션에서 다시 읽습니다. 인증 라이브러리의 admin/organization 역할을 업무 권한 원장으로 쓰지 않습니다. [세션 캐시의 폐기 지연](https://better-auth.com/docs/concepts/session-management).
3. 직원 생성·초기화·ban·세션 폐기는 기존 업무 API가 검증한 뒤 서버에서 호출합니다. 라이브러리의 범용 관리자 API·사용자 가장 기능을 브라우저에 열지 않습니다. Better Auth의 ban은 기존 세션도 폐기하므로 Supabase의 관찰 동작과 다릅니다. 재활성화 후 옛 세션 처리(P29), 비밀번호 변경과 전체 세션 폐기 정책은 선택 전에 비교·결정합니다. [관리 API 동작](https://better-auth.com/docs/plugins/admin).
4. 성공은 **인증/세션 발급 완료의 서버 사실**만, 실패는 D31처럼 확인된 대상 계정의 비밀번호 불일치만 우선 동등 구현합니다. 시도자는 UNVERIFIED, 대상·기관 귀속은 별도입니다. 성공/최근 로그인은 갱신·`/me`·접속 시각으로 만들지 않습니다. 원본 사건 ID+출처 유일성, 발생/수집 시각, 실패 요청 종료 뒤 영구 보존, 수집기 오류/인증 거부 구분을 검증합니다. 브라우저 보고나 단순 after-hook 실행만으로 성공을 주장하지 않습니다.
5. 새 인증 라이브러리의 실패 트랜잭션과 감사 저장 수명·장애 동작은 아직 미검증입니다. D31 범위를 줄이지 않으며 계정 미확인·rate-limit·선행 차단·네트워크 등 제외 사건은 계속 별도 범위입니다. O15에서 실패 수집 장애가 로그인에 미치는 영향을 확인합니다. Supabase 훅의 구현을 제거했다고 D31의 관측 공백을 승인한 것으로 보지 않습니다.
6. 업무 사용자 UUID와 기존 감사 원본은 유지합니다. 인증 UUID를 유지할 수 있는지 먼저 검증하고, 불가능하면 명시적 유일 매핑과 과거 인증 ID 연결을 둡니다. 기존 세션 토큰은 이식된다고 가정하지 않으며 전환 때 재로그인을 제안합니다. 비밀번호 해시 내보내기·알고리즘·재해싱 호환은 미확인입니다. 강제 초기화와 호환 검증 후 이식의 영향/공지/실패 복구를 비교해 O15에서 결정합니다. 평문 비밀번호 이전은 하지 않습니다.

도구 상태: Node 어댑터만 M01/P71로 위와 같이 설치·검증했습니다. M02B 정적 제공은 Node fs 기반의 작은 handler를 사용하며 업무 Hono 라우터를 추가하지 않았습니다. S3 연동은 `@aws-sdk/client-s3`·presigner(Apache-2.0) 후보이며 아직 설치하지 않았습니다. SDK 이름이 AWS 인프라 도입을 뜻하지 않습니다. 각 단계에서 정확한 버전·엔진·전이 라이선스·루트 lockfile 변경을 검토합니다. [Node 어댑터](https://hono.dev/docs/getting-started/nodejs), [S3 SDK](https://github.com/aws/aws-sdk-js-v3).

## PostgreSQL 적용·이력 보존

기존 `supabase/migrations`를 수정·삭제하거나 새 DB에 맹목적으로 재실행하지 않습니다. **P68 제안**은 `db/postgres/migrations`에 기준 커밋의 업무 스키마를 재현한 검토 가능한 baseline과 후속 migration을 두고, `db/postgres/legacy-map.md`에 원본 migration의 checksum·객체별 유지/대체/제외 이유를 매핑하는 것입니다. M02A에서 해당 baseline/원장/도구를 구현했고 독립 PG17.11로 검증했습니다([절차](25_POSTGRES_LOCAL.md)). Node SQL 연결은 M02B에서 완료했습니다. 새 migration ledger를 사용하며 이전 이력을 새 환경에 실행한 것처럼 표시하지 않습니다. 인증 도구 생성 SQL도 검토 후 이 경로에 넣고 앱 시작 시 자동 DDL을 실행하지 않습니다.

| 구분 | 이전 처리 |
| --- | --- |
| 표준 PostgreSQL | 테이블·FK·유일/체크·불변 트리거·RLS·GRANT·SECURITY DEFINER·search_path·advisory lock·SKIP LOCKED 보존·실제 새 DB에서 테스트 |
| 실행 권한 | API/Worker/Auth용 최소 권한 로그인 계정, 업무 NOLOGIN 역할, 소유자/migrator 분리. 런타임에 superuser·BYPASSRLS·DDL 권한 금지. `grant ... to postgres`를 무조건 새 앱 계정에 복제하지 않음 |
| 기존 RLS 의미 | 일부 서버 역할 정책은 서버 접근을 허용하며 기관 구분은 업무 경계에서 검사함. RLS만 복사하면 기관 격리가 완성된다고 주장하지 않음 |
| Supabase 전용 | anon/authenticated/service_role/authenticator/supabase_auth_admin, `auth.*`, `storage.*`, Vault·pg_net·pg_cron을 객체별 분리. 가짜 Supabase 역할/스키마를 만들기만 해 인증·저장소 구현을 대신하지 않음 |
| 확장 | 로컬 pgcrypto·uuid-ossp·pg_stat_statements와 scheduler 확장 존재 확인. 호출 단위 의존 조사 후 필요한 것만 새 PG 이미지에 확인. pgTAP은 검사 도구이며 런타임 필수와 분리. RDS 권한/확장 허용 여부는 향후 별도 확인 |
| 인증 감사 원본 | `auth.audit_log_entries`에 의존하는 관리자 함수/최근 로그인 재작성. 과거 이벤트 ID·시각·인증 ID·확인된 귀속만 제한된 불변 archive로 이식하고 원문 payload 전체·입력 아이디를 새 metadata로 복제하지 않음. 원본 백업과 조회 DTO 분리 |
| Storage 메타 | `storage.objects`/buckets는 실제 바이트의 백업이 아님. 업무 media와 슬롯·품질 이력 및 객체 manifest를 별도로 대조 |

빈 새 DB에는 baseline→후속→합성 API 검증을 수행합니다. 데이터가 있는 소스에는 일관된 export→변환 목록 검토→새 DB import→제약·불변 트리거·건수·해시·FK·시퀀스/회차·감사 연결 검증을 추가합니다. `pg_dump --no-owner/--no-acl`만으로 전용 스키마 의존이 없어지지 않습니다. 덤프의 함수·정책·역할 의존을 분류하고, 대상 스키마와 호환되는 데이터만 적재합니다. 트리거 때문에 원본 이식이 막히면 **격리된 대상 import 전용 절차**로 감사 재생성 없이 보존하고 정상 서비스 계정에는 우회 권한을 주지 않습니다. 원본 운영 DB의 불변성 제약을 끄지 않습니다. [논리 덤프·복원 공식 절차](https://docs.railway.com/guides/postgres-backups-restores).

## 파일과 분석 참조 보존

현행 업로드 예약/격리(30분 예약, 2시간 업로드 URL), 검증(크기·실제 형식·checksum), 검증한 바이트의 별도 최종 객체 저장, DB READY 확정, 60초 다운로드 URL과 D30 권한을 유지합니다. URL TTL 변경은 별도 제안입니다. 공개 질문지 파일은 해당 링크의 허용 범위만 접근합니다. 삭제·사용 중지 후 새 URL은 거부하지만 이미 발급한 URL의 잔여 유효시간까지 즉시 회수됐다고 말하지 않습니다.

- 서버가 key/bucket/좌우/슬롯을 구성하고 클라이언트의 임의 경로·메타·checksum을 신뢰하지 않습니다. 업로드 서명에는 범위·만료를 제한하고 완료 시 다시 검증합니다. CORS 허용 출처·헤더와 만료·변조·과대 업로드를 M04/M07에서 각각 검사합니다.
- 격리 객체는 제출 뒤 바뀔 수 있습니다. 검사한 **정확한 바이트**를 final에 저장하고 단순 CopyObject만으로 검사와 확정 사이 교체를 허용하지 않습니다. final 덮어쓰기 방지는 조건부 Put(`If-None-Match: *`)의 실제 Railway 지원/원자성을 확인해야 합니다. UUID 경로·애플리케이션 체크만을 동시 쓰기 안전성 증거로 쓰지 않습니다. 미지원이면 확정 경로를 재설계하고 M04/M07 완료를 보류합니다.
- 현행 `StoredObjectRef` 포트는 S3도 허용하지만 `contracts/footprints.ts`의 분석 입력 참조는 **SUPABASE_STORAGE literal**입니다. provider/bucket/objectPath가 입력 해시에 포함되므로 기존 스냅샷을 S3 값으로 일괄 치환하면 불변 원본·STALE 판정이 깨집니다.
- P69 제안: 업무 파일 ID/기존 안정 참조→실제 저장 위치를 매핑하는 서버 registry를 둡니다. 과거 참조·입력 해시·결과 버전·AI 전체 해시·최종본은 그대로 읽고, resolver만 이전 완료 위치와 checksum을 검증합니다. 새 파일에만 버전된 S3 참조를 사용합니다. 해시 알고리즘이나 참조 schema 변경은 버전별 비교기로 처리하고 구버전 원본을 재계산해 덮어쓰지 않습니다. 저장 위치만 옮겼을 때 CURRENT가 불필요하게 STALE이 되지 않는 시험이 필요합니다.
- 저장 실패/DB 확정 실패의 고아 객체는 예약·시도 ID와 대조해 자기 실패분만 정리합니다. 기존 보존·논리제거 이력을 유지하며 새 보존/파기 정책을 만들지 않습니다.

**Railway 제약**: 공식 문서는 비공개 S3 Bucket과 presigned URL을 지원하지만 S3 서버 측 암호화 기능·Object Versioning·Object Lock·Lifecycle은 미지원으로 명시합니다. 비공개가 WORM·백업·저장 암호화 보장을 뜻하지 않습니다. 실제 저장 매체의 암호화/리전 보장은 별도로 확인해야 하며 이 목록만으로 물리 매체가 평문이라고 단정하지 않습니다. [Buckets 제약](https://docs.railway.com/storage-buckets), [서명 URL·CORS](https://docs.railway.com/guides/storage-buckets-guide).

따라서 합성 검증은 가능하되 **운영 전 O16**에서 at-rest 보호 근거, 객체 복원 방식, 삭제 권한/감사, 독립 백업을 확인합니다. 애플리케이션 암호화가 필요하면 미리보기·검증·서명 다운로드 경로까지 달라지므로 별도 설계·승인이 필요합니다. 미충족 시 이 기본안의 제한을 보고하고 저장소 대안을 결정하며 승인 없이 외부 저장소를 추가하지 않습니다.

## Worker 전환과 전송 경계

상시 Node Worker가 DB의 `runAfter`를 기준으로 기존 발도장·AI 작업을 선점합니다. polling 60초 이내를 초기 검증안으로 두고 최종 간격·동시성은 지연/부하 측정 후 정합니다. Railway cron은 최소 5분 간격이고 이전 실행이 남으면 다음 실행을 건너뛰므로 현재 1분 회수를 그대로 대체하는 방식으로 택하지 않습니다. [공식 cron 동작](https://docs.railway.com/cron-jobs).

- 기존 `FOR UPDATE SKIP LOCKED`, lockToken/임대 120초, 최대 3회(최초·자동 재시도·임대 회수 재선점 포함), 안전한 전송 전 실패 지연 60/300초를 유지해 먼저 동등 검증합니다. Worker 프로세스 재시작으로 시도 횟수나 예약이 초기화되면 안 됩니다.
- 전송 직전 기관·직원·상담 삭제/권한·입력/공급자 조건을 기존 규칙대로 확인하고 NOT_SENT→SENDING을 커밋한 후 호출합니다. 외부 호출 중 DB 트랜잭션/행 잠금을 유지하지 않습니다. RESPONSE_STORED 갱신도 유효 lockToken으로 제한합니다.
- 전송 전 중단은 회수, SENDING 이후 중단·응답 저장 실패는 확인 수단이 없으면 OUTCOME_UNKNOWN과 자동 재전송 금지. 늦은 결과 거부·명시적 수동 retryOf/감사 보존을 유지합니다. DB 임대는 외부 중복 실행/과금을 완전히 막지 않습니다.
- SIGTERM 때 신규 선점을 멈추고 진행 건은 제한 시간 안에서 종료/저장합니다. 초과하면 원래 dispatch 사실을 보존해 임대 회수로 처리합니다. 배포 중 두 Worker가 겹칠 때 같은 DB의 fencing을 검증합니다. **복제된 서로 다른 DB 사이에는 lockToken이 상호 배제를 제공하지 않으므로 전환 시 실행 주체를 하나로 제한**합니다.
- Worker의 외부 HTTP 실행 endpoint는 필요하지 않습니다. 기존 Edge 내부 서명·nonce·Vault 경로는 새 Worker 검증과 이전 cron 정지 확인 전 유지합니다. 전환 후 폐기할 키·경로·확장을 목록으로 관리하며 열린 무인증 대체 URL을 만들지 않습니다.
- 예약 대상은 기존 작업 실행·재시도·회수뿐입니다. 보존기간 삭제·고아 객체 자동 청소·새 알림 기능은 별도 정책 없이 추가하지 않습니다.

## 데이터 유무별 전환과 키·복원

| 확인된 상황 | 진행 경로 |
| --- | --- |
| 현재 로컬처럼 자료 존재 | 기존 스택·계정·키·DB를 보존하고 별도 로컬 대상에 합성 복사/이전 리허설. 기존 seed 재실행·비밀번호 초기화 금지 |
| 원격 없음이 추후 확인됨 | 소유자 확인·읽기 전용 inventory로 자원/계정/파일/백업 부재를 확인한 뒤 새 검증 환경 bootstrap. 단순 설정 파일 부재로 판단하지 않음 |
| 원격 합성 자료만 존재 | 보존 대상과 책임자 확인 후 ID·계정·파일·감사 매핑 이전/검증. 재생성 가능해도 삭제는 별도 승인 |
| 실제 자료 또는 분류 불명 | 이 작업에서 조회/복사하지 않음. 접근 승인·O07·암호화·보존/이전 계획·유지보수 시간·백업 복원 게이트 뒤 별도 작업. 미확인은 미확인으로 유지 |

DB·인증 데이터·파일 manifest와 바이트·암호화/조회 키를 **하나의 복원 세트**로 검증합니다. 전화번호 암호화 키와 조회용 키는 서로 다른 기존 값·형식·AAD를 유지해 주입하며 앱 사용자/기관/환자 ID도 보존합니다. 키를 바꾸면 기존 암호문 복호화·중복 조회가 깨집니다. 키 백업은 데이터 덤프와 접근 권한/보관 위치를 분리하고 문서에는 키 ID·관리 책임·절차만 기록합니다. 별도 키 회전은 전환과 합치지 않습니다.

Railway volume backup/PITR와 휴대 가능한 logical dump는 목적이 다릅니다. 지원 플랜·보존 창·비용·복원 권한을 확인하고 새 격리 대상에서 복원·FK/불변 원본/파일 digest·복호화·감사 조회·로그인·업무 API 흐름까지 시험합니다. DB PITR이 객체 바이트와 키까지 같은 시점으로 복구하지는 않습니다. 운영 보호는 같은 프로젝트 삭제/계정 상실에도 복구 가능한 백업 위치와 책임을 포함해 O07/O08/O16에서 정합니다. [백업/복원](https://docs.railway.com/guides/postgres-backups-restores), [PITR](https://docs.railway.com/volumes/point-in-time-recovery).

## AWS는 운영 이후의 판단 대상

| Railway 후보 | 향후 대응 후보 | 지금의 최소 준비 |
| --- | --- | --- |
| 웹/API | ECS + Fargate | 표준 Node·Docker·PORT·종료/health·외부 비밀 주입 |
| Worker | ECS + Fargate Worker | 동일 이미지/별도 명령, DB 작업·임대, 무영구 로컬 디스크 |
| PostgreSQL | RDS for PostgreSQL | 표준 SQL·확장/role 목록, logical backup·복원·성능 시험 |
| Buckets | S3 | S3 endpoint 설정 분리, 파일 ID/위치 분리, checksum manifest·내보내기 |
| 인증 | 선택한 구현·계정 DB 유지 우선 | provider 도메인과 계정 ID 분리, 세션/쿠키 도메인 변경·키 복원 검증 |

이는 후보 매핑이며 AWS에 맞춘 별도 코드를 만들지 않습니다. ECS/Fargate는 컨테이너 실행 후보이고 RDS는 PostgreSQL 호환 서비스지만 소유자 권한·확장·백업·연결·TLS·운영 방식이 같다는 뜻은 아닙니다. [ECS/Fargate](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/AWS_Fargate.html), [RDS PostgreSQL](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/CHAP_PostgreSQL.html).

Railway 실제 운영 후 O14에서 월 총비용(네트워크·백업·운영 인력 포함), p95/p99 응답, 작업 대기/회수 시간, 장애·가용성, 고객과 데이터 리전, RPO/RTO, 보안 요구·당직 인력을 비교합니다. 측정 기간·한계값은 아직 미정이며 AWS로 가면 싸지거나 무중단이라는 가정을 두지 않습니다.

실제 이전은 초기 DB/객체 복사→정합성/복원 리허설→변경 동결·공개 제출/업로드 처리 제한→기존 Worker 정지·SENDING 분류→최종 DB/객체/인증 변경 동기화→행/해시/키/세션 검증→단일 대상 Worker 활성→도메인/쿠키·캐시 전환→업무 흐름/지연/오류 확인 순서입니다. 기존 링크/URL의 잔여 수명과 도메인 이전을 함께 검토합니다.

**복귀**: 새 쓰기 전이면 원본이 권위 있는 상태임을 확인하고 도메인·Worker를 되돌립니다. 새 쓰기 후에는 양쪽 쓰기를 멈추고 새 환자/상담·수정/논리삭제·감사·파일·계정/비밀번호/세션·작업 전송 사실까지 변경분을 대조·역이식/forward-fix한 뒤 단일 실행 주체로 재개합니다. 호환 불가 시 새 데이터를 버리는 DB 스냅샷 복구를 하지 말고 점검 상태에서 복구 책임자의 결정을 받습니다. 원본 자원/볼륨 삭제는 안정화·보존 정책·별도 승인 전 금지입니다. 이 원칙은 Supabase→Railway 전환(M08)에도 같습니다.

## M00 당시 검사와 후속 결정

M00에서는 문서/코드/최근 커밋/기존 검증 로그 대조, 공식 문서 조사, 로컬 DB 집계·확장/버전·cron/활성 작업 읽기, 문서 링크·상태·의존성 검사와 `git diff --check`를 수행했습니다. 새 내부 링크 40곳과 문서만 변경한 14개 파일을 확인했고 오류가 없었습니다. 완료 결과는 [M00 기록](15_TASKS.md#railway-전환-작업--d32)에 남깁니다. 당시 앱 테스트·Deno·DB 통합·브라우저·복원/이전·원격 검사는 재실행하지 않았습니다. 이후 M01 결과는 위 기록과 구분합니다.

M01에는 추가 업무 정책 결정이 필요하지 않습니다. M03 전에 인증 후보·P29 세션 효과·계정 이전/감사 장애 정책(O15), M07 전에 O08 계정·리전·예산·도메인·담당·배포 승인, 실제 자료를 다루는 M08 전에 O07/O08/O13 및 파일 보호/복원(O16)이 필요합니다. 아직 선택하지 않은 내용을 이번 문서 승인으로 간주하지 않습니다.

## M02A PostgreSQL 적용 기반 · 2026-10-16

M02A 종료 당시 DONE/M02 IN_PROGRESS/M02B 대기 기록입니다. P72로 기존 Supabase와 다른 컨테이너/볼륨·loopback·소유 표식/클러스터 확인을 사용했습니다. 원본26파일/442문장·표준 업무 객체를 매핑했고55문장은 Auth/Storage/scheduler 책임으로 이관했습니다. 새 baseline/후속2개·checksum ledger·실제 최소 역할·실패 복구를 확인했습니다. 당시 Node 업무 미연결/health 상태를 유지했습니다.

[45개 실제 PG 시나리오·전체1,134건·검사/미실행 구분·공식 이미지/라이선스·정리](25_POSTGRES_LOCAL.md), [객체별 매핑](../db/postgres/legacy-map.md). 기존 T16/M01 완료와 증거는 보존합니다. M02B는 SQL 어댑터·트랜잭션/pool 종료·DB 연결/Auth/readiness 분리·정적 제공, M03~M07은 각 인증/파일/Worker/배포 책임입니다. 기존 자료/계정/파일/키 이전·원격 변경은 없었습니다.

## M02B SQL·동일 출처 웹 · 2026-10-16

M02B/M02는 로컬 범위 DONE입니다. P73의 SQL 원본 재사용·제한 API 로그인/role ledger·pool/transaction·health/readiness·Node Vue static을 구현했습니다. Auth/Storage/Worker·Railway는 미연결입니다. 실제 PG 단절에서 드러난 postgres3.4.9 결함을 checksum 고정 backport로 보완하고 production JS에 포함했습니다. [저장소별 범위·검사/미실행·실행/복구·종료 기록](26_NODE_POSTGRES_LOCAL.md)을 따릅니다. 전체1,154·M02B25+기본3·M02A45회귀·Node/Deno 실제 SQL 비교·Chrome 제한 UI를 구분합니다. 다음 M03은 대기하며 O15·P29를 임의 확정하지 않습니다.
